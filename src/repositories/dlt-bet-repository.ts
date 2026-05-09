import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { BetStatus, DltBet } from '../types.js';

function mapBet(row: Record<string, unknown> | undefined): DltBet | null {
  if (!row) {
    return null;
  }

  return {
    id: String(row.id),
    accountId: String(row.account_id),
    frontNumbers: JSON.parse(String(row.front_numbers)) as string[],
    backNumbers: JSON.parse(String(row.back_numbers)) as string[],
    costPoints: Number(row.cost_points),
    status: String(row.status) as BetStatus,
    targetIssue: row.target_issue ? String(row.target_issue) : null,
    targetDrawDate: String(row.target_draw_date),
    settledIssue: row.settled_issue ? String(row.settled_issue) : null,
    frontHitCount: row.front_hit_count === null ? null : Number(row.front_hit_count),
    backHitCount: row.back_hit_count === null ? null : Number(row.back_hit_count),
    prizeLevel: row.prize_level ? String(row.prize_level) : null,
    prizePoints: Number(row.prize_points),
    errorMessage: row.error_message ? String(row.error_message) : null,
    createdAt: String(row.created_at),
    settledAt: row.settled_at ? String(row.settled_at) : null
  };
}

export class DltBetRepository {
  private readonly insertStatement;

  private readonly getByIdStatement;

  private readonly listAllStatement;

  private readonly listByStatusStatement;

  private readonly listByAccountStatement;

  private readonly listByAccountAndStatusStatement;

  private readonly listPendingStatement;

  private readonly settleStatement;

  constructor(private readonly database: DatabaseSync) {
    this.insertStatement = this.database.prepare(`
      INSERT INTO dlt_bets (
        id,
        account_id,
        front_numbers,
        back_numbers,
        cost_points,
        status,
        target_issue,
        target_draw_date,
        settled_issue,
        front_hit_count,
        back_hit_count,
        prize_level,
        prize_points,
        error_message,
        created_at,
        settled_at
      ) VALUES (
        @id,
        @account_id,
        @front_numbers,
        @back_numbers,
        @cost_points,
        @status,
        @target_issue,
        @target_draw_date,
        @settled_issue,
        @front_hit_count,
        @back_hit_count,
        @prize_level,
        @prize_points,
        @error_message,
        @created_at,
        @settled_at
      )
    `);

    this.getByIdStatement = this.database.prepare(`
      SELECT *
      FROM dlt_bets
      WHERE id = ?
      LIMIT 1
    `);

    this.listAllStatement = this.database.prepare(`
      SELECT *
      FROM dlt_bets
      ORDER BY created_at DESC
      LIMIT ? OFFSET ?
    `);

    this.listByStatusStatement = this.database.prepare(`
      SELECT *
      FROM dlt_bets
      WHERE status = ?
      ORDER BY created_at DESC
      LIMIT ? OFFSET ?
    `);

    this.listByAccountStatement = this.database.prepare(`
      SELECT *
      FROM dlt_bets
      WHERE account_id = ?
      ORDER BY created_at DESC
      LIMIT ? OFFSET ?
    `);

    this.listByAccountAndStatusStatement = this.database.prepare(`
      SELECT *
      FROM dlt_bets
      WHERE account_id = ? AND status = ?
      ORDER BY created_at DESC
      LIMIT ? OFFSET ?
    `);

    this.listPendingStatement = this.database.prepare(`
      SELECT *
      FROM dlt_bets
      WHERE status = 'pending'
      ORDER BY target_draw_date ASC, created_at ASC
    `);

    this.settleStatement = this.database.prepare(`
      UPDATE dlt_bets
      SET
        status = @status,
        settled_issue = @settled_issue,
        front_hit_count = @front_hit_count,
        back_hit_count = @back_hit_count,
        prize_level = @prize_level,
        prize_points = @prize_points,
        error_message = @error_message,
        settled_at = @settled_at
      WHERE id = @id AND status = 'pending'
    `);
  }

  create(bet: DltBet): void {
    this.insertStatement.run(this.serialize(bet));
  }

  getById(id: string): DltBet | null {
    return mapBet(this.getByIdStatement.get(id) as Record<string, unknown> | undefined);
  }

  list(limit: number, offset: number, status?: BetStatus): DltBet[] {
    const rows = status
      ? this.listByStatusStatement.all(status, limit, offset)
      : this.listAllStatement.all(limit, offset);

    return (rows as Record<string, unknown>[])
      .map((row) => mapBet(row))
      .filter((row): row is DltBet => row !== null);
  }

  listByAccount(accountId: string, limit: number, offset: number, status?: BetStatus): DltBet[] {
    const rows = status
      ? this.listByAccountAndStatusStatement.all(accountId, status, limit, offset)
      : this.listByAccountStatement.all(accountId, limit, offset);

    return (rows as Record<string, unknown>[])
      .map((row) => mapBet(row))
      .filter((row): row is DltBet => row !== null);
  }

  listPending(): DltBet[] {
    const rows = this.listPendingStatement.all() as Record<string, unknown>[];
    return rows.map((row) => mapBet(row)).filter((row): row is DltBet => row !== null);
  }

  settle(
    betId: string,
    settlement: {
      status: BetStatus;
      settledIssue: string;
      frontHitCount: number;
      backHitCount: number;
      prizeLevel: string | null;
      prizePoints: number;
      errorMessage: string | null;
      settledAt: string;
    }
  ): boolean {
    const result = this.settleStatement.run({
      id: betId,
      status: settlement.status,
      settled_issue: settlement.settledIssue,
      front_hit_count: settlement.frontHitCount,
      back_hit_count: settlement.backHitCount,
      prize_level: settlement.prizeLevel,
      prize_points: settlement.prizePoints,
      error_message: settlement.errorMessage,
      settled_at: settlement.settledAt
    });

    return result.changes > 0;
  }

  private serialize(bet: DltBet): Record<string, SQLInputValue> {
    return {
      id: bet.id,
      account_id: bet.accountId,
      front_numbers: JSON.stringify(bet.frontNumbers),
      back_numbers: JSON.stringify(bet.backNumbers),
      cost_points: bet.costPoints,
      status: bet.status,
      target_issue: bet.targetIssue,
      target_draw_date: bet.targetDrawDate,
      settled_issue: bet.settledIssue,
      front_hit_count: bet.frontHitCount,
      back_hit_count: bet.backHitCount,
      prize_level: bet.prizeLevel,
      prize_points: bet.prizePoints,
      error_message: bet.errorMessage,
      created_at: bet.createdAt,
      settled_at: bet.settledAt
    };
  }
}
