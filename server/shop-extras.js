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
    pool, canSaveCards, jsonError, requireSameOrigin, requireCustomer, requireAdmin,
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

  app.post('/api/orders/:id/payment/renew', requireSameOrigin, requireCustomer, async (req, res, next) => {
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
      await pool.query(
        `UPDATE orders SET payment_status = 'pending', updated_at = NOW() WHERE id = $1 AND payment_status = 'overdue'`,
        [order.id],
      );
      const instructions = await getPaymentInstructions('pix', order.asaas_payment_id, order.payment_url);
      if (!instructions.pix) return jsonError(res, 422, 'Não foi possível gerar um novo Pix agora. Tente novamente em instantes.');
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

  app.get('/api/questions/mine', requireCustomer, async (req, res, next) => {
    try {
      const productId = String(req.query.productId || '').slice(0, 120);
      const { rows } = await pool.query(
        `SELECT id, question, answer, status, created_at FROM product_questions
         WHERE customer_id = $1 AND product_id = $2 AND status <> 'hidden' ORDER BY created_at DESC LIMIT 20`,
        [req.session.id, productId],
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

  /* Cancelamento pelo cliente: até a preparação (antes de sair para entrega ou ficar pronto para retirada).
     Estorno automático no cartão e no Pix. */
  const CANCELABLE = ['awaiting_payment', 'payment_confirmed', 'processing'];
  app.post('/api/orders/:id/cancel', requireSameOrigin, requireCustomer, async (req, res, next) => {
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

  // Limpeza: visualizações com mais de 180 dias
  setInterval(() => {
    void pool.query(`DELETE FROM product_views WHERE viewed_at < NOW() - INTERVAL '180 days'`).catch(() => {});
  }, 24 * 60 * 60 * 1000);
};
