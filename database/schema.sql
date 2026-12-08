-- ==============================================================================
-- SUSU ROTATING SAVINGS PLATFORM - DATABASE SCHEMA & INTEGRITY SPECIFICATION
-- Database: PostgreSQL 14+ / Supabase
-- Description: Complete relational schema with strict data integrity,
-- foreign keys, cascading rules, positive amount checks, and unique indexes.
-- ==============================================================================

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ------------------------------------------------------------------------------
-- 1. USERS TABLE
-- Core platform identities (Super Admin, Agents, Contributing Members)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    phone TEXT DEFAULT '',
    role TEXT NOT NULL CHECK (role IN ('visitor', 'agent', 'member', 'super_admin')),
    avatar_url TEXT DEFAULT '',
    is_frozen BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Index on user email and role for fast authentication lookups
CREATE INDEX IF NOT EXISTS idx_users_email ON users(lower(email));
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);

-- ------------------------------------------------------------------------------
-- 2. AGENT ACCOUNTS & KYC
-- Agent organizer profiles, KYC submissions, licensing & activation status
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS agent_accounts (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    first_name TEXT NOT NULL,
    surname TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    phone TEXT NOT NULL DEFAULT '',
    is_otp_verified BOOLEAN NOT NULL DEFAULT false,
    is_kyc_submitted BOOLEAN NOT NULL DEFAULT false,
    is_activated BOOLEAN NOT NULL DEFAULT false,
    activation_fee_amount NUMERIC(12, 2) NOT NULL DEFAULT 150.00 CHECK (activation_fee_amount >= 0),
    activation_paid_at TIMESTAMPTZ,
    activation_tx_ref TEXT,
    admin_approval_status TEXT NOT NULL DEFAULT 'none' 
        CHECK (admin_approval_status IN ('none', 'pending_admin_approval', 'verified', 'rejected')),
    admin_approved_at TIMESTAMPTZ,
    admin_review_notes TEXT DEFAULT '',
    license_number TEXT UNIQUE,
    kyc_data JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE agent_accounts ADD COLUMN IF NOT EXISTS user_id UUID;
ALTER TABLE agent_accounts ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
CREATE INDEX IF NOT EXISTS idx_agent_accounts_user_id ON agent_accounts(user_id);
CREATE INDEX IF NOT EXISTS idx_agent_accounts_email ON agent_accounts(lower(email));
CREATE INDEX IF NOT EXISTS idx_agent_accounts_approval ON agent_accounts(admin_approval_status);

-- ------------------------------------------------------------------------------
-- 3. SUSU GROUPS TABLE
-- Susu savings circles managed by approved agent organizers
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS susu_groups (
    id TEXT PRIMARY KEY,
    agent_id TEXT NOT NULL,
    name TEXT NOT NULL,
    fixed_daily_amount NUMERIC(12, 2) NOT NULL CHECK (fixed_daily_amount > 0),
    currency VARCHAR(10) NOT NULL DEFAULT 'GH₵',
    cycle_start_date DATE NOT NULL,
    start_date DATE NOT NULL DEFAULT CURRENT_DATE,
    contribution_frequency TEXT NOT NULL DEFAULT 'weekly',
    contribution_interval_days INTEGER NOT NULL DEFAULT 7,
    contribution_days TEXT[] NOT NULL DEFAULT '{}',
    payout_frequency TEXT NOT NULL DEFAULT 'weekly',
    payout_interval_days INTEGER NOT NULL DEFAULT 7,
    payout_days TEXT[] NOT NULL DEFAULT '{}',
    contribution_time TIME,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed')),
    paystack_public_key TEXT DEFAULT '',
    paystack_secret_key TEXT DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE susu_groups ADD COLUMN IF NOT EXISTS agent_id TEXT;
ALTER TABLE susu_groups ADD COLUMN IF NOT EXISTS name TEXT NOT NULL DEFAULT '';
ALTER TABLE susu_groups ADD COLUMN IF NOT EXISTS fixed_daily_amount NUMERIC(12, 2) NOT NULL DEFAULT 1;
ALTER TABLE susu_groups ADD COLUMN IF NOT EXISTS currency VARCHAR(10) NOT NULL DEFAULT 'GH₵';
ALTER TABLE susu_groups ADD COLUMN IF NOT EXISTS cycle_start_date DATE NOT NULL DEFAULT CURRENT_DATE;
ALTER TABLE susu_groups ADD COLUMN IF NOT EXISTS start_date DATE;
ALTER TABLE susu_groups ADD COLUMN IF NOT EXISTS contribution_frequency TEXT NOT NULL DEFAULT 'weekly';
ALTER TABLE susu_groups ADD COLUMN IF NOT EXISTS contribution_interval_days INTEGER NOT NULL DEFAULT 7;
ALTER TABLE susu_groups ADD COLUMN IF NOT EXISTS contribution_days TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE susu_groups ADD COLUMN IF NOT EXISTS payout_frequency TEXT NOT NULL DEFAULT 'weekly';
ALTER TABLE susu_groups ADD COLUMN IF NOT EXISTS payout_interval_days INTEGER NOT NULL DEFAULT 7;
ALTER TABLE susu_groups ADD COLUMN IF NOT EXISTS payout_days TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE susu_groups ADD COLUMN IF NOT EXISTS contribution_time TIME;
UPDATE susu_groups
SET start_date = cycle_start_date::DATE,
    fixed_daily_amount = fixed_daily_amount * 7
WHERE start_date IS NULL;
ALTER TABLE susu_groups ALTER COLUMN start_date SET NOT NULL;
ALTER TABLE susu_groups ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active';
ALTER TABLE susu_groups ADD COLUMN IF NOT EXISTS paystack_public_key TEXT NOT NULL DEFAULT '';
ALTER TABLE susu_groups ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now();
ALTER TABLE susu_groups ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
CREATE INDEX IF NOT EXISTS idx_susu_groups_agent_id ON susu_groups(agent_id);
CREATE INDEX IF NOT EXISTS idx_susu_groups_status ON susu_groups(status);

-- ------------------------------------------------------------------------------
-- 4. GROUP MEMBERS TABLE
-- Participants enrolled in a Susu circle with unique member codes & rotation
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS group_members (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL REFERENCES susu_groups(id) ON DELETE CASCADE,
    user_id TEXT,
    name TEXT NOT NULL,
    email TEXT DEFAULT '',
    phone TEXT DEFAULT '',
    invite_status TEXT NOT NULL DEFAULT 'pending' 
        CHECK (invite_status IN ('pending', 'accepted', 'active', 'removed')),
    invite_token TEXT UNIQUE NOT NULL,
    unique_code TEXT UNIQUE NOT NULL,
    position_in_rotation INT NOT NULL CHECK (position_in_rotation > 0),
    reliability_score INT NOT NULL DEFAULT 100 CHECK (reliability_score >= 0 AND reliability_score <= 100),
    joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE group_members ADD COLUMN IF NOT EXISTS user_id UUID;
ALTER TABLE group_members ADD COLUMN IF NOT EXISTS group_id TEXT;
ALTER TABLE group_members ADD COLUMN IF NOT EXISTS name TEXT NOT NULL DEFAULT '';
ALTER TABLE group_members ADD COLUMN IF NOT EXISTS email TEXT NOT NULL DEFAULT '';
ALTER TABLE group_members ADD COLUMN IF NOT EXISTS phone TEXT NOT NULL DEFAULT '';
ALTER TABLE group_members ADD COLUMN IF NOT EXISTS invite_status TEXT NOT NULL DEFAULT 'pending';
ALTER TABLE group_members ADD COLUMN IF NOT EXISTS invite_token TEXT NOT NULL DEFAULT '';
ALTER TABLE group_members ADD COLUMN IF NOT EXISTS unique_code TEXT NOT NULL DEFAULT '';
ALTER TABLE group_members ADD COLUMN IF NOT EXISTS position_in_rotation INT NOT NULL DEFAULT 1;
ALTER TABLE group_members ADD COLUMN IF NOT EXISTS reliability_score INT NOT NULL DEFAULT 100;
ALTER TABLE group_members ADD COLUMN IF NOT EXISTS joined_at TIMESTAMPTZ NOT NULL DEFAULT now();
ALTER TABLE group_members ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now();
ALTER TABLE group_members ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
CREATE INDEX IF NOT EXISTS idx_group_members_group_id ON group_members(group_id);
CREATE INDEX IF NOT EXISTS idx_group_members_unique_code ON group_members(upper(unique_code));
CREATE INDEX IF NOT EXISTS idx_group_members_invite_token ON group_members(invite_token);
CREATE INDEX IF NOT EXISTS idx_group_members_user_id ON group_members(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_group_members_id_group ON group_members(id, group_id);

-- One member account can hold multiple independently scheduled Susu slots.
CREATE TABLE IF NOT EXISTS member_slots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    member_id TEXT NOT NULL,
    group_id TEXT NOT NULL,
    slot_name TEXT NOT NULL CHECK (length(trim(slot_name)) > 0),
    amount_per_week NUMERIC(12, 2) NOT NULL CHECK (amount_per_week > 0),
    payout_week INT NOT NULL CHECK (payout_week > 0),
    amount_per_cycle NUMERIC(12, 2),
    payout_cycle_number INT,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paid_out', 'defaulted')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_member_slots_group_name
    ON member_slots(group_id, lower(trim(slot_name)));
ALTER TABLE member_slots ADD COLUMN IF NOT EXISTS amount_per_cycle NUMERIC(12, 2);
ALTER TABLE member_slots ADD COLUMN IF NOT EXISTS payout_cycle_number INT;
UPDATE member_slots SET amount_per_cycle = amount_per_week WHERE amount_per_cycle IS NULL;
UPDATE member_slots SET payout_cycle_number = payout_week WHERE payout_cycle_number IS NULL;
ALTER TABLE member_slots ALTER COLUMN amount_per_cycle SET NOT NULL;
ALTER TABLE member_slots ALTER COLUMN payout_cycle_number SET NOT NULL;
ALTER TABLE member_slots DROP CONSTRAINT IF EXISTS member_slots_amount_per_cycle_check;
ALTER TABLE member_slots DROP CONSTRAINT IF EXISTS member_slots_payout_cycle_number_check;
ALTER TABLE member_slots ADD CONSTRAINT member_slots_amount_per_cycle_check CHECK (amount_per_cycle > 0);
ALTER TABLE member_slots ADD CONSTRAINT member_slots_payout_cycle_number_check CHECK (payout_cycle_number > 0);
DROP INDEX IF EXISTS uq_member_slots_person_week;
DO $$
DECLARE
  duplicate_slot RECORD;
  next_free_cycle INTEGER;
BEGIN
  FOR duplicate_slot IN
    SELECT slot.id, slot.group_id, slot.payout_cycle_number
    FROM member_slots slot
    WHERE EXISTS (
      SELECT 1
      FROM member_slots earlier
      WHERE earlier.group_id = slot.group_id
        AND earlier.payout_cycle_number = slot.payout_cycle_number
        AND (earlier.created_at, earlier.id) < (slot.created_at, slot.id)
    )
    ORDER BY slot.group_id, slot.payout_cycle_number, slot.created_at, slot.id
  LOOP
    next_free_cycle := duplicate_slot.payout_cycle_number + 1;
    WHILE EXISTS (
      SELECT 1
      FROM member_slots occupied
      WHERE occupied.group_id = duplicate_slot.group_id
        AND occupied.payout_cycle_number = next_free_cycle
        AND occupied.id <> duplicate_slot.id
    ) LOOP
      next_free_cycle := next_free_cycle + 1;
    END LOOP;

    UPDATE member_slots
    SET payout_cycle_number = next_free_cycle
    WHERE id = duplicate_slot.id;
  END LOOP;
END $$;
DROP INDEX IF EXISTS uq_member_slots_group_week;
CREATE UNIQUE INDEX IF NOT EXISTS uq_member_slots_group_cycle
    ON member_slots(group_id, payout_cycle_number);
CREATE INDEX IF NOT EXISTS idx_member_slots_group_id ON member_slots(group_id);
CREATE INDEX IF NOT EXISTS idx_member_slots_member_id ON member_slots(member_id);

-- ------------------------------------------------------------------------------
-- 5. DAILY PAYMENTS TABLE
-- Immutable transaction ledger of member contributions
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS daily_payments (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL REFERENCES susu_groups(id) ON DELETE CASCADE,
    member_id TEXT NOT NULL REFERENCES group_members(id) ON DELETE CASCADE,
    slot_id UUID REFERENCES member_slots(id) ON DELETE CASCADE,
    payment_date DATE NOT NULL,
    amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('paid', 'missed', 'pending')),
    payment_method TEXT NOT NULL CHECK (payment_method IN ('paystack', 'cash_override', 'admin_grant')),
    paystack_reference TEXT UNIQUE,
    paid_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE daily_payments ADD COLUMN IF NOT EXISTS platform_fee NUMERIC(12, 2) NOT NULL DEFAULT 0;
ALTER TABLE daily_payments ADD COLUMN IF NOT EXISTS group_id TEXT;
ALTER TABLE daily_payments ADD COLUMN IF NOT EXISTS member_id TEXT;
ALTER TABLE daily_payments ADD COLUMN IF NOT EXISTS slot_id UUID;
CREATE INDEX IF NOT EXISTS idx_daily_payments_group_id ON daily_payments(group_id);
CREATE INDEX IF NOT EXISTS idx_daily_payments_member_id ON daily_payments(member_id);
CREATE INDEX IF NOT EXISTS idx_daily_payments_date ON daily_payments(payment_date);
CREATE INDEX IF NOT EXISTS idx_daily_payments_status ON daily_payments(status);

-- ------------------------------------------------------------------------------
-- 6. PAYOUT SCHEDULES TABLE
-- Weekly rotation payout turns, scheduled beneficiaries, and pool totals
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS payout_schedules (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL REFERENCES susu_groups(id) ON DELETE CASCADE,
    member_id TEXT NOT NULL REFERENCES group_members(id) ON DELETE CASCADE,
    slot_id UUID,
    member_name TEXT NOT NULL,
    week_number INT NOT NULL CHECK (week_number > 0),
    week_start_date DATE NOT NULL,
    week_end_date DATE NOT NULL CHECK (week_end_date >= week_start_date),
    status TEXT NOT NULL DEFAULT 'upcoming' CHECK (status IN ('paid_out', 'current', 'upcoming')),
    expected_pool_amount NUMERIC(12, 2) NOT NULL CHECK (expected_pool_amount >= 0),
    paid_out_at TIMESTAMPTZ,
    is_available BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE payout_schedules ADD COLUMN IF NOT EXISTS group_id TEXT;
ALTER TABLE payout_schedules ADD COLUMN IF NOT EXISTS member_id TEXT;
ALTER TABLE payout_schedules ADD COLUMN IF NOT EXISTS slot_id UUID;
CREATE INDEX IF NOT EXISTS idx_payout_schedules_group_id ON payout_schedules(group_id);
CREATE INDEX IF NOT EXISTS idx_payout_schedules_member_id ON payout_schedules(member_id);
CREATE INDEX IF NOT EXISTS idx_payout_schedules_status ON payout_schedules(status);

-- ------------------------------------------------------------------------------
-- 7. FEED POSTS TABLE
-- Community announcements and organizer updates
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS feed_posts (
    id TEXT PRIMARY KEY,
    group_id TEXT REFERENCES susu_groups(id) ON DELETE CASCADE,
    author_name TEXT NOT NULL,
    author_role TEXT NOT NULL CHECK (author_role IN ('agent', 'platform')),
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    published_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'group')),
    likes_count INT NOT NULL DEFAULT 0 CHECK (likes_count >= 0),
    pinned BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE feed_posts ADD COLUMN IF NOT EXISTS group_id TEXT;
CREATE INDEX IF NOT EXISTS idx_feed_posts_group_id ON feed_posts(group_id);
CREATE INDEX IF NOT EXISTS idx_feed_posts_visibility ON feed_posts(visibility);

-- ------------------------------------------------------------------------------
-- AGENT MESSAGES TABLE
-- Organizer-to-member messages shared across devices
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS agent_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    agent_id TEXT NOT NULL,
    group_id TEXT NOT NULL,
    member_id TEXT NOT NULL,
    message TEXT NOT NULL,
    read BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE agent_messages ADD COLUMN IF NOT EXISTS agent_id TEXT;
ALTER TABLE agent_messages ADD COLUMN IF NOT EXISTS group_id TEXT;
ALTER TABLE agent_messages ADD COLUMN IF NOT EXISTS member_id TEXT;
CREATE INDEX IF NOT EXISTS idx_agent_messages_agent_id ON agent_messages(agent_id);
CREATE INDEX IF NOT EXISTS idx_agent_messages_group_id ON agent_messages(group_id);
CREATE INDEX IF NOT EXISTS idx_agent_messages_member_id ON agent_messages(member_id);

-- ------------------------------------------------------------------------------
-- 8. NOTIFICATIONS TABLE
-- Real-time system and transaction alerts for users
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    member_id TEXT REFERENCES group_members(id) ON DELETE CASCADE,
    agent_id TEXT REFERENCES agent_accounts(id) ON DELETE CASCADE,
    group_id TEXT REFERENCES susu_groups(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    message TEXT,
    time TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('sent', 'warning', 'received', 'info')),
    read BOOLEAN NOT NULL DEFAULT false,
    link TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Add columns for databases that have the older notifications shape
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS member_id UUID;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS agent_id TEXT;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS group_id UUID;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS message TEXT;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS time TEXT;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS link TEXT;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS title TEXT;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS description TEXT;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS type TEXT;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS read BOOLEAN DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_notifications_member_id ON notifications(member_id);
CREATE INDEX IF NOT EXISTS idx_notifications_agent_id ON notifications(agent_id);
CREATE INDEX IF NOT EXISTS idx_notifications_group_id ON notifications(group_id);
CREATE INDEX IF NOT EXISTS idx_notifications_read ON notifications(read);

-- ------------------------------------------------------------------------------
-- 9. PAYMENT CONFIGURATIONS TABLE
-- Payment gateway parameters and platform fee settlement configuration
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS payment_configs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    entity_type TEXT NOT NULL,
    entity_id TEXT,
    config JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_payment_config_entity UNIQUE (entity_type, entity_id)
);

ALTER TABLE payment_configs ADD COLUMN IF NOT EXISTS entity_id TEXT;
ALTER TABLE payment_configs ALTER COLUMN entity_id DROP NOT NULL;
ALTER TABLE payment_configs DROP CONSTRAINT IF EXISTS uq_payment_config_entity;
CREATE UNIQUE INDEX IF NOT EXISTS uq_payment_config_entity_type ON payment_configs(entity_type);

-- Remove legacy secret material from JSON that was previously readable by browser clients.
UPDATE payment_configs
SET config = config
    - 'secretKey'
    - 'masterSecretKey'
    - 'webhookSecret'
    - 'apiSecret'
    - 'secret_key'
    - 'webhook_secret'
WHERE config ?| ARRAY['secretKey', 'masterSecretKey', 'webhookSecret', 'apiSecret', 'secret_key', 'webhook_secret'];

-- ------------------------------------------------------------------------------
-- 10. LIVE SUPPORT CONFIGURATIONS TABLE
-- Live chat integration configuration
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS live_support_configs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    provider TEXT NOT NULL DEFAULT 'rezolv',
    enabled BOOLEAN NOT NULL DEFAULT true,
    api_key TEXT DEFAULT '',
    welcome_message TEXT DEFAULT 'Hello! How can we help you with your Susu account today?',
    auto_reply BOOLEAN NOT NULL DEFAULT true,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE live_support_configs ADD COLUMN IF NOT EXISTS provider TEXT NOT NULL DEFAULT 'rezolv';
ALTER TABLE live_support_configs ADD COLUMN IF NOT EXISTS enabled BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE live_support_configs ADD COLUMN IF NOT EXISTS api_key TEXT NOT NULL DEFAULT '';
ALTER TABLE live_support_configs ADD COLUMN IF NOT EXISTS welcome_message TEXT NOT NULL DEFAULT 'Hello! How can we help you with your Susu account today?';
ALTER TABLE live_support_configs ADD COLUMN IF NOT EXISTS auto_reply BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE live_support_configs ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

-- Adapt existing tables whose ID columns were created as UUID.
-- This app generates text IDs (for example: group-123, agt-123, mem-123).
ALTER TABLE payout_schedules DROP CONSTRAINT IF EXISTS payout_schedules_group_id_fkey;
ALTER TABLE payout_schedules DROP CONSTRAINT IF EXISTS payout_schedules_member_id_fkey;
ALTER TABLE payout_schedules DROP CONSTRAINT IF EXISTS payout_schedules_slot_id_fkey;
ALTER TABLE daily_payments DROP CONSTRAINT IF EXISTS daily_payments_group_id_fkey;
ALTER TABLE daily_payments DROP CONSTRAINT IF EXISTS daily_payments_member_id_fkey;
ALTER TABLE daily_payments DROP CONSTRAINT IF EXISTS daily_payments_slot_id_fkey;
ALTER TABLE group_members DROP CONSTRAINT IF EXISTS group_members_group_id_fkey;
ALTER TABLE member_slots DROP CONSTRAINT IF EXISTS member_slots_group_id_fkey;
ALTER TABLE member_slots DROP CONSTRAINT IF EXISTS member_slots_member_group_fkey;
ALTER TABLE feed_posts DROP CONSTRAINT IF EXISTS feed_posts_group_id_fkey;
ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_member_id_fkey;
ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_agent_id_fkey;
ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_group_id_fkey;

ALTER TABLE agent_accounts ALTER COLUMN id TYPE TEXT USING id::text;
ALTER TABLE agent_accounts ALTER COLUMN user_id TYPE TEXT USING user_id::text;
ALTER TABLE susu_groups ALTER COLUMN id TYPE TEXT USING id::text;
ALTER TABLE susu_groups ALTER COLUMN agent_id TYPE TEXT USING agent_id::text;
ALTER TABLE group_members ALTER COLUMN id TYPE TEXT USING id::text;
ALTER TABLE group_members ALTER COLUMN group_id TYPE TEXT USING group_id::text;
ALTER TABLE group_members ALTER COLUMN user_id TYPE TEXT USING user_id::text;
ALTER TABLE member_slots ALTER COLUMN member_id TYPE TEXT USING member_id::text;
ALTER TABLE member_slots ALTER COLUMN group_id TYPE TEXT USING group_id::text;
ALTER TABLE daily_payments ALTER COLUMN id TYPE TEXT USING id::text;
ALTER TABLE daily_payments ALTER COLUMN group_id TYPE TEXT USING group_id::text;
ALTER TABLE daily_payments ALTER COLUMN member_id TYPE TEXT USING member_id::text;
ALTER TABLE payout_schedules ALTER COLUMN id TYPE TEXT USING id::text;
ALTER TABLE payout_schedules ALTER COLUMN group_id TYPE TEXT USING group_id::text;
ALTER TABLE payout_schedules ALTER COLUMN member_id TYPE TEXT USING member_id::text;
ALTER TABLE feed_posts ALTER COLUMN id TYPE TEXT USING id::text;
ALTER TABLE feed_posts ALTER COLUMN group_id TYPE TEXT USING group_id::text;
ALTER TABLE notifications ALTER COLUMN id TYPE TEXT USING id::text;
ALTER TABLE notifications ALTER COLUMN member_id TYPE TEXT USING member_id::text;
ALTER TABLE notifications ALTER COLUMN agent_id TYPE TEXT USING agent_id::text;
ALTER TABLE notifications ALTER COLUMN group_id TYPE TEXT USING group_id::text;

ALTER TABLE payout_schedules ADD CONSTRAINT payout_schedules_group_id_fkey FOREIGN KEY (group_id) REFERENCES susu_groups(id) ON DELETE CASCADE;
ALTER TABLE payout_schedules ADD CONSTRAINT payout_schedules_member_id_fkey FOREIGN KEY (member_id) REFERENCES group_members(id) ON DELETE CASCADE;
ALTER TABLE payout_schedules ADD CONSTRAINT payout_schedules_slot_id_fkey FOREIGN KEY (slot_id) REFERENCES member_slots(id) ON DELETE CASCADE;
ALTER TABLE daily_payments ADD CONSTRAINT daily_payments_group_id_fkey FOREIGN KEY (group_id) REFERENCES susu_groups(id) ON DELETE CASCADE;
ALTER TABLE daily_payments ADD CONSTRAINT daily_payments_member_id_fkey FOREIGN KEY (member_id) REFERENCES group_members(id) ON DELETE CASCADE;
ALTER TABLE daily_payments ADD CONSTRAINT daily_payments_slot_id_fkey FOREIGN KEY (slot_id) REFERENCES member_slots(id) ON DELETE CASCADE;
ALTER TABLE group_members ADD CONSTRAINT group_members_group_id_fkey FOREIGN KEY (group_id) REFERENCES susu_groups(id) ON DELETE CASCADE;
ALTER TABLE member_slots ADD CONSTRAINT member_slots_group_id_fkey FOREIGN KEY (group_id) REFERENCES susu_groups(id) ON DELETE CASCADE;
ALTER TABLE member_slots ADD CONSTRAINT member_slots_member_group_fkey FOREIGN KEY (member_id, group_id) REFERENCES group_members(id, group_id) ON DELETE CASCADE;
ALTER TABLE feed_posts ADD CONSTRAINT feed_posts_group_id_fkey FOREIGN KEY (group_id) REFERENCES susu_groups(id) ON DELETE CASCADE;
ALTER TABLE notifications ADD CONSTRAINT notifications_member_id_fkey FOREIGN KEY (member_id) REFERENCES group_members(id) ON DELETE CASCADE;
ALTER TABLE notifications ADD CONSTRAINT notifications_agent_id_fkey FOREIGN KEY (agent_id) REFERENCES agent_accounts(id) ON DELETE CASCADE;
ALTER TABLE notifications ADD CONSTRAINT notifications_group_id_fkey FOREIGN KEY (group_id) REFERENCES susu_groups(id) ON DELETE CASCADE;

WITH named_members AS (
  SELECT
    m.*,
    row_number() OVER (
      PARTITION BY m.group_id, lower(trim(m.name))
      ORDER BY m.position_in_rotation, m.id
    ) AS name_rank,
    count(*) OVER (
      PARTITION BY m.group_id, lower(trim(m.name))
    ) AS name_count
  FROM group_members m
  WHERE NOT EXISTS (SELECT 1 FROM member_slots s WHERE s.member_id = m.id)
)
INSERT INTO member_slots (member_id, group_id, slot_name, amount_per_week, payout_week, status)
SELECT
  m.id,
  m.group_id,
  CASE
    WHEN m.name_count > 1 THEN coalesce(nullif(trim(m.name), ''), 'Member') || ' (' || m.name_rank || ')'
    ELSE coalesce(nullif(trim(m.name), ''), 'Member ' || m.position_in_rotation)
  END,
  g.fixed_daily_amount * 7,
  greatest(m.position_in_rotation, 1),
  CASE WHEN EXISTS (
    SELECT 1
    FROM payout_schedules p
    WHERE p.member_id = m.id
      AND p.group_id = m.group_id
      AND p.week_number = greatest(m.position_in_rotation, 1)
      AND p.status = 'paid_out'
  ) THEN 'paid_out' ELSE 'active' END
FROM named_members m
JOIN susu_groups g ON g.id = m.group_id
ON CONFLICT DO NOTHING;

UPDATE daily_payments p
SET slot_id = s.id
FROM (
  SELECT DISTINCT ON (member_id) member_id, id
  FROM member_slots
  ORDER BY member_id, created_at, id
) s
WHERE p.member_id = s.member_id AND p.slot_id IS NULL;

ALTER TABLE daily_payments DROP CONSTRAINT IF EXISTS uq_member_payment_date;
DROP INDEX IF EXISTS uq_member_payment_date;
CREATE UNIQUE INDEX IF NOT EXISTS uq_member_slot_payment_date
    ON daily_payments(group_id, slot_id, payment_date) WHERE slot_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_member_payment_date_without_slot
    ON daily_payments(group_id, member_id, payment_date) WHERE slot_id IS NULL;

UPDATE payout_schedules p
SET slot_id = s.id
FROM member_slots s
WHERE p.slot_id IS NULL
  AND p.member_id = s.member_id
  AND p.group_id = s.group_id
  AND p.week_number = s.payout_week;
ALTER TABLE payout_schedules DROP CONSTRAINT IF EXISTS uq_group_week_number;
CREATE UNIQUE INDEX IF NOT EXISTS uq_payout_schedule_group_slot
    ON payout_schedules(group_id, slot_id) WHERE slot_id IS NOT NULL;

-- ------------------------------------------------------------------------------
-- 7. PAYOUT DISBURSEMENTS
-- Payout receipts submitted by agents and members and reviewed by Super Admin
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS payout_disbursements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id TEXT NOT NULL REFERENCES susu_groups(id) ON DELETE CASCADE,
    slot_id UUID NOT NULL UNIQUE REFERENCES member_slots(id) ON DELETE CASCADE,
    member_id TEXT NOT NULL REFERENCES group_members(id) ON DELETE CASCADE,
    agent_id TEXT NOT NULL REFERENCES agent_accounts(id) ON DELETE CASCADE,
    payout_cycle_number INT NOT NULL CHECK (payout_cycle_number > 0),
    payout_due_date DATE NOT NULL,
    currency TEXT NOT NULL,
    pool_amount NUMERIC(12, 2) NOT NULL CHECK (pool_amount >= 0),
    transfer_amount NUMERIC(12, 2) NOT NULL CHECK (transfer_amount >= 0),
    status TEXT NOT NULL DEFAULT 'awaiting_agent'
        CHECK (status IN ('awaiting_agent', 'sent_to_member', 'member_received', 'member_disputed', 'transfer_failed')),
    proof_path TEXT,
    agent_proof_path TEXT,
    agent_proof_file_name TEXT,
    agent_proof_uploaded_at TIMESTAMPTZ,
    agent_proof_review_status TEXT NOT NULL DEFAULT 'not_submitted'
        CHECK (agent_proof_review_status IN ('not_submitted', 'pending', 'verified', 'rejected')),
    agent_proof_review_note TEXT,
    agent_proof_reviewed_at TIMESTAMPTZ,
    agent_proof_reviewed_by TEXT,
    member_proof_path TEXT,
    member_proof_file_name TEXT,
    member_proof_uploaded_at TIMESTAMPTZ,
    member_proof_review_status TEXT NOT NULL DEFAULT 'not_submitted'
        CHECK (member_proof_review_status IN ('not_submitted', 'pending', 'verified', 'rejected')),
    member_proof_review_note TEXT,
    member_proof_reviewed_at TIMESTAMPTZ,
    member_proof_reviewed_by TEXT,
    agent_sent_at TIMESTAMPTZ,
    member_response TEXT CHECK (member_response IN ('received', 'not_received')),
    member_responded_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
DO $$
DECLARE
    payout_id_type TEXT;
BEGIN
    SELECT data_type
    INTO payout_id_type
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'payout_disbursements'
      AND column_name = 'id';

    IF payout_id_type = 'uuid' THEN
        ALTER TABLE public.payout_disbursements ALTER COLUMN id SET DEFAULT gen_random_uuid();
    ELSIF payout_id_type IS NOT NULL THEN
        ALTER TABLE public.payout_disbursements ALTER COLUMN id SET DEFAULT gen_random_uuid()::text;
    ELSE
        RAISE EXCEPTION 'payout_disbursements.id column does not exist';
    END IF;
END $$;
ALTER TABLE payout_disbursements ADD COLUMN IF NOT EXISTS group_id TEXT;
ALTER TABLE payout_disbursements ADD COLUMN IF NOT EXISTS slot_id UUID;
ALTER TABLE payout_disbursements ADD COLUMN IF NOT EXISTS member_id TEXT;
ALTER TABLE payout_disbursements ADD COLUMN IF NOT EXISTS agent_id TEXT;
ALTER TABLE payout_disbursements ADD COLUMN IF NOT EXISTS payout_cycle_number INT;
ALTER TABLE payout_disbursements ADD COLUMN IF NOT EXISTS payout_due_date DATE;
ALTER TABLE payout_disbursements ADD COLUMN IF NOT EXISTS currency TEXT;
ALTER TABLE payout_disbursements ADD COLUMN IF NOT EXISTS pool_amount NUMERIC(12, 2);
ALTER TABLE payout_disbursements ADD COLUMN IF NOT EXISTS transfer_amount NUMERIC(12, 2);
ALTER TABLE payout_disbursements ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'awaiting_agent';
ALTER TABLE payout_disbursements ADD COLUMN IF NOT EXISTS proof_path TEXT;
ALTER TABLE payout_disbursements ADD COLUMN IF NOT EXISTS agent_proof_path TEXT;
ALTER TABLE payout_disbursements ADD COLUMN IF NOT EXISTS agent_proof_file_name TEXT;
ALTER TABLE payout_disbursements ADD COLUMN IF NOT EXISTS agent_proof_uploaded_at TIMESTAMPTZ;
ALTER TABLE payout_disbursements ADD COLUMN IF NOT EXISTS agent_proof_review_status TEXT NOT NULL DEFAULT 'not_submitted';
ALTER TABLE payout_disbursements ADD COLUMN IF NOT EXISTS agent_proof_review_note TEXT;
ALTER TABLE payout_disbursements ADD COLUMN IF NOT EXISTS agent_proof_reviewed_at TIMESTAMPTZ;
ALTER TABLE payout_disbursements ADD COLUMN IF NOT EXISTS agent_proof_reviewed_by TEXT;
ALTER TABLE payout_disbursements ADD COLUMN IF NOT EXISTS member_proof_path TEXT;
ALTER TABLE payout_disbursements ADD COLUMN IF NOT EXISTS member_proof_file_name TEXT;
ALTER TABLE payout_disbursements ADD COLUMN IF NOT EXISTS member_proof_uploaded_at TIMESTAMPTZ;
ALTER TABLE payout_disbursements ADD COLUMN IF NOT EXISTS member_proof_review_status TEXT NOT NULL DEFAULT 'not_submitted';
ALTER TABLE payout_disbursements ADD COLUMN IF NOT EXISTS member_proof_review_note TEXT;
ALTER TABLE payout_disbursements ADD COLUMN IF NOT EXISTS member_proof_reviewed_at TIMESTAMPTZ;
ALTER TABLE payout_disbursements ADD COLUMN IF NOT EXISTS member_proof_reviewed_by TEXT;
ALTER TABLE payout_disbursements ADD COLUMN IF NOT EXISTS agent_sent_at TIMESTAMPTZ;
ALTER TABLE payout_disbursements ADD COLUMN IF NOT EXISTS member_response TEXT;
ALTER TABLE payout_disbursements ADD COLUMN IF NOT EXISTS member_responded_at TIMESTAMPTZ;
ALTER TABLE payout_disbursements ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now();
ALTER TABLE payout_disbursements ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
CREATE UNIQUE INDEX IF NOT EXISTS uq_payout_disbursements_slot_id ON payout_disbursements(slot_id);
CREATE INDEX IF NOT EXISTS idx_payout_disbursements_group_id ON payout_disbursements(group_id);
CREATE INDEX IF NOT EXISTS idx_payout_disbursements_member_id ON payout_disbursements(member_id);
CREATE INDEX IF NOT EXISTS idx_payout_disbursements_verification
    ON payout_disbursements(agent_proof_review_status, member_proof_review_status);

-- ------------------------------------------------------------------------------
-- AUTOMATIC UPDATED_AT TRIGGER FUNCTION
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION update_timestamp_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ language 'plpgsql';

CREATE OR REPLACE TRIGGER trg_users_updated_at
BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION update_timestamp_column();

CREATE OR REPLACE TRIGGER trg_agent_accounts_updated_at
BEFORE UPDATE ON agent_accounts FOR EACH ROW EXECUTE FUNCTION update_timestamp_column();

CREATE OR REPLACE TRIGGER trg_susu_groups_updated_at
BEFORE UPDATE ON susu_groups FOR EACH ROW EXECUTE FUNCTION update_timestamp_column();

CREATE OR REPLACE TRIGGER trg_group_members_updated_at
BEFORE UPDATE ON group_members FOR EACH ROW EXECUTE FUNCTION update_timestamp_column();

CREATE OR REPLACE TRIGGER trg_payout_schedules_updated_at
BEFORE UPDATE ON payout_schedules FOR EACH ROW EXECUTE FUNCTION update_timestamp_column();

CREATE OR REPLACE TRIGGER trg_payout_disbursements_updated_at
BEFORE UPDATE ON payout_disbursements FOR EACH ROW EXECUTE FUNCTION update_timestamp_column();

CREATE OR REPLACE TRIGGER trg_payment_configs_updated_at
BEFORE UPDATE ON payment_configs FOR EACH ROW EXECUTE FUNCTION update_timestamp_column();

CREATE OR REPLACE TRIGGER trg_live_support_configs_updated_at
BEFORE UPDATE ON live_support_configs FOR EACH ROW EXECUTE FUNCTION update_timestamp_column();

-- ==============================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- Ensures data integrity and multi-tenant security across groups and members
-- ==============================================================================
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE agent_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE susu_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE group_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE member_slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE daily_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE payout_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE payout_disbursements ENABLE ROW LEVEL SECURITY;
ALTER TABLE feed_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE live_support_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE agent_messages ENABLE ROW LEVEL SECURITY;

-- Permissive policies for application access (can be refined per authenticated user role in Supabase)
-- Permissive policies for application access (drop first so rerunning this file is safe)
DO $$ DECLARE policy_name text; table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['users','agent_accounts','susu_groups','group_members','member_slots','daily_payments','payout_schedules','feed_posts','notifications','payment_configs','live_support_configs','agent_messages']
  LOOP
    FOR policy_name IN
      SELECT p.polname FROM pg_policy p JOIN pg_class c ON c.oid = p.polrelid WHERE c.relname = table_name
    LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON %I', policy_name, table_name);
    END LOOP;
  END LOOP;
END $$;

DROP POLICY IF EXISTS "Public read for active groups" ON susu_groups;
DROP POLICY IF EXISTS "Susu groups access" ON susu_groups;
CREATE POLICY "Public read for active groups" ON susu_groups FOR SELECT USING (true);
CREATE POLICY "Susu groups access" ON susu_groups FOR ALL USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "Public read for feed posts" ON feed_posts;
DROP POLICY IF EXISTS "Feed posts access" ON feed_posts;
CREATE POLICY "Public read for feed posts" ON feed_posts FOR SELECT USING (true);
CREATE POLICY "Feed posts access" ON feed_posts FOR ALL USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "Member self lookup by token or code" ON group_members;
DROP POLICY IF EXISTS "Group members access" ON group_members;
CREATE POLICY "Member self lookup by token or code" ON group_members FOR SELECT USING (true);
CREATE POLICY "Group members access" ON group_members FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Member slots access" ON member_slots FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "General authenticated access" ON users FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Agent accounts access" ON agent_accounts FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Daily payments access" ON daily_payments FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Payout schedules access" ON payout_schedules FOR ALL USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "Payout disbursements access" ON payout_disbursements;
DROP POLICY IF EXISTS "Payout disbursements access" ON payout_disbursements;
DROP POLICY IF EXISTS "Payout participants can view disbursements" ON payout_disbursements;
CREATE POLICY "Payout participants can view disbursements" ON payout_disbursements
FOR SELECT TO anon, authenticated
USING (
    EXISTS (SELECT 1 FROM users u WHERE u.id = auth.uid() AND u.role = 'super_admin')
    OR EXISTS (SELECT 1 FROM agent_accounts a WHERE a.id = payout_disbursements.agent_id AND a.user_id = auth.uid()::text)
    OR EXISTS (SELECT 1 FROM group_members m WHERE m.id = payout_disbursements.member_id AND m.user_id = auth.uid()::text)
);
DROP POLICY IF EXISTS "Agents can create payout records" ON payout_disbursements;
CREATE POLICY "Agents can create payout records" ON payout_disbursements
FOR INSERT TO authenticated
WITH CHECK (
    EXISTS (SELECT 1 FROM agent_accounts a WHERE a.id = payout_disbursements.agent_id AND a.user_id = auth.uid()::text)
);
DROP POLICY IF EXISTS "Agents can update payout delivery" ON payout_disbursements;
CREATE POLICY "Agents can update payout delivery" ON payout_disbursements
FOR UPDATE TO authenticated
USING (
    EXISTS (SELECT 1 FROM agent_accounts a WHERE a.id = payout_disbursements.agent_id AND a.user_id = auth.uid()::text)
)
WITH CHECK (
    EXISTS (SELECT 1 FROM agent_accounts a WHERE a.id = payout_disbursements.agent_id AND a.user_id = auth.uid()::text)
);
DROP POLICY IF EXISTS "Members can respond to payout" ON payout_disbursements;
CREATE POLICY "Members can respond to payout" ON payout_disbursements
FOR UPDATE TO authenticated
USING (
    EXISTS (SELECT 1 FROM group_members m WHERE m.id = payout_disbursements.member_id AND m.user_id = auth.uid()::text)
)
WITH CHECK (
    EXISTS (SELECT 1 FROM group_members m WHERE m.id = payout_disbursements.member_id AND m.user_id = auth.uid()::text)
);
DROP POLICY IF EXISTS "Super admins can review payout proofs" ON payout_disbursements;
CREATE POLICY "Super admins can review payout proofs" ON payout_disbursements
FOR UPDATE TO authenticated
USING (
    EXISTS (SELECT 1 FROM users u WHERE u.id = auth.uid() AND u.role = 'super_admin')
)
WITH CHECK (
    EXISTS (SELECT 1 FROM users u WHERE u.id = auth.uid() AND u.role = 'super_admin')
);
CREATE POLICY "Notifications access" ON notifications FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Payment configs access" ON payment_configs FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Live support configs access" ON live_support_configs FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Agent messages access" ON agent_messages FOR ALL USING (true) WITH CHECK (true);

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('payout-proofs', 'payout-proofs', false, 10485760, ARRAY['image/jpeg', 'image/png', 'application/pdf'])
ON CONFLICT (id) DO UPDATE
SET public = false,
    file_size_limit = 10485760,
    allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'application/pdf'];

DROP POLICY IF EXISTS "Payout proofs access" ON storage.objects;
CREATE POLICY "Payout proofs access" ON storage.objects
FOR SELECT TO anon, authenticated USING (bucket_id = 'payout-proofs');
DROP POLICY IF EXISTS "Payout proofs upload" ON storage.objects;
CREATE POLICY "Payout proofs upload" ON storage.objects
FOR INSERT TO anon, authenticated WITH CHECK (bucket_id = 'payout-proofs');
DROP POLICY IF EXISTS "Payout proofs update" ON storage.objects;
CREATE POLICY "Payout proofs update" ON storage.objects
FOR UPDATE TO anon, authenticated USING (bucket_id = 'payout-proofs') WITH CHECK (bucket_id = 'payout-proofs');
DROP POLICY IF EXISTS "Payout proofs delete" ON storage.objects;
CREATE POLICY "Payout proofs delete" ON storage.objects
FOR DELETE TO anon, authenticated USING (bucket_id = 'payout-proofs');
