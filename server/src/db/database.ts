import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from '../config/env.js';
import { PostgresAdapter } from './postgresAdapter.js';
import { SqliteAdapter } from './sqliteAdapter.js';
import type { DbAdapter } from './types.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

let dbInstance: DbAdapter | null = null;

export function getDb(customSqlitePath?: string): DbAdapter {
  if (customSqlitePath) {
    return new SqliteAdapter(customSqlitePath);
  }
  if (dbInstance) {
    return dbInstance;
  }

  if (env.postgresUrl) {
    dbInstance = new PostgresAdapter(env.postgresUrl);
  } else {
    dbInstance = new SqliteAdapter(env.databasePath);
  }
  return dbInstance;
}

export async function closeDb(): Promise<void> {
  if (dbInstance) {
    await dbInstance.close();
    dbInstance = null;
  }
}

export async function runMigrations(db: DbAdapter): Promise<string[]> {
  await db.execScript(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `);

  const migrationsDir = path.join(__dirname, 'migrations');
  if (!fs.existsSync(migrationsDir)) {
    return [];
  }

  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => {
      if (db.dialect === 'postgres') return f.endsWith('.pg.sql');
      return f.endsWith('.sql') && !f.endsWith('.pg.sql');
    })
    .sort();

  const appliedRows = await db.query<{ version: string }>(
    'SELECT version FROM schema_migrations'
  );
  const appliedSet = new Set(appliedRows.map((r) => r.version));

  const newlyApplied: string[] = [];
  for (const file of files) {
    if (appliedSet.has(file)) continue;
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf-8');
    if (db instanceof SqliteAdapter) {
      db.raw.exec('PRAGMA foreign_keys = OFF;');
    }
    try {
      await db.transaction(async (tx) => {
        await tx.execScript(sql);
        await tx.execute(
          'INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)',
          [file, new Date().toISOString()]
        );
      });
    } finally {
      if (db instanceof SqliteAdapter) {
        db.raw.exec('PRAGMA foreign_keys = ON;');
      }
    }
    newlyApplied.push(file);
  }

  return newlyApplied;
}

export async function createDatabaseBackup(
  db: DbAdapter,
  destinationPath: string
): Promise<void> {
  if (db instanceof SqliteAdapter) {
    fs.mkdirSync(path.dirname(destinationPath), { recursive: true });
    const { backup } = await import('node:sqlite');
    await backup(db.raw, destinationPath);
    return;
  }
  throw new Error(
    'Server-local SQLite snapshots are only available in SQLite mode. Use Download SQL Backup or Download JSON Archive for cloud PostgreSQL databases.'
  );
}

function sqlLiteral(val: unknown): string {
  if (val === null || val === undefined) return 'NULL';
  if (typeof val === 'number') return Number.isFinite(val) ? String(val) : 'NULL';
  if (typeof val === 'bigint') return String(val);
  const str = String(val).replace(/'/g, "''");
  return `'${str}'`;
}

export async function exportSqlDump(db: DbAdapter): Promise<string> {
  const lines: string[] = [
    '-- Roots & Branches Family Archive SQL Backup',
    `-- Dialect: ${db.dialect}`,
    `-- Generated at: ${new Date().toISOString()}`,
    '',
  ];

  const orderedTables = [
    'schema_migrations',
    'users',
    'invitations',
    'family_branches',
    'photographs',
    'persons',
    'relationships',
    'family_stories',
    'submissions',
    'submission_changes',
    'approval_history',
    'activity_logs',
    'app_settings',
  ];

  if (db.dialect === 'sqlite') {
    lines.push('PRAGMA foreign_keys = OFF;', 'BEGIN TRANSACTION;', '');
    const tables = await db.query<{ name: string; sql: string }>(
      `SELECT name, sql FROM sqlite_master
       WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
       ORDER BY rowid ASC`
    );

    for (const table of tables) {
      lines.push(`-- Table: ${table.name}`);
      lines.push(`DROP TABLE IF EXISTS "${table.name}";`);
      lines.push(`${table.sql};`);
      if (table.name === 'sessions') {
        lines.push('-- (Session tokens omitted from export for security)', '');
        continue;
      }
      const rows = await db.query<Record<string, unknown>>(`SELECT * FROM "${table.name}"`);
      for (const row of rows) {
        const cols = Object.keys(row);
        const colList = cols.map((c) => `"${c}"`).join(', ');
        const valList = cols.map((c) => sqlLiteral(row[c])).join(', ');
        lines.push(`INSERT INTO "${table.name}" (${colList}) VALUES (${valList});`);
      }
      lines.push('');
    }
    lines.push('COMMIT;', 'PRAGMA foreign_keys = ON;');
  } else {
    lines.push('BEGIN;', '');
    for (const tableName of orderedTables) {
      lines.push(`-- Table: ${tableName}`);
      const rows = await db.query<Record<string, unknown>>(`SELECT * FROM "${tableName}"`);
      for (const row of rows) {
        const cols = Object.keys(row);
        const colList = cols.map((c) => `"${c}"`).join(', ');
        const valList = cols.map((c) => sqlLiteral(row[c])).join(', ');
        lines.push(
          `INSERT INTO "${tableName}" (${colList}) VALUES (${valList}) ON CONFLICT DO NOTHING;`
        );
      }
      lines.push('');
    }
    lines.push('COMMIT;');
  }

  return lines.join('\n');
}
