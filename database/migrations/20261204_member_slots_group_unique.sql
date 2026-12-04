BEGIN;

DROP INDEX IF EXISTS uq_member_slots_person_week;

DO $$
DECLARE
  duplicate_slot RECORD;
  next_free_week INTEGER;
BEGIN
  FOR duplicate_slot IN
    SELECT slot.id, slot.group_id, slot.payout_week
    FROM member_slots slot
    WHERE EXISTS (
      SELECT 1
      FROM member_slots earlier
      WHERE earlier.group_id = slot.group_id
        AND earlier.payout_week = slot.payout_week
        AND (earlier.created_at, earlier.id) < (slot.created_at, slot.id)
    )
    ORDER BY slot.group_id, slot.payout_week, slot.created_at, slot.id
  LOOP
    next_free_week := duplicate_slot.payout_week + 1;
    WHILE EXISTS (
      SELECT 1
      FROM member_slots occupied
      WHERE occupied.group_id = duplicate_slot.group_id
        AND occupied.payout_week = next_free_week
        AND occupied.id <> duplicate_slot.id
    ) LOOP
      next_free_week := next_free_week + 1;
    END LOOP;

    UPDATE member_slots
    SET payout_week = next_free_week
    WHERE id = duplicate_slot.id;
  END LOOP;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_member_slots_group_week
  ON member_slots (group_id, payout_week);

COMMIT;
