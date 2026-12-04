BEGIN;

CREATE UNIQUE INDEX IF NOT EXISTS uq_group_members_id_group
  ON group_members (id, group_id);

CREATE TABLE IF NOT EXISTS member_slots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id TEXT NOT NULL,
  group_id TEXT NOT NULL REFERENCES susu_groups(id) ON DELETE CASCADE,
  slot_name TEXT NOT NULL CHECK (length(trim(slot_name)) > 0),
  amount_per_week NUMERIC(12, 2) NOT NULL CHECK (amount_per_week > 0),
  payout_week INTEGER NOT NULL CHECK (payout_week > 0),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paid_out', 'defaulted')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT member_slots_member_group_fkey
    FOREIGN KEY (member_id, group_id)
    REFERENCES group_members(id, group_id) ON DELETE CASCADE
);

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
  WHERE NOT EXISTS (
    SELECT 1 FROM member_slots s WHERE s.member_id = m.id
  )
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

CREATE UNIQUE INDEX IF NOT EXISTS uq_member_slots_group_name
  ON member_slots (group_id, lower(trim(slot_name)));
CREATE UNIQUE INDEX IF NOT EXISTS uq_member_slots_person_week
  ON member_slots (member_id, payout_week);
CREATE INDEX IF NOT EXISTS idx_member_slots_group_id ON member_slots(group_id);
CREATE INDEX IF NOT EXISTS idx_member_slots_member_id ON member_slots(member_id);

ALTER TABLE daily_payments ADD COLUMN IF NOT EXISTS slot_id UUID;
ALTER TABLE daily_payments DROP CONSTRAINT IF EXISTS daily_payments_slot_id_fkey;
ALTER TABLE daily_payments
  ADD CONSTRAINT daily_payments_slot_id_fkey
  FOREIGN KEY (slot_id) REFERENCES member_slots(id) ON DELETE CASCADE;

WITH primary_slots AS (
  SELECT DISTINCT ON (member_id) member_id, id
  FROM member_slots
  ORDER BY member_id, created_at, id
)
UPDATE daily_payments p
SET slot_id = s.id
FROM primary_slots s
WHERE p.member_id = s.member_id AND p.slot_id IS NULL;

ALTER TABLE daily_payments DROP CONSTRAINT IF EXISTS uq_member_payment_date;
DROP INDEX IF EXISTS uq_member_payment_date;
CREATE UNIQUE INDEX IF NOT EXISTS uq_member_slot_payment_date
  ON daily_payments (group_id, slot_id, payment_date)
  WHERE slot_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_member_payment_date_without_slot
  ON daily_payments (group_id, member_id, payment_date)
  WHERE slot_id IS NULL;

ALTER TABLE payout_schedules ADD COLUMN IF NOT EXISTS slot_id UUID;
ALTER TABLE payout_schedules DROP CONSTRAINT IF EXISTS payout_schedules_slot_id_fkey;
ALTER TABLE payout_schedules
  ADD CONSTRAINT payout_schedules_slot_id_fkey
  FOREIGN KEY (slot_id) REFERENCES member_slots(id) ON DELETE CASCADE;
UPDATE payout_schedules p
SET slot_id = s.id
FROM member_slots s
WHERE p.slot_id IS NULL
  AND p.member_id = s.member_id
  AND p.group_id = s.group_id
  AND p.week_number = s.payout_week;
ALTER TABLE payout_schedules DROP CONSTRAINT IF EXISTS uq_group_week_number;
CREATE UNIQUE INDEX IF NOT EXISTS uq_payout_schedule_group_slot
  ON payout_schedules (group_id, slot_id)
  WHERE slot_id IS NOT NULL;

ALTER TABLE member_slots ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Member slots access" ON member_slots;
CREATE POLICY "Member slots access" ON member_slots FOR ALL USING (true) WITH CHECK (true);

COMMIT;
