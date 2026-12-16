import { randomUUID, timingSafeEqual } from 'node:crypto';
import { CRM_CUSTOMER_ID } from './guests.js';

const crmApiUrl = process.env.CRM_API_URL?.trim().replace(/\/+$/, '') || '';
const integrationSecret = process.env.INTEGRATION_SHARED_SECRET || '';

export const integrationConfigured = Boolean(crmApiUrl && integrationSecret);

export const validateIntegrationConfig = () => {
  if (Boolean(crmApiUrl) !== Boolean(integrationSecret)) {
    throw new Error('Configure CRM_API_URL e INTEGRATION_SHARED_SECRET juntos para habilitar a integração.');
  }
};

export const integrationSecretMatches = (authorization) => {
  if (!integrationSecret || typeof authorization !== 'string') return false;
  const match = authorization.match(/^Bearer (.+)$/i);
  if (!match) return false;
  const provided = Buffer.from(match[1]);
  const expected = Buffer.from(integrationSecret);
  return provided.length === expected.length && timingSafeEqual(provided, expected);
};

export const enqueueIntegrationEvent = async (queryable, eventType, data) => {
  if (!integrationConfigured) return;
  await queryable.query(
    `INSERT INTO integration_outbox (event_id, event_type, payload)
     VALUES ($1, $2, $3::jsonb)`,
    [randomUUID(), eventType, JSON.stringify(data)],
  );
};

/* WhatsApp só entre 8h e 21h (Brasília); fora disso o lembrete espera a próxima janela */
const isReminderHour = () => {
  const hour = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', hour: 'numeric', hourCycle: 'h23' }).format(new Date()));
  return hour >= 8 && hour < 21;
};

const enqueuePixReminders = async (pool) => {
  if (!isReminderHour()) return;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `SELECT o.id, o.status, o.payment_status, o.payment_method, o.total, o.created_at,
              COALESCE(o.pix_expires_at, o.created_at + INTERVAL '24 hours') AS pix_expires_at,
              o.pix_reminder_before_sent_at, o.pix_reminder_after_sent_at,
              ${CRM_CUSTOMER_ID} AS customer_id, c.name AS customer_name, c.email AS customer_email,
              c.phone AS customer_phone, c.updated_at AS customer_updated_at
       FROM orders o
       JOIN customers c ON c.id = o.customer_id
       WHERE o.payment_method = 'pix'
         AND o.status = 'awaiting_payment'
         AND o.payment_status IN ('pending', 'overdue')
         AND (
           (o.pix_reminder_before_sent_at IS NULL
             AND COALESCE(o.pix_expires_at, o.created_at + INTERVAL '24 hours') > NOW()
             AND COALESCE(o.pix_expires_at, o.created_at + INTERVAL '24 hours') <= NOW() + INTERVAL '2 hours')
           OR
           (o.pix_reminder_after_sent_at IS NULL
             -- Só Pix vencido há menos de um dia: pedido antigo não recebe cobrança
             AND COALESCE(o.pix_expires_at, o.created_at + INTERVAL '24 hours') <= NOW()
             AND COALESCE(o.pix_expires_at, o.created_at + INTERVAL '24 hours') > NOW() - INTERVAL '24 hours')
         )
       ORDER BY COALESCE(o.pix_expires_at, o.created_at + INTERVAL '24 hours')
       FOR UPDATE OF o SKIP LOCKED
       LIMIT 50`,
    );

    for (const order of rows) {
      const reminder = new Date(order.pix_expires_at) <= new Date() ? 'after' : 'before';
      const timestampColumn = reminder === 'before' ? 'pix_reminder_before_sent_at' : 'pix_reminder_after_sent_at';
      const { rowCount } = await client.query(
        `UPDATE orders SET ${timestampColumn} = NOW()
         WHERE id = $1 AND ${timestampColumn} IS NULL`,
        [order.id],
      );
      if (!rowCount) continue;
      await enqueueIntegrationEvent(client, 'order.pix_reminder', {
        reminder,
        order: {
          id: order.id,
          status: order.status,
          paymentStatus: order.payment_status,
          paymentMethod: order.payment_method,
          total: Number(order.total),
          createdAt: order.created_at,
          pixExpiresAt: order.pix_expires_at,
        },
        customer: {
          customerId: order.customer_id,
          sourceUpdatedAt: order.customer_updated_at,
          name: order.customer_name,
          email: order.customer_email,
          phone: order.customer_phone,
        },
      });
    }

    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
};

export const enqueueHistoricalSync = async (pool, promotions, products) => {
  if (!integrationConfigured) throw new Error('A integração com o CRM não está configurada.');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const customers = await client.query(
      `INSERT INTO integration_outbox (event_id, event_type, payload)
       SELECT gen_random_uuid(), 'customer.upsert',
              jsonb_build_object(
                'customerId', c.id, 'sourceUpdatedAt', c.updated_at, 'name', c.name,
                'email', c.email, 'phone', c.phone, 'cpf', c.cpf, 'address', c.address
              )
       FROM customers c
       WHERE NOT c.guest`,
    );
    const carts = await client.query(
      `INSERT INTO integration_outbox (event_id, event_type, payload)
       SELECT gen_random_uuid(), 'cart.upsert',
              jsonb_build_object(
                'customerId', c.id, 'updatedAt', cart.updated_at,
                'items', COALESCE(jsonb_agg(
                  cart_item.value || jsonb_build_object(
                    'name', COALESCE(product.value->>'name', cart_item.value->>'productId'),
                    'unitPrice', CASE
                      WHEN product.value->>'price' ~ '^-?[0-9]+([.][0-9]+)?$'
                      THEN (product.value->>'price')::numeric
                      ELSE 0
                    END
                  )
                ) FILTER (WHERE cart_item.value IS NOT NULL), '[]'::jsonb),
                'total', ROUND(COALESCE(SUM(
                  CASE
                    WHEN product.value->>'price' ~ '^-?[0-9]+([.][0-9]+)?$'
                      AND cart_item.value->>'quantity' ~ '^[0-9]+$'
                    THEN (product.value->>'price')::numeric * (cart_item.value->>'quantity')::numeric
                    ELSE 0
                  END
                ), 0), 2),
                'customer', jsonb_build_object(
                  'customerId', c.id, 'sourceUpdatedAt', c.updated_at, 'name', c.name,
                  'email', c.email, 'phone', c.phone, 'cpf', c.cpf, 'address', c.address
                )
              )
       FROM carts cart
       JOIN customers c ON c.id = cart.customer_id
       LEFT JOIN LATERAL jsonb_array_elements(cart.items) AS cart_item(value) ON TRUE
       LEFT JOIN LATERAL (
         SELECT catalog.value
         FROM jsonb_array_elements($1::jsonb) AS catalog(value)
         WHERE catalog.value->>'id' = cart_item.value->>'productId'
         LIMIT 1
       ) AS product ON TRUE
       GROUP BY c.id, cart.updated_at`,
      [JSON.stringify(products.map(({ id, name, price }) => ({ id, name, price })))],
    );
    const orders = await client.query(
      `INSERT INTO integration_outbox (event_id, event_type, payload)
       SELECT gen_random_uuid(), 'order.upsert',
              jsonb_build_object(
                'order', jsonb_build_object(
                  'id', o.id, 'status', o.status, 'paymentStatus', o.payment_status,
                  'paymentMethod', o.payment_method, 'deliveryMethod', o.delivery_method,
                  'address', o.address, 'subtotal', o.subtotal, 'discount', o.discount,
                  'total', o.total, 'couponCode', o.coupon_code, 'trackingCode', o.tracking_code,
                  'createdAt', o.created_at, 'updatedAt', o.updated_at,
                  'items', COALESCE(jsonb_agg(jsonb_build_object(
                    'productId', i.product_id,
                    'product', jsonb_build_object(
                      'name', i.product_snapshot->>'name',
                      'image', CASE WHEN i.product_snapshot->>'image' LIKE 'data:%' THEN '' ELSE i.product_snapshot->>'image' END,
                      'category', i.product_snapshot->>'category',
                      'selectedOptions', COALESCE(i.product_snapshot->'selectedOptions', '{}'::jsonb)
                    ),
                    'quantity', i.quantity,
                    'unitPrice', i.unit_price
                  )) FILTER (WHERE i.id IS NOT NULL), '[]'::jsonb)
                ),
                'customer', jsonb_build_object(
                  'customerId', ${CRM_CUSTOMER_ID}, 'sourceUpdatedAt', c.updated_at, 'name', c.name,
                  'email', c.email, 'phone', c.phone, 'cpf', c.cpf, 'address', c.address
                )
              )
       FROM orders o
       JOIN customers c ON c.id = o.customer_id
       LEFT JOIN order_items i ON i.order_id = o.id
       GROUP BY o.id, c.id`,
    );
    await enqueueIntegrationEvent(client, 'promotions.snapshot', promotions);
    await client.query('COMMIT');
    return { customers: customers.rowCount, carts: carts.rowCount, orders: orders.rowCount };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
};

const deliverNextEvent = async (pool) => {
  const { rows } = await pool.query(
    `UPDATE integration_outbox
     SET attempts = attempts + 1, locked_until = NOW() + INTERVAL '30 seconds'
     WHERE id = (
       SELECT id FROM integration_outbox
       WHERE delivered_at IS NULL
         AND next_attempt_at <= NOW()
         AND (locked_until IS NULL OR locked_until <= NOW())
       ORDER BY id
       FOR UPDATE SKIP LOCKED
       LIMIT 1
     )
     RETURNING id, event_id, event_type, payload, attempts`,
  );
  const event = rows[0];
  if (!event) return false;

  try {
    if (event.event_type === 'order.pix_reminder') {
      const orderId = event.payload?.order?.id;
      const reminder = event.payload?.reminder;
      const { rows: currentRows } = await pool.query(
        `SELECT status, payment_status, payment_method,
                COALESCE(pix_expires_at, created_at + INTERVAL '24 hours') AS pix_expires_at
         FROM orders WHERE id = $1`,
        [orderId],
      );
      const current = currentRows[0];
      const expired = current && new Date(current.pix_expires_at) <= new Date();
      const stillEligible = process.env.PIX_WHATSAPP_REMINDERS_ENABLED === 'true'
        && current?.payment_method === 'pix'
        && current.status === 'awaiting_payment'
        && ['pending', 'overdue'].includes(current.payment_status)
        && (reminder === 'after' ? expired : reminder === 'before' && !expired);
      if (!stillEligible) {
        await pool.query(
          `UPDATE integration_outbox
           SET delivered_at = NOW(), locked_until = NULL, last_error = NULL
           WHERE id = $1`,
          [event.id],
        );
        return true;
      }
    }

    const response = await fetch(`${crmApiUrl}/api/integrations/ecommerce/events`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${integrationSecret}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        eventId: event.event_id,
        type: event.event_type,
        data: event.payload,
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error(`CRM respondeu HTTP ${response.status}.`);
    await pool.query(
      `UPDATE integration_outbox
       SET delivered_at = NOW(), locked_until = NULL, last_error = NULL
       WHERE id = $1`,
      [event.id],
    );
  } catch (error) {
    const retrySeconds = Math.min(1800, 2 ** Math.min(Number(event.attempts) + 1, 10));
    const message = error instanceof Error ? error.message.slice(0, 500) : 'Falha desconhecida ao enviar evento.';
    await pool.query(
      `UPDATE integration_outbox
       SET next_attempt_at = NOW() + ($2 * INTERVAL '1 second'),
           locked_until = NULL,
           last_error = $3
       WHERE id = $1`,
      [event.id, retrySeconds, message],
    );
    console.error(`Falha ao sincronizar evento ${event.event_id}: ${message}`);
  }
  return true;
};

/* Login do painel com o usuário do CRM. body: { email, password } (confere a senha) ou { userId } (revalida).
   Devolve { status, data }; status 0 = CRM fora do ar ou integração desligada. */
export const crmAdminAuth = async (body) => {
  if (!integrationConfigured) return { status: 0, data: null };
  try {
    const response = await fetch(`${crmApiUrl}/api/integrations/ecommerce/admin-auth`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${integrationSecret}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
    return { status: response.status, data: await response.json().catch(() => null) };
  } catch (error) {
    console.error('[admin:crm] falha ao falar com o CRM:', error.message);
    return { status: 0, data: null };
  }
};

/* Recorrência no VMSet e situação do crediário de quem pediu aviso; null = CRM fora do ar ou sem essa consulta */
export const crmCustomerProfile = async (identity) => {
  if (!integrationConfigured) return null;
  try {
    const response = await fetch(`${crmApiUrl}/api/integrations/ecommerce/customer-profile`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${integrationSecret}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(identity),
      redirect: 'manual',
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } catch (error) {
    console.error('[avisos:crm] falha ao consultar o cliente no CRM:', error.message);
    return null;
  }
};

/* Óculos e armações vendidos nas lojas físicas nos últimos 90 dias, por código do VM7; null = CRM fora do ar */
export const crmSalesRanking = async () => {
  if (!integrationConfigured) return null;
  const response = await fetch(`${crmApiUrl}/api/integrations/ecommerce/sales-ranking`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${integrationSecret}`, 'Content-Type': 'application/json' },
    body: '{}',
    redirect: 'manual',
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const { sales } = await response.json();
  return Array.isArray(sales) ? sales : null;
};

/* Preço do mesmo produto em outras lojas da internet (o CRM pesquisa e guarda por um dia); null = não deu para pesquisar */
export const crmMarketPrice = async (product) => {
  if (!integrationConfigured) return null;
  try {
    const response = await fetch(`${crmApiUrl}/api/integrations/ecommerce/market-price`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${integrationSecret}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(product),
      redirect: 'manual',
      signal: AbortSignal.timeout(45000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return (await response.json()).market ?? null;
  } catch (error) {
    console.error('[avisos:crm] falha ao pesquisar o preço na internet:', error.message);
    return null;
  }
};

export const startIntegrationWorker = (pool) => {
  if (!integrationConfigured) {
    console.warn('Integração com o CRM desabilitada; configure CRM_API_URL e INTEGRATION_SHARED_SECRET.');
    return () => {};
  }

  let running = false;
  const drain = async () => {
    if (running) return;
    running = true;
    try {
      for (let count = 0; count < 20; count++) {
        if (!(await deliverNextEvent(pool))) break;
      }
    } catch (error) {
      console.error('Falha ao processar a fila de integração com o CRM:', error);
    } finally {
      running = false;
    }
  };

  const timer = setInterval(() => void drain(), 2000);
  timer.unref();
  void drain();
  return () => clearInterval(timer);
};

export const startPixReminderWorker = (pool) => {
  if (process.env.PIX_WHATSAPP_REMINDERS_ENABLED !== 'true') {
    console.info('Lembretes Pix por WhatsApp desativados; habilite PIX_WHATSAPP_REMINDERS_ENABLED após aprovação e validação.');
    return () => {};
  }
  if (!integrationConfigured) {
    console.warn('Lembretes Pix não iniciados: a integração com o CRM não está configurada.');
    return () => {};
  }

  let running = false;
  const scan = async () => {
    if (running) return;
    running = true;
    try {
      await enqueuePixReminders(pool);
    } catch (error) {
      console.error('Falha ao agendar lembretes Pix:', error);
    } finally {
      running = false;
    }
  };
  const timer = setInterval(() => void scan(), 60_000);
  timer.unref();
  void scan();
  return () => clearInterval(timer);
};
