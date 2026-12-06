BEGIN;

ALTER TABLE notifications ADD COLUMN IF NOT EXISTS agent_id TEXT;
ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_agent_id_fkey;
ALTER TABLE notifications ALTER COLUMN agent_id TYPE TEXT USING agent_id::text;
ALTER TABLE notifications
  ADD CONSTRAINT notifications_agent_id_fkey
  FOREIGN KEY (agent_id) REFERENCES agent_accounts(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_notifications_agent_id ON notifications(agent_id);

COMMIT;
