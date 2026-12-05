BEGIN;

ALTER TABLE susu_groups
  ADD COLUMN IF NOT EXISTS contribution_frequency TEXT NOT NULL DEFAULT 'weekly',
  ADD COLUMN IF NOT EXISTS contribution_interval_days INTEGER NOT NULL DEFAULT 7,
  ADD COLUMN IF NOT EXISTS contribution_days TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS payout_frequency TEXT NOT NULL DEFAULT 'weekly',
  ADD COLUMN IF NOT EXISTS payout_interval_days INTEGER NOT NULL DEFAULT 7,
  ADD COLUMN IF NOT EXISTS payout_days TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS contribution_time TIME,
  ADD COLUMN IF NOT EXISTS start_date DATE;

UPDATE susu_groups
SET start_date = cycle_start_date::DATE,
    fixed_daily_amount = fixed_daily_amount * 7
WHERE start_date IS NULL;

ALTER TABLE susu_groups
  ALTER COLUMN start_date SET DEFAULT CURRENT_DATE,
  ALTER COLUMN start_date SET NOT NULL;

ALTER TABLE member_slots
  ADD COLUMN IF NOT EXISTS amount_per_cycle NUMERIC(12, 2),
  ADD COLUMN IF NOT EXISTS payout_cycle_number INTEGER;

UPDATE member_slots
SET amount_per_cycle = amount_per_week
WHERE amount_per_cycle IS NULL;

UPDATE member_slots
SET payout_cycle_number = payout_week
WHERE payout_cycle_number IS NULL;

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

ALTER TABLE member_slots
  ALTER COLUMN amount_per_cycle SET NOT NULL,
  ALTER COLUMN payout_cycle_number SET NOT NULL;

ALTER TABLE member_slots
  DROP CONSTRAINT IF EXISTS member_slots_amount_per_cycle_check,
  DROP CONSTRAINT IF EXISTS member_slots_payout_cycle_number_check;

ALTER TABLE member_slots
  ADD CONSTRAINT member_slots_amount_per_cycle_check CHECK (amount_per_cycle > 0),
  ADD CONSTRAINT member_slots_payout_cycle_number_check CHECK (payout_cycle_number > 0);

DROP INDEX IF EXISTS uq_member_slots_group_week;
CREATE UNIQUE INDEX IF NOT EXISTS uq_member_slots_group_cycle
  ON member_slots (group_id, payout_cycle_number);

COMMIT;
