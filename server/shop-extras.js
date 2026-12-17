import { orderLink } from './guests.js';
import { AsaasError, renewPixPayment, getPaymentInstructions, asaasConfigured, settleCanceledPayment } from './asaas.js';

/* Recursos de conta e vitrine: endereços e cartões salvos, Pix renovado, perguntas dos produtos e "quem viu também viu" */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VISITOR = /^[a-z0-9-]{16,64}$/i;
const MAX_ADDRESSES = 10;

const cleanAddress = (input) => {
  const address = input && typeof input === 'object' ? input : {};
  return {
    cep: String(address.cep || '').replace(/\D/g, '').slice(0, 8),
    street: String(address.street || '').trim().slice(0, 180),
    number: String(address.number || '').trim().slice(0, 30),
    complement: String(address.complement || '').trim().slice(0, 120),
    neighborhood: String(address.neighborhood || '').trim().slice(0, 120),
    city: String(address.city || '').trim().slice(0, 120),
    state: String(address.state || '').trim().slice(0, 2).toUpperCase(),
  };
};

const addressComplete = (address) =>
  address.cep.length === 8 && address.street && address.number && address.city && /^[A-Z]{2}$/.test(address.state);

const sameAddress = (a, b) =>
  a.cep === b.cep && a.number.toLowerCase() === b.number.toLowerCase() && a.complement.toLowerCase() === b.complement.toLowerCase();

/* Endereço usado num pedido entra (ou sobe) na lista de endereços salvos do cliente */
export const rememberAddress = async (queryable, customerId, rawAddress) => {
  const address = cleanAddress(rawAddress);
  if (!addressComplete(address)) return;
  const { rows } = await queryable.query('SELECT id, address FROM customer_addresses WHERE customer_id = $1', [customerId]);
  const existing = rows.find((row) => sameAddress(cleanAddress(row.address), address));
  if (existing) {
    await queryable.query('UPDATE customer_addresses SET address = $1::jsonb, last_used_at = NOW() WHERE id = $2', [JSON.stringify(address), existing.id]);
    return;
  }
  if (rows.length >= MAX_ADDRESSES) return;
  await queryable.query(
    'INSERT INTO customer_addresses (customer_id, label, address) VALUES ($1, $2, $3::jsonb)',
    [customerId, rows.length === 0 ? 'Casa' : '', JSON.stringify(address)],
  );
};

export const registerShopExtras = (app, deps) => {
  const {
    pool, canSaveCards, jsonError, requireSameOrigin, requireCustomer, requireOrderAccess, requireAdmin, getSession,
    loadStoreState, currentProducts, sendEmail, emailLayout, escapeHtml, limitByIp, publicName, siteUrl, onOrderChanged,
  } = deps;

  /* ---------- Endereços salvos ---------- */

  const publicAddress = (row) => ({ id: row.id, label: row.label, address: cleanAddress(row.address) });

  app.get('/api/account/addresses', requireCustomer, async (req, res, next) => {
    try {
      const { rows } = await pool.query(
        'SELECT id, label, address FROM customer_addresses WHERE customer_id = $1 ORDER BY last_used_at DESC',
        [req.session.id],
      );
      res.json({ addresses: rows.map(publicAddress) });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/account/addresses', requireSameOrigin, requireCustomer, async (req, res, next) => {
    try {
      const address = cleanAddress(req.body?.address);
      if (!addressComplete(address)) return jsonError(res, 400, 'Preencha CEP, rua, número, cidade e estado.');
      const label = String(req.body?.label || '').trim().slice(0, 40);
      const { rows: existing } = await pool.query('SELECT id, address FROM customer_addresses WHERE customer_id = $1', [req.session.id]);
      const same = existing.find((row) => sameAddress(cleanAddress(row.address), address));
      if (same) {
        const { rows } = await pool.query(
          `UPDATE customer_addresses SET address = $1::jsonb, label = COALESCE(NULLIF($2, ''), label), last_used_at = NOW()
           WHERE id = $3 RETURNING id, label, address`,
          [JSON.stringify(address), label, same.id],
        );
        return res.json({ address: publicAddress(rows[0]) });
      }
      if (existing.length >= MAX_ADDRESSES) return jsonError(res, 400, `Você pode salvar até ${MAX_ADDRESSES} endereços. Remova um para adicionar outro.`);
      const { rows } = await pool.query(
        'INSERT INTO customer_addresses (customer_id, label, address) VALUES ($1, $2, $3::jsonb) RETURNING id, label, address',
        [req.session.id, label, JSON.stringify(address)],
      );
      res.status(201).json({ address: publicAddress(rows[0]) });
    } catch (error) {
      next(error);
    }
  });

  app.patch('/api/account/addresses/:id', requireSameOrigin, requireCustomer, async (req, res, next) => {
    try {
      if (!UUID.test(req.params.id)) return jsonError(res, 404, 'Endereço não encontrado.');
      const label = String(req.body?.label || '').trim().slice(0, 40);
      const { rows } = await pool.query(
        'UPDATE customer_addresses SET label = $1 WHERE id = $2 AND customer_id = $3 RETURNING id, label, address',
        [label, req.params.id, req.session.id],
      );
      if (!rows[0]) return jsonError(res, 404, 'Endereço não encontrado.');
      res.json({ address: publicAddress(rows[0]) });
    } catch (error) {
      next(error);
    }
  });

  app.delete('/api/account/addresses/:id', requireSameOrigin, requireCustomer, async (req, res, next) => {
    try {
      if (!UUID.test(req.params.id)) return jsonError(res, 404, 'Endereço não encontrado.');
      await pool.query('DELETE FROM customer_addresses WHERE id = $1 AND customer_id = $2', [req.params.id, req.session.id]);
      res.json({ ok: true });
    } catch (error) {
      next(error);
    }
  });

  /* ---------- Cartões salvos (só token do Asaas; o navegador nunca recebe o token) ---------- */

  app.get('/api/account/cards', requireCustomer, async (req, res, next) => {
    try {
      const { rows } = await pool.query(
        `SELECT id, brand, last4, holder_name, expiry FROM customer_cards
         WHERE customer_id = $1 ORDER BY COALESCE(last_used_at, created_at) DESC`,
        [req.session.id],
      );
      res.json({
        cards: rows.map((row) => ({ id: row.id, brand: row.brand, last4: row.last4, holderName: row.holder_name, expiry: row.expiry })),
        canSave: await canSaveCards(),
      });
    } catch (error) {
      next(error);
    }
  });

  app.delete('/api/account/cards/:id', requireSameOrigin, requireCustomer, async (req, res, next) => {
    try {
      if (!UUID.test(req.params.id)) return jsonError(res, 404, 'Cartão não encontrado.');
      await pool.query('DELETE FROM customer_cards WHERE id = $1 AND customer_id = $2', [req.params.id, req.session.id]);
      res.json({ ok: true });
    } catch (error) {
      next(error);
    }
  });

  /* ---------- Pix vencido: gera um novo QR Code ---------- */

  app.post('/api/orders/:id/payment/renew', requireSameOrigin, requireOrderAccess, async (req, res, next) => {
    try {
      if (!UUID.test(req.params.id)) return jsonError(res, 404, 'Pedido não encontrado.');
      if (!(await limitByIp(req, res, 'pix-renew', 10, 3600))) return;
      const { rows } = await pool.query(
        `SELECT id, status, payment_status, payment_method, installments, asaas_payment_id, payment_url
         FROM orders WHERE id = $1 AND customer_id = $2`,
        [req.params.id, req.session.id],
      );
      const order = rows[0];
      if (!order || !asaasConfigured || order.payment_method !== 'pix' || !order.asaas_payment_id) return jsonError(res, 404, 'Pedido não encontrado.');
      if (order.status === 'canceled' || !['pending', 'overdue'].includes(order.payment_status)) {
        return jsonError(res, 400, 'Este pedido não tem Pix pendente.');
      }
      await renewPixPayment(order.asaas_payment_id);
      const instructions = await getPaymentInstructions('pix', order.asaas_payment_id, order.payment_url);
      if (!instructions.pix) return jsonError(res, 422, 'Não foi possível gerar um novo Pix agora. Tente novamente em instantes.');
      const pixExpiresAt = instructions.pix.expiresAt && Number.isFinite(Date.parse(instructions.pix.expiresAt))
        ? new Date(instructions.pix.expiresAt)
        : null;
      await pool.query(
        `UPDATE orders
         SET payment_status = 'pending', pix_expires_at = COALESCE($2, pix_expires_at), updated_at = NOW()
         WHERE id = $1 AND payment_status IN ('pending', 'overdue')`,
        [order.id, pixExpiresAt],
      );
      res.json({
        payment: { orderId: order.id, status: order.status, paymentStatus: 'pending', paymentMethod: 'pix', installments: order.installments, ...instructions },
      });
    } catch (error) {
      if (error instanceof AsaasError) return jsonError(res, 422, `Não foi possível gerar um novo Pix. ${error.message}`);
      next(error);
    }
  });

  /* ---------- Perguntas e respostas dos produtos ---------- */

  app.get('/api/store/products/:id/questions', async (req, res, next) => {
    try {
      const productId = String(req.params.id).slice(0, 120);
      const { rows } = await pool.query(
        `SELECT q.id, q.question, q.answer, q.answered_at, c.name AS customer_name
         FROM product_questions q LEFT JOIN customers c ON c.id = q.customer_id
         WHERE q.product_id = $1 AND q.status = 'answered'
         ORDER BY q.answered_at DESC LIMIT 50`,
        [productId],
      );
      res.json({
        questions: rows.map((row) => ({
          id: row.id,
          question: row.question,
          answer: row.answer,
          answeredAt: row.answered_at,
          author: publicName(row.customer_name || ''),
        })),
      });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/store/products/:id/questions', requireSameOrigin, requireCustomer, async (req, res, next) => {
    try {
      const productId = String(req.params.id).slice(0, 120);
      const question = String(req.body?.question || '').trim().replace(/\s+/g, ' ').slice(0, 500);
      if (question.length < 5) return jsonError(res, 400, 'Escreva sua pergunta (pelo menos 5 caracteres).');
      if (!(await limitByIp(req, res, 'product-question', 8, 3600))) return;
      const products = currentProducts(await loadStoreState());
      if (!products.some((product) => product.id === productId && product.active === true)) {
        return jsonError(res, 404, 'Produto não encontrado.');
      }
      const { rows: pending } = await pool.query(
        `SELECT COUNT(*)::int AS count FROM product_questions WHERE customer_id = $1 AND status = 'pending'`,
        [req.session.id],
      );
      if (pending[0].count >= 10) return jsonError(res, 429, 'Você já tem várias perguntas aguardando resposta. Aguarde a loja responder.');
      await pool.query(
        'INSERT INTO product_questions (product_id, customer_id, question) VALUES ($1, $2, $3)',
        [productId, req.session.id, question],
      );
      res.status(201).json({ ok: true });
    } catch (error) {
      next(error);
    }
  });

  // A página do produto consulta sempre: sem login responde vazio, e não erro
  app.get('/api/questions/mine', async (req, res, next) => {
    try {
      const session = await getSession(req);
      if (session?.role !== 'customer') return res.json({ questions: [] });
      const productId = String(req.query.productId || '').slice(0, 120);
      const { rows } = await pool.query(
        `SELECT id, question, answer, status, created_at FROM product_questions
         WHERE customer_id = $1 AND product_id = $2 AND status <> 'hidden' ORDER BY created_at DESC LIMIT 20`,
        [session.id, productId],
      );
      res.json({ questions: rows.map((row) => ({ id: row.id, question: row.question, answer: row.answer, status: row.status, createdAt: row.created_at })) });
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/admin/questions', requireAdmin('catalog'), async (req, res, next) => {
    try {
      const status = ['pending', 'answered', 'hidden'].includes(req.query.status) ? req.query.status : 'pending';
      const { rows } = await pool.query(
        `SELECT q.id, q.product_id, q.question, q.answer, q.status, q.answered_by, q.created_at, q.answered_at,
                c.name AS customer_name, c.email AS customer_email
         FROM product_questions q LEFT JOIN customers c ON c.id = q.customer_id
         WHERE q.status = $1
         ORDER BY ${status === 'pending' ? 'q.created_at ASC' : 'COALESCE(q.answered_at, q.created_at) DESC'} LIMIT 200`,
        [status],
      );
      const products = new Map(currentProducts(await loadStoreState()).map((product) => [product.id, product]));
      const { rows: counts } = await pool.query(`SELECT COUNT(*)::int AS count FROM product_questions WHERE status = 'pending'`);
      res.json({
        pendingCount: counts[0].count,
        questions: rows.map((row) => ({
          id: row.id,
          productId: row.product_id,
          productName: products.get(row.product_id)?.name || row.product_id,
          productImage: products.get(row.product_id)?.image || '',
          question: row.question,
          answer: row.answer,
          status: row.status,
          answeredBy: row.answered_by,
          createdAt: row.created_at,
          answeredAt: row.answered_at,
          customerName: row.customer_name,
          customerEmail: row.customer_email,
        })),
      });
    } catch (error) {
      next(error);
    }
  });

  app.patch('/api/admin/questions/:id', requireSameOrigin, requireAdmin('catalog'), async (req, res, next) => {
    try {
      if (!UUID.test(req.params.id)) return jsonError(res, 404, 'Pergunta não encontrada.');
      const status = req.body?.status;
      if (!['answered', 'hidden', 'pending'].includes(status)) return jsonError(res, 400, 'Situação inválida.');
      const answer = String(req.body?.answer || '').trim().slice(0, 1500);
      if (status === 'answered' && answer.length < 2) return jsonError(res, 400, 'Escreva a resposta.');
      const { rows: before } = await pool.query('SELECT status, answer FROM product_questions WHERE id = $1', [req.params.id]);
      if (!before[0]) return jsonError(res, 404, 'Pergunta não encontrada.');
      const { rows } = await pool.query(
        `UPDATE product_questions
         SET status = $1,
             answer = CASE WHEN $1 = 'answered' THEN $2 ELSE answer END,
             answered_by = CASE WHEN $1 = 'answered' THEN $3 ELSE answered_by END,
             answered_at = CASE WHEN $1 = 'answered' THEN COALESCE(answered_at, NOW()) ELSE answered_at END
         WHERE id = $4
         RETURNING id, product_id, question, answer, status, customer_id`,
        [status, answer, req.admin.name, req.params.id],
      );
      const question = rows[0];
      await pool.query(
        `INSERT INTO audit_log (actor_id, actor_name, action, entity, entity_id, details)
         VALUES ($1, $2, $3, 'question', $4, $5::jsonb)`,
        [req.admin.id, req.admin.name, `question.${status}`, question.id, JSON.stringify({ status })],
      );
      // Primeira resposta: avisa o cliente por e-mail
      if (status === 'answered' && before[0].status !== 'answered' && question.customer_id) {
        const { rows: customers } = await pool.query('SELECT name, email FROM customers WHERE id = $1', [question.customer_id]);
        const customer = customers[0];
        const product = currentProducts(await loadStoreState()).find((item) => item.id === question.product_id);
        if (customer?.email && product) {
          const firstName = String(customer.name || '').split(' ')[0] || 'Olá';
          void sendEmail(
            customer.email,
            `Respondemos sua pergunta sobre ${product.name}`,
            emailLayout({
              title: `${escapeHtml(firstName)}, sua pergunta foi respondida`,
              intro: `<strong>Você perguntou:</strong> ${escapeHtml(question.question)}<br><br><strong>Resposta da loja:</strong> ${escapeHtml(question.answer)}`,
              cta: { label: 'Ver produto', url: `${siteUrl}/produto/${encodeURIComponent(product.id)}` },
              footnote: 'Você recebeu este e-mail porque fez uma pergunta na loja online da Óticas Brasil.',
            }),
          ).catch((error) => console.error('[perguntas] Falha ao avisar o cliente:', error.message));
        }
      }
      res.json({ question: { id: question.id, status: question.status, answer: question.answer } });
    } catch (error) {
      next(error);
    }
  });

  /* ---------- Buscas da loja (relatório do painel) ---------- */

  app.post('/api/store/searches', async (req, res, next) => {
    try {
      const query = String(req.body?.query || '').normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 80);
      const results = Math.max(0, Math.min(10000, Math.round(Number(req.body?.results) || 0)));
      // Só termos com cara de busca (sem e-mail, CPF ou telefone digitados por engano)
      if (query.length < 2 || query.includes('@') || /\d{9,}/.test(query.replace(/[\s.()-]/g, ''))) return res.status(204).end();
      if (!(await limitByIp(req, res, 'store-search', 120, 3600))) return;
      await pool.query('INSERT INTO search_queries (query, results) VALUES ($1, $2)', [query, results]);
      res.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  /* ---------- Visualizações: "quem viu este também viu" ---------- */

  app.post('/api/store/views', async (req, res, next) => {
    try {
      const visitorId = String(req.body?.visitorId || '');
      const productId = String(req.body?.productId || '').slice(0, 120);
      if (!VISITOR.test(visitorId) || !productId) return res.status(204).end();
      if (!(await limitByIp(req, res, 'product-view', 300, 3600))) return;
      await pool.query(
        `INSERT INTO product_views (visitor_id, product_id) VALUES ($1, $2)
         ON CONFLICT (visitor_id, product_id) DO UPDATE SET viewed_at = NOW()`,
        [visitorId, productId],
      );
      res.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/store/products/:id/also-viewed', async (req, res, next) => {
    try {
      const productId = String(req.params.id).slice(0, 120);
      const { rows } = await pool.query(
        `SELECT other.product_id, COUNT(*)::int AS visitors
         FROM product_views mine
         JOIN product_views other ON other.visitor_id = mine.visitor_id AND other.product_id <> mine.product_id
         WHERE mine.product_id = $1 AND mine.viewed_at > NOW() - INTERVAL '120 days'
           AND other.viewed_at > NOW() - INTERVAL '120 days'
         GROUP BY other.product_id
         ORDER BY visitors DESC
         LIMIT 24`,
        [productId],
      );
      res.json({ productIds: rows.map((row) => row.product_id) });
    } catch (error) {
      next(error);
    }
  });

  /* Vendas pagas dos últimos 30 dias por produto: selos "Mais vendido" e "X vendidos no último mês" */
  app.get('/api/store/sales-stats', async (_req, res, next) => {
    try {
      const { rows } = await pool.query(
        `SELECT oi.product_id, SUM(oi.quantity)::int AS sold
         FROM order_items oi
         JOIN orders o ON o.id = oi.order_id
         WHERE o.paid_at IS NOT NULL AND o.status <> 'canceled' AND o.paid_at > NOW() - INTERVAL '30 days'
         GROUP BY oi.product_id
         ORDER BY sold DESC
         LIMIT 300`,
      );
      res.set('Cache-Control', 'public, max-age=600');
      res.json({ products: rows.map((row) => ({ id: row.product_id, sold: row.sold })) });
    } catch (error) {
      next(error);
    }
  });

  /* "Quem comprou também comprou": outros produtos dos mesmos pedidos pagos (ids = este produto e suas variações) */
  app.get('/api/store/bought-together', async (req, res, next) => {
    try {
      const ids = String(req.query.ids || '').split(',').map((id) => id.trim().slice(0, 120)).filter(Boolean).slice(0, 40);
      if (!ids.length) return res.json({ productIds: [] });
      const { rows } = await pool.query(
        `SELECT other.product_id, COUNT(DISTINCT other.order_id)::int AS orders
         FROM order_items mine
         JOIN orders o ON o.id = mine.order_id AND o.paid_at IS NOT NULL AND o.status <> 'canceled'
           AND o.created_at > NOW() - INTERVAL '365 days'
         JOIN order_items other ON other.order_id = mine.order_id AND NOT (other.product_id = ANY($1::text[]))
         WHERE mine.product_id = ANY($1::text[])
         GROUP BY other.product_id
         ORDER BY orders DESC
         LIMIT 12`,
        [ids],
      );
      res.set('Cache-Control', 'public, max-age=600');
      res.json({ productIds: rows.map((row) => row.product_id) });
    } catch (error) {
      next(error);
    }
  });

  /* Cancelamento pelo cliente: até a preparação (antes de sair para entrega ou ficar pronto para retirada).
     Estorno automático no cartão e no Pix. */
  const CANCELABLE = ['awaiting_payment', 'payment_confirmed', 'processing'];
  app.post('/api/orders/:id/cancel', requireSameOrigin, requireOrderAccess, async (req, res, next) => {
    if (!UUID.test(req.params.id)) return jsonError(res, 404, 'Pedido não encontrado.');
    const reason = String(req.body?.reason || '').trim().slice(0, 300) || null;
    const client = await pool.connect().catch(next);
    if (!client) return;
    try {
      await client.query('BEGIN');
      const { rows } = await client.query(
        `SELECT id, status, payment_status, payment_method, asaas_payment_id, asaas_installment_id
         FROM orders WHERE id = $1 AND customer_id = $2 FOR UPDATE`,
        [req.params.id, req.session.id],
      );
      const order = rows[0];
      if (!order) {
        await client.query('ROLLBACK');
        return jsonError(res, 404, 'Pedido não encontrado.');
      }
      if (!CANCELABLE.includes(order.status)) {
        await client.query('ROLLBACK');
        return jsonError(res, 409, order.status === 'canceled'
          ? 'Este pedido já foi cancelado.'
          : 'Este pedido já saiu para entrega ou está pronto para retirada e não pode mais ser cancelado. Fale com a gente pelo WhatsApp.');
      }
      const paymentStatus = asaasConfigured
        ? await settleCanceledPayment({
          paymentMethod: order.payment_method,
          paymentId: order.asaas_payment_id,
          installmentId: order.asaas_installment_id,
          paymentStatus: order.payment_status,
        })
        : order.payment_status;
      await client.query(
        `UPDATE orders SET status = 'canceled', payment_status = $1, canceled_at = NOW(), canceled_by = 'customer',
                cancel_reason = $2, updated_at = NOW()
         WHERE id = $3`,
        [paymentStatus, reason, order.id],
      );
      await client.query('COMMIT');
      if (onOrderChanged) await onOrderChanged(order.id).catch((error) => console.error('[pedido] falha ao sincronizar cancelamento:', error.message));
      if (paymentStatus === 'refund_pending') console.warn(`[pedido] ${order.id} cancelado com pagamento a devolver: fazer a devolução manual.`);
      res.json({ order: { id: order.id, status: 'canceled', paymentStatus }, refund: paymentStatus === 'refunded' ? order.payment_method : paymentStatus === 'refund_pending' ? 'manual' : null });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      if (error instanceof AsaasError) return jsonError(res, 422, `Não foi possível cancelar agora. ${error.message}`);
      next(error);
    } finally {
      client.release();
    }
  });

  /* Sino de notificações: situação dos pedidos e respostas às perguntas (montado a partir dos dados, sem tabela própria) */
  const ORDER_NOTICES = {
    awaiting_payment: { icon: 'schedule', title: 'Pagamento pendente', text: 'Conclua o pagamento para confirmarmos o pedido' },
    payment_confirmed: { icon: 'check_circle', title: 'Pagamento aprovado', text: 'Já estamos preparando seu pedido' },
    processing: { icon: 'inventory_2', title: 'Pedido em preparação', text: 'Estamos separando e conferindo tudo' },
    shipped: { icon: 'local_shipping', title: 'Pedido enviado', text: 'Seu pedido está a caminho' },
    completed: { icon: 'verified', title: 'Pedido concluído', text: 'Obrigado pela compra! Conte o que achou' },
    canceled: { icon: 'cancel', title: 'Pedido cancelado', text: 'Fale com a gente se tiver alguma dúvida' },
  };

  app.get('/api/account/notifications', requireCustomer, async (req, res, next) => {
    try {
      const [orders, questions, customer] = await Promise.all([
        pool.query(
          `SELECT id, status, payment_status, payment_method, delivery_method, updated_at
           FROM orders WHERE customer_id = $1 AND updated_at > NOW() - INTERVAL '60 days'
           ORDER BY updated_at DESC LIMIT 20`,
          [req.session.id],
        ),
        pool.query(
          `SELECT id, product_id, question, answered_at FROM product_questions
           WHERE customer_id = $1 AND status = 'answered' AND answered_at > NOW() - INTERVAL '60 days'
           ORDER BY answered_at DESC LIMIT 10`,
          [req.session.id],
        ),
        pool.query('SELECT notifications_read_at FROM customers WHERE id = $1', [req.session.id]),
      ]);
      const readAt = customer.rows[0]?.notifications_read_at ? new Date(customer.rows[0].notifications_read_at).getTime() : 0;
      const items = [];
      for (const order of orders.rows) {
        // Cartão recusado/estornado ou Pix vencido: o pedido aguardando só vira aviso se ainda dá para pagar
        if (order.status === 'awaiting_payment' && !['pending', 'overdue'].includes(order.payment_status)) continue;
        const notice = ORDER_NOTICES[order.status];
        if (!notice) continue;
        const pickupReady = order.status === 'shipped' && order.delivery_method === 'boutique';
        items.push({
          id: `order:${order.id}:${order.status}`,
          icon: pickupReady ? 'storefront' : notice.icon,
          title: `${pickupReady ? 'Pronto para retirada' : notice.title} · #${order.id.slice(0, 8).toUpperCase()}`,
          text: pickupReady ? 'Já pode retirar na loja escolhida' : notice.text,
          url: `/minhas-compras?pedido=${order.id}`,
          at: order.updated_at,
        });
      }
      for (const question of questions.rows) {
        items.push({
          id: `question:${question.id}`,
          icon: 'forum',
          title: 'A loja respondeu sua pergunta',
          text: question.question.length > 80 ? `${question.question.slice(0, 80)}...` : question.question,
          url: `/produto/${encodeURIComponent(question.product_id)}`,
          at: question.answered_at,
        });
      }
      items.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
      const list = items.slice(0, 20).map((item) => ({ ...item, unread: new Date(item.at).getTime() > readAt }));
      res.json({ notifications: list, unread: list.filter((item) => item.unread).length });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/account/notifications/read', requireSameOrigin, requireCustomer, async (req, res, next) => {
    try {
      await pool.query('UPDATE customers SET notifications_read_at = NOW() WHERE id = $1', [req.session.id]);
      res.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  /* ---------- Troca e devolução ---------- */

  const RETURN_WINDOW_DAYS = 30;
  const RETURN_KINDS = { exchange: 'Troca', refund: 'Devolução' };
  const RETURN_STATUS = { requested: 'Em análise', approved: 'Aprovada', rejected: 'Recusada', completed: 'Concluída' };

  const publicReturn = (row) => ({
    id: row.id,
    orderId: row.order_id,
    kind: row.kind,
    reason: row.reason,
    details: row.details,
    items: row.items,
    status: row.status,
    storeNote: row.store_note,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  });

  app.get('/api/returns/mine', requireCustomer, async (req, res, next) => {
    try {
      const { rows } = await pool.query(
        `SELECT DISTINCT ON (order_id) id, order_id, kind, reason, details, items, status, store_note, created_at, updated_at
         FROM return_requests WHERE customer_id = $1
         ORDER BY order_id, created_at DESC`,
        [req.session.id],
      );
      res.json({ returns: rows.map(publicReturn) });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/orders/:id/returns', requireSameOrigin, requireOrderAccess, async (req, res, next) => {
    try {
      if (!UUID.test(req.params.id)) return jsonError(res, 404, 'Pedido não encontrado.');
      if (!(await limitByIp(req, res, 'return-request', 6, 3600))) return;
      const kind = req.body?.kind;
      if (!RETURN_KINDS[kind]) return jsonError(res, 400, 'Escolha troca ou devolução.');
      const reason = String(req.body?.reason || '').trim().slice(0, 120);
      if (reason.length < 3) return jsonError(res, 400, 'Escolha o motivo.');
      const details = String(req.body?.details || '').trim().slice(0, 1500);
      const { rows: orders } = await pool.query(
        `SELECT o.id, o.status, o.updated_at,
                COALESCE(json_agg(json_build_object('productId', i.product_id, 'name', i.product_snapshot->>'name', 'quantity', i.quantity))
                  FILTER (WHERE i.id IS NOT NULL), '[]'::json) AS items
         FROM orders o LEFT JOIN order_items i ON i.order_id = o.id
         WHERE o.id = $1 AND o.customer_id = $2
         GROUP BY o.id`,
        [req.params.id, req.session.id],
      );
      const order = orders[0];
      if (!order) return jsonError(res, 404, 'Pedido não encontrado.');
      if (order.status !== 'completed') return jsonError(res, 400, 'A troca ou devolução fica disponível depois que você recebe a compra.');
      if (Date.now() - new Date(order.updated_at).getTime() > RETURN_WINDOW_DAYS * 86400000) {
        return jsonError(res, 400, `O prazo de ${RETURN_WINDOW_DAYS} dias para pedir pelo site terminou. Fale com a loja pelo WhatsApp.`);
      }
      const wanted = Array.isArray(req.body?.items) ? req.body.items : [];
      const items = order.items.flatMap((line) => {
        const pick = wanted.find((item) => item?.productId === line.productId);
        if (!pick) return [];
        const quantity = Math.max(1, Math.min(line.quantity, Math.round(Number(pick.quantity) || 1)));
        return [{ productId: line.productId, name: line.name || line.productId, quantity }];
      });
      if (!items.length) return jsonError(res, 400, 'Escolha pelo menos um produto.');
      const { rows: open } = await pool.query(
        `SELECT 1 FROM return_requests WHERE order_id = $1 AND status IN ('requested', 'approved')`,
        [order.id],
      );
      if (open.length) return jsonError(res, 409, 'Já existe um pedido de troca ou devolução em andamento para esta compra.');
      const { rows } = await pool.query(
        `INSERT INTO return_requests (order_id, customer_id, kind, reason, details, items)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb)
         RETURNING id, order_id, kind, reason, details, items, status, store_note, created_at, updated_at`,
        [order.id, req.session.id, kind, reason, details || null, JSON.stringify(items)],
      );
      res.status(201).json({ return: publicReturn(rows[0]) });
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/admin/returns', requireAdmin('orders'), async (req, res, next) => {
    try {
      // Sem situação na busca, devolve todas (a tela filtra e pesquisa na própria lista)
      const status = Object.keys(RETURN_STATUS).includes(req.query.status) ? req.query.status : null;
      const { rows } = await pool.query(
        `SELECT r.id, r.order_id, r.kind, r.reason, r.details, r.status, r.store_note, r.handled_by, r.created_at, r.updated_at,
                (SELECT COALESCE(json_agg(line.item || jsonb_build_object(
                    'image', i.product_snapshot->>'image',
                    'sku', i.product_snapshot->>'sku',
                    'color', i.product_snapshot->'selectedOptions'->>'color',
                    'size', i.product_snapshot->'selectedOptions'->>'size',
                    'unitPrice', i.unit_price::float) ORDER BY line.position), '[]'::json)
                   FROM jsonb_array_elements(r.items) WITH ORDINALITY AS line(item, position)
                   LEFT JOIN LATERAL (
                     SELECT product_snapshot, unit_price FROM order_items
                      WHERE order_id = r.order_id AND product_id = line.item->>'productId' ORDER BY id LIMIT 1
                   ) i ON TRUE) AS items,
                c.name AS customer_name, c.email AS customer_email, c.phone AS customer_phone,
                o.payment_method, o.payment_status, o.status AS order_status, o.total
         FROM return_requests r
         JOIN orders o ON o.id = r.order_id
         LEFT JOIN customers c ON c.id = r.customer_id
         WHERE $1::text IS NULL OR r.status = $1
         ORDER BY (r.status = 'requested') DESC, CASE WHEN r.status = 'requested' THEN r.created_at END ASC, r.updated_at DESC
         LIMIT 500`,
        [status],
      );
      const { rows: counts } = await pool.query('SELECT status, COUNT(*)::int AS count FROM return_requests GROUP BY status');
      const totals = Object.fromEntries(counts.map((row) => [row.status, row.count]));
      res.json({
        pendingCount: totals.requested || 0,
        counts: totals,
        returns: rows.map((row) => ({
          ...publicReturn(row),
          handledBy: row.handled_by,
          customerName: row.customer_name,
          customerEmail: row.customer_email,
          customerPhone: row.customer_phone,
          paymentMethod: row.payment_method,
          paymentStatus: row.payment_status,
          orderStatus: row.order_status,
          orderTotal: Number(row.total),
        })),
      });
    } catch (error) {
      next(error);
    }
  });

  /* Tudo sobre a compra da solicitação: pagamento, entrega, cliente e quem mexeu no pedido */
  app.get('/api/admin/returns/:id', requireAdmin('orders'), async (req, res, next) => {
    try {
      if (!UUID.test(req.params.id)) return jsonError(res, 404, 'Solicitação não encontrada.');
      const { rows } = await pool.query(
        `SELECT r.order_id, r.customer_id, r.created_at AS requested_at,
                o.status, o.payment_status, o.payment_method, o.installments, o.payment_url, o.subtotal::float AS subtotal, o.discount::float AS discount,
                o.shipping_cost::float AS shipping_cost, o.protection_cost::float AS protection_cost, o.total::float AS total, o.coupon_code,
                o.delivery_method, o.shipping_service, o.tracking_code, o.label_canceled_at, o.address,
                o.created_at, o.paid_at, o.canceled_at, o.canceled_by,
                (SELECT COUNT(*)::int FROM orders x WHERE x.customer_id = r.customer_id) AS customer_orders,
                (SELECT COUNT(*)::int FROM return_requests x WHERE x.customer_id = r.customer_id) AS customer_returns,
                (SELECT created_at FROM customers x WHERE x.id = r.customer_id) AS customer_since
           FROM return_requests r JOIN orders o ON o.id = r.order_id
          WHERE r.id = $1`,
        [req.params.id],
      );
      const order = rows[0];
      if (!order) return jsonError(res, 404, 'Solicitação não encontrada.');
      const { rows: log } = await pool.query(
        `SELECT action, actor_name, details->>'status' AS status, created_at FROM audit_log
          WHERE (entity = 'order' AND entity_id = $1 AND (action = 'order.check' OR details->>'status' IS NOT NULL))
             OR (entity = 'return' AND entity_id = $2)
          ORDER BY created_at DESC LIMIT 60`,
        [order.order_id, req.params.id],
      );
      const history = [
        { event: 'order.created', by: null, status: null, at: order.created_at },
        ...(order.paid_at ? [{ event: 'order.paid', by: null, status: null, at: order.paid_at }] : []),
        ...(order.canceled_at && order.canceled_by === 'customer' ? [{ event: 'order.customer_canceled', by: null, status: null, at: order.canceled_at }] : []),
        { event: 'return.created', by: null, status: null, at: order.requested_at },
        ...log.map((row) => ({ event: row.action, by: row.actor_name, status: row.status, at: row.created_at })),
      ].sort((x, y) => new Date(y.at) - new Date(x.at));
      res.json({
        order: {
          id: order.order_id,
          status: order.status,
          paymentStatus: order.payment_status,
          paymentMethod: order.payment_method,
          installments: order.installments,
          paymentUrl: order.payment_url,
          subtotal: order.subtotal,
          discount: order.discount,
          shippingCost: order.shipping_cost,
          protectionCost: order.protection_cost,
          total: order.total,
          couponCode: order.coupon_code,
          deliveryMethod: order.delivery_method,
          shippingService: order.shipping_service,
          trackingCode: order.tracking_code,
          labelCanceled: Boolean(order.label_canceled_at),
          address: order.address || {},
          createdAt: order.created_at,
          paidAt: order.paid_at,
        },
        customer: { orders: order.customer_orders, returns: order.customer_returns, since: order.customer_since },
        history,
      });
    } catch (error) {
      next(error);
    }
  });

  app.patch('/api/admin/returns/:id', requireSameOrigin, requireAdmin('orders'), async (req, res, next) => {
    try {
      if (!UUID.test(req.params.id)) return jsonError(res, 404, 'Solicitação não encontrada.');
      const status = req.body?.status;
      if (!RETURN_STATUS[status]) return jsonError(res, 400, 'Situação inválida.');
      const note = String(req.body?.note || '').trim().slice(0, 1500);
      if (status === 'rejected' && note.length < 3) return jsonError(res, 400, 'Explique ao cliente o motivo da recusa.');
      const { rows: before } = await pool.query('SELECT status FROM return_requests WHERE id = $1', [req.params.id]);
      if (!before[0]) return jsonError(res, 404, 'Solicitação não encontrada.');
      const { rows } = await pool.query(
        `UPDATE return_requests
         SET status = $1, store_note = COALESCE(NULLIF($2, ''), store_note), handled_by = $3, updated_at = NOW()
         WHERE id = $4
         RETURNING id, order_id, customer_id, kind, reason, details, items, status, store_note, created_at, updated_at`,
        [status, note, req.admin.name, req.params.id],
      );
      const request = rows[0];
      await pool.query(
        `INSERT INTO audit_log (actor_id, actor_name, action, entity, entity_id, details)
         VALUES ($1, $2, $3, 'return', $4, $5::jsonb)`,
        [req.admin.id, req.admin.name, `return.${status}`, request.id, JSON.stringify({ status, orderId: request.order_id })],
      );
      // Mudou a situação: avisa o cliente por e-mail
      if (before[0].status !== status && request.customer_id) {
        const { rows: customers } = await pool.query('SELECT c.name, c.email, o.access_token FROM customers c JOIN orders o ON o.customer_id = c.id WHERE c.id = $1 AND o.id = $2', [request.customer_id, request.order_id]);
        const customer = customers[0];
        if (customer?.email) {
          const firstName = String(customer.name || '').split(' ')[0] || 'Olá';
          const label = RETURN_KINDS[request.kind].toLowerCase();
          const shortId = String(request.order_id).slice(0, 8).toUpperCase();
          void sendEmail(
            customer.email,
            `Sua solicitação de ${label} da compra #${shortId}: ${RETURN_STATUS[status].toLowerCase()}`,
            emailLayout({
              title: `${escapeHtml(firstName)}, sua ${label} está ${RETURN_STATUS[status].toLowerCase()}`,
              intro: `Atualizamos a solicitação de ${label} da compra #${shortId}.${request.store_note ? `<br><br><strong>Mensagem da loja:</strong> ${escapeHtml(request.store_note)}` : ''}`,
              cta: { label: 'Ver minha compra', url: orderLink(siteUrl, request.order_id, customer.access_token) },
              footnote: 'Você recebeu este e-mail porque pediu uma troca ou devolução na loja online da Óticas Brasil.',
            }),
          );
        }
      }
      res.json({ return: publicReturn(request) });
    } catch (error) {
      next(error);
    }
  });

  // Limpeza: visualizações com mais de 180 dias
  setInterval(() => {
    void pool.query(`DELETE FROM product_views WHERE viewed_at < NOW() - INTERVAL '180 days'`).catch(() => {});
  }, 24 * 60 * 60 * 1000);
};
