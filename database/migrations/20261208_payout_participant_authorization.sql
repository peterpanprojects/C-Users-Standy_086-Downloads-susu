BEGIN;

CREATE OR REPLACE FUNCTION public.guard_payout_disbursement_update()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF auth.role() = 'service_role' THEN
    RETURN NEW;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.agent_accounts a
    WHERE a.id = OLD.agent_id
      AND a.user_id = auth.uid()::text
  ) THEN
    IF OLD.status NOT IN ('awaiting_agent', 'member_disputed')
      OR NEW.id <> OLD.id
      OR NEW.group_id <> OLD.group_id
      OR NEW.agent_id <> OLD.agent_id
      OR NEW.member_id <> OLD.member_id
      OR NEW.week_number <> OLD.week_number
      OR NEW.week_start_date <> OLD.week_start_date
      OR NEW.week_end_date <> OLD.week_end_date
      OR NEW.currency <> OLD.currency
      OR NEW.pool_amount <> OLD.pool_amount
      OR NEW.transfer_amount <> OLD.transfer_amount
      OR NEW.transfer_reference IS DISTINCT FROM OLD.transfer_reference
      OR NEW.transfer_code IS DISTINCT FROM OLD.transfer_code
      OR NEW.failure_reason IS DISTINCT FROM OLD.failure_reason
      OR NEW.member_response IS DISTINCT FROM OLD.member_response
      OR NEW.member_responded_at IS DISTINCT FROM OLD.member_responded_at
      OR NEW.agent_proof_path IS DISTINCT FROM OLD.agent_proof_path
      OR NEW.agent_proof_file_name IS DISTINCT FROM OLD.agent_proof_file_name
      OR NEW.agent_proof_uploaded_at IS DISTINCT FROM OLD.agent_proof_uploaded_at
      OR NEW.agent_proof_review_status IS DISTINCT FROM OLD.agent_proof_review_status
      OR NEW.agent_proof_review_note IS DISTINCT FROM OLD.agent_proof_review_note
      OR NEW.agent_proof_reviewed_at IS DISTINCT FROM OLD.agent_proof_reviewed_at
      OR NEW.agent_proof_reviewed_by IS DISTINCT FROM OLD.agent_proof_reviewed_by
      OR NEW.member_proof_path IS DISTINCT FROM OLD.member_proof_path
      OR NEW.member_proof_file_name IS DISTINCT FROM OLD.member_proof_file_name
      OR NEW.member_proof_uploaded_at IS DISTINCT FROM OLD.member_proof_uploaded_at
      OR NEW.member_proof_review_status IS DISTINCT FROM OLD.member_proof_review_status
      OR NEW.member_proof_review_note IS DISTINCT FROM OLD.member_proof_review_note
      OR NEW.member_proof_reviewed_at IS DISTINCT FROM OLD.member_proof_reviewed_at
      OR NEW.member_proof_reviewed_by IS DISTINCT FROM OLD.member_proof_reviewed_by
      OR NEW.created_at <> OLD.created_at
      OR NEW.status <> 'sent_to_member'
      OR NEW.proof_path IS NULL
      OR split_part(NEW.proof_path, '/', 1) <> OLD.id::text
    THEN
      RAISE EXCEPTION 'Agents may only submit proof of member delivery.';
    END IF;
    NEW.agent_sent_at := now();
    RETURN NEW;
  END IF;

  IF current_setting('app.payout_member_rpc', true) = 'on' THEN
    IF NEW.id <> OLD.id
      OR NEW.group_id <> OLD.group_id
      OR NEW.agent_id <> OLD.agent_id
      OR NEW.member_id <> OLD.member_id
      OR NEW.week_number <> OLD.week_number
      OR NEW.week_start_date <> OLD.week_start_date
      OR NEW.week_end_date <> OLD.week_end_date
      OR NEW.currency <> OLD.currency
      OR NEW.pool_amount <> OLD.pool_amount
      OR NEW.transfer_amount <> OLD.transfer_amount
      OR NEW.transfer_reference IS DISTINCT FROM OLD.transfer_reference
      OR NEW.transfer_code IS DISTINCT FROM OLD.transfer_code
      OR NEW.failure_reason IS DISTINCT FROM OLD.failure_reason
      OR NEW.proof_path IS DISTINCT FROM OLD.proof_path
      OR NEW.agent_sent_at IS DISTINCT FROM OLD.agent_sent_at
      OR NEW.agent_proof_path IS DISTINCT FROM OLD.agent_proof_path
      OR NEW.agent_proof_file_name IS DISTINCT FROM OLD.agent_proof_file_name
      OR NEW.agent_proof_uploaded_at IS DISTINCT FROM OLD.agent_proof_uploaded_at
      OR NEW.agent_proof_review_status IS DISTINCT FROM OLD.agent_proof_review_status
      OR NEW.agent_proof_review_note IS DISTINCT FROM OLD.agent_proof_review_note
      OR NEW.agent_proof_reviewed_at IS DISTINCT FROM OLD.agent_proof_reviewed_at
      OR NEW.agent_proof_reviewed_by IS DISTINCT FROM OLD.agent_proof_reviewed_by
      OR NEW.created_at <> OLD.created_at
      OR OLD.status NOT IN ('sent_to_member', 'member_disputed', 'member_received')
      OR NEW.member_response IS NULL
      OR NEW.member_response NOT IN ('received', 'not_received')
      OR (NEW.member_response = 'received' AND NEW.status <> 'member_received')
      OR (NEW.member_response = 'not_received' AND NEW.status <> 'member_disputed')
      OR (NEW.member_proof_path IS NOT NULL AND split_part(NEW.member_proof_path, '/', 1) <> OLD.id::text)
    THEN
      RAISE EXCEPTION 'Members may only confirm or dispute a sent payout.';
    END IF;
    NEW.member_responded_at := now();
    RETURN NEW;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.group_members m
    WHERE m.id = OLD.member_id
      AND m.user_id = auth.uid()::text
  ) THEN
    IF NEW.id <> OLD.id
      OR NEW.group_id <> OLD.group_id
      OR NEW.agent_id <> OLD.agent_id
      OR NEW.member_id <> OLD.member_id
      OR NEW.week_number <> OLD.week_number
      OR NEW.week_start_date <> OLD.week_start_date
      OR NEW.week_end_date <> OLD.week_end_date
      OR NEW.currency <> OLD.currency
      OR NEW.pool_amount <> OLD.pool_amount
      OR NEW.transfer_amount <> OLD.transfer_amount
      OR NEW.transfer_reference IS DISTINCT FROM OLD.transfer_reference
      OR NEW.transfer_code IS DISTINCT FROM OLD.transfer_code
      OR NEW.failure_reason IS DISTINCT FROM OLD.failure_reason
      OR NEW.proof_path IS DISTINCT FROM OLD.proof_path
      OR NEW.agent_sent_at IS DISTINCT FROM OLD.agent_sent_at
      OR NEW.agent_proof_path IS DISTINCT FROM OLD.agent_proof_path
      OR NEW.agent_proof_file_name IS DISTINCT FROM OLD.agent_proof_file_name
      OR NEW.agent_proof_uploaded_at IS DISTINCT FROM OLD.agent_proof_uploaded_at
      OR NEW.agent_proof_review_status IS DISTINCT FROM OLD.agent_proof_review_status
      OR NEW.agent_proof_review_note IS DISTINCT FROM OLD.agent_proof_review_note
      OR NEW.agent_proof_reviewed_at IS DISTINCT FROM OLD.agent_proof_reviewed_at
      OR NEW.agent_proof_reviewed_by IS DISTINCT FROM OLD.agent_proof_reviewed_by
      OR NEW.created_at <> OLD.created_at
      OR OLD.status NOT IN ('sent_to_member', 'member_disputed')
      OR NEW.member_response IS NULL
      OR NEW.member_response NOT IN ('received', 'not_received')
      OR (NEW.member_response = 'received' AND NEW.status <> 'member_received')
      OR (NEW.member_response = 'not_received' AND NEW.status <> 'member_disputed')
    THEN
      RAISE EXCEPTION 'Members may only confirm or dispute a sent payout.';
    END IF;
    NEW.member_responded_at := now();
    RETURN NEW;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.users u
    WHERE u.id = auth.uid()
      AND u.role = 'super_admin'
  ) THEN
    IF NEW.id <> OLD.id
      OR NEW.group_id <> OLD.group_id
      OR NEW.agent_id <> OLD.agent_id
      OR NEW.member_id <> OLD.member_id
      OR NEW.week_number <> OLD.week_number
      OR NEW.week_start_date <> OLD.week_start_date
      OR NEW.week_end_date <> OLD.week_end_date
      OR NEW.currency <> OLD.currency
      OR NEW.pool_amount <> OLD.pool_amount
      OR NEW.transfer_amount <> OLD.transfer_amount
      OR NEW.status <> OLD.status
      OR NEW.transfer_reference IS DISTINCT FROM OLD.transfer_reference
      OR NEW.transfer_code IS DISTINCT FROM OLD.transfer_code
      OR NEW.failure_reason IS DISTINCT FROM OLD.failure_reason
      OR NEW.proof_path IS DISTINCT FROM OLD.proof_path
      OR NEW.agent_sent_at IS DISTINCT FROM OLD.agent_sent_at
      OR NEW.member_response IS DISTINCT FROM OLD.member_response
      OR NEW.member_responded_at IS DISTINCT FROM OLD.member_responded_at
      OR NEW.agent_proof_path IS DISTINCT FROM OLD.agent_proof_path
      OR NEW.agent_proof_file_name IS DISTINCT FROM OLD.agent_proof_file_name
      OR NEW.agent_proof_uploaded_at IS DISTINCT FROM OLD.agent_proof_uploaded_at
      OR NEW.member_proof_path IS DISTINCT FROM OLD.member_proof_path
      OR NEW.member_proof_file_name IS DISTINCT FROM OLD.member_proof_file_name
      OR NEW.member_proof_uploaded_at IS DISTINCT FROM OLD.member_proof_uploaded_at
      OR NEW.created_at <> OLD.created_at
      OR (NEW.agent_proof_review_status IS DISTINCT FROM OLD.agent_proof_review_status
          AND COALESCE(NEW.agent_proof_path, NEW.proof_path) IS NULL)
      OR (NEW.member_proof_review_status IS DISTINCT FROM OLD.member_proof_review_status
          AND NEW.member_proof_path IS NULL)
    THEN
      RAISE EXCEPTION 'Super Admins may only review submitted payout proof.';
    END IF;
    IF NEW.agent_proof_review_status IS DISTINCT FROM OLD.agent_proof_review_status
      OR NEW.agent_proof_review_note IS DISTINCT FROM OLD.agent_proof_review_note THEN
      NEW.agent_proof_reviewed_at := now();
      NEW.agent_proof_reviewed_by := auth.uid()::text;
    END IF;
    IF NEW.member_proof_review_status IS DISTINCT FROM OLD.member_proof_review_status
      OR NEW.member_proof_review_note IS DISTINCT FROM OLD.member_proof_review_note THEN
      NEW.member_proof_reviewed_at := now();
      NEW.member_proof_reviewed_by := auth.uid()::text;
    END IF;
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Not authorized to update this payout.';
END;
$$;

CREATE OR REPLACE FUNCTION public.get_member_payout_disbursement(
  p_slot_id UUID,
  p_member_code TEXT
)
RETURNS SETOF public.payout_disbursements
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT d.*
  FROM public.payout_disbursements d
  JOIN public.group_members m ON m.id = d.member_id
  WHERE d.slot_id = p_slot_id
    AND upper(trim(m.unique_code)) = upper(trim(p_member_code));
$$;

CREATE OR REPLACE FUNCTION public.submit_member_payout_response(
  p_payout_id TEXT,
  p_member_code TEXT,
  p_response TEXT,
  p_proof_path TEXT DEFAULT NULL,
  p_proof_file_name TEXT DEFAULT NULL
)
RETURNS SETOF public.payout_disbursements
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  payout_row public.payout_disbursements%ROWTYPE;
BEGIN
  IF p_response NOT IN ('received', 'not_received') THEN
    RAISE EXCEPTION 'Choose whether you received the payout.';
  END IF;

  SELECT d.*
  INTO payout_row
  FROM public.payout_disbursements d
  JOIN public.group_members m ON m.id = d.member_id
  WHERE d.id::text = p_payout_id
    AND upper(trim(m.unique_code)) = upper(trim(p_member_code));

  IF NOT FOUND THEN
    RAISE EXCEPTION 'The member code does not match this payout.';
  END IF;
  IF payout_row.status NOT IN ('sent_to_member', 'member_disputed', 'member_received') THEN
    RAISE EXCEPTION 'The agent must submit delivery proof before you can respond.';
  END IF;
  IF p_proof_path IS NOT NULL
    AND split_part(p_proof_path, '/', 1) <> payout_row.id::text THEN
    RAISE EXCEPTION 'The receipt path does not match this payout.';
  END IF;

  PERFORM set_config('app.payout_member_rpc', 'on', true);
  RETURN QUERY
  UPDATE public.payout_disbursements d
  SET member_response = p_response,
      member_responded_at = now(),
      status = CASE WHEN p_response = 'received' THEN 'member_received' ELSE 'member_disputed' END,
      member_proof_path = COALESCE(p_proof_path, d.member_proof_path),
      member_proof_file_name = COALESCE(p_proof_file_name, d.member_proof_file_name),
      member_proof_uploaded_at = CASE WHEN p_proof_path IS NOT NULL THEN now() ELSE d.member_proof_uploaded_at END,
      member_proof_review_status = CASE WHEN p_proof_path IS NOT NULL THEN 'pending' ELSE d.member_proof_review_status END,
      member_proof_review_note = CASE WHEN p_proof_path IS NOT NULL THEN NULL ELSE d.member_proof_review_note END,
      member_proof_reviewed_at = CASE WHEN p_proof_path IS NOT NULL THEN NULL ELSE d.member_proof_reviewed_at END,
      member_proof_reviewed_by = CASE WHEN p_proof_path IS NOT NULL THEN NULL ELSE d.member_proof_reviewed_by END
  WHERE d.id = payout_row.id
  RETURNING d.*;
END;
$$;

REVOKE ALL ON FUNCTION public.get_member_payout_disbursement(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_member_payout_disbursement(UUID, TEXT) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.submit_member_payout_response(TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_member_payout_response(TEXT, TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;

DROP POLICY IF EXISTS "Payout disbursements access" ON public.payout_disbursements;
DROP POLICY IF EXISTS "Agents can create payout records" ON public.payout_disbursements;
CREATE POLICY "Agents can create payout records" ON public.payout_disbursements
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.agent_accounts a
      WHERE a.id = payout_disbursements.agent_id
        AND a.user_id = auth.uid()::text
    )
  );
DROP POLICY IF EXISTS "Super admins can review payout proofs" ON public.payout_disbursements;
CREATE POLICY "Super admins can review payout proofs" ON public.payout_disbursements
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = auth.uid()
        AND u.role = 'super_admin'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = auth.uid()
        AND u.role = 'super_admin'
    )
  );

NOTIFY pgrst, 'reload schema';
COMMIT;
