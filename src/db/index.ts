import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export function isDatabaseConfigured(): boolean {
  const conn = process.env['DATABASE_URL'] || process.env['POSTGRES_URL'];
  const host = process.env['SQL_HOST'];
  return Boolean((conn && conn.trim().length > 0) || (host && host.trim().length > 0));
}

export const createPool = () => {
  if (!global._postgresPool) {
    const conn = process.env['DATABASE_URL'] || process.env['POSTGRES_URL'];

    if (conn && conn.trim().length > 0) {
      const isLocal = conn.includes('localhost') || conn.includes('127.0.0.1');
      global._postgresPool = new Pool({
        connectionString: conn,
        ssl: isLocal ? undefined : { rejectUnauthorized: false },
        max: 10,
        connectionTimeoutMillis: 8000,
      });
    } else {
      global._postgresPool = new Pool({
        host: process.env['SQL_HOST'],
        user: process.env['SQL_USER'],
        password: process.env['SQL_PASSWORD'],
        database: process.env['SQL_DB_NAME'],
        max: 10,
        connectionTimeoutMillis: 8000,
      });
    }

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

const pool = createPool();
export const db = drizzle(pool, { schema });
