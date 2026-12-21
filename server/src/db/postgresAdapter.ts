import { Pool, type PoolClient } from 'pg';
import type { DbAdapter } from './types.js';

/**
 * Converts SQLite-style `?` positional placeholders to PostgreSQL `$1, $2, ...`
 * while skipping any `?` inside single-quoted SQL string literals.
 */
export function translatePlaceholders(sql: string): string {
  let out = '';
  let idx = 1;
  let inSingleQuote = false;

  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'") {
      if (inSingleQuote && sql[i + 1] === "'") {
        out += "''";
        i++;
        continue;
      }
      inSingleQuote = !inSingleQuote;
      out += ch;
    } else if (ch === '?' && !inSingleQuote) {
      out += `$${idx++}`;
    } else {
      out += ch;
    }
  }
  return out;
}

function normalizeParams(params: unknown[]): unknown[] {
  return params.map((v) => (v === undefined ? null : v));
}

class PostgresTxAdapter implements DbAdapter {
  readonly dialect = 'postgres' as const;

  constructor(private readonly client: PoolClient) {}

  async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    const res = await this.client.query(translatePlaceholders(sql), normalizeParams(params));
    return res.rows as T[];
  }

  async queryOne<T = Record<string, unknown>>(
    sql: string,
    params: unknown[] = []
  ): Promise<T | undefined> {
    const rows = await this.query<T>(sql, params);
    return rows[0];
  }

  async execute(sql: string, params: unknown[] = []): Promise<void> {
    await this.client.query(translatePlaceholders(sql), normalizeParams(params));
  }

  async execScript(sql: string): Promise<void> {
    await this.client.query(sql);
  }

  async transaction<T>(fn: (tx: DbAdapter) => Promise<T>): Promise<T> {
    return fn(this);
  }

  async close(): Promise<void> {
    // Pool lifecycle is managed by parent PostgresAdapter
  }
}

export class PostgresAdapter implements DbAdapter {
  readonly dialect = 'postgres' as const;
  private readonly pool: Pool;

  constructor(connectionString: string) {
    const requiresSsl =
      !/localhost|127\.0\.0\.1/i.test(connectionString) &&
      !/sslmode=disable/i.test(connectionString);

    this.pool = new Pool({
      connectionString,
      max: 10,
      idleTimeoutMillis: 20000,
      ssl: requiresSsl ? { rejectUnauthorized: false } : undefined,
    });
  }

  async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    const res = await this.pool.query(translatePlaceholders(sql), normalizeParams(params));
    return res.rows as T[];
  }

  async queryOne<T = Record<string, unknown>>(
    sql: string,
    params: unknown[] = []
  ): Promise<T | undefined> {
    const rows = await this.query<T>(sql, params);
    return rows[0];
  }

  async execute(sql: string, params: unknown[] = []): Promise<void> {
    await this.pool.query(translatePlaceholders(sql), normalizeParams(params));
  }

  async execScript(sql: string): Promise<void> {
    await this.pool.query(sql);
  }

  async transaction<T>(fn: (tx: DbAdapter) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const tx = new PostgresTxAdapter(client);
      const result = await fn(tx);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      try {
        await client.query('ROLLBACK');
      } catch {
        // Ignore rollback failure
      }
      throw err;
    } finally {
      client.release();
    }
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}
