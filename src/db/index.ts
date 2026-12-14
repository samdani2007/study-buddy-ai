import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema.ts';

const pool = new pg.Pool({
  host: process.env.SQL_HOST,
  port: 5432,
  user: process.env.SQL_USER,
  password: process.env.SQL_PASSWORD,
  database: process.env.SQL_DB_NAME,
  ssl: false,
});

export const db = drizzle(pool, { schema });
export { pool };
