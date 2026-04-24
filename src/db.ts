import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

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
  `);

  return database;
}
