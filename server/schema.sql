CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS businesses (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        VARCHAR(120) NOT NULL,
  join_code   VARCHAR(12) NOT NULL UNIQUE,
  phone       VARCHAR(50),
  address     TEXT,
  category    VARCHAR(80),
  description TEXT,
  opening_hours VARCHAR(120),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Ensure columns exist if businesses table was already created
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS phone VARCHAR(50);
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS address TEXT;
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS category VARCHAR(80);
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS description TEXT;
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS opening_hours VARCHAR(120);
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS subscription_plan VARCHAR(20);
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS subscription_status VARCHAR(20) DEFAULT 'active';
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS plan_selected_at TIMESTAMPTZ;
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS subscription_expires_at TIMESTAMPTZ;
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS account_status VARCHAR(20) NOT NULL DEFAULT 'active';
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS suspended_at TIMESTAMPTZ;
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS suspension_reason TEXT;

CREATE INDEX IF NOT EXISTS businesses_account_status_idx ON businesses (account_status);
CREATE INDEX IF NOT EXISTS businesses_created_idx ON businesses (created_at);

UPDATE businesses
SET subscription_expires_at = COALESCE(plan_selected_at, created_at) + INTERVAL '30 days'
WHERE subscription_plan IN ('pro', 'premium') AND subscription_expires_at IS NULL;

CREATE TABLE IF NOT EXISTS admins (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name     VARCHAR(120) NOT NULL,
  email         VARCHAR(255) NOT NULL,
  password_hash TEXT NOT NULL,
  role          VARCHAR(20) NOT NULL DEFAULT 'admin' CHECK (role = 'admin'),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_login_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS admins_email_unique ON admins (LOWER(email));

CREATE TABLE IF NOT EXISTS users (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id    UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  full_name      VARCHAR(120) NOT NULL,
  email          VARCHAR(255) NOT NULL,
  password_hash  TEXT NOT NULL,
  role           VARCHAR(10) NOT NULL CHECK (role IN ('owner', 'staff')),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE users ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE users ADD COLUMN IF NOT EXISTS permissions JSONB NOT NULL DEFAULT '{"canCallNext": true, "canComplete": true, "canSkip": true, "canRecall": true, "canAddWalkIn": true, "canManageStaff": false}'::jsonb;

CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique ON users (LOWER(email));
CREATE INDEX IF NOT EXISTS users_business_idx ON users (business_id);

CREATE TABLE IF NOT EXISTS branches (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  name        VARCHAR(120) NOT NULL,
  code        VARCHAR(20),
  address     TEXT,
  phone       VARCHAR(50),
  status      VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  is_default  BOOLEAN NOT NULL DEFAULT false,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS branches_business_idx ON branches (business_id);
CREATE UNIQUE INDEX IF NOT EXISTS branches_business_default_unique ON branches (business_id) WHERE is_default = true;
CREATE UNIQUE INDEX IF NOT EXISTS branches_business_name_unique ON branches (business_id, LOWER(name));

CREATE TABLE IF NOT EXISTS queues (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id     UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
  name             VARCHAR(120) NOT NULL,
  prefix           VARCHAR(10) NOT NULL DEFAULT 'Q',
  description      TEXT,
  avg_service_time INT NOT NULL DEFAULT 5,
  status           VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'closed')),
  current_sequence INT NOT NULL DEFAULT 0,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE queues ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES branches(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS queues_business_idx ON queues (business_id);
CREATE INDEX IF NOT EXISTS queues_branch_idx ON queues (branch_id);

CREATE TABLE IF NOT EXISTS staff_branch_assignments (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  branch_id   UUID NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, branch_id)
);

CREATE INDEX IF NOT EXISTS sba_business_idx ON staff_branch_assignments (business_id);
CREATE INDEX IF NOT EXISTS sba_user_idx ON staff_branch_assignments (user_id);
CREATE INDEX IF NOT EXISTS sba_branch_idx ON staff_branch_assignments (branch_id);

CREATE TABLE IF NOT EXISTS staff_counter_assignments (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id   UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  user_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  queue_id      UUID NOT NULL REFERENCES queues(id) ON DELETE CASCADE,
  counter_label VARCHAR(60) NOT NULL DEFAULT 'Counter 1',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, queue_id)
);

CREATE INDEX IF NOT EXISTS sca_business_idx ON staff_counter_assignments (business_id);
CREATE INDEX IF NOT EXISTS sca_user_idx ON staff_counter_assignments (user_id);
CREATE INDEX IF NOT EXISTS sca_queue_idx ON staff_counter_assignments (queue_id);

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  CHAR(64) NOT NULL UNIQUE,
  expires_at  TIMESTAMPTZ NOT NULL,
  used_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS prt_user_idx ON password_reset_tokens (user_id);
CREATE INDEX IF NOT EXISTS prt_expires_idx ON password_reset_tokens (expires_at);

CREATE TABLE IF NOT EXISTS queue_tokens (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  queue_id        UUID NOT NULL REFERENCES queues(id) ON DELETE CASCADE,
  business_id     UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  token_number    VARCHAR(30) NOT NULL,
  sequence_number INT NOT NULL,
  customer_name   VARCHAR(120) NOT NULL,
  customer_phone  VARCHAR(30),
  customer_email  VARCHAR(255),
  status          VARCHAR(20) NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'serving', 'completed', 'skipped', 'cancelled')),
  counter_name    VARCHAR(60),
  served_by       UUID REFERENCES users(id) ON DELETE SET NULL,
  notes           TEXT,
  called_at            TIMESTAMPTZ,
  completed_at         TIMESTAMPTZ,
  estimated_wait_until TIMESTAMPTZ,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE queue_tokens ADD COLUMN IF NOT EXISTS estimated_wait_until TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS customer_notifications (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  token_id    UUID NOT NULL REFERENCES queue_tokens(id) ON DELETE CASCADE,
  queue_id    UUID NOT NULL REFERENCES queues(id) ON DELETE CASCADE,
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  type        VARCHAR(50) NOT NULL,
  title       VARCHAR(120) NOT NULL,
  message     TEXT NOT NULL,
  dedupe_key  VARCHAR(120) NOT NULL,
  is_read     BOOLEAN NOT NULL DEFAULT false,
  read_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (token_id, dedupe_key)
);

CREATE INDEX IF NOT EXISTS cn_token_created_idx ON customer_notifications (token_id, created_at DESC);
CREATE INDEX IF NOT EXISTS cn_business_idx ON customer_notifications (business_id);

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  token_id    UUID NOT NULL REFERENCES queue_tokens(id) ON DELETE CASCADE,
  queue_id    UUID NOT NULL REFERENCES queues(id) ON DELETE CASCADE,
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  endpoint    TEXT NOT NULL,
  p256dh      TEXT NOT NULL,
  auth        TEXT NOT NULL,
  user_agent  TEXT,
  is_active   BOOLEAN NOT NULL DEFAULT true,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (token_id, endpoint)
);

CREATE INDEX IF NOT EXISTS push_sub_token_idx ON push_subscriptions (token_id);
CREATE INDEX IF NOT EXISTS push_sub_endpoint_idx ON push_subscriptions (endpoint);

CREATE INDEX IF NOT EXISTS tokens_queue_idx ON queue_tokens (queue_id);
CREATE INDEX IF NOT EXISTS tokens_business_idx ON queue_tokens (business_id);
CREATE INDEX IF NOT EXISTS tokens_status_idx ON queue_tokens (status);
CREATE INDEX IF NOT EXISTS tokens_created_idx ON queue_tokens (created_at);
CREATE INDEX IF NOT EXISTS tokens_biz_created_idx ON queue_tokens (business_id, created_at);
CREATE INDEX IF NOT EXISTS tokens_biz_status_idx ON queue_tokens (business_id, status);
CREATE INDEX IF NOT EXISTS queues_biz_status_idx ON queues (business_id, status);

-- Safe idempotent backfill for existing businesses, queues, and staff accounts
INSERT INTO branches (business_id, name, code, address, phone, status, is_default)
SELECT b.id, 'Main Branch', 'MAIN', b.address, b.phone, 'active', true
FROM businesses b
WHERE NOT EXISTS (
  SELECT 1 FROM branches br WHERE br.business_id = b.id AND br.is_default = true
)
ON CONFLICT DO NOTHING;

UPDATE queues q
SET branch_id = br.id
FROM branches br
WHERE br.business_id = q.business_id AND br.is_default = true AND q.branch_id IS NULL;

-- Backfill pre-Module-7 staff accounts with counter access before assigning their default branch
INSERT INTO staff_counter_assignments (business_id, user_id, queue_id, counter_label)
SELECT u.business_id, u.id, q.id, 'Counter 1'
FROM users u
JOIN queues q ON q.business_id = u.business_id
WHERE u.role = 'staff'
  AND NOT EXISTS (SELECT 1 FROM staff_branch_assignments sba WHERE sba.user_id = u.id)
  AND NOT EXISTS (SELECT 1 FROM staff_counter_assignments sca WHERE sca.user_id = u.id)
ON CONFLICT (user_id, queue_id) DO NOTHING;

INSERT INTO staff_branch_assignments (business_id, user_id, branch_id)
SELECT u.business_id, u.id, br.id
FROM users u
JOIN branches br ON br.business_id = u.business_id AND br.is_default = true
WHERE u.role = 'staff'
  AND NOT EXISTS (SELECT 1 FROM staff_branch_assignments sba WHERE sba.user_id = u.id)
ON CONFLICT (user_id, branch_id) DO NOTHING;
