import path from 'node:path';
import { mkdir } from 'node:fs/promises';
import type { PoolClient, QueryResultRow } from 'pg';

type QueryResult<T> = { rows: T[] };
export interface Connection {
  query<T extends QueryResultRow = QueryResultRow>(sql: string, params?: unknown[]): Promise<QueryResult<T>>;
}
interface Database extends Connection {
  transaction<T>(fn: (db: Connection) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

const schema = `
CREATE TABLE IF NOT EXISTS imports (
  id TEXT PRIMARY KEY,
  filename TEXT NOT NULL,
  imported_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  source TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  summary JSONB NOT NULL
);
CREATE TABLE IF NOT EXISTS work_orders (
  key TEXT PRIMARY KEY,
  client TEXT NOT NULL,
  main_id TEXT NOT NULL,
  main_name TEXT NOT NULL,
  project_id TEXT NOT NULL,
  project_name TEXT NOT NULL,
  order_id TEXT NOT NULL,
  name TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS estimates (
  work_order_key TEXT PRIMARY KEY REFERENCES work_orders(key),
  hours NUMERIC(14,4) NOT NULL CHECK (hours >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS time_entries (
  id BIGSERIAL PRIMARY KEY,
  import_id TEXT NOT NULL REFERENCES imports(id),
  work_order_key TEXT NOT NULL REFERENCES work_orders(key),
  resource_id TEXT NOT NULL,
  resource TEXT NOT NULL,
  item_date DATE NOT NULL,
  hours NUMERIC(14,4) NOT NULL,
  timecode TEXT NOT NULL,
  activity TEXT NOT NULL,
  description TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS time_entries_import ON time_entries(import_id);
CREATE TABLE IF NOT EXISTS app_state (
  singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
  active_import_id TEXT REFERENCES imports(id)
);
INSERT INTO app_state(singleton) VALUES (1) ON CONFLICT DO NOTHING;
`;

async function initialize(): Promise<Database> {
  if (process.env.DATABASE_URL) {
    const { Pool } = await import('pg');
    const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 8 });
    await pool.query(schema);
    return {
      query: <T extends QueryResultRow>(sql: string, params?: unknown[]) => pool.query<T>(sql, params),
      close: () => pool.end(),
      async transaction(fn) {
        const client: PoolClient = await pool.connect();
        try {
          await client.query('BEGIN');
          const result = await fn({ query: <T extends QueryResultRow>(sql: string, params?: unknown[]) => client.query<T>(sql, params) });
          await client.query('COMMIT');
          return result;
        } catch (error) { await client.query('ROLLBACK'); throw error; }
        finally { client.release(); }
      },
    };
  }
  if (process.env.NODE_ENV === 'production' && !process.env.ALLOW_EMBEDDED_DB) {
    throw new Error('DATABASE_URL måste vara satt i serverdrift. Se README.');
  }
  // Local development only: persistent PostgreSQL-compatible embedded database.
  // Production uses PostgreSQL through DATABASE_URL, with identical schema/queries.
  const { PGlite } = await import('@electric-sql/pglite');
  const dir = path.resolve(process.env.LOCAL_DATA_DIR || 'data/dev-postgres');
  await mkdir(dir, { recursive: true });
  const db = new PGlite(dir);
  await db.exec(schema);
  return {
    query: (sql, params) => db.query(sql, params),
    transaction: fn => db.transaction(tx => fn({ query: (sql, params) => tx.query(sql, params) })),
    close: () => db.close(),
  };
}

export async function closeDatabase() {
  if (globalDb.projectDb) await (await globalDb.projectDb).close();
  globalDb.projectDb = undefined;
}

const globalDb = globalThis as unknown as { projectDb?: Promise<Database> };
export function database(): Promise<Database> {
  if (!globalDb.projectDb) {
    globalDb.projectDb = initialize().catch(error => { globalDb.projectDb = undefined; throw error; });
  }
  return globalDb.projectDb;
}
