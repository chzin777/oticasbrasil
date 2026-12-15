import { randomBytes } from 'node:crypto';

/* Compra sem cadastro
   - Cada visitante que compra ganha um registro próprio em customers com guest = TRUE. Assim pedido, e-mails, Asaas,
     etiqueta e CRM funcionam igual, e nenhuma conta existente é lida ou alterada, mesmo com o mesmo e-mail.
   - O pedido do visitante tem um código secreto (orders.access_token), que vai no link do e-mail e abre só aquele pedido.
   - Quando a pessoa comprova que é dona do e-mail (código do cadastro ou Google), os pedidos passam para a conta dela. */

export const newAccessToken = () => randomBytes(24).toString('base64url');

/* Mesmo comprador: a própria conta/visitante ou qualquer cadastro com o mesmo CPF. `param` é o marcador do id ($1, $2...) */
export const sameBuyer = (param) => `customer_id IN (
  SELECT s.id FROM customers s
   WHERE s.id = ${param}::uuid OR s.cpf = (SELECT b.cpf FROM customers b WHERE b.id = ${param}::uuid))`;

/* Id do cliente para o CRM (`c` = customers): visitante com CPF já conhecido entra no contato que já existe, sem duplicar */
export const CRM_CUSTOMER_ID = `COALESCE((
  SELECT s.id FROM customers s WHERE c.guest AND s.cpf = c.cpf ORDER BY s.guest, s.created_at LIMIT 1), c.id)`;

/* Link para o cliente abrir o pedido: visitante usa o código secreto (depois do #, que não vai para logs nem outros sites) */
export const orderLink = (siteUrl, orderId, accessToken) => (accessToken
  ? `${siteUrl}/pedido/${orderId}#t=${accessToken}`
  : `${siteUrl}/minhas-compras?pedido=${orderId}`);

/* Cadastro novo com e-mail confirmado: o registro de visitante mais antigo com esse e-mail vira a conta
   (mantém o vínculo com o CRM e o Asaas). Devolve null quando não há visitante ou já existe conta. */
export const promoteGuest = async (client, email, { passwordHash = null, googleSub = null, name = null, cpf = null, phone = null } = {}) => {
  const { rows } = await client.query(
    `UPDATE customers
        SET guest = FALSE, email_verified = TRUE, updated_at = NOW(),
            password_hash = $2, google_sub = COALESCE($3, google_sub),
            name = COALESCE($4, name), cpf = COALESCE($5, cpf), phone = COALESCE($6, phone)
      WHERE id = (SELECT id FROM customers
                   WHERE guest AND NOT blocked AND email = $1
                   ORDER BY (cpf IS NOT DISTINCT FROM $5) DESC, created_at
                   LIMIT 1 FOR UPDATE)
        AND NOT EXISTS (SELECT 1 FROM customers a WHERE NOT a.guest AND a.email = $1)
      RETURNING id, email, google_sub, name, cpf, phone, address, blocked, updated_at`,
    [email, passwordHash, googleSub, name, cpf, phone],
  );
  return rows[0] || null;
};

/* Passa para a conta tudo o que foi comprado sem cadastro com esse e-mail. Só chamar com e-mail confirmado.
   Devolve os pedidos alterados, para avisar o CRM. */
export const claimGuestOrders = async (client, accountId, email) => {
  const { rows: guests } = await client.query(
    'SELECT id FROM customers WHERE guest AND NOT blocked AND email = $1 FOR UPDATE',
    [email],
  );
  const ids = guests.map((row) => row.id);
  // O link secreto deixa de valer: dali em diante o pedido abre só pela conta
  const { rows: orders } = await client.query(
    `UPDATE orders SET customer_id = $1, access_token = NULL
      WHERE customer_id = ANY($2::uuid[]) OR (customer_id = $1 AND access_token IS NOT NULL)
      RETURNING id`,
    [accountId, ids],
  );
  if (ids.length) {
    // Conta sem CPF ou telefone (ex.: criada pelo Google) fica com os da compra: a etiqueta dos Correios precisa deles
    await client.query(
      `UPDATE customers a
          SET cpf = COALESCE(NULLIF(a.cpf, ''), g.cpf), phone = COALESCE(NULLIF(a.phone, ''), g.phone), updated_at = NOW()
         FROM (SELECT cpf, phone FROM customers WHERE id = ANY($2::uuid[]) ORDER BY created_at DESC LIMIT 1) g
        WHERE a.id = $1 AND (COALESCE(a.cpf, '') = '' OR COALESCE(a.phone, '') = '')`,
      [accountId, ids],
    );
    await client.query('UPDATE return_requests SET customer_id = $1 WHERE customer_id = ANY($2::uuid[])', [accountId, ids]);
    await client.query('UPDATE referral_rewards SET referred_customer_id = $1 WHERE referred_customer_id = ANY($2::uuid[])', [accountId, ids]);
    for (const guestId of ids) {
      await client.query(
        `UPDATE product_reviews r SET customer_id = $1
          WHERE r.customer_id = $2
            AND NOT EXISTS (SELECT 1 FROM product_reviews m WHERE m.customer_id = $1 AND m.product_id = r.product_id)`,
        [accountId, guestId],
      );
    }
    await client.query('DELETE FROM customers WHERE guest AND id = ANY($1::uuid[])', [ids]);
  }
  return orders.map((row) => row.id);
};

/* Visitante que não chegou a fechar pedido (cartão recusado, desistência): os dados são apagados depois de 7 dias */
export const removeIdleGuests = async (pool) => {
  const { rowCount } = await pool.query(
    `DELETE FROM customers c
      WHERE c.guest AND NOT c.blocked AND c.updated_at < NOW() - INTERVAL '7 days'
        AND NOT EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.id)`,
  );
  return rowCount;
};
