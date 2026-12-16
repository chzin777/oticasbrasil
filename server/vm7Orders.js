import { storeCodeOf } from './engagement.js';

/* Pedido pago na loja vira pedido de venda no VM7 (API gravaPedidoSaida).
   A API não tem chave contra repetição: só volta a tentar sozinho quando é certo que o pedido não chegou lá. */

const env = (name) => process.env[name]?.trim() || '';
const ordersUrl = env('VM7_ORDERS_URL').replace(/\/+$/, '');
const catalogUrl = env('INTEGRATION_API_URL') || 'http://oticas-integration-api:4000';
const catalogKey = env('INTEGRATION_API_KEY');

export const vm7OrdersEnabled = Boolean(ordersUrl && catalogKey);

/* Nome da forma de pagamento no VM7 */
const PAYMENT_FORMS = {
  pix: env('VM7_PAYMENT_PIX') || 'PIX',
  card: env('VM7_PAYMENT_CARD'),
  boleto: env('VM7_PAYMENT_BOLETO'),
};
const PAYMENT_LABELS = { pix: 'Pix', card: 'cartão', boleto: 'boleto' };

const SEND_TIMEOUT_MS = 60_000;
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

/* order: linha do pedido; codes: Map código do produto -> { productId, packageId, price } do VM7 */
export const buildVm7Order = ({ order, items, codes, storeCode, recipient, paymentForm, user }) => {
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
      formaPagto: paymentForm,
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

const productCodes = async (storeCode, skus) => {
  let rows;
  try {
    const url = new URL('/v1/products/order-codes', catalogUrl);
    url.searchParams.set('store', storeCode);
    url.searchParams.set('skus', skus.join(','));
    const response = await fetch(url, { headers: { 'x-api-key': catalogKey }, signal: AbortSignal.timeout(45_000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    rows = (await response.json()).data;
    if (!Array.isArray(rows)) throw new Error('resposta sem dados');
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

const postOrder = async (payload) => {
  let response;
  let text;
  try {
    response = await fetch(`${ordersUrl}/api/pedidoSaida/gravaPedidoSaida`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      redirect: 'manual',
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
    text = await response.text();
  } catch (error) {
    const code = error?.cause?.code;
    if (NOT_SENT_CODES.has(code)) throw new Vm7Error(`O VM7 está fora do ar (${code}).`, 'retry');
    throw new Vm7Error('O VM7 não confirmou se gravou o pedido.', 'check');
  }
  let body = null;
  try { body = JSON.parse(text); } catch { /* resposta em texto puro */ }
  const reason = body?.message || body?.mensagem || body?.erro || body?.error;
  const detail = String(typeof reason === 'string' ? reason : text).slice(0, 400);
  if (response.status >= 400 && response.status < 500) throw new Vm7Error(`O VM7 recusou o pedido: ${detail || `HTTP ${response.status}`}`);
  if (!response.ok) throw new Vm7Error(`O VM7 respondeu com erro: ${detail || `HTTP ${response.status}`}`, 'check');
  if (body && typeof body === 'object' && (body.erro || body.error || body.success === false || body.sucesso === false)) {
    throw new Vm7Error(`O VM7 respondeu com erro: ${detail}`, 'check');
  }
  return { number: orderNumberIn(body), response: text.slice(0, 2000) };
};

export const createVm7Orders = ({ pool, loadSettings }) => {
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

    const paymentForm = PAYMENT_FORMS[order.payment_method];
    if (!paymentForm) {
      throw new Vm7Error(`A forma de pagamento do VM7 para ${PAYMENT_LABELS[order.payment_method] || order.payment_method} não está configurada.`);
    }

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

    return { storeCode, payload: buildVm7Order({ order, items, codes, storeCode, recipient, paymentForm, user: env('VM7_ORDERS_USER') || 'horus' }) };
  };

  /* Reserva o pedido antes de enviar: blue e green, ou dois cliques, nunca mandam o mesmo pedido duas vezes */
  const claim = async (orderId, statuses) => {
    const { rowCount } = await pool.query(
      `UPDATE orders SET vm7_status = 'sending', vm7_claimed_at = NOW(), vm7_attempts = vm7_attempts + 1, vm7_error = NULL
        WHERE id = $1 AND payment_status = 'paid' AND status <> 'canceled' AND COALESCE(vm7_status, 'new') = ANY($2::text[])`,
      [orderId, statuses],
    );
    return rowCount > 0;
  };

  const send = async (orderId) => {
    let posting = false;
    try {
      const { storeCode, payload } = await prepare(orderId);
      posting = true;
      const result = await postOrder(payload);
      await pool.query(
        `UPDATE orders SET vm7_status = 'sent', vm7_sent_at = NOW(), vm7_order_number = $2, vm7_store = $3, vm7_response = $4, vm7_error = NULL
          WHERE id = $1`,
        [orderId, result.number, storeCode, result.response],
      );
      console.info(`[vm7] Pedido ${orderId} gravado no VM7${result.number ? ` (nº ${result.number})` : ''}.`);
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
    }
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
    } catch (error) {
      console.error('[vm7] Falha ao enviar pedidos:', error.message);
    } finally {
      running = false;
    }
  };

  return {
    /* Envio pelo painel; false = pedido já enviado, em envio, não pago ou cancelado */
    resend: async (orderId) => {
      if (!await claim(orderId, ['new', 'retry', 'error', 'check'])) return false;
      await send(orderId);
      return true;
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
