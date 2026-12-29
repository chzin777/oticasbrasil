import { storeCodeOf } from './engagement.js';

/* Pedido pago na loja vira pedido de venda no VM7 (API gravaPedidoSaida).
   A API não tem chave contra repetição: só volta a tentar sozinho quando é certo que o pedido não chegou lá. */

const env = (name) => process.env[name]?.trim() || '';
const ordersUrl = env('VM7_ORDERS_URL').replace(/\/+$/, '');
const catalogUrl = env('INTEGRATION_API_URL') || 'http://oticas-integration-api:4000';
const catalogKey = env('INTEGRATION_API_KEY');

export const vm7OrdersEnabled = Boolean(ordersUrl && catalogKey);

/* Todo pedido da loja é recebido pelo Asaas (Pix, cartão e boleto): no VM7, forma ligada à administradora financeira Asaas */
const PAYMENT_FORM = env('VM7_PAYMENT_FORM') || 'ASAAS PARCELADO';
// Formas próprias do Pix e do cartão em 1x; sem elas configuradas, vale a forma acima
const PIX_PAYMENT_FORM = env('VM7_PIX_PAYMENT_FORM') || PAYMENT_FORM;
const CARD_CASH_PAYMENT_FORM = env('VM7_CARD_CASH_PAYMENT_FORM') || PAYMENT_FORM;
const PAYMENT_ADMIN = /ASAAS/i;

const ORDERS_USER = env('VM7_ORDERS_USER') || 'horus';
const SEND_TIMEOUT_MS = 60_000;
const NFE_TIMEOUT_MS = 75_000;
const RETRY_MAX_SECONDS = 1800;
// Falhas antes de a conexão abrir: o pedido com certeza não foi gravado
const NOT_SENT_CODES = new Set(['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'EHOSTUNREACH', 'ENETUNREACH', 'UND_ERR_CONNECT_TIMEOUT']);

/* outcome: 'retry' = não chegou ao VM7, tenta de novo sozinho; 'error' = corrigir e reenviar; 'check' = conferir no VM7 antes de reenviar */
class Vm7Error extends Error {
  constructor(message, outcome = 'error') {
    super(message);
    this.outcome = outcome;
  }
}

const digits = (value) => String(value ?? '').replace(/\D/g, '');
const cents = (value) => Math.round(Number(value || 0) * 100);
const FIELD_MAX = 60;

const addressLine = (address) => {
  const tail = [address.number, address.complement].map((part) => String(part || '').trim()).filter(Boolean).join(' ').slice(0, 30);
  const street = String(address.street || '').trim();
  // Rua comprida é cortada para o número sempre caber
  return tail ? `${street.slice(0, FIELD_MAX - tail.length - 2)}, ${tail}` : street.slice(0, FIELD_MAX);
};

/* Divide o valor dos produtos (já com descontos e proteção) entre os itens, fechando nos centavos */
export const splitItems = (items, targetCents) => {
  const grossCents = items.reduce((sum, item) => sum + cents(item.unitPrice) * item.quantity, 0);
  const lines = items.map((item) => ({
    ...item,
    netCents: grossCents > 0 ? Math.floor(cents(item.unitPrice) * targetCents / grossCents) : 0,
  }));
  const rest = targetCents - lines.reduce((sum, line) => sum + line.netCents * line.quantity, 0);
  if (rest === 0) return lines;
  // Os centavos que sobram ficam numa unidade só
  const single = lines.find((line) => line.quantity === 1);
  if (single) {
    single.netCents += rest;
    return lines;
  }
  lines[0].quantity -= 1;
  return [...lines, { ...lines[0], quantity: 1, netCents: lines[0].netCents + rest }];
};

const paymentFormOf = (order) => {
  if (order.payment_method === 'pix') return PIX_PAYMENT_FORM;
  if (order.payment_method === 'card' && Number(order.installments || 1) === 1) return CARD_CASH_PAYMENT_FORM;
  return PAYMENT_FORM;
};

/* order: linha do pedido; codes: Map código do produto -> { productId, packageId, price } do VM7 */
export const buildVm7Order = ({ order, items, codes, storeCode, recipient, user }) => {
  const shippingCents = cents(order.shipping_cost);
  const lines = splitItems(items, cents(order.total) - shippingCents);
  const name = String(order.name).trim().slice(0, FIELD_MAX);
  return {
    pedido: {
      p_user: user,
      codUnem: Number(storeCode),
      cnpjCpf: digits(order.cpf),
      tpMovEstoque: 'Venda',
      condicaoPagto: `${order.installments || 1}x`,
      formaPagto: paymentFormOf(order),
      valorPago: cents(order.total) / 100,
      p_pdsd_nome_cliente: name,
      p_pdsd_status: 'Aberto',
      p_pdsd_tp_frete: 'CIF',
      p_pdsd_vlr_frete: shippingCents / 100,
      p_pdsd_modo_vd: 'Balcao',
    },
    parceiro: {
      p_prcr_nome: name,
      p_prcr_endereco: addressLine(recipient),
      cep: Number(digits(recipient.cep)),
    },
    itensPedido: lines.map((line, index) => {
      const code = codes.get(line.sku);
      const unit = line.netCents / 100;
      const listPrice = code.price > 0 ? code.price : Number(line.unitPrice);
      return {
        p_psit_sequencia_item: index + 1,
        p_produto_id: code.productId,
        p_embalagem_venda_id: code.packageId,
        p_psit_qtde_pedida: line.quantity,
        p_psit_prc_cadastro: listPrice,
        p_psit_prc_unit: unit,
        p_psit_porc_descto_item: unit < listPrice ? Math.round((1 - unit / listPrice) * 100_000) / 1000 : 0,
        p_psit_vlr_descto: 0,
      };
    }),
  };
};

/* Consulta de leitura ao banco do VM7, pela API de integração */
const readVm7 = async (path, params, timeout = 45_000) => {
  const url = new URL(path, catalogUrl);
  for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
  const response = await fetch(url, { headers: { 'x-api-key': catalogKey }, signal: AbortSignal.timeout(timeout) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const { data } = await response.json();
  if (!Array.isArray(data)) throw new Error('resposta sem dados');
  return data;
};

/* CEP que falta no VM7 é cadastrado lá pela API de integração (dados dos Correios, pelas procedures do VM7), antes de enviar o pedido */
const ensureCep = async (cep) => {
  let response;
  let body;
  try {
    response = await fetch(new URL('/v1/vm7/ceps', catalogUrl), {
      method: 'POST',
      headers: { 'x-api-key': catalogKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ cep }),
      signal: AbortSignal.timeout(45_000),
    });
    body = await response.json();
  } catch (error) {
    throw new Vm7Error(`Não foi possível conferir o CEP ${cep} no VM7 (${error.message}).`, 'retry');
  }
  if (!response.ok) throw new Vm7Error(`Não foi possível cadastrar o CEP ${cep} no VM7 (${body?.message || `HTTP ${response.status}`}).`, 'retry');
  if (body.data?.status === 'not_found') throw new Vm7Error(`O CEP ${cep} não existe nos Correios nem no VM7. Confirme o endereço com o cliente.`);
  return body.data;
};

const productCodes = async (storeCode, skus) => {
  let rows;
  try {
    rows = await readVm7('/v1/products/order-codes', { store: storeCode, skus: skus.join(',') });
  } catch (error) {
    throw new Vm7Error(`Não foi possível consultar os códigos dos produtos no VM7 (${error.message}).`, 'retry');
  }
  return new Map(rows.map((row) => [String(row.SKU).trim(), {
    productId: row.PRODUTO_ID,
    packageId: row.EMBALAGEM_VENDA_ID,
    price: cents(row.PRC_VENDA) / 100,
  }]));
};

const orderNumberIn = (value) => {
  if (!value || typeof value !== 'object') return null;
  for (const [key, entry] of Object.entries(value)) {
    if (/^(p_)?(pdsd_)?(nr|num|numero)_?pedido$/i.test(key) && ['string', 'number'].includes(typeof entry) && entry !== '') return String(entry);
  }
  for (const entry of Object.values(value)) {
    const found = orderNumberIn(entry);
    if (found) return found;
  }
  return null;
};

const callApi = async (route, payload, unconfirmed, timeout = SEND_TIMEOUT_MS) => {
  let response;
  let text;
  try {
    response = await fetch(`${ordersUrl}/api/${route}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      redirect: 'manual',
      signal: AbortSignal.timeout(timeout),
    });
    text = await response.text();
  } catch (error) {
    const code = error?.cause?.code;
    if (NOT_SENT_CODES.has(code)) throw new Vm7Error(`O VM7 está fora do ar (${code}).`, 'retry');
    throw new Vm7Error(unconfirmed, 'check');
  }
  let body = null;
  try { body = JSON.parse(text); } catch { /* resposta em texto puro */ }
  const reason = body?.erro || body?.error || body?.message || body?.mensagem || body?.msg;
  const detail = String(typeof reason === 'string' ? reason : text).slice(0, 400);
  if (response.status >= 400 && response.status < 500) throw new Vm7Error(`O VM7 recusou o pedido: ${detail || `HTTP ${response.status}`}`);
  if (!response.ok) throw new Vm7Error(`O VM7 respondeu com erro: ${detail || `HTTP ${response.status}`}`, 'check');
  if (body && typeof body === 'object' && (body.erro || body.error || body.success === false || body.sucesso === false)) {
    throw new Vm7Error(`O VM7 respondeu com erro: ${detail}`, 'check');
  }
  return { body, text };
};

const warningsIn = (body) => (Array.isArray(body?.dados?.avisos) ? body.dados.avisos.map(String).filter(Boolean) : []);

const postOrder = async (payload) => {
  const { body, text } = await callApi('pedidoSaida/gravaPedidoSaida', payload, 'O VM7 não confirmou se gravou o pedido.');
  // pedido_saida_id: código exigido para cancelar o pedido lá
  const id = body?.dados?.pedido_saida_id;
  return { id: id ? String(id) : null, number: orderNumberIn(body), warnings: warningsIn(body), response: text.slice(0, 2000) };
};

const postCancel = async (vm7OrderId) => {
  const { body } = await callApi(
    'pedidoSaida/cancelaPedidoSaida',
    { p_pedido_saida_id: vm7OrderId, usuario: ORDERS_USER },
    'O VM7 não confirmou o cancelamento.',
  );
  return { warnings: warningsIn(body) };
};

/* Fatura o pedido e gera a NFe. Só vale como gerada quando a resposta traz o número da nota */
const postNfe = async (vm7OrderId) => {
  const { body, text } = await callApi(
    'nfe/geraNFe',
    { p_pedido_saida_id: vm7OrderId, p_usuario: ORDERS_USER },
    'O VM7 não confirmou se gerou a NFe.',
    NFE_TIMEOUT_MS,
  );
  const data = body?.dados;
  if (!data?.p_numero_nota) throw new Vm7Error('O VM7 respondeu sem o número da NFe.', 'check');
  return {
    number: String(data.p_numero_nota),
    series: data.p_serie_nota ? String(data.p_serie_nota) : null,
    movementId: data.p_movimento_estoque_id ? String(data.p_movimento_estoque_id) : null,
    warnings: warningsIn(body),
    response: text.slice(0, 2000),
  };
};

/* O cancelamento pela API inativa o pedido; o feito à mão muda a situação dele */
const canceledInVm7 = (row) => row.PEDIDO_STATUS === 'Cancelado' || /^inativ/i.test(String(row.STATUS || '').trim());
// Venda já faturada ou entregue não é cancelada sozinha: envolve nota fiscal e fica para a equipe
const BILLED = /fatur|entreg|conclu|finaliz/i;

/* O que está diferente entre o pedido da loja e o gravado no VM7 ([] = igual) */
export const vm7Differences = (order, row) => {
  const brl = (value) => Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  if (order.status === 'canceled') {
    if (canceledInVm7(row)) return [];
    if (order.vm7_order_id && !order.vm7_cancel_at) return ['Pedido cancelado na loja: cancelamento no VM7 em andamento'];
    return [`Pedido cancelado na loja: cancele também no VM7${order.vm7_cancel_error ? ` (${order.vm7_cancel_error})` : ''}`];
  }
  const issues = [];
  if (canceledInVm7(row)) issues.push('O pedido está cancelado no VM7');
  else if (String(row.STATUS || '').trim() !== 'Ativo') issues.push(`O pedido ficou sem confirmação no VM7 (${String(row.STATUS || 'sem situação').trim()})`);
  if (cents(row.TOTAL) !== cents(order.total)) issues.push(`Total ${brl(row.TOTAL)} no VM7 e ${brl(order.total)} na loja`);
  if (cents(row.FRETE) !== cents(order.shipping_cost)) issues.push(`Frete ${brl(row.FRETE)} no VM7 e ${brl(order.shipping_cost)} na loja`);
  if (Number(row.PECAS || 0) !== Number(order.units)) issues.push(`${Number(row.PECAS || 0)} peça(s) no VM7 e ${order.units} na loja`);
  if (!PAYMENT_ADMIN.test(row.ADMINISTRADORA || '')) issues.push(`Administradora financeira no VM7: ${row.ADMINISTRADORA || 'nenhuma'} (deveria ser Asaas)`);
  return issues;
};

export const createVm7Orders = ({ pool, loadSettings }) => {
  /* Registro mostrado na página Integração VM7 */
  const log = (level, event, message, { orderId = null, actor = null, details = null } = {}) => pool.query(
    'INSERT INTO vm7_events (order_id, level, event, message, actor, details) VALUES ($1, $2, $3, $4, $5, $6::jsonb)',
    [orderId, level, event, String(message).slice(0, 1000), actor, details && JSON.stringify(details)],
  ).catch((error) => console.error('[vm7] Falha ao registrar o evento:', error.message));

  const prepare = async (orderId) => {
    const { rows } = await pool.query(
      `SELECT o.id, o.total, o.shipping_cost, o.installments, o.payment_method, o.delivery_method, o.address,
              o.customer_id, c.name, c.cpf,
              (SELECT json_agg(json_build_object(
                 'productId', i.product_id, 'sku', i.product_snapshot->>'sku', 'name', i.product_snapshot->>'name',
                 'quantity', i.quantity, 'unitPrice', i.unit_price) ORDER BY i.id)
                 FROM order_items i WHERE i.order_id = o.id) AS items
         FROM orders o JOIN customers c ON c.id = o.customer_id
        WHERE o.id = $1`,
      [orderId],
    );
    const order = rows[0];
    if (!order?.items?.length) throw new Vm7Error('O pedido não tem itens.');
    if (digits(order.cpf).length !== 11) throw new Vm7Error('O cliente está sem CPF válido.');

    const address = order.address || {};
    const pickup = order.delivery_method === 'boutique';
    let storeCode = pickup ? address.pickupStore?.code : env('VM7_DELIVERY_STORE');
    let recipient = address;
    if (!pickup && !storeCode) {
      const origin = digits((await loadSettings(pool)).delivery.originCep);
      const { rows: stores } = await pool.query(
        `SELECT name FROM stores
          WHERE active = true AND regexp_replace(COALESCE(postal_code, ''), '\\D', '', 'g') = $1
          ORDER BY number LIMIT 1`,
        [origin],
      );
      storeCode = storeCodeOf(stores[0]?.name);
    }
    if (!storeCode) throw new Vm7Error('Não foi possível saber a loja do pedido no VM7.');

    // Retirada não pede endereço: usa o último salvo pelo cliente e, sem ele, o da loja
    if (pickup) {
      const { rows: saved } = await pool.query(
        `SELECT address FROM customer_addresses
          WHERE customer_id = $1 AND length(regexp_replace(COALESCE(address->>'cep', ''), '\\D', '', 'g')) = 8
          ORDER BY last_used_at DESC LIMIT 1`,
        [order.customer_id],
      );
      recipient = saved[0]?.address;
      if (!recipient?.street) {
        const { rows: stores } = await pool.query(
          'SELECT address AS street, address_number AS number, postal_code AS cep FROM stores WHERE id::text = $1',
          [String(address.pickupStore?.id || '')],
        );
        recipient = stores[0];
      }
    }
    if (!String(recipient?.street || '').trim() || digits(recipient.cep).length !== 8) {
      throw new Vm7Error('O pedido está sem endereço ou CEP válido.');
    }

    const items = order.items.map((item) => ({
      ...item,
      sku: [item.productId, item.sku].map((code) => String(code ?? '').trim()).find((code) => /^\d+$/.test(code)) || '',
    }));
    const unlisted = items.find((item) => !item.sku);
    if (unlisted) throw new Vm7Error(`${unlisted.name || unlisted.productId} não tem código do VM7. Lance este pedido direto no VM7.`);
    const codes = await productCodes(storeCode, [...new Set(items.map((item) => item.sku))]);
    const missing = items.find((item) => !codes.get(item.sku)?.packageId);
    if (missing) throw new Vm7Error(`${missing.name || missing.sku} (código ${missing.sku}) não foi encontrado ativo no VM7.`);

    return { storeCode, payload: buildVm7Order({ order, items, codes, storeCode, recipient, user: ORDERS_USER }) };
  };

  /* Reserva o pedido antes de enviar: blue e green, ou dois cliques, nunca mandam o mesmo pedido duas vezes */
  const claim = async (orderId, statuses) => {
    const { rowCount } = await pool.query(
      `UPDATE orders SET vm7_status = 'sending', vm7_claimed_at = NOW(), vm7_attempts = vm7_attempts + 1, vm7_error = NULL,
              vm7_verified = NULL, vm7_verified_at = NULL, vm7_issues = NULL
        WHERE id = $1 AND payment_status = 'paid' AND status <> 'canceled' AND COALESCE(vm7_status, 'new') = ANY($2::text[])`,
      [orderId, statuses],
    );
    return rowCount > 0;
  };

  /* Confere no banco do VM7 se o pedido existe e está igual ao da loja. Envio sem resposta que aparece lá vira "enviado".
     Devolve true só quando conseguiu consultar o VM7 agora */
  const verify = async (orderId) => {
    const { rows } = await pool.query(
      `SELECT o.id, o.status, o.total, o.shipping_cost, o.vm7_status, o.vm7_order_number, o.vm7_store, o.vm7_verified, o.vm7_issues, c.cpf,
              o.vm7_order_id, o.vm7_cancel_at, o.vm7_cancel_error,
              CEIL(EXTRACT(EPOCH FROM (NOW() - o.vm7_claimed_at)) / 60)::int + 5 AS minutes,
              (SELECT SUM(i.quantity)::int FROM order_items i WHERE i.order_id = o.id) AS units
         FROM orders o JOIN customers c ON c.id = o.customer_id
        WHERE o.id = $1 AND o.vm7_status IN ('sent', 'check') AND o.vm7_store IS NOT NULL`,
      [orderId],
    );
    const order = rows[0];
    if (!order) return false;
    let found;
    try {
      found = await readVm7('/v1/vm7/orders', { store: order.vm7_store, cpf: digits(order.cpf), minutes: order.minutes });
    } catch (error) {
      console.error(`[vm7] Conferência do pedido ${orderId}:`, error.message);
      await pool.query('UPDATE orders SET vm7_verified_at = NOW() WHERE id = $1', [orderId]);
      return false;
    }
    const { rows: taken } = await pool.query(
      'SELECT vm7_order_number AS number FROM orders WHERE id <> $1 AND vm7_store = $2 AND vm7_order_number IS NOT NULL',
      [orderId, order.vm7_store],
    );
    const others = new Set(taken.map((row) => row.number));
    const free = found.filter((row) => !others.has(String(row.NUMERO)));
    const sameTotal = free.filter((row) => cents(row.TOTAL) === cents(order.total) && !canceledInVm7(row));
    const match = order.vm7_order_number
      ? free.find((row) => String(row.NUMERO) === order.vm7_order_number)
      : sameTotal[0];
    // Sem número e sem valor igual, pode ser outra compra do cliente: mostra a diferença, mas não vincula
    const closest = match || (order.vm7_status === 'sent' ? free[0] : null);
    const issues = closest ? vm7Differences(order, closest) : ['O pedido não foi encontrado no VM7'];
    const copies = sameTotal.filter((row) => row !== match).map((row) => row.NUMERO);
    if (match && copies.length && order.status !== 'canceled') issues.push(`Possível pedido repetido no VM7: nº ${copies.join(', ')}`);
    const verified = issues.length === 0;
    const text = verified ? null : issues.join('. ').slice(0, 1000);
    await pool.query(
      `UPDATE orders SET vm7_verified = $2, vm7_verified_at = NOW(), vm7_issues = $3,
              vm7_order_number = COALESCE($4, vm7_order_number), vm7_order_status = COALESCE($5, vm7_order_status),
              vm7_status = CASE WHEN $6 THEN 'sent' ELSE vm7_status END,
              vm7_sent_at = CASE WHEN $6 THEN COALESCE(vm7_sent_at, vm7_claimed_at) ELSE vm7_sent_at END,
              vm7_error = CASE WHEN $6 THEN NULL ELSE vm7_error END
        WHERE id = $1`,
      [orderId, verified, text, match ? String(match.NUMERO) : null, match ? (canceledInVm7(match) ? 'Cancelado' : match.PEDIDO_STATUS) : null, Boolean(match)],
    );
    // Só registra quando o resultado muda, para não repetir a mesma linha a cada conferência
    if (order.vm7_verified !== verified || (order.vm7_issues || null) !== text) {
      await log(verified ? 'info' : 'warn', verified ? 'verified' : 'mismatch',
        verified ? `Conferido no VM7: pedido nº ${match.NUMERO} igual ao da loja` : text, { orderId, details: match ? { vm7: match } : null });
    }
    return true;
  };

  /* Pedido cancelado na loja é cancelado também no VM7; sem sucesso, tenta de novo a cada conferência */
  const cancel = async (orderId) => {
    // Situação atual lá: pode já ter sido cancelado à mão ou faturado
    await verify(orderId);
    // Reserva entre blue e green
    const { rows } = await pool.query(
      `UPDATE orders SET vm7_cancel_at = NOW()
        WHERE id = $1 AND status = 'canceled' AND vm7_order_status IS DISTINCT FROM 'Cancelado'
          AND (vm7_cancel_at IS NULL OR vm7_cancel_at < NOW() - INTERVAL '10 minutes')
        RETURNING vm7_order_id, vm7_order_number, vm7_order_status, vm7_nfe_status, vm7_nfe_number`,
      [orderId],
    );
    const order = rows[0];
    if (!order) return;
    let failure = null;
    // Nota gerada, ou sem saber se foi: cancelar só o pedido deixaria a nota de pé
    if (['sending', 'done', 'check'].includes(order.vm7_nfe_status)) {
      failure = order.vm7_nfe_number ? `a NFe nº ${order.vm7_nfe_number} já foi gerada: cancele a nota lá primeiro` : 'a NFe pode já ter sido gerada: confira a nota lá primeiro';
    } else if (!order.vm7_order_id) failure = 'sem o código do pedido para cancelar sozinho';
    else if (BILLED.test(order.vm7_order_status || '')) failure = `a situação lá é ${order.vm7_order_status}`;
    else {
      try {
        const { warnings } = await postCancel(order.vm7_order_id);
        await pool.query("UPDATE orders SET vm7_order_status = 'Cancelado' WHERE id = $1", [orderId]);
        await log(warnings.length ? 'warn' : 'info', 'canceled',
          [`Pedido${order.vm7_order_number ? ` nº ${order.vm7_order_number}` : ''} cancelado no VM7`, ...warnings].join('. '), { orderId });
      } catch (error) {
        console.error(`[vm7] Cancelamento do pedido ${orderId}:`, error.message);
        failure = error instanceof Vm7Error ? error.message : 'falha inesperada ao cancelar';
      }
    }
    await pool.query('UPDATE orders SET vm7_cancel_error = $2 WHERE id = $1', [orderId, failure?.slice(0, 500) ?? null]);
    await verify(orderId);
  };

  /* Fatura o pedido e gera a NFe, sempre a pedido de alguém do painel e nunca de novo sozinho: nota repetida tem efeito fiscal.
     confirmed = a pessoa conferiu no VM7 que a tentativa sem resposta não gerou nota. Devolve null ou o motivo de não ter gerado */
  const issueNfe = async (orderId, actor, confirmed = false) => {
    if (!await verify(orderId)) return 'Não foi possível conferir este pedido no VM7 agora. Nenhuma nota foi pedida.';
    const { rows: current } = await pool.query(
      'SELECT vm7_verified, vm7_issues, vm7_order_id, vm7_order_status, vm7_nfe_status FROM orders WHERE id = $1',
      [orderId],
    );
    const order = current[0];
    if (BILLED.test(order.vm7_order_status || '')) {
      if (order.vm7_nfe_status === 'check') {
        await pool.query("UPDATE orders SET vm7_nfe_status = 'done', vm7_nfe_error = NULL WHERE id = $1 AND vm7_nfe_status = 'check'", [orderId]);
        await log('warn', 'nfe', 'O pedido já consta como faturado no VM7. O número da nota está lá', { orderId, actor });
        return null;
      }
      return `O pedido já está como ${order.vm7_order_status} no VM7.`;
    }
    if (!order.vm7_verified) return `O pedido está diferente no VM7: ${order.vm7_issues || 'confira lá'}.`;
    if (!order.vm7_order_id) return 'Este pedido está sem o código do VM7. Fature direto no VM7.';

    // Reserva: dois cliques, ou blue e green, nunca pedem a mesma nota duas vezes
    const { rows: claimed } = await pool.query(
      `UPDATE orders SET vm7_nfe_status = 'sending', vm7_nfe_at = NOW(), vm7_nfe_by = $2, vm7_nfe_error = NULL
        WHERE id = $1 AND vm7_status = 'sent' AND payment_status = 'paid' AND status <> 'canceled'
          AND (vm7_nfe_status IS NULL OR vm7_nfe_status = 'error' OR (vm7_nfe_status = 'check' AND $3::boolean))
        RETURNING vm7_order_id`,
      [orderId, actor, confirmed],
    );
    if (!claimed[0]) return 'Só dá para gerar a NFe de pedido pago, não cancelado e ainda sem nota.';

    try {
      const nfe = await postNfe(claimed[0].vm7_order_id);
      await pool.query(
        `UPDATE orders SET vm7_nfe_status = 'done', vm7_nfe_number = $2, vm7_nfe_series = $3, vm7_nfe_movement_id = $4, vm7_nfe_error = NULL
          WHERE id = $1`,
        [orderId, nfe.number, nfe.series, nfe.movementId],
      );
      const saved = `NFe nº ${nfe.number}${nfe.series ? `, série ${nfe.series},` : ''} gerada no VM7`;
      await log(nfe.warnings.length ? 'warn' : 'info', 'nfe', [saved, ...nfe.warnings].join('. '), { orderId, actor, details: { resposta: nfe.response } });
    } catch (error) {
      // Só é certo que não há nota quando a API recusou ou nem chegou a receber; o resto precisa ser conferido lá
      const outcome = error instanceof Vm7Error && error.outcome !== 'check' ? 'error' : 'check';
      const message = (error instanceof Vm7Error ? error.message : 'Falha inesperada ao gerar a NFe.').replace('recusou o pedido', 'recusou a NFe').slice(0, 500);
      console.error(`[vm7] NFe do pedido ${orderId} (${outcome}):`, error.message);
      await pool.query('UPDATE orders SET vm7_nfe_status = $2, vm7_nfe_error = $3 WHERE id = $1', [orderId, outcome, message]);
      await log('error', 'nfe', message, { orderId, actor });
      return outcome === 'check' ? `${message} Confira no VM7 se a nota existe antes de tentar de novo.` : message;
    }
    await verify(orderId).catch((error) => console.error(`[vm7] Conferência do pedido ${orderId}:`, error.message));
    return null;
  };

  const send = async (orderId, actor = null) => {
    let posting = false;
    let sent = null;
    let response = null;
    try {
      const { storeCode, payload } = await prepare(orderId);
      // Loja gravada antes do envio: sem resposta, é nela que o pedido é procurado
      await pool.query('UPDATE orders SET vm7_store = $2 WHERE id = $1', [orderId, storeCode]);
      // Sem documento nem endereço do cliente no registro
      sent = { pedido: { ...payload.pedido, cnpjCpf: undefined }, itens: payload.itensPedido };
      const cep = await ensureCep(digits(payload.parceiro.cep).padStart(8, '0'));
      if (cep?.status === 'created') {
        await log('info', 'cep', `CEP ${cep.cep} (${cep.city}/${cep.state}) cadastrado no VM7${cep.cityCreated ? ', com a cidade' : ''}`, { orderId, actor });
      }
      posting = true;
      const result = await postOrder(payload);
      response = result.response;
      await pool.query(
        `UPDATE orders SET vm7_status = 'sent', vm7_sent_at = NOW(), vm7_order_number = $2, vm7_response = $3, vm7_order_id = $4, vm7_error = NULL
          WHERE id = $1`,
        [orderId, result.number, result.response, result.id],
      );
      const saved = `Pedido gravado no VM7${result.number ? ` com o nº ${result.number}` : ''}, loja ${storeCode}`;
      await log(result.warnings.length ? 'warn' : 'info', 'sent', [saved, ...result.warnings].join('. '), { orderId, actor, details: { enviado: sent, resposta: response } });
    } catch (error) {
      const outcome = error instanceof Vm7Error ? error.outcome : posting ? 'check' : 'retry';
      const message = error instanceof Vm7Error ? error.message : 'Falha inesperada ao enviar o pedido ao VM7.';
      console.error(`[vm7] Pedido ${orderId} (${outcome}):`, error.message);
      await pool.query(
        `UPDATE orders SET vm7_status = $2, vm7_error = $3,
                vm7_next_attempt_at = NOW() + LEAST($4, 60 * POWER(2, LEAST(vm7_attempts, 6))) * INTERVAL '1 second'
          WHERE id = $1`,
        [orderId, outcome, message.slice(0, 500), RETRY_MAX_SECONDS],
      );
      await log(outcome === 'retry' ? 'warn' : 'error', outcome, message, { orderId, actor, details: sent && { enviado: sent, resposta: response } });
    }
    await verify(orderId).catch((error) => console.error(`[vm7] Conferência do pedido ${orderId}:`, error.message));
  };

  /* Conexão: a API que grava os pedidos e a consulta ao banco do VM7 */
  const probe = async (run) => {
    const started = Date.now();
    try {
      await run();
      return { ok: true, ms: Date.now() - started, error: null };
    } catch (error) {
      const reason = error?.cause?.code || (error?.name === 'TimeoutError' ? 'sem resposta em 6 segundos' : error.message);
      return { ok: false, ms: Date.now() - started, error: String(reason).slice(0, 200) };
    }
  };
  const checkConnection = async () => {
    const [api, database] = await Promise.all([
      // Só abre o endereço do servidor: qualquer resposta HTTP prova que ele está no ar, sem gravar nada
      ordersUrl ? probe(async () => { await (await fetch(ordersUrl, { redirect: 'manual', signal: AbortSignal.timeout(6000) })).body?.cancel(); }) : null,
      catalogKey ? probe(() => readVm7('/v1/products/order-codes', { store: '13', skus: '1' }, 6000)) : null,
    ]);
    return { api, database, checkedAt: new Date().toISOString() };
  };
  const logConnection = async () => {
    const { api } = await checkConnection();
    const { rows } = await pool.query("SELECT event FROM vm7_events WHERE event IN ('online', 'offline') ORDER BY id DESC LIMIT 1");
    const event = api.ok ? 'online' : 'offline';
    if (rows[0]?.event === event) return;
    await log(api.ok ? 'info' : 'error', event, api.ok ? 'API do VM7 conectada' : `API do VM7 fora do ar (${api.error})`);
  };

  let running = false;
  const sendPending = async () => {
    if (running) return;
    running = true;
    try {
      // Servidor reiniciado no meio do envio: não dá para saber se o VM7 gravou
      await pool.query(
        `UPDATE orders SET vm7_status = 'check', vm7_error = 'O envio foi interrompido antes da confirmação do VM7.'
          WHERE vm7_status = 'sending' AND vm7_claimed_at < NOW() - INTERVAL '5 minutes'`,
      );
      await pool.query(
        `UPDATE orders SET vm7_nfe_status = 'check', vm7_nfe_error = 'A geração da NFe foi interrompida antes da confirmação do VM7.'
          WHERE vm7_nfe_status = 'sending' AND vm7_nfe_at < NOW() - INTERVAL '5 minutes'`,
      );
      // Só pedidos pagos depois que a integração foi ligada: os anteriores podem já ter sido lançados à mão
      const { rows } = await pool.query(
        `SELECT o.id FROM orders o, vm7_sync s
          WHERE s.id = 1 AND o.payment_status = 'paid' AND o.status <> 'canceled' AND o.paid_at >= s.started_at
            AND (o.vm7_status IS NULL OR (o.vm7_status = 'retry' AND o.vm7_next_attempt_at <= NOW()))
          ORDER BY o.paid_at LIMIT 20`,
      );
      for (const order of rows) {
        if (await claim(order.id, ['new', 'retry'])) await send(order.id);
      }
      // Confere de novo, a cada 15 min, o que ainda não bateu; o cancelado na loja é cancelado no VM7 já na primeira passada
      const { rows: unverified } = await pool.query(
        `SELECT id, status FROM orders
          WHERE vm7_status IN ('sent', 'check') AND vm7_claimed_at > NOW() - INTERVAL '30 days'
            AND (vm7_verified IS NOT TRUE OR (status = 'canceled' AND vm7_order_status IS DISTINCT FROM 'Cancelado'))
            AND (vm7_verified_at IS NULL OR vm7_verified_at < NOW() - INTERVAL '15 minutes' OR (status = 'canceled' AND vm7_cancel_at IS NULL))
          ORDER BY vm7_verified_at NULLS FIRST LIMIT 20`,
      );
      for (const order of unverified) await (order.status === 'canceled' ? cancel(order.id) : verify(order.id));
      await logConnection();
    } catch (error) {
      console.error('[vm7] Falha ao enviar pedidos:', error.message);
    } finally {
      running = false;
    }
  };

  return {
    issueNfe,
    /* Envio pelo painel; false = pedido já enviado, em envio, não pago ou cancelado */
    resend: async (orderId, actor) => {
      // Envio sem resposta: procura antes no VM7, para não criar uma segunda venda
      const { rows } = await pool.query("SELECT id FROM orders WHERE id = $1 AND vm7_status = 'check'", [orderId]);
      if (rows[0]) {
        await verify(orderId);
        const { rows: found } = await pool.query("SELECT id FROM orders WHERE id = $1 AND vm7_status = 'sent'", [orderId]);
        if (found[0]) return true;
      }
      if (!await claim(orderId, ['new', 'retry', 'error', 'check'])) return false;
      await send(orderId, actor);
      return true;
    },
    overview: async () => {
      const [connection, totals, problems, sync] = await Promise.all([
        checkConnection(),
        pool.query(
          `SELECT COUNT(*) FILTER (WHERE vm7_status = 'sent')::int AS sent,
                  COUNT(*) FILTER (WHERE vm7_status = 'sent' AND vm7_sent_at >= date_trunc('day', NOW() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo')::int AS sent_today,
                  COUNT(*) FILTER (WHERE vm7_status = 'sent' AND vm7_verified)::int AS verified,
                  COUNT(*) FILTER (WHERE vm7_status = 'sent' AND vm7_verified = FALSE)::int AS mismatched,
                  COUNT(*) FILTER (WHERE vm7_status IN ('error', 'check') AND status <> 'canceled')::int AS failed,
                  COUNT(*) FILTER (WHERE payment_status = 'paid' AND status <> 'canceled' AND (vm7_status IN ('retry', 'sending')
                    OR (vm7_status IS NULL AND paid_at >= (SELECT started_at FROM vm7_sync WHERE id = 1))))::int AS queued,
                  COALESCE(SUM(total) FILTER (WHERE vm7_status = 'sent'), 0)::float AS sent_value
             FROM orders`,
        ),
        pool.query(
          `SELECT o.id, c.name, o.total::float AS total, o.vm7_status AS status, o.vm7_order_number AS number, o.vm7_store AS store,
                  o.vm7_attempts AS attempts, COALESCE(o.vm7_error, o.vm7_issues) AS reason, o.vm7_claimed_at AS at
             FROM orders o JOIN customers c ON c.id = o.customer_id
            WHERE (o.vm7_status IN ('error', 'check', 'retry') AND o.status <> 'canceled')
               OR (o.vm7_status = 'sent' AND o.vm7_verified = FALSE)
            ORDER BY o.vm7_claimed_at DESC LIMIT 50`,
        ),
        pool.query('SELECT started_at FROM vm7_sync WHERE id = 1'),
      ]);
      return {
        enabled: vm7OrdersEnabled,
        server: ordersUrl || null,
        paymentForm: PAYMENT_FORM,
        pixPaymentForm: PIX_PAYMENT_FORM,
        cardCashPaymentForm: CARD_CASH_PAYMENT_FORM,
        user: ORDERS_USER,
        startedAt: sync.rows[0]?.started_at ?? null,
        connection,
        totals: totals.rows[0],
        problems: problems.rows,
      };
    },
    events: async ({ level, before }) => {
      const { rows } = await pool.query(
        `SELECT e.id::int, e.order_id, e.level, e.event, e.message, e.actor, e.details, e.created_at, c.name
           FROM vm7_events e LEFT JOIN orders o ON o.id = e.order_id LEFT JOIN customers c ON c.id = o.customer_id
          WHERE ($1::text IS NULL OR e.level = $1) AND ($2::bigint IS NULL OR e.id < $2)
          ORDER BY e.id DESC LIMIT 51`,
        [level, before],
      );
      return { events: rows.slice(0, 50), more: rows.length > 50 };
    },
    start: async () => {
      if (!vm7OrdersEnabled) {
        console.info('[vm7] Envio de pedidos desligado; configure VM7_ORDERS_URL.');
        return;
      }
      await pool.query('INSERT INTO vm7_sync (id) VALUES (1) ON CONFLICT (id) DO NOTHING');
      setTimeout(() => void sendPending(), 30 * 1000);
      setInterval(() => void sendPending(), 60 * 1000);
    },
  };
};
