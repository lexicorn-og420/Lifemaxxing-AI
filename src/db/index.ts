import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool, type QueryConfig, type QueryResult } from 'pg';
import * as schema from './schema.ts';
import { getRlsContext } from './rlsContext.ts';

declare global {
  var _postgresPool: Pool | undefined;
  var _rawPoolQuery: Pool['query'] | undefined;
}

const USER_OWNED_TABLES = [
  'imported_files',
  'financial_transactions',
  'normalized_events',
  'social_connections',
  'social_tokens',
  'social_profiles',
  'social_posts',
  'social_metrics',
  'social_sync_logs',
  'review_analyses',
  'audit_logs',
] as const;

export const createPool = () => {
  if (!global._postgresPool) {
    const pool = new Pool({
      host: process.env['SQL_HOST'],
      user: process.env['SQL_USER'],
      password: process.env['SQL_PASSWORD'],
      database: process.env['SQL_DB_NAME'],
      max: 10,
      connectionTimeoutMillis: 15000,
    });

    pool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });

    const originalQuery = pool.query.bind(pool) as (...args: unknown[]) => Promise<QueryResult>;
    global._rawPoolQuery = originalQuery as Pool['query'];

    // Wrap pool.query so every query executed inside an authenticated request
    // runs inside a transaction with transaction-local PostgreSQL RLS settings.
    const wrappedQuery = async (...args: unknown[]): Promise<QueryResult> => {
      const ctx = getRlsContext();
      if (!ctx || (!ctx.firebaseUid && ctx.userId === undefined)) {
        return originalQuery(...args);
      }

      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        if (ctx.firebaseUid) {
          await client.query("SELECT set_config('app.current_firebase_uid', $1, true)", [
            ctx.firebaseUid,
          ]);
        }
        if (typeof ctx.userId === 'number') {
          await client.query("SELECT set_config('app.current_user_id', $1, true)", [
            String(ctx.userId),
          ]);
        }
        const result = await (client.query as (...a: unknown[]) => Promise<QueryResult>)(
          ...(args as [string | QueryConfig, unknown[]?])
        );
        await client.query('COMMIT');
        return result;
      } catch (err) {
        try {
          await client.query('ROLLBACK');
        } catch {
          // ignore rollback error
        }
        throw err;
      } finally {
        client.release();
      }
    };

    pool.query = wrappedQuery as Pool['query'];
    global._postgresPool = pool;
  }
  return global._postgresPool;
};

const pool = createPool();
export const db = drizzle(pool, { schema });
