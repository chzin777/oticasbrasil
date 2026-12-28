CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT,
  google_sub TEXT UNIQUE,
  name TEXT NOT NULL,
  cpf TEXT,
  phone TEXT,
  address JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS admin_credentials (
  id SMALLINT PRIMARY KEY CHECK (id = 1),
  email TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS store_state (
  id SMALLINT PRIMARY KEY CHECK (id = 1),
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS store_state_history (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  data JSONB NOT NULL,
  actor_id UUID,
  actor_name TEXT,
  saved_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS integration_outbox (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_id UUID NOT NULL UNIQUE,
  event_type TEXT NOT NULL,
  payload JSONB NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  locked_until TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS integration_outbox_pending_idx
  ON integration_outbox (next_attempt_at, id)
  WHERE delivered_at IS NULL;

CREATE TABLE IF NOT EXISTS integration_inbox (
  event_id UUID PRIMARY KEY,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS email_verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL,
  code TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS email_verifications_lookup_idx
  ON email_verifications (email, code)
  WHERE used_at IS NULL;

CREATE TABLE IF NOT EXISTS carts (
  customer_id UUID PRIMARY KEY REFERENCES customers(id) ON DELETE CASCADE,
  items JSONB NOT NULL DEFAULT '[]'::JSONB,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES customers(id),
  status TEXT NOT NULL DEFAULT 'awaiting_payment',
  payment_status TEXT NOT NULL DEFAULT 'demo_unpaid',
  payment_method TEXT NOT NULL,
  delivery_method TEXT NOT NULL,
  address JSONB NOT NULL,
  prescription JSONB,
  coupon_code TEXT,
  subtotal NUMERIC(12, 2) NOT NULL,
  discount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  total NUMERIC(12, 2) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS order_items (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL,
  product_snapshot JSONB NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price NUMERIC(12, 2) NOT NULL
);
CREATE INDEX IF NOT EXISTS order_items_order_idx ON order_items (order_id);

CREATE INDEX IF NOT EXISTS orders_customer_created_idx
  ON orders (customer_id, created_at DESC);

ALTER TABLE customers ADD COLUMN IF NOT EXISTS blocked BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE customers ADD COLUMN IF NOT EXISTS google_sub TEXT UNIQUE;
ALTER TABLE customers ALTER COLUMN password_hash DROP NOT NULL;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS tracking_code TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE TABLE IF NOT EXISTS admin_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('owner', 'manager', 'editor', 'support')),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Senha provisória: obriga criar uma nova no primeiro acesso
ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT FALSE;
UPDATE admin_users SET must_change_password = TRUE
WHERE last_login_at IS NULL AND must_change_password = FALSE;

-- Migra o acesso único anterior para o primeiro proprietário
INSERT INTO admin_users (name, email, password_hash, role)
SELECT 'Administrador', email, password_hash, 'owner'
FROM admin_credentials
WHERE id = 1
ON CONFLICT (email) DO NOTHING;

CREATE TABLE IF NOT EXISTS store_settings (
  id SMALLINT PRIMARY KEY CHECK (id = 1),
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_log (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id UUID,
  actor_name TEXT NOT NULL,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id TEXT,
  details JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS audit_log_created_idx ON audit_log (created_at DESC);

/* ---------- Tags de Produtos (Relacional) ---------- */

CREATE TABLE IF NOT EXISTS product_tags (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#4156b8',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS product_tags_name_lower_idx ON product_tags (LOWER(name));

/* Vínculos de Tags com Produtos (suporta produtos da API/Oracle que não existem na tabela products) */
CREATE TABLE IF NOT EXISTS product_tag_assignments (
  tag_id UUID NOT NULL REFERENCES product_tags(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (tag_id, product_id)
);

CREATE INDEX IF NOT EXISTS product_tag_assignments_product_idx ON product_tag_assignments (product_id);

/* Regras automáticas de tags por atributo (marca, categoria, subcategoria, material, formato) */
CREATE TABLE IF NOT EXISTS product_tag_rules (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tag_id UUID NOT NULL REFERENCES product_tags(id) ON DELETE CASCADE,
  attribute TEXT NOT NULL CHECK (attribute IN ('brand', 'category', 'subcategory', 'material', 'shape')),
  value TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS product_tag_rules_tag_idx ON product_tag_rules (tag_id);
CREATE UNIQUE INDEX IF NOT EXISTS product_tag_rules_unique_idx ON product_tag_rules (tag_id, attribute, LOWER(value));

/* ---------- Políticas de Desconto (Relacional) ---------- */

CREATE TABLE IF NOT EXISTS discount_policies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  trigger_type TEXT NOT NULL CHECK (trigger_type IN (
    'first_purchase', 'new_customer', 'returning_customer', 'birthday',
    'cart_value', 'item_quantity', 'abandoned_cart', 'progressive_time'
  )),
  discount_type TEXT NOT NULL CHECK (discount_type IN ('percentage', 'fixed')),
  discount_value NUMERIC(12, 2) NOT NULL CHECK (discount_value > 0),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  all_products BOOLEAN NOT NULL DEFAULT TRUE,
  duration_value INTEGER,
  duration_unit TEXT CHECK (duration_unit IN ('hours', 'days')),
  value_operator TEXT CHECK (value_operator IN ('minimum', 'maximum', 'between')),
  min_cart_value NUMERIC(12, 2),
  max_cart_value NUMERIC(12, 2),
  quantity_operator TEXT CHECK (quantity_operator IN ('minimum', 'maximum', 'between')),
  min_items INTEGER,
  max_items INTEGER,
  idle_duration_value INTEGER,
  idle_duration_unit TEXT CHECK (idle_duration_unit IN ('hours', 'days')),
  channels TEXT[] NOT NULL DEFAULT '{}',
  progression_steps JSONB NOT NULL DEFAULT '[]'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS discount_policies_active_idx ON discount_policies (active) WHERE active;

/* Vínculos de Políticas com Produtos */
CREATE TABLE IF NOT EXISTS discount_policy_products (
  policy_id UUID NOT NULL REFERENCES discount_policies(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (policy_id, product_id)
);

CREATE INDEX IF NOT EXISTS discount_policy_products_product_idx ON discount_policy_products (product_id);

/* Cargos do painel (mesmo modelo do CRM): cada cargo tem nome, descrição e as telas que libera.
   Os 4 perfis antigos viram cargos do sistema com os mesmos ids, então admin_users.role continua valendo. */
CREATE TABLE IF NOT EXISTS admin_roles (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  permissions TEXT[] NOT NULL DEFAULT '{}',
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS admin_roles_name_idx ON admin_roles (LOWER(name));

INSERT INTO admin_roles (id, name, description, permissions, is_system) VALUES
  ('owner', 'Proprietário', 'Acesso total, incluindo equipe e atividades.', ARRAY['catalog', 'orders', 'customers', 'settings', 'team', 'audit'], TRUE),
  ('manager', 'Gerente', 'Catálogo, pedidos, clientes, configurações e atividades.', ARRAY['catalog', 'orders', 'customers', 'settings', 'audit'], TRUE),
  ('editor', 'Editor de catálogo', 'Produtos, tags, descontos e cupons.', ARRAY['catalog'], TRUE),
  ('support', 'Atendimento', 'Pedidos e clientes.', ARRAY['orders', 'customers'], TRUE)
ON CONFLICT (id) DO NOTHING;

-- Usuário pode ter qualquer cargo cadastrado (não só os 4 fixos)
ALTER TABLE admin_users DROP CONSTRAINT IF EXISTS admin_users_role_check;

-- Login do painel com o usuário do CRM: as permissões vêm do cargo no CRM (Permissões › Painel da loja online)
ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS crm_user_id TEXT;
ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS crm_permissions TEXT[];
CREATE UNIQUE INDEX IF NOT EXISTS admin_users_crm_user_idx ON admin_users (crm_user_id) WHERE crm_user_id IS NOT NULL;
INSERT INTO admin_roles (id, name, description, permissions, is_system) VALUES
  ('crm', 'Conta do CRM', 'Entra com o login do CRM; as permissões são definidas no CRM.', '{}', TRUE)
ON CONFLICT (id) DO NOTHING;

/* ---------- Engajamento: carrinho abandonado, avise-me, avaliações e avisos de pedido ---------- */

ALTER TABLE carts ADD COLUMN IF NOT EXISTS reminder_sent_at TIMESTAMPTZ;
-- Código do link "voltar para a sacola" no e-mail de quem não tem conta
ALTER TABLE carts ADD COLUMN IF NOT EXISTS recovery_token TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS carts_recovery_token_idx ON carts (recovery_token) WHERE recovery_token IS NOT NULL;
-- Última situação do pedido já avisada por e-mail. Na criação da coluna, os pedidos antigos contam como avisados.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema() AND table_name = 'orders' AND column_name = 'notified_status'
  ) THEN
    ALTER TABLE orders ADD COLUMN notified_status TEXT;
    UPDATE orders SET notified_status = status;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS stock_alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL,
  product_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  notified_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS stock_alerts_pending_idx
  ON stock_alerts (LOWER(email), product_id)
  WHERE notified_at IS NULL;

-- "Avise-me" também pelo WhatsApp: o cliente deixa e-mail, celular ou os dois
ALTER TABLE stock_alerts ALTER COLUMN email DROP NOT NULL;
ALTER TABLE stock_alerts ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE stock_alerts ADD COLUMN IF NOT EXISTS name TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS stock_alerts_pending_phone_idx
  ON stock_alerts (phone, product_id)
  WHERE notified_at IS NULL AND phone IS NOT NULL AND email IS NULL;

CREATE TABLE IF NOT EXISTS product_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id TEXT NOT NULL,
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  order_id UUID REFERENCES orders(id) ON DELETE SET NULL,
  rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT NOT NULL DEFAULT '',
  photo TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS product_reviews_customer_product_idx ON product_reviews (customer_id, product_id);
CREATE INDEX IF NOT EXISTS product_reviews_approved_idx ON product_reviews (product_id, created_at DESC) WHERE status = 'approved';

-- Pagamento via Asaas
ALTER TABLE customers ADD COLUMN IF NOT EXISTS asaas_customer_id TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS installments INTEGER NOT NULL DEFAULT 1;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS asaas_payment_id TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS asaas_installment_id TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_url TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS pix_expires_at TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS pix_reminder_before_sent_at TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS pix_reminder_after_sent_at TIMESTAMPTZ;
-- Chave da tentativa de compra: impede pedido/cobrança em dobro quando a resposta se perde
ALTER TABLE orders ADD COLUMN IF NOT EXISTS idempotency_key TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS orders_idempotency_idx ON orders (customer_id, idempotency_key) WHERE idempotency_key IS NOT NULL;

-- Cartões salvos: só o token do Asaas (nunca número/CVV), com bandeira e final para exibir
CREATE TABLE IF NOT EXISTS customer_cards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  token TEXT NOT NULL,
  brand TEXT NOT NULL DEFAULT '',
  last4 TEXT NOT NULL DEFAULT '',
  holder_name TEXT NOT NULL DEFAULT '',
  expiry TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_used_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS customer_cards_customer_idx ON customer_cards (customer_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS customer_cards_token_idx ON customer_cards (customer_id, token);

-- Endereços salvos (casa, trabalho...)
CREATE TABLE IF NOT EXISTS customer_addresses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  label TEXT NOT NULL DEFAULT '',
  address JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_used_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS customer_addresses_customer_idx ON customer_addresses (customer_id, last_used_at DESC);

-- Perguntas e respostas públicas dos produtos
CREATE TABLE IF NOT EXISTS product_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id TEXT NOT NULL,
  customer_id UUID REFERENCES customers(id) ON DELETE SET NULL,
  question TEXT NOT NULL,
  answer TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'answered', 'hidden')),
  answered_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  answered_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS product_questions_product_idx ON product_questions (product_id, answered_at DESC) WHERE status = 'answered';
CREATE INDEX IF NOT EXISTS product_questions_status_idx ON product_questions (status, created_at DESC);

-- Visualizações de produto por visitante anônimo (para "quem viu este também viu")
CREATE TABLE IF NOT EXISTS product_views (
  visitor_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  viewed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (visitor_id, product_id)
);
CREATE INDEX IF NOT EXISTS product_views_product_idx ON product_views (product_id, viewed_at DESC);

-- Cancelamento pelo cliente ou pela equipe
ALTER TABLE orders ADD COLUMN IF NOT EXISTS canceled_at TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS canceled_by TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS cancel_reason TEXT;

-- Sino de notificações da loja: até quando o cliente já viu
ALTER TABLE customers ADD COLUMN IF NOT EXISTS notifications_read_at TIMESTAMPTZ;

-- Avisos de cobrança só pela loja (e-mail/WhatsApp): cliente no Asaas com notificationDisabled
ALTER TABLE customers ADD COLUMN IF NOT EXISTS asaas_notifications_off BOOLEAN NOT NULL DEFAULT FALSE;

-- Hora exata em que o pagamento foi confirmado (o Asaas só informa a data), para o comprovante
ALTER TABLE orders ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ;
CREATE OR REPLACE FUNCTION orders_set_paid_at() RETURNS trigger AS $$
BEGIN
  IF NEW.payment_status = 'paid' AND NEW.paid_at IS NULL THEN
    NEW.paid_at := NOW();
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS orders_paid_at ON orders;
CREATE TRIGGER orders_paid_at BEFORE INSERT OR UPDATE OF payment_status ON orders
  FOR EACH ROW EXECUTE FUNCTION orders_set_paid_at();
-- Pedidos já pagos no cartão: aprovados na hora da compra
UPDATE orders SET paid_at = created_at WHERE paid_at IS NULL AND payment_method = 'card' AND payment_status IN ('paid', 'refunded');

-- Promoções do Marketing (frete grátis, ofertas relâmpago e kits), editadas no painel
CREATE TABLE IF NOT EXISTS store_promotions (
  id SMALLINT PRIMARY KEY CHECK (id = 1),
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Pedido que se enquadrou na regra de frete grátis
ALTER TABLE orders ADD COLUMN IF NOT EXISTS free_shipping BOOLEAN NOT NULL DEFAULT FALSE;

-- Avise-me se baixar o preço (botão do produto e lista de desejos)
CREATE TABLE IF NOT EXISTS price_alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL,
  product_id TEXT NOT NULL,
  base_price NUMERIC(12, 2) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  notified_at TIMESTAMPTZ,
  notified_price NUMERIC(12, 2)
);
CREATE UNIQUE INDEX IF NOT EXISTS price_alerts_pending_idx
  ON price_alerts (LOWER(email), product_id)
  WHERE notified_at IS NULL;

-- Avisos enviados na mão pela equipe (painel, Avisos de produtos): o que foi dito, com qual cupom e por quem
CREATE TABLE IF NOT EXISTS alert_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  alert_id UUID NOT NULL,
  email TEXT NOT NULL,
  message TEXT NOT NULL DEFAULT '',
  coupon_code TEXT,
  price NUMERIC(12, 2),
  actor_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS alert_messages_alert_idx ON alert_messages (alert_id, created_at DESC);

-- Frete dos Correios escolhido no checkout (serviço, valor cobrado e prazo em dias úteis)
ALTER TABLE orders ADD COLUMN IF NOT EXISTS shipping_service TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS shipping_cost NUMERIC(12, 2) NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS shipping_days INTEGER;

-- Pedidos de troca ou devolução abertos pelo cliente depois de receber a compra
CREATE TABLE IF NOT EXISTS return_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  customer_id UUID REFERENCES customers(id) ON DELETE SET NULL,
  kind TEXT NOT NULL CHECK (kind IN ('exchange', 'refund')),
  reason TEXT NOT NULL,
  details TEXT,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'approved', 'rejected', 'completed')),
  store_note TEXT,
  handled_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS return_requests_order_idx ON return_requests (order_id, created_at DESC);
CREATE INDEX IF NOT EXISTS return_requests_status_idx ON return_requests (status, created_at DESC);

-- Buscas feitas na loja (relatório "buscaram e não encontraram"), sem dado pessoal
CREATE TABLE IF NOT EXISTS search_queries (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  query TEXT NOT NULL,
  results INTEGER NOT NULL DEFAULT 0,
  searched_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS search_queries_searched_idx ON search_queries (searched_at DESC);

-- Etiqueta dos Correios gerada sozinha quando o pedido é pago (pré-postagem do contrato)
ALTER TABLE orders ADD COLUMN IF NOT EXISTS label_id TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS label_error TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS label_attempts INTEGER NOT NULL DEFAULT 0;
-- Etiqueta cancelada nos Correios quando o pedido é cancelado
ALTER TABLE orders ADD COLUMN IF NOT EXISTS label_canceled_at TIMESTAMPTZ;

-- Conferência do pedido no admin (bipando os produtos): quem conferiu e quando
ALTER TABLE orders ADD COLUMN IF NOT EXISTS checked_at TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS checked_by TEXT;

-- Faturamento: quando o pedido pago saiu de "Pagamento aprovado" para "Em preparação" (ou direto para enviado).
-- Base do indicador "aprovação até faturamento" do resumo do painel.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS invoiced_at TIMESTAMPTZ;
CREATE OR REPLACE FUNCTION orders_set_invoiced_at() RETURNS trigger AS $$
BEGIN
  IF NEW.status IN ('processing', 'shipped', 'completed') AND NEW.invoiced_at IS NULL THEN
    NEW.invoiced_at := NOW();
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS orders_invoiced_at ON orders;
CREATE TRIGGER orders_invoiced_at BEFORE UPDATE OF status ON orders
  FOR EACH ROW EXECUTE FUNCTION orders_set_invoiced_at();
-- Pedidos antigos: a conferência, senão a primeira mudança de situação registrada nas atividades do painel
UPDATE orders o SET invoiced_at = COALESCE(o.checked_at, (
    SELECT MIN(a.created_at) FROM audit_log a
     WHERE a.entity = 'order' AND a.entity_id = o.id::text AND a.action = 'order.update'
       AND a.details->>'status' IN ('processing', 'shipped', 'completed')
  ))
WHERE o.invoiced_at IS NULL AND o.status IN ('processing', 'shipped', 'completed');

-- Códigos de barras dos produtos aprendidos na conferência (ex.: EAN do fabricante -> SKU do ERP)
CREATE TABLE IF NOT EXISTS product_barcodes (
  code TEXT PRIMARY KEY,
  product_id TEXT NOT NULL,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS product_barcodes_product_idx ON product_barcodes (product_id);

-- Proteção contra quebra comprada no checkout (valor cobrado e validade em meses; 0 = sem proteção)
ALTER TABLE orders ADD COLUMN IF NOT EXISTS protection_cost NUMERIC(12, 2) NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS protection_months INTEGER;

-- Indique e ganhe: código de indicação de cada cliente e cupons de crédito de quem indicou
ALTER TABLE customers ADD COLUMN IF NOT EXISTS referral_code TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS customers_referral_code_idx ON customers (UPPER(referral_code));
CREATE TABLE IF NOT EXISTS referral_rewards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_id UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  referred_order_id UUID NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
  referred_customer_id UUID REFERENCES customers(id) ON DELETE SET NULL,
  coupon_code TEXT NOT NULL UNIQUE,
  amount NUMERIC(12,2) NOT NULL,
  min_subtotal NUMERIC(12,2) NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS referral_rewards_referrer_idx ON referral_rewards (referrer_id);

-- Compra sem cadastro: visitante tem registro próprio (guest) e pode repetir o e-mail de uma conta;
-- o e-mail continua único entre as contas. O pedido do visitante abre pelo código secreto do link.
ALTER TABLE customers ADD COLUMN IF NOT EXISTS guest BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT TRUE;
CREATE UNIQUE INDEX IF NOT EXISTS customers_account_email_idx ON customers (email) WHERE NOT guest;
ALTER TABLE customers DROP CONSTRAINT IF EXISTS customers_email_key;
CREATE INDEX IF NOT EXISTS customers_guest_email_idx ON customers (email) WHERE guest;
CREATE INDEX IF NOT EXISTS customers_cpf_idx ON customers (cpf);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS access_token TEXT;
-- CPF e telefone únicos entre as contas, como já era; visitante pode repetir os de uma conta ou de outra compra
CREATE UNIQUE INDEX IF NOT EXISTS customers_account_cpf_idx ON customers (cpf) WHERE NOT guest AND cpf IS NOT NULL AND cpf <> '';
CREATE UNIQUE INDEX IF NOT EXISTS customers_account_phone_idx ON customers (phone) WHERE NOT guest AND phone IS NOT NULL AND phone <> '';
DROP INDEX IF EXISTS customers_cpf_unique;
DROP INDEX IF EXISTS customers_phone_unique;

-- Contas criadas com o Google iam para o CRM sem a data do cadastro e eram recusadas: completa as que ficaram na fila
UPDATE integration_outbox
SET payload = payload || jsonb_build_object('sourceUpdatedAt', created_at), next_attempt_at = NOW()
WHERE delivered_at IS NULL AND event_type = 'customer.upsert' AND payload->>'sourceUpdatedAt' IS NULL;

-- Acessos do site (Relatórios do painel): anônimo, guardado por 180 dias
CREATE TABLE IF NOT EXISTS site_sessions (
  session_id TEXT PRIMARY KEY,
  visitor_id TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'Direto',
  device TEXT NOT NULL DEFAULT 'desktop',
  pages INTEGER NOT NULL DEFAULT 0,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS site_sessions_started_idx ON site_sessions (started_at);
CREATE INDEX IF NOT EXISTS site_sessions_seen_idx ON site_sessions (last_seen_at);
-- kind: page (product_id preenchido na página do produto), click (card do produto), cart (sacola) e order (pedido feito)
CREATE TABLE IF NOT EXISTS site_events (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  session_id TEXT NOT NULL,
  visitor_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('page', 'click', 'cart', 'order')),
  path TEXT,
  product_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS site_events_created_idx ON site_events (created_at);
CREATE INDEX IF NOT EXISTS site_events_session_idx ON site_events (session_id);
-- Vezes que o card do produto apareceu na tela, somadas por dia (base da taxa de cliques)
CREATE TABLE IF NOT EXISTS product_impressions (
  day DATE NOT NULL,
  product_id TEXT NOT NULL,
  total INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, product_id)
);

-- Preços do mesmo modelo em outras lojas da internet (painel > Preços da internet), pesquisados uma vez por semana
CREATE TABLE IF NOT EXISTS market_prices (
  model_key TEXT PRIMARY KEY,
  offers JSONB NOT NULL DEFAULT '[]'::jsonb,
  checked_at TIMESTAMPTZ,
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Pedido pago gravado sozinho no VM7: situação do envio (retry, sending, sent, error, check) e número do pedido lá
ALTER TABLE orders ADD COLUMN IF NOT EXISTS vm7_status TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS vm7_order_number TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS vm7_store TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS vm7_error TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS vm7_response TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS vm7_attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS vm7_claimed_at TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS vm7_next_attempt_at TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS vm7_sent_at TIMESTAMPTZ;
-- Quando o envio foi ligado: pedidos pagos antes disso não vão sozinhos
CREATE TABLE IF NOT EXISTS vm7_sync (
  id SMALLINT PRIMARY KEY CHECK (id = 1),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- Conferência do pedido gravado no VM7 (valor, frete, peças e administradora financeira iguais aos da loja)
ALTER TABLE orders ADD COLUMN IF NOT EXISTS vm7_verified BOOLEAN;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS vm7_verified_at TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS vm7_issues TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS vm7_order_status TEXT;
-- Cancelamento no VM7 do pedido cancelado na loja (vm7_order_id = pedido_saida_id devolvido na gravação)
ALTER TABLE orders ADD COLUMN IF NOT EXISTS vm7_order_id TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS vm7_cancel_at TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS vm7_cancel_error TEXT;
-- NFe gerada no VM7 pelo painel: sending, done, error (recusada) ou check (sem resposta: conferir lá antes de tentar de novo)
ALTER TABLE orders ADD COLUMN IF NOT EXISTS vm7_nfe_status TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS vm7_nfe_number TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS vm7_nfe_series TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS vm7_nfe_movement_id TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS vm7_nfe_error TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS vm7_nfe_at TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS vm7_nfe_by TEXT;
-- Registros da integração (envios, conferências, falhas e quedas de conexão)
CREATE TABLE IF NOT EXISTS vm7_events (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id UUID REFERENCES orders(id) ON DELETE SET NULL,
  level TEXT NOT NULL CHECK (level IN ('info', 'warn', 'error')),
  event TEXT NOT NULL,
  message TEXT NOT NULL,
  actor TEXT,
  details JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indique e ganhe: no pedido feito com código de indicação ficam guardados o desconto do amigo e o crédito combinado
-- (calculados com as regras do dia da compra; mudar as regras depois não altera pedidos já feitos)
ALTER TABLE orders ADD COLUMN IF NOT EXISTS referral_discount NUMERIC(12, 2);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS referral_reward NUMERIC(12, 2);
CREATE INDEX IF NOT EXISTS orders_referral_idx ON orders (created_at DESC) WHERE referral_reward IS NOT NULL;
