import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import type { DbAdapter } from './types.js';

const require = createRequire(import.meta.url);

function toSqliteParams(params: unknown[]): SQLInputValue[] {
  return params.map((v) => {
    if (v === undefined) return null;
    if (typeof v === 'boolean') return v ? 1 : 0;
    return v as SQLInputValue;
  });
}

export class SqliteAdapter implements DbAdapter {
  readonly dialect = 'sqlite' as const;
  readonly raw: DatabaseSync;
  private inTx = false;

  constructor(dbPath: string) {
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    const { DatabaseSync: SqliteDatabaseSync } = require('node:sqlite') as typeof import('node:sqlite');
    this.raw = new SqliteDatabaseSync(dbPath);
    this.raw.exec('PRAGMA journal_mode = WAL;');
    this.raw.exec('PRAGMA foreign_keys = ON;');
  }

  async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    const stmt = this.raw.prepare(sql);
    return stmt.all(...toSqliteParams(params)) as unknown as T[];
  }

  async queryOne<T = Record<string, unknown>>(
    sql: string,
    params: unknown[] = []
  ): Promise<T | undefined> {
    const stmt = this.raw.prepare(sql);
    return stmt.get(...toSqliteParams(params)) as unknown as T | undefined;
  }

  async execute(sql: string, params: unknown[] = []): Promise<void> {
    const stmt = this.raw.prepare(sql);
    stmt.run(...toSqliteParams(params));
  }

  async execScript(sql: string): Promise<void> {
    this.raw.exec(sql);
  }

  async transaction<T>(fn: (tx: DbAdapter) => Promise<T>): Promise<T> {
    if (this.inTx) {
      return fn(this);
    }
    this.inTx = true;
    this.raw.exec('BEGIN IMMEDIATE');
    try {
      const result = await fn(this);
      this.raw.exec('COMMIT');
      return result;
    } catch (err) {
      try {
        this.raw.exec('ROLLBACK');
      } catch {
        // Ignore if already rolled back
      }
      throw err;
    } finally {
      this.inTx = false;
    }
  }

  async close(): Promise<void> {
    this.raw.close();
  }
}
