BEGIN;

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

ALTER TABLE public.payout_disbursements ADD COLUMN IF NOT EXISTS group_id TEXT;
ALTER TABLE public.payout_disbursements ADD COLUMN IF NOT EXISTS slot_id UUID;
ALTER TABLE public.payout_disbursements ADD COLUMN IF NOT EXISTS member_id TEXT;
ALTER TABLE public.payout_disbursements ADD COLUMN IF NOT EXISTS agent_id TEXT;
ALTER TABLE public.payout_disbursements ADD COLUMN IF NOT EXISTS payout_cycle_number INTEGER;
ALTER TABLE public.payout_disbursements ADD COLUMN IF NOT EXISTS payout_due_date DATE;
ALTER TABLE public.payout_disbursements ADD COLUMN IF NOT EXISTS currency TEXT;
ALTER TABLE public.payout_disbursements ADD COLUMN IF NOT EXISTS pool_amount NUMERIC(12, 2);
ALTER TABLE public.payout_disbursements ADD COLUMN IF NOT EXISTS transfer_amount NUMERIC(12, 2);
ALTER TABLE public.payout_disbursements ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'awaiting_agent';
ALTER TABLE public.payout_disbursements ADD COLUMN IF NOT EXISTS proof_path TEXT;
ALTER TABLE public.payout_disbursements ADD COLUMN IF NOT EXISTS agent_proof_path TEXT;
ALTER TABLE public.payout_disbursements ADD COLUMN IF NOT EXISTS agent_proof_file_name TEXT;
ALTER TABLE public.payout_disbursements ADD COLUMN IF NOT EXISTS agent_proof_uploaded_at TIMESTAMPTZ;
ALTER TABLE public.payout_disbursements ADD COLUMN IF NOT EXISTS agent_proof_review_status TEXT NOT NULL DEFAULT 'not_submitted';
ALTER TABLE public.payout_disbursements ADD COLUMN IF NOT EXISTS agent_proof_review_note TEXT;
ALTER TABLE public.payout_disbursements ADD COLUMN IF NOT EXISTS agent_proof_reviewed_at TIMESTAMPTZ;
ALTER TABLE public.payout_disbursements ADD COLUMN IF NOT EXISTS agent_proof_reviewed_by TEXT;
ALTER TABLE public.payout_disbursements ADD COLUMN IF NOT EXISTS member_proof_path TEXT;
ALTER TABLE public.payout_disbursements ADD COLUMN IF NOT EXISTS member_proof_file_name TEXT;
ALTER TABLE public.payout_disbursements ADD COLUMN IF NOT EXISTS member_proof_uploaded_at TIMESTAMPTZ;
ALTER TABLE public.payout_disbursements ADD COLUMN IF NOT EXISTS member_proof_review_status TEXT NOT NULL DEFAULT 'not_submitted';
ALTER TABLE public.payout_disbursements ADD COLUMN IF NOT EXISTS member_proof_review_note TEXT;
ALTER TABLE public.payout_disbursements ADD COLUMN IF NOT EXISTS member_proof_reviewed_at TIMESTAMPTZ;
ALTER TABLE public.payout_disbursements ADD COLUMN IF NOT EXISTS member_proof_reviewed_by TEXT;
ALTER TABLE public.payout_disbursements ADD COLUMN IF NOT EXISTS agent_sent_at TIMESTAMPTZ;
ALTER TABLE public.payout_disbursements ADD COLUMN IF NOT EXISTS member_response TEXT;
ALTER TABLE public.payout_disbursements ADD COLUMN IF NOT EXISTS member_responded_at TIMESTAMPTZ;
ALTER TABLE public.payout_disbursements ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now();
ALTER TABLE public.payout_disbursements ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE UNIQUE INDEX IF NOT EXISTS uq_payout_disbursements_slot_id
  ON public.payout_disbursements(slot_id) WHERE slot_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_payout_disbursements_verification
  ON public.payout_disbursements(agent_proof_review_status, member_proof_review_status);

ALTER TABLE public.payout_disbursements ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Payout disbursements access" ON public.payout_disbursements;
CREATE POLICY "Payout disbursements access" ON public.payout_disbursements
  FOR ALL TO anon, authenticated
  USING (true)
  WITH CHECK (true);

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('payout-proofs', 'payout-proofs', false, 10485760, ARRAY['image/jpeg', 'image/png', 'application/pdf'])
ON CONFLICT (id) DO UPDATE
SET public = false,
    file_size_limit = 10485760,
    allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'application/pdf'];

DROP POLICY IF EXISTS "Payout proofs access" ON storage.objects;
CREATE POLICY "Payout proofs access" ON storage.objects
  FOR SELECT TO anon, authenticated
  USING (bucket_id = 'payout-proofs');
DROP POLICY IF EXISTS "Payout proofs upload" ON storage.objects;
CREATE POLICY "Payout proofs upload" ON storage.objects
  FOR INSERT TO anon, authenticated
  WITH CHECK (bucket_id = 'payout-proofs');
DROP POLICY IF EXISTS "Payout proofs update" ON storage.objects;
CREATE POLICY "Payout proofs update" ON storage.objects
  FOR UPDATE TO anon, authenticated
  USING (bucket_id = 'payout-proofs')
  WITH CHECK (bucket_id = 'payout-proofs');
DROP POLICY IF EXISTS "Payout proofs delete" ON storage.objects;
CREATE POLICY "Payout proofs delete" ON storage.objects
  FOR DELETE TO anon, authenticated
  USING (bucket_id = 'payout-proofs');

NOTIFY pgrst, 'reload schema';

COMMIT;
