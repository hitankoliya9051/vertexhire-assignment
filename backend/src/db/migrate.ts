import type { QueryExecutor } from './pool.js';

const MIGRATION_STATEMENTS: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    seq BIGSERIAL NOT NULL,
    user_id VARCHAR(128) NOT NULL,
    title VARCHAR(200) NOT NULL,
    message TEXT NOT NULL,
    type VARCHAR(16) NOT NULL CHECK (type IN ('info', 'success', 'warning', 'error')),
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    read_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS idx_notifications_user_seq
    ON notifications (user_id, seq DESC);`,
  `CREATE INDEX IF NOT EXISTS idx_notifications_user_unread
    ON notifications (user_id)
    WHERE is_read = FALSE;`,
];

export async function runMigrations(executor: QueryExecutor): Promise<void> {
  for (const statement of MIGRATION_STATEMENTS) {
    await executor.query(statement);
  }
}
