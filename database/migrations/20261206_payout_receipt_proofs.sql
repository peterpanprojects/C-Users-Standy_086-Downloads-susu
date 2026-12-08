BEGIN;

CREATE TABLE IF NOT EXISTS payout_disbursements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id TEXT NOT NULL REFERENCES susu_groups(id) ON DELETE CASCADE,
  slot_id UUID NOT NULL UNIQUE REFERENCES member_slots(id) ON DELETE CASCADE,
  member_id TEXT NOT NULL REFERENCES group_members(id) ON DELETE CASCADE,
  agent_id TEXT NOT NULL REFERENCES agent_accounts(id) ON DELETE CASCADE,
  payout_cycle_number INTEGER NOT NULL CHECK (payout_cycle_number > 0),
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
ALTER TABLE payout_disbursements ADD COLUMN IF NOT EXISTS payout_cycle_number INTEGER;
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

CREATE INDEX IF NOT EXISTS idx_payout_disbursements_group_id ON payout_disbursements(group_id);
CREATE INDEX IF NOT EXISTS idx_payout_disbursements_member_id ON payout_disbursements(member_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_payout_disbursements_slot_id ON payout_disbursements(slot_id);
CREATE INDEX IF NOT EXISTS idx_payout_disbursements_verification
  ON payout_disbursements(agent_proof_review_status, member_proof_review_status);

ALTER TABLE payout_disbursements ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Payout disbursements access" ON payout_disbursements;
CREATE POLICY "Payout disbursements access" ON payout_disbursements
  FOR ALL TO anon, authenticated
  USING (true) WITH CHECK (true);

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
  FOR UPDATE TO anon, authenticated
  USING (bucket_id = 'payout-proofs') WITH CHECK (bucket_id = 'payout-proofs');
DROP POLICY IF EXISTS "Payout proofs delete" ON storage.objects;
CREATE POLICY "Payout proofs delete" ON storage.objects
  FOR DELETE TO anon, authenticated USING (bucket_id = 'payout-proofs');

NOTIFY pgrst, 'reload schema';

COMMIT;
