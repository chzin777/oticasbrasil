import { timingSafeEqual } from 'node:crypto';

/* Integração com o Asaas: cobrança hospedada (Pix, boleto e cartão são pagos na página segura do Asaas,
   então nenhum dado de cartão passa pela loja) e webhook que atualiza o pagamento do pedido. */

const apiUrl = (process.env.ASAAS_API_URL || 'https://api.asaas.com/v3').replace(/\/+$/, '');
const apiKey = process.env.ASAAS_API_KEY || '';
const webhookToken = process.env.ASAAS_WEBHOOK_TOKEN || '';

export const asaasConfigured = Boolean(apiKey);
export const asaasWebhookConfigured = Boolean(webhookToken);

export class AsaasError extends Error {}

const billingTypes = { pix: 'PIX', card: 'CREDIT_CARD', boleto: 'BOLETO' };
const PAID_STATUSES = ['CONFIRMED', 'RECEIVED', 'RECEIVED_IN_CASH'];

const request = async (method, resource, body) => {
  let response;
  try {
    response = await fetch(`${apiUrl}${resource}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'oticas-brasil-loja',
        access_token: apiKey,
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(20000),
    });
  } catch (error) {
    console.error(`[asaas] ${method} ${resource} sem resposta:`, error.message);
    throw new AsaasError('O serviço de pagamento não respondeu. Tente novamente em instantes.');
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const description = Array.isArray(data?.errors) ? data.errors.map((item) => item.description).filter(Boolean).join(' ') : '';
    console.error(`[asaas] ${method} ${resource} HTTP ${response.status}:`, description || JSON.stringify(data).slice(0, 300));
    throw new AsaasError(description || 'O serviço de pagamento recusou a cobrança. Tente novamente.');
  }
  return data;
};

/* Data de hoje + N dias no fuso de São Paulo, no formato AAAA-MM-DD */
const dueDateIn = (days) => {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  const date = new Date(`${today}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

const normalizeExpirationDate = (value) => {
  if (typeof value !== 'string' || !value.trim()) return null;
  const raw = value.trim().replace(' ', 'T');
  const withTime = raw.includes('T') ? raw : `${raw}T23:59:59`;
  const zoned = /(?:Z|[+-]\d{2}:\d{2})$/i.test(withTime) ? withTime : `${withTime}-03:00`;
  const timestamp = Date.parse(zoned);
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null;
};

/* Cliente do Asaas: reaproveita o id salvo, depois procura pelo CPF e só então cadastra */
/* A loja avisa o cliente pelo próprio e-mail (Resend) e WhatsApp (Meta): o Asaas não manda nenhuma notificação */
export const disableAsaasNotifications = (asaasCustomerId) =>
  request('POST', `/customers/${encodeURIComponent(asaasCustomerId)}`, { notificationDisabled: true });

export const ensureAsaasCustomer = async (queryable, customer) => {
  if (customer.asaas_customer_id) {
    // Confirma a opção a cada compra, inclusive para clientes antigos ou depois de alteração no painel Asaas.
    // Se falhar, a compra segue e a próxima tenta de novo.
    const silenced = await disableAsaasNotifications(customer.asaas_customer_id).then(() => true, (error) => {
      console.warn('[asaas] Não foi possível desligar os avisos do cliente:', error.message);
      return false;
    });
    if (silenced && !customer.asaas_notifications_off) {
      await queryable.query('UPDATE customers SET asaas_notifications_off = TRUE WHERE id = $1', [customer.id]);
    }
    return customer.asaas_customer_id;
  }
  const cpf = String(customer.cpf || '').replace(/\D/g, '');
  // Cadastro próprio da loja (pela referência), sem os avisos do Asaas: a loja avisa por e-mail e WhatsApp com o próprio texto.
  // Não reaproveita o cadastro do mesmo CPF feito por outros sistemas, para não mudar os avisos deles.
  const found = await request('GET', `/customers?externalReference=${encodeURIComponent(customer.id)}&limit=1`);
  let asaasId = found?.data?.find((item) => !item.deleted)?.id;
  if (!asaasId) {
    const address = customer.address || {};
    const created = await request('POST', '/customers', {
      name: customer.name,
      cpfCnpj: cpf,
      email: customer.email || undefined,
      mobilePhone: String(customer.phone || '').replace(/\D/g, '') || undefined,
      postalCode: String(address.cep || '').replace(/\D/g, '') || undefined,
      address: address.street || undefined,
      addressNumber: address.number || undefined,
      complement: address.complement || undefined,
      province: address.neighborhood || undefined,
      externalReference: customer.id,
      notificationDisabled: true,
    });
    asaasId = created.id;
  } else {
    await disableAsaasNotifications(asaasId);
  }
  await queryable.query('UPDATE customers SET asaas_customer_id = $1, asaas_notifications_off = TRUE WHERE id = $2', [asaasId, customer.id]);
  return asaasId;
};

/* Dados do cartão vindos do checkout da loja: validados aqui e enviados só ao Asaas (nunca gravados nem logados) */
export const parseCardInput = (input) => {
  const card = input && typeof input === 'object' ? input : {};
  const number = String(card.number || '').replace(/\D/g, '');
  const holderName = String(card.holderName || '').trim().replace(/\s+/g, ' ').slice(0, 80);
  const expiryMonth = String(card.expiryMonth || '').replace(/\D/g, '').padStart(2, '0');
  let expiryYear = String(card.expiryYear || '').replace(/\D/g, '');
  if (expiryYear.length === 2) expiryYear = `20${expiryYear}`;
  const ccv = String(card.ccv || '').replace(/\D/g, '');
  const postalCode = String(card.postalCode || '').replace(/\D/g, '');
  const addressNumber = String(card.addressNumber || '').trim().slice(0, 20);
  if (number.length < 13 || number.length > 19) return { error: 'Confira o número do cartão.' };
  if (holderName.length < 3) return { error: 'Informe o nome impresso no cartão.' };
  const month = Number(expiryMonth);
  if (!(month >= 1 && month <= 12) || expiryYear.length !== 4) return { error: 'Confira a validade do cartão.' };
  if (ccv.length < 3 || ccv.length > 4) return { error: 'Confira o código de segurança (CVV) do cartão.' };
  if (postalCode.length !== 8 || !addressNumber) return { error: 'Informe o CEP e o número do endereço da fatura do cartão.' };
  return { card: { number, holderName, expiryMonth, expiryYear, ccv }, postalCode, addressNumber };
};

/* Cria a cobrança do pedido; parcelado vira um parcelamento do Asaas (cartão ou carnê de boletos).
   Cartão é cobrado na hora (checkout transparente): recusado = erro, e o pedido não é gravado. */
export const createAsaasCharge = async ({ asaasCustomerId, orderId, paymentMethod, total, installments, boletoDueDays, card, holder, cardToken, remoteIp }) => {
  const body = {
    customer: asaasCustomerId,
    billingType: billingTypes[paymentMethod],
    dueDate: dueDateIn(paymentMethod === 'boleto' ? boletoDueDays : 1),
    description: `Pedido #${orderId.slice(0, 8).toUpperCase()} - Óticas Brasil`,
    externalReference: orderId,
  };
  if (installments > 1) {
    body.installmentCount = installments;
    body.totalValue = total;
  } else {
    body.value = total;
  }
  if (paymentMethod === 'card' && cardToken) {
    // Cartão salvo: só o token do Asaas (o número nunca passa de novo)
    body.creditCardToken = cardToken;
    body.remoteIp = remoteIp;
  } else if (paymentMethod === 'card') {
    body.creditCard = card;
    body.creditCardHolderInfo = holder;
    body.remoteIp = remoteIp;
  }
  const payment = await request('POST', '/payments', body);
  return {
    paymentId: payment.id,
    installmentId: payment.installment || null,
    // Boleto: link do PDF do boleto; demais: fatura do Asaas (consulta no painel)
    paymentUrl: (paymentMethod === 'boleto' ? payment.bankSlipUrl : payment.invoiceUrl) || payment.invoiceUrl || null,
    approved: PAID_STATUSES.includes(payment.status),
    // Token devolvido pelo Asaas quando a tokenização está ativa na conta (usado só se o cliente pediu para salvar)
    savedCard: payment.creditCard?.creditCardToken
      ? { token: payment.creditCard.creditCardToken, brand: payment.creditCard.creditCardBrand || '', last4: payment.creditCard.creditCardNumber || '' }
      : null,
  };
};

/* Dados da transação para o comprovante do cliente (final/bandeira do cartão, nº da transação, data de confirmação) */
export const getAsaasPaymentReceipt = async (paymentId) => {
  const payment = await request('GET', `/payments/${encodeURIComponent(paymentId)}`);
  return {
    paymentId: payment.id,
    transactionNumber: payment.invoiceNumber || null,
    status: payment.status || null,
    confirmedAt: payment.confirmedDate || payment.clientPaymentDate || payment.paymentDate || null,
    cardBrand: payment.creditCard?.creditCardBrand || null,
    cardLast4: payment.creditCard?.creditCardNumber || null,
    officialReceiptUrl: payment.transactionReceiptUrl || null,
  };
};

export const getAsaasPaymentStatus = async (paymentId) => {
  const payment = await request('GET', `/payments/${encodeURIComponent(paymentId)}`);
  return { status: payment.status || null, paid: PAID_STATUSES.includes(payment.status) };
};

/* Desfaz a cobrança quando o pedido não pôde ser gravado: cancela a pendente e estorna o cartão já aprovado */
export const cancelAsaasCharge = async ({ paymentId, installmentId, approved }) => {
  try {
    if (approved) {
      await request('POST', installmentId ? `/installments/${encodeURIComponent(installmentId)}/refund` : `/payments/${encodeURIComponent(paymentId)}/refund`, {});
    } else {
      await request('DELETE', installmentId ? `/installments/${encodeURIComponent(installmentId)}` : `/payments/${encodeURIComponent(paymentId)}`);
    }
    console.warn(`[asaas] cobrança ${paymentId} desfeita porque o pedido não foi gravado.`);
  } catch (error) {
    console.error(`[asaas] ATENÇÃO: não foi possível desfazer a cobrança ${paymentId}; cancele no painel do Asaas.`, error.message);
  }
};

/* Pedido cancelado: cobrança em aberto é removida; paga no cartão ou Pix é estornada pelo Asaas.
   Boleto pago não tem estorno automático (devolução por transferência): fica para a equipe. Devolve o novo payment_status. */
export const settleCanceledPayment = async ({ paymentMethod, paymentId, installmentId, paymentStatus }) => {
  if (!paymentId || ['refunded', 'canceled'].includes(paymentStatus)) return paymentStatus;
  const target = installmentId ? `/installments/${encodeURIComponent(installmentId)}` : `/payments/${encodeURIComponent(paymentId)}`;
  if (!['paid', 'partially_paid'].includes(paymentStatus)) {
    try {
      await request('DELETE', target);
      return 'canceled';
    } catch (error) {
      // Pode ter sido pago nesse meio tempo: confere antes de desistir
      const current = await request('GET', `/payments/${encodeURIComponent(paymentId)}`).catch(() => null);
      if (!current || !PAID_STATUSES.includes(current.status)) throw error;
      paymentStatus = 'paid';
    }
  }
  if (paymentMethod === 'boleto') return 'refund_pending';
  try {
    await request('POST', `${target}/refund`, {});
  } catch (error) {
    // Estorno recusado (ex.: sem saldo no Asaas): o cancelamento segue e a devolução fica para a equipe
    if (!(error instanceof AsaasError)) throw error;
    console.warn(`[asaas] estorno de ${paymentId} recusado, devolução manual pendente: ${error.message}`);
    return 'refund_pending';
  }
  return 'refunded';
};

/* Pix vencido sem pagamento: nova validade de 1 dia para gerar outro QR Code */
export const renewPixPayment = async (paymentId) => {
  await request('PUT', `/payments/${encodeURIComponent(paymentId)}`, { dueDate: dueDateIn(1) });
};

/* Dados para pagar no checkout da loja: QR Code do Pix ou linha digitável do boleto */
export const getPaymentInstructions = async (paymentMethod, paymentId, paymentUrl) => {
  try {
    if (paymentMethod === 'pix') {
      const qr = await request('GET', `/payments/${encodeURIComponent(paymentId)}/pixQrCode`);
      return { pix: { image: qr.encodedImage, payload: qr.payload, expiresAt: normalizeExpirationDate(qr.expirationDate) } };
    }
    if (paymentMethod === 'boleto') {
      const line = await request('GET', `/payments/${encodeURIComponent(paymentId)}/identificationField`);
      return { boleto: { line: line.identificationField, pdfUrl: paymentUrl } };
    }
  } catch (error) {
    console.error('[asaas] dados de pagamento indisponíveis:', error.message);
  }
  return {};
};

const safeEqual = (a, b) => {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  return left.length === right.length && timingSafeEqual(left, right);
};

/* Situação do pagamento do pedido a partir do evento do Asaas (null = evento sem efeito) */
const paymentStatusFor = async (event, payment, order) => {
  if (['PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED'].includes(event)) {
    if (order.installments > 1 && order.payment_method === 'boleto' && payment.installment) {
      const list = await request('GET', `/payments?installment=${encodeURIComponent(payment.installment)}&limit=100`);
      const parcels = Array.isArray(list?.data) ? list.data.filter((item) => !item.deleted) : [];
      const allPaid = parcels.length >= order.installments && parcels.every((item) => PAID_STATUSES.includes(item.status));
      return allPaid ? 'paid' : 'partially_paid';
    }
    return 'paid';
  }
  if (event === 'PAYMENT_OVERDUE') return ['pending', 'partially_paid'].includes(order.payment_status) ? 'overdue' : null;
  if (['PAYMENT_REFUNDED', 'PAYMENT_CHARGEBACK_REQUESTED'].includes(event)) return 'refunded';
  return null;
};

export const registerAsaasWebhook = (app, { pool, onOrderChanged }) => {
  app.post('/api/payments/asaas/webhook', async (req, res) => {
    if (!webhookToken) return res.status(503).json({ error: 'Webhook não configurado.' });
    if (!safeEqual(req.headers['asaas-access-token'] || '', webhookToken)) return res.status(401).json({ error: 'Não autorizado.' });
    const { event, payment } = req.body || {};
    const orderId = String(payment?.externalReference || '');
    // O Asaas pausa a fila quando recebe erro: evento que não é de pedido da loja só é confirmado
    if (!event || !payment || !/^[0-9a-f-]{36}$/i.test(orderId)) return res.json({ received: true });
    try {
      const { rows } = await pool.query(
        `SELECT id, status, payment_status, payment_method, installments, asaas_payment_id, asaas_installment_id
         FROM orders WHERE id = $1`,
        [orderId],
      );
      const order = rows[0];
      const belongs = order && (order.asaas_payment_id === payment.id || (order.asaas_installment_id && order.asaas_installment_id === payment.installment));
      if (!belongs) return res.json({ received: true });

      const paymentStatus = await paymentStatusFor(event, payment, order);
      if (!paymentStatus || paymentStatus === order.payment_status) return res.json({ received: true });
      // Primeiro pagamento confirmado libera o pedido para a produção
      const confirmsOrder = ['paid', 'partially_paid'].includes(paymentStatus) && order.status === 'awaiting_payment';
      await pool.query(
        `UPDATE orders SET payment_status = $1, status = $2, updated_at = NOW() WHERE id = $3`,
        [paymentStatus, confirmsOrder ? 'payment_confirmed' : order.status, order.id],
      );
      console.info(`[asaas] pedido ${order.id}: ${event} -> ${paymentStatus}`);
      await onOrderChanged(order.id).catch((error) => console.error('[asaas] falha ao sincronizar pedido:', error.message));
      res.json({ received: true });
    } catch (error) {
      console.error('[asaas] falha ao processar webhook:', error.message);
      res.status(500).json({ error: 'Falha ao processar o evento.' });
    }
  });
};
