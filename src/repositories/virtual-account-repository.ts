import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { PointTransaction, PointTransactionType, VirtualAccount } from '../types.js';

export const INITIAL_POINTS = 100;

function mapAccount(row: Record<string, unknown> | undefined): VirtualAccount | null {
  if (!row) {
    return null;
  }

  return {
    id: String(row.id),
    username: String(row.username),
    displayName: String(row.display_name),
    passwordHash: String(row.password_hash),
    token: row.token ? String(row.token) : null,
    balancePoints: Number(row.balance_points),
    initialPoints: Number(row.initial_points),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

function mapTransaction(row: Record<string, unknown> | undefined): PointTransaction | null {
  if (!row) {
    return null;
  }

  return {
    id: String(row.id),
    accountId: String(row.account_id),
    betId: row.bet_id ? String(row.bet_id) : null,
    type: String(row.type) as PointTransactionType,
    points: Number(row.points),
    balanceAfter: Number(row.balance_after),
    description: String(row.description),
    createdAt: String(row.created_at)
  };
}

export class VirtualAccountRepository {
  private readonly getByIdStatement;

  private readonly getByUsernameStatement;

  private readonly getByTokenStatement;

  private readonly insertAccountStatement;

  private readonly updateTokenStatement;

  private readonly updateBalanceStatement;

  private readonly insertTransactionStatement;

  private readonly listTransactionsStatement;

  constructor(private readonly database: DatabaseSync) {
    this.getByIdStatement = this.database.prepare(`
      SELECT *
      FROM virtual_accounts
      WHERE id = ?
      LIMIT 1
    `);

    this.getByUsernameStatement = this.database.prepare(`
      SELECT *
      FROM virtual_accounts
      WHERE username = ?
      LIMIT 1
    `);

    this.getByTokenStatement = this.database.prepare(`
      SELECT *
      FROM virtual_accounts
      WHERE token = ?
      LIMIT 1
    `);

    this.insertAccountStatement = this.database.prepare(`
      INSERT INTO virtual_accounts (
        id,
        username,
        display_name,
        password_hash,
        token,
        balance_points,
        initial_points,
        created_at,
        updated_at
      ) VALUES (
        @id,
        @username,
        @display_name,
        @password_hash,
        @token,
        @balance_points,
        @initial_points,
        @created_at,
        @updated_at
      )
    `);

    this.updateTokenStatement = this.database.prepare(`
      UPDATE virtual_accounts
      SET token = ?, updated_at = ?
      WHERE id = ?
    `);

    this.updateBalanceStatement = this.database.prepare(`
      UPDATE virtual_accounts
      SET balance_points = ?, updated_at = ?
      WHERE id = ?
    `);

    this.insertTransactionStatement = this.database.prepare(`
      INSERT INTO point_transactions (
        id,
        account_id,
        bet_id,
        type,
        points,
        balance_after,
        description,
        created_at
      ) VALUES (
        @id,
        @account_id,
        @bet_id,
        @type,
        @points,
        @balance_after,
        @description,
        @created_at
      )
    `);

    this.listTransactionsStatement = this.database.prepare(`
      SELECT *
      FROM point_transactions
      WHERE account_id = ?
      ORDER BY created_at DESC
      LIMIT ? OFFSET ?
    `);
  }

  createAccount(input: {
    id: string;
    username: string;
    displayName: string;
    passwordHash: string;
    token: string;
  }): VirtualAccount {
    const now = new Date().toISOString();
    const account: VirtualAccount = {
      id: input.id,
      username: input.username,
      displayName: input.displayName,
      passwordHash: input.passwordHash,
      token: input.token,
      balancePoints: INITIAL_POINTS,
      initialPoints: INITIAL_POINTS,
      createdAt: now,
      updatedAt: now
    };

    this.database.exec('BEGIN');

    try {
      this.insertAccountStatement.run(this.serializeAccount(account));
      this.insertTransaction({
        id: this.createId('txn'),
        accountId: account.id,
        betId: null,
        type: 'initial_grant',
        points: INITIAL_POINTS,
        balanceAfter: INITIAL_POINTS,
        description: '注册发放 100 积分',
        createdAt: now
      });
      this.database.exec('COMMIT');
    } catch (error) {
      this.database.exec('ROLLBACK');
      throw error;
    }

    return account;
  }

  getById(id: string): VirtualAccount | null {
    return mapAccount(this.getByIdStatement.get(id) as Record<string, unknown> | undefined);
  }

  getByUsername(username: string): VirtualAccount | null {
    return mapAccount(this.getByUsernameStatement.get(username) as Record<string, unknown> | undefined);
  }

  getByToken(token: string): VirtualAccount | null {
    return mapAccount(this.getByTokenStatement.get(token) as Record<string, unknown> | undefined);
  }

  setToken(accountId: string, token: string): VirtualAccount {
    const now = new Date().toISOString();
    this.updateTokenStatement.run(token, now, accountId);
    const account = this.getById(accountId);

    if (!account) {
      throw new Error(`账户不存在: ${accountId}`);
    }

    return account;
  }

  adjustBalance(
    accountId: string,
    points: number,
    transaction: {
      betId: string | null;
      type: PointTransactionType;
      description: string;
    }
  ): VirtualAccount {
    const account = this.getById(accountId);

    if (!account) {
      throw new Error(`账户不存在: ${accountId}`);
    }

    const nextBalance = account.balancePoints + points;

    if (nextBalance < 0) {
      throw new Error('积分不足，无法投注');
    }

    const now = new Date().toISOString();
    this.updateBalanceStatement.run(nextBalance, now, accountId);
    this.insertTransaction({
      id: this.createId('txn'),
      accountId,
      betId: transaction.betId,
      type: transaction.type,
      points,
      balanceAfter: nextBalance,
      description: transaction.description,
      createdAt: now
    });

    return {
      ...account,
      balancePoints: nextBalance,
      updatedAt: now
    };
  }

  listTransactions(accountId: string, limit: number, offset: number): PointTransaction[] {
    const rows = this.listTransactionsStatement.all(accountId, limit, offset) as Record<string, unknown>[];
    return rows.map((row) => mapTransaction(row)).filter((row): row is PointTransaction => row !== null);
  }

  begin(): void {
    this.database.exec('BEGIN');
  }

  commit(): void {
    this.database.exec('COMMIT');
  }

  rollback(): void {
    this.database.exec('ROLLBACK');
  }

  private insertTransaction(transaction: PointTransaction): void {
    this.insertTransactionStatement.run({
      id: transaction.id,
      account_id: transaction.accountId,
      bet_id: transaction.betId,
      type: transaction.type,
      points: transaction.points,
      balance_after: transaction.balanceAfter,
      description: transaction.description,
      created_at: transaction.createdAt
    });
  }

  private serializeAccount(account: VirtualAccount): Record<string, SQLInputValue> {
    return {
      id: account.id,
      username: account.username,
      display_name: account.displayName,
      password_hash: account.passwordHash,
      token: account.token,
      balance_points: account.balancePoints,
      initial_points: account.initialPoints,
      created_at: account.createdAt,
      updated_at: account.updatedAt
    };
  }

  private createId(prefix: string): string {
    return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  }
}
