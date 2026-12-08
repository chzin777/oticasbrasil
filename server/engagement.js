/* Engajamento da loja: avaliações, "avise-me quando chegar", carrinho abandonado e avisos de pedido por e-mail */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHOTO = /^data:image\/(jpeg|png|webp);base64,[a-z0-9+/=]+$/i;
const MAX_PHOTO_LENGTH = 1_500_000;
const REVIEWABLE_STATUSES = ['shipped', 'completed'];
const WORKER_INTERVAL_MS = 10 * 60 * 1000;

/* Código da loja no ERP a partir do nome cadastrado ("LJ 29 ...", "OPTICA BRASIL LTDA LJ 05 (BAIXADA)") */
export const storeCodeOf = (name) => {
  const match = String(name || '').match(/\bLJ\s*0*(\d+)/i);
  return match ? match[1] : null;
};

const escapeHtml = (value) => String(value ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

const money = (value) => Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const publicName = (fullName) => {
  const parts = String(fullName || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'Cliente';
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0]}.` : parts[0];
};

const isWebImage = (url) => typeof url === 'string' && /^https?:\/\//i.test(url);

const emailLayout = ({ title, intro, body = '', cta, footnote = '' }) => `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"></head>
<body style="margin:0;padding:0;background:#f7f9fb;font-family:Arial,sans-serif;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f7f9fb;padding:32px 16px;"><tr><td align="center">
<table role="presentation" width="520" cellpadding="0" cellspacing="0" style="max-width:520px;width:100%;background:#ffffff;border-radius:16px;overflow:hidden;">
<tr><td style="background:#061748;padding:20px 28px;color:#ffffff;font-size:18px;font-weight:bold;">Óticas Brasil</td></tr>
<tr><td style="padding:28px;">
<h1 style="margin:0 0 10px;font-size:21px;color:#061748;">${escapeHtml(title)}</h1>
<p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#45464f;">${intro}</p>
${body}
${cta ? `<p style="margin:24px 0 0;"><a href="${escapeHtml(cta.url)}" style="display:inline-block;background:#061748;color:#ffffff;text-decoration:none;font-weight:bold;font-size:14px;padding:13px 26px;border-radius:10px;">${escapeHtml(cta.label)}</a></p>` : ''}
</td></tr>
<tr><td style="padding:16px 28px;background:#f9fafb;font-size:11px;line-height:1.5;color:#8b92a8;">${footnote || 'Você recebeu este e-mail por ter uma conta ou um pedido na loja online da Óticas Brasil.'}</td></tr>
</table></td></tr></table></body></html>`;

const itemsTable = (items) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #eceef0;">${items.map((item) => `
<tr><td style="padding:10px 0;border-bottom:1px solid #eceef0;width:64px;">${isWebImage(item.image) ? `<img src="${escapeHtml(item.image)}" alt="" width="56" height="56" style="display:block;border-radius:8px;object-fit:cover;">` : ''}</td>
<td style="padding:10px 0 10px 12px;border-bottom:1px solid #eceef0;font-size:13px;color:#061748;"><strong>${escapeHtml(item.name)}</strong>${item.quantity > 1 ? ` × ${item.quantity}` : ''}</td>
<td style="padding:10px 0;border-bottom:1px solid #eceef0;font-size:13px;color:#061748;text-align:right;white-space:nowrap;">${item.price !== undefined ? money(item.price) : ''}</td></tr>`).join('')}</table>`;

export const registerEngagement = (app, deps) => {
  const {
    pool,
    redis,
    resend,
    jsonError,
    requireSameOrigin,
    requireCustomer,
    requireAdmin,
    loadStoreState,
    currentProducts,
    getCatalogStock,
    siteUrl,
  } = deps;

  const fromAddress = process.env.EMAIL_FROM || 'Óticas Brasil <no-reply@oticasbrasil.com.br>';

  const sendEmail = async (to, subject, html) => {
    if (!resend) {
      console.warn(`[engajamento] RESEND_API_KEY ausente; e-mail "${subject}" não enviado.`);
      return false;
    }
    const { error } = await resend.emails.send({ from: fromAddress, to, subject, html });
    if (error) throw new Error(error.message || 'Falha no envio do e-mail.');
    return true;
  };

  const activeProducts = async () => {
    const state = await loadStoreState();
    return currentProducts(state).filter((product) => product?.active === true && product.category !== 'acessorios');
  };

  const limitByIp = async (req, res, scope, max, seconds) => {
    const address = String(req.ip || 'unknown').replace(/[^a-z0-9:._-]/gi, '').slice(0, 64);
    const key = `${scope}:${address}`;
    const attempts = await redis.incr(key);
    if (attempts === 1) await redis.expire(key, seconds);
    if (attempts > max) {
      jsonError(res, 429, 'Muitas tentativas. Aguarde alguns minutos e tente novamente.');
      return false;
    }
    return true;
  };

  const reviewSummaries = async () => {
    const { rows } = await pool.query(
      `SELECT product_id, ROUND(AVG(rating)::numeric, 1)::float AS average, COUNT(*)::int AS count
       FROM product_reviews WHERE status = 'approved' GROUP BY product_id`,
    );
    return new Map(rows.map((row) => [row.product_id, { average: row.average, count: row.count }]));
  };

  /* ---------- SEO: dados públicos dos produtos ativos para metadados e sitemap ---------- */

  const seoProduct = (product, summary, stock) => ({
    id: product.id,
    name: product.name,
    brand: product.brand,
    category: product.category,
    price: Number(product.price) || 0,
    image: isWebImage(product.image) ? product.image : null,
    description: product.seoDescription?.trim() || product.description || '',
    seoTitle: product.seoTitle?.trim() || null,
    inStock: stock === undefined ? true : stock > 0,
    rating: summary?.average ?? null,
    reviewCount: summary?.count ?? 0,
  });

  app.get('/api/seo/products', async (_req, res, next) => {
    try {
      const [products, summaries, stock] = await Promise.all([activeProducts(), reviewSummaries(), getCatalogStock()]);
      res.json({
        products: products.map((product) => seoProduct(product, summaries.get(product.id), stock?.get(product.id)?.total)),
      });
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/seo/products/:id', async (req, res, next) => {
    try {
      const product = (await activeProducts()).find((item) => item.id === req.params.id);
      if (!product) return jsonError(res, 404, 'Produto não encontrado.');
      const [summaries, stock] = await Promise.all([reviewSummaries(), getCatalogStock()]);
      res.json({ product: seoProduct(product, summaries.get(product.id), stock?.get(product.id)?.total) });
    } catch (error) {
      next(error);
    }
  });

  /* ---------- Avise-me quando chegar ---------- */

  app.post('/api/store/stock-alerts', requireSameOrigin, async (req, res, next) => {
    try {
      if (!(await limitByIp(req, res, 'stock-alert-attempts', 15, 3600))) return;
      const email = String(req.body?.email || '').trim().toLowerCase().slice(0, 254);
      const productId = String(req.body?.productId || '').slice(0, 120);
      if (!EMAIL.test(email)) return jsonError(res, 400, 'Informe um e-mail válido.');
      const product = (await activeProducts()).find((item) => item.id === productId);
      if (!product) return jsonError(res, 404, 'Produto não encontrado.');
      await pool.query(
        `INSERT INTO stock_alerts (email, product_id) VALUES ($1, $2)
         ON CONFLICT (LOWER(email), product_id) WHERE notified_at IS NULL DO NOTHING`,
        [email, productId],
      );
      res.status(201).json({ ok: true });
    } catch (error) {
      next(error);
    }
  });

  /* ---------- Avaliações ---------- */

  app.get('/api/store/products/:id/reviews', async (req, res, next) => {
    try {
      const productId = String(req.params.id).slice(0, 120);
      const [{ rows }, { rows: summaryRows }] = await Promise.all([
        pool.query(
          `SELECT r.id, r.rating, r.comment, r.created_at, (r.photo IS NOT NULL) AS has_photo, c.name
           FROM product_reviews r JOIN customers c ON c.id = r.customer_id
           WHERE r.product_id = $1 AND r.status = 'approved'
           ORDER BY r.created_at DESC LIMIT 50`,
          [productId],
        ),
        pool.query(
          `SELECT ROUND(AVG(rating)::numeric, 1)::float AS average, COUNT(*)::int AS count
           FROM product_reviews WHERE product_id = $1 AND status = 'approved'`,
          [productId],
        ),
      ]);
      res.json({
        summary: { average: summaryRows[0]?.average || 0, count: summaryRows[0]?.count || 0 },
        reviews: rows.map((row) => ({
          id: row.id,
          rating: row.rating,
          comment: row.comment,
          author: publicName(row.name),
          createdAt: row.created_at,
          photoUrl: row.has_photo ? `/api/store/reviews/${row.id}/photo` : null,
        })),
      });
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/store/reviews/:id/photo', async (req, res, next) => {
    try {
      if (!UUID.test(req.params.id)) return jsonError(res, 404, 'Foto não encontrada.');
      const { rows } = await pool.query(
        `SELECT photo FROM product_reviews WHERE id = $1 AND status = 'approved' AND photo IS NOT NULL`,
        [req.params.id],
      );
      const match = rows[0]?.photo?.match(/^data:(image\/[a-z]+);base64,(.+)$/i);
      if (!match) return jsonError(res, 404, 'Foto não encontrada.');
      res.setHeader('Content-Type', match[1]);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(Buffer.from(match[2], 'base64'));
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/reviews/mine', requireCustomer, async (req, res, next) => {
    try {
      const { rows } = await pool.query(
        `SELECT product_id, rating, status FROM product_reviews WHERE customer_id = $1`,
        [req.session.id],
      );
      res.json({ reviews: rows.map((row) => ({ productId: row.product_id, rating: row.rating, status: row.status })) });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/reviews', requireSameOrigin, requireCustomer, async (req, res, next) => {
    try {
      const productId = String(req.body?.productId || '').slice(0, 120);
      const orderId = String(req.body?.orderId || '');
      const rating = Number(req.body?.rating);
      const comment = String(req.body?.comment || '').trim().slice(0, 1500);
      const photo = req.body?.photo ? String(req.body.photo) : null;
      if (!UUID.test(orderId) || !productId) return jsonError(res, 400, 'Pedido ou produto inválido.');
      if (!Number.isInteger(rating) || rating < 1 || rating > 5) return jsonError(res, 400, 'Escolha de 1 a 5 estrelas.');
      if (photo && (photo.length > MAX_PHOTO_LENGTH || !PHOTO.test(photo))) {
        return jsonError(res, 400, 'A foto deve ser JPG, PNG ou WebP de até 1 MB.');
      }
      const { rows: orderRows } = await pool.query(
        `SELECT o.status FROM orders o
         JOIN order_items i ON i.order_id = o.id
         WHERE o.id = $1 AND o.customer_id = $2 AND i.product_id = $3
         LIMIT 1`,
        [orderId, req.session.id, productId],
      );
      if (!orderRows[0]) return jsonError(res, 404, 'Este produto não está nos seus pedidos.');
      if (!REVIEWABLE_STATUSES.includes(orderRows[0].status)) {
        return jsonError(res, 400, 'Você poderá avaliar assim que o pedido for enviado ou retirado.');
      }
      await pool.query(
        `INSERT INTO product_reviews (product_id, customer_id, order_id, rating, comment, photo)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (customer_id, product_id) DO UPDATE
           SET order_id = EXCLUDED.order_id, rating = EXCLUDED.rating, comment = EXCLUDED.comment,
               photo = EXCLUDED.photo, status = 'pending', updated_at = NOW()`,
        [productId, req.session.id, orderId, rating, comment, photo],
      );
      res.status(201).json({ ok: true, status: 'pending' });
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/admin/reviews', requireAdmin('catalog'), async (req, res, next) => {
    try {
      const status = ['pending', 'approved', 'rejected'].includes(req.query.status) ? req.query.status : 'pending';
      const { rows } = await pool.query(
        `SELECT r.id, r.product_id, r.rating, r.comment, r.photo, r.status, r.created_at,
                c.name AS customer_name, c.email AS customer_email
         FROM product_reviews r JOIN customers c ON c.id = r.customer_id
         WHERE r.status = $1
         ORDER BY r.created_at DESC LIMIT 200`,
        [status],
      );
      const names = new Map(currentProducts(await loadStoreState()).map((product) => [product.id, product.name]));
      res.json({
        reviews: rows.map((row) => ({
          id: row.id,
          productId: row.product_id,
          productName: names.get(row.product_id) || row.product_id,
          rating: row.rating,
          comment: row.comment,
          photo: row.photo,
          status: row.status,
          createdAt: row.created_at,
          customerName: row.customer_name,
          customerEmail: row.customer_email,
        })),
      });
    } catch (error) {
      next(error);
    }
  });

  app.patch('/api/admin/reviews/:id', requireSameOrigin, requireAdmin('catalog'), async (req, res, next) => {
    try {
      if (!UUID.test(req.params.id)) return jsonError(res, 400, 'Avaliação inválida.');
      const status = req.body?.status;
      if (!['approved', 'rejected', 'pending'].includes(status)) return jsonError(res, 400, 'Situação inválida.');
      const { rows } = await pool.query(
        `UPDATE product_reviews SET status = $1, updated_at = NOW() WHERE id = $2 RETURNING id, status`,
        [status, req.params.id],
      );
      if (!rows[0]) return jsonError(res, 404, 'Avaliação não encontrada.');
      await pool.query(
        `INSERT INTO audit_log (actor_id, actor_name, action, entity, entity_id, details)
         VALUES ($1, $2, $3, 'review', $4, $5::jsonb)`,
        [req.admin.id, req.admin.name, `review.${status}`, rows[0].id, JSON.stringify({ status })],
      );
      res.json({ review: rows[0] });
    } catch (error) {
      next(error);
    }
  });

  /* ---------- Rotinas em segundo plano ---------- */

  const productLookup = async () => new Map(currentProducts(await loadStoreState()).map((product) => [product.id, product]));

  /* Carrinho parado há mais de 3 horas (até 3 dias), sem pedido depois dele: um lembrete a cada 7 dias */
  const remindAbandonedCarts = async () => {
    const { rows } = await pool.query(
      `SELECT c.customer_id, c.items, c.updated_at, cu.name, cu.email
       FROM carts c JOIN customers cu ON cu.id = c.customer_id
       WHERE jsonb_array_length(c.items) > 0
         AND c.updated_at < NOW() - INTERVAL '3 hours'
         AND c.updated_at > NOW() - INTERVAL '3 days'
         AND (c.reminder_sent_at IS NULL OR c.reminder_sent_at < NOW() - INTERVAL '7 days')
         AND cu.blocked = FALSE
         AND NOT EXISTS (
           SELECT 1 FROM orders o WHERE o.customer_id = c.customer_id AND o.created_at > c.updated_at - INTERVAL '10 minutes'
         )
       LIMIT 50`,
    );
    if (!rows.length) return;
    const products = await productLookup();
    for (const cart of rows) {
      const items = (Array.isArray(cart.items) ? cart.items : [])
        .map((item) => ({ item, product: products.get(item.productId) }))
        .filter(({ product }) => product?.active === true)
        .map(({ item, product }) => ({ name: product.name, image: product.image, price: Number(product.price) * item.quantity, quantity: item.quantity }));
      // Marca antes de enviar: se o envio falhar, não insiste em loop a cada rodada
      const { rowCount } = await pool.query(
        `UPDATE carts SET reminder_sent_at = NOW()
         WHERE customer_id = $1 AND updated_at = $2`,
        [cart.customer_id, cart.updated_at],
      );
      if (!rowCount || !items.length) continue;
      const firstName = String(cart.name || '').split(' ')[0] || 'Olá';
      await sendEmail(
        cart.email,
        'Seus óculos ainda estão esperando por você',
        emailLayout({
          title: `${escapeHtml(firstName)}, você esqueceu algo na sacola`,
          intro: 'Guardamos os itens que você escolheu. Finalize quando quiser — o estoque é limitado.',
          body: itemsTable(items),
          cta: { label: 'Finalizar minha compra', url: `${siteUrl}/checkout` },
          footnote: 'Você recebeu este lembrete porque deixou itens na sacola da loja online da Óticas Brasil. Enviamos no máximo um lembrete por semana.',
        }),
      ).catch((error) => console.error('[carrinho-abandonado] Falha ao enviar:', error.message));
    }
  };

  /* Produto voltou ao estoque (soma de todas as lojas no ERP): avisa quem pediu */
  const notifyBackInStock = async () => {
    const { rows } = await pool.query(
      `SELECT id, email, product_id FROM stock_alerts WHERE notified_at IS NULL ORDER BY created_at LIMIT 500`,
    );
    if (!rows.length) return;
    const stock = await getCatalogStock();
    if (!stock) return;
    const products = await productLookup();
    for (const alert of rows) {
      const product = products.get(alert.product_id);
      const available = stock.get(alert.product_id)?.total || 0;
      if (!product || product.active !== true || available <= 0) continue;
      const { rowCount } = await pool.query(
        'UPDATE stock_alerts SET notified_at = NOW() WHERE id = $1 AND notified_at IS NULL',
        [alert.id],
      );
      if (!rowCount) continue;
      await sendEmail(
        alert.email,
        `Chegou: ${product.name}`,
        emailLayout({
          title: 'O produto que você queria chegou',
          intro: `Boa notícia: <strong>${escapeHtml(product.name)}</strong> está disponível de novo na Óticas Brasil.`,
          body: itemsTable([{ name: product.name, image: product.image, price: Number(product.price), quantity: 1 }]),
          cta: { label: 'Ver produto', url: `${siteUrl}/produto/${encodeURIComponent(product.id)}` },
          footnote: 'Você recebeu este e-mail porque pediu para ser avisado quando este produto chegasse. Este é um aviso único.',
        }),
      ).catch((error) => console.error('[avise-me] Falha ao enviar:', error.message));
    }
  };

  /* Pedido enviado, pronto para retirada ou concluído: avisa o cliente uma vez por mudança */
  const notifyOrderStatus = async () => {
    const { rows } = await pool.query(
      `SELECT o.id, o.status, o.payment_method, o.delivery_method, o.tracking_code, o.address, c.name, c.email,
              COALESCE(json_agg(json_build_object(
                'name', i.product_snapshot->>'name',
                'image', i.product_snapshot->>'image',
                'quantity', i.quantity,
                'price', i.unit_price * i.quantity
              )) FILTER (WHERE i.id IS NOT NULL), '[]'::json) AS items
       FROM orders o
       JOIN customers c ON c.id = o.customer_id
       LEFT JOIN order_items i ON i.order_id = o.id
       WHERE (o.status IN ('payment_confirmed', 'processing', 'shipped', 'completed', 'canceled')
              OR (o.status = 'awaiting_payment' AND o.payment_status = 'pending'))
         AND o.notified_status IS DISTINCT FROM o.status
         AND o.created_at > NOW() - INTERVAL '60 days'
       GROUP BY o.id, c.name, c.email
       LIMIT 50`,
    );
    for (const order of rows) {
      const { rowCount } = await pool.query(
        'UPDATE orders SET notified_status = $1 WHERE id = $2 AND notified_status IS DISTINCT FROM $1',
        [order.status, order.id],
      );
      if (!rowCount) continue;
      const shortId = order.id.slice(0, 8).toUpperCase();
      const firstName = String(order.name || '').split(' ')[0] || 'Olá';
      const pickup = order.delivery_method === 'boutique';
      const store = order.address?.pickupStore;
      let message;
      if (order.status === 'awaiting_payment') {
        message = {
          subject: `Recebemos seu pedido #${shortId}`,
          title: `${firstName}, recebemos seu pedido`,
          intro: `Seu pedido <strong>#${shortId}</strong> está reservado e aguardando o pagamento${order.payment_method === 'pix' ? ' via Pix' : order.payment_method === 'boleto' ? ' do boleto' : ''}. O QR Code ou o boleto ficam disponíveis em Minha conta.`,
          cta: { label: 'Ver pagamento', url: `${siteUrl}/minhas-compras?pedido=${order.id}` },
        };
      } else if (order.status === 'payment_confirmed') {
        message = {
          subject: `Pagamento aprovado - pedido #${shortId}`,
          title: `${firstName}, pagamento aprovado!`,
          intro: `O pagamento do pedido <strong>#${shortId}</strong> foi confirmado. Agora é com a gente: já estamos preparando tudo.`,
          cta: { label: 'Acompanhar pedido', url: `${siteUrl}/minhas-compras?pedido=${order.id}` },
        };
      } else if (order.status === 'processing') {
        message = {
          subject: `Pedido #${shortId} em preparação`,
          title: `${firstName}, seu pedido está em preparação`,
          intro: `Nossa equipe já está separando e conferindo o pedido <strong>#${shortId}</strong>. Avisamos assim que ele ${pickup ? 'estiver pronto para retirada' : 'for enviado'}.`,
          cta: { label: 'Acompanhar pedido', url: `${siteUrl}/minhas-compras?pedido=${order.id}` },
        };
      } else if (order.status === 'canceled') {
        message = {
          subject: `Pedido #${shortId} cancelado`,
          title: `${firstName}, seu pedido foi cancelado`,
          intro: `O pedido <strong>#${shortId}</strong> foi cancelado. Se o pagamento já tinha sido feito, o estorno é feito pela mesma forma de pagamento. Qualquer dúvida, fale com a gente.`,
          cta: { label: 'Ver meus pedidos', url: `${siteUrl}/minhas-compras?pedido=${order.id}` },
        };
      } else if (order.status === 'shipped' && pickup) {
        message = {
          subject: `Pedido #${shortId} pronto para retirada`,
          title: `${firstName}, seu pedido está pronto`,
          intro: `Seu pedido <strong>#${shortId}</strong> já pode ser retirado${store?.label ? ` na <strong>${escapeHtml(store.label)}</strong>` : ' na loja escolhida'}. Leve um documento com foto.`,
          cta: { label: 'Acompanhar pedido', url: `${siteUrl}/minhas-compras?pedido=${order.id}` },
        };
      } else if (order.status === 'shipped') {
        message = {
          subject: `Pedido #${shortId} enviado`,
          title: `${firstName}, seu pedido saiu para entrega`,
          intro: order.tracking_code
            ? `Seu pedido <strong>#${shortId}</strong> foi enviado. Código de rastreio: <strong>${escapeHtml(order.tracking_code)}</strong>.`
            : `Seu pedido <strong>#${shortId}</strong> foi enviado e logo chega até você.`,
          cta: order.tracking_code
            ? { label: 'Rastrear nos Correios', url: 'https://rastreamento.correios.com.br/app/index.php' }
            : { label: 'Acompanhar pedido', url: `${siteUrl}/minhas-compras?pedido=${order.id}` },
        };
      } else {
        message = {
          subject: `Como ficaram seus óculos? Pedido #${shortId}`,
          title: `${firstName}, conta pra gente o que achou`,
          intro: `Seu pedido <strong>#${shortId}</strong> foi concluído. Sua avaliação (com foto, se quiser) ajuda outros clientes a escolher.`,
          cta: { label: 'Avaliar meus produtos', url: `${siteUrl}/minhas-compras?pedido=${order.id}` },
        };
      }
      await sendEmail(
        order.email,
        message.subject,
        emailLayout({ title: message.title, intro: message.intro, body: itemsTable(order.items || []), cta: message.cta }),
      ).catch((error) => console.error('[pedido] Falha ao enviar aviso:', error.message));
    }
  };

  const runWorkers = async () => {
    // Uma rodada por vez, mesmo com mais de uma instância da aplicação
    const locked = await redis.set('engagement:worker-lock', String(Date.now()), { condition: 'NX', expiration: { type: 'EX', value: 540 } }).catch(() => null);
    if (!locked) return;
    for (const [name, task] of [
      ['avise-me', notifyBackInStock],
      ['carrinho-abandonado', remindAbandonedCarts],
    ]) {
      try {
        await task();
      } catch (error) {
        console.error(`[engajamento:${name}] Falha na rotina:`, error.message);
      }
    }
  };

  /* Avisos de pedido saem em até 1 minuto (rodada curta e separada dos lembretes) */
  const runOrderNotifications = async () => {
    const locked = await redis.set('engagement:order-notify-lock', String(Date.now()), { condition: 'NX', expiration: { type: 'EX', value: 50 } }).catch(() => null);
    if (!locked) return;
    await notifyOrderStatus().catch((error) => console.error('[engajamento:pedido] Falha na rotina:', error.message));
  };

  return {
    sendEmail,
    emailLayout,
    escapeHtml,
    limitByIp,
    publicName,
    start: () => {
      setTimeout(() => void runWorkers(), 60 * 1000);
      setInterval(() => void runWorkers(), WORKER_INTERVAL_MS);
      setInterval(() => void runOrderNotifications(), 60 * 1000);
    },
  };
};
