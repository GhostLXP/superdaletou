import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

function ensureColumn(database: DatabaseSync, tableName: string, columnName: string, definition: string): void {
  const columns = database.prepare(`PRAGMA table_info(${tableName})`).all() as Array<{ name: string }>;

  if (!columns.some((column) => column.name === columnName)) {
    database.exec(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${definition}`);
  }
}

export function createDatabase(dbPath: string): DatabaseSync {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const database = new DatabaseSync(dbPath);

  database.exec(`
    CREATE TABLE IF NOT EXISTS lottery_draws (
      issue TEXT PRIMARY KEY,
      lottery_type TEXT NOT NULL,
      draw_date TEXT NOT NULL,
      draw_time TEXT,
      winning_numbers TEXT NOT NULL,
      front_numbers TEXT NOT NULL,
      back_numbers TEXT NOT NULL,
      sale_amount TEXT,
      pool_balance TEXT,
      draw_flow_fund TEXT,
      draw_pdf_url TEXT,
      source TEXT NOT NULL,
      source_url TEXT NOT NULL,
      prize_levels TEXT NOT NULL,
      raw_payload TEXT NOT NULL,
      synced_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_lottery_draws_draw_date
    ON lottery_draws(draw_date DESC, issue DESC);

    CREATE TABLE IF NOT EXISTS virtual_accounts (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      token TEXT UNIQUE,
      balance_points INTEGER NOT NULL,
      initial_points INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS point_transactions (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL,
      bet_id TEXT,
      type TEXT NOT NULL,
      points INTEGER NOT NULL,
      balance_after INTEGER NOT NULL,
      description TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_point_transactions_account
    ON point_transactions(account_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS dlt_bets (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL,
      front_numbers TEXT NOT NULL,
      back_numbers TEXT NOT NULL,
      cost_points INTEGER NOT NULL,
      status TEXT NOT NULL,
      target_issue TEXT,
      target_draw_date TEXT NOT NULL,
      settled_issue TEXT,
      front_hit_count INTEGER,
      back_hit_count INTEGER,
      prize_level TEXT,
      prize_points INTEGER NOT NULL DEFAULT 0,
      error_message TEXT,
      created_at TEXT NOT NULL,
      settled_at TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_dlt_bets_status
    ON dlt_bets(status, target_draw_date);
  `);

  ensureColumn(database, 'virtual_accounts', 'username', 'TEXT');
  ensureColumn(database, 'virtual_accounts', 'password_hash', 'TEXT');
  ensureColumn(database, 'virtual_accounts', 'token', 'TEXT');

  database.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_virtual_accounts_username
    ON virtual_accounts(username);

    CREATE UNIQUE INDEX IF NOT EXISTS idx_virtual_accounts_token
    ON virtual_accounts(token);
  `);

  return database;
}
