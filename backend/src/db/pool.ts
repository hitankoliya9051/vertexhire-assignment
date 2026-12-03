import { Pool, type QueryResult, type QueryResultRow } from 'pg';

export interface QueryExecutor {
  query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    params?: unknown[],
  ): Promise<QueryResult<T>>;
}

export function createPool(databaseUrl: string): Pool {
  const needsSsl =
    process.env.DATABASE_SSL === 'true' ||
    /sslmode=require|render\.com|neon\.tech|supabase\.co/i.test(databaseUrl);

  return new Pool({
    connectionString: databaseUrl,
    ...(needsSsl ? { ssl: { rejectUnauthorized: false } } : {}),
    max: 20,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  });
}

export async function waitForDatabase(
  executor: QueryExecutor,
  retries = 10,
  delayMs = 1500,
): Promise<void> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      await executor.query('SELECT 1');
      return;
    } catch (error) {
      lastError = error;
      if (attempt < retries) {
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error('Database connection failed after retries');
}
