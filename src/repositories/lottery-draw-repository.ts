import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { LotteryDraw } from '../types.js';

function mapRow(row: Record<string, unknown> | undefined): LotteryDraw | null {
  if (!row) {
    return null;
  }

  return {
    issue: String(row.issue),
    lotteryType: 'dlt',
    drawDate: String(row.draw_date),
    drawTime: row.draw_time ? String(row.draw_time) : null,
    winningNumbers: String(row.winning_numbers),
    frontNumbers: JSON.parse(String(row.front_numbers)) as string[],
    backNumbers: JSON.parse(String(row.back_numbers)) as string[],
    saleAmount: row.sale_amount ? String(row.sale_amount) : null,
    poolBalance: row.pool_balance ? String(row.pool_balance) : null,
    drawFlowFund: row.draw_flow_fund ? String(row.draw_flow_fund) : null,
    drawPdfUrl: row.draw_pdf_url ? String(row.draw_pdf_url) : null,
    source: String(row.source),
    sourceUrl: String(row.source_url),
    prizeLevels: JSON.parse(String(row.prize_levels)) as LotteryDraw['prizeLevels'],
    rawPayload: JSON.parse(String(row.raw_payload)) as Record<string, unknown>,
    syncedAt: String(row.synced_at)
  };
}

export class LotteryDrawRepository {
  private readonly getLatestStatement;

  private readonly getByIssueStatement;

  private readonly listStatement;

  private readonly listByDateRangeStatement;

  private readonly upsertStatement;

  constructor(private readonly database: DatabaseSync) {
    this.getLatestStatement = this.database.prepare(`
      SELECT *
      FROM lottery_draws
      ORDER BY draw_date DESC, issue DESC
      LIMIT 1
    `);

    this.getByIssueStatement = this.database.prepare(`
      SELECT *
      FROM lottery_draws
      WHERE issue = ?
      LIMIT 1
    `);

    this.listStatement = this.database.prepare(`
      SELECT *
      FROM lottery_draws
      ORDER BY draw_date DESC, issue DESC
      LIMIT ? OFFSET ?
    `);

    this.listByDateRangeStatement = this.database.prepare(`
      SELECT *
      FROM lottery_draws
      WHERE draw_date >= ? AND draw_date <= ?
      ORDER BY draw_date ASC, issue ASC
    `);

    this.upsertStatement = this.database.prepare(`
      INSERT INTO lottery_draws (
        issue,
        lottery_type,
        draw_date,
        draw_time,
        winning_numbers,
        front_numbers,
        back_numbers,
        sale_amount,
        pool_balance,
        draw_flow_fund,
        draw_pdf_url,
        source,
        source_url,
        prize_levels,
        raw_payload,
        synced_at
      ) VALUES (
        @issue,
        @lottery_type,
        @draw_date,
        @draw_time,
        @winning_numbers,
        @front_numbers,
        @back_numbers,
        @sale_amount,
        @pool_balance,
        @draw_flow_fund,
        @draw_pdf_url,
        @source,
        @source_url,
        @prize_levels,
        @raw_payload,
        @synced_at
      )
      ON CONFLICT(issue) DO UPDATE SET
        draw_date = excluded.draw_date,
        draw_time = excluded.draw_time,
        winning_numbers = excluded.winning_numbers,
        front_numbers = excluded.front_numbers,
        back_numbers = excluded.back_numbers,
        sale_amount = excluded.sale_amount,
        pool_balance = excluded.pool_balance,
        draw_flow_fund = excluded.draw_flow_fund,
        draw_pdf_url = excluded.draw_pdf_url,
        source = excluded.source,
        source_url = excluded.source_url,
        prize_levels = excluded.prize_levels,
        raw_payload = excluded.raw_payload,
        synced_at = excluded.synced_at
    `);
  }

  getLatest(): LotteryDraw | null {
    return mapRow(this.getLatestStatement.get() as Record<string, unknown> | undefined);
  }

  getByIssue(issue: string): LotteryDraw | null {
    return mapRow(this.getByIssueStatement.get(issue) as Record<string, unknown> | undefined);
  }

  list(limit: number, offset: number): LotteryDraw[] {
    const rows = this.listStatement.all(limit, offset) as Record<string, unknown>[];
    return rows.map((row) => mapRow(row)).filter((row): row is LotteryDraw => row !== null);
  }

  listByDateRange(startDate: string, endDate: string): LotteryDraw[] {
    const rows = this.listByDateRangeStatement.all(startDate, endDate) as Record<string, unknown>[];
    return rows.map((row) => mapRow(row)).filter((row): row is LotteryDraw => row !== null);
  }

  findExistingIssues(issues: string[]): Set<string> {
    if (issues.length === 0) {
      return new Set<string>();
    }

    const placeholders = issues.map(() => '?').join(', ');
    const statement = this.database.prepare(`
      SELECT issue
      FROM lottery_draws
      WHERE issue IN (${placeholders})
    `);

    const rows = statement.all(...issues) as Array<{ issue: string }>;
    return new Set(rows.map((row) => row.issue));
  }

  upsert(draw: LotteryDraw): void {
    this.upsertStatement.run(this.serialize(draw));
  }

  upsertMany(draws: LotteryDraw[]): void {
    this.database.exec('BEGIN');

    try {
      for (const draw of draws) {
        this.upsert(draw);
      }

      this.database.exec('COMMIT');
    } catch (error) {
      this.database.exec('ROLLBACK');
      throw error;
    }
  }

  close(): void {
    this.database.close();
  }

  private serialize(draw: LotteryDraw): Record<string, SQLInputValue> {
    return {
      issue: draw.issue,
      lottery_type: draw.lotteryType,
      draw_date: draw.drawDate,
      draw_time: draw.drawTime,
      winning_numbers: draw.winningNumbers,
      front_numbers: JSON.stringify(draw.frontNumbers),
      back_numbers: JSON.stringify(draw.backNumbers),
      sale_amount: draw.saleAmount,
      pool_balance: draw.poolBalance,
      draw_flow_fund: draw.drawFlowFund,
      draw_pdf_url: draw.drawPdfUrl,
      source: draw.source,
      source_url: draw.sourceUrl,
      prize_levels: JSON.stringify(draw.prizeLevels),
      raw_payload: JSON.stringify(draw.rawPayload),
      synced_at: draw.syncedAt
    };
  }
}
