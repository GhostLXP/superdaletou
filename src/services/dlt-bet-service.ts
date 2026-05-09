import type { BetStatus, DltBet, DltTicket, LotteryDraw, VirtualAccount } from '../types.js';
import type { DltBetRepository } from '../repositories/dlt-bet-repository.js';
import type { LotteryDrawRepository } from '../repositories/lottery-draw-repository.js';
import type { VirtualAccountRepository } from '../repositories/virtual-account-repository.js';
import { evaluateDltTicket, normalizeTicket } from './dlt-simulator-service.js';

const BET_COST_POINTS = 2;
const DRAW_WEEKDAYS = new Set([1, 3, 6]);
const PRIZE_LEVEL_ORDER = ['一等奖', '二等奖', '三等奖', '四等奖', '五等奖', '六等奖', '七等奖'];
const FIXED_PRIZE_POINTS: Record<string, number> = {
  三等奖: 6666,
  四等奖: 380,
  五等奖: 200,
  六等奖: 18,
  七等奖: 7
};

function parsePrizeAmount(value: string | undefined): number | null {
  if (!value) {
    return null;
  }

  const normalized = value.replace(/,/g, '').trim();
  const parsed = Number.parseInt(normalized, 10);

  return Number.isFinite(parsed) ? parsed : null;
}

function toLocalDateString(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function inferNextDrawDate(now = new Date()): string {
  const candidate = new Date(now);
  candidate.setHours(0, 0, 0, 0);

  for (let offset = 0; offset <= 7; offset += 1) {
    const isToday = offset === 0;
    const weekday = candidate.getDay();
    const beforeCutoff = now.getHours() < 20;

    if (DRAW_WEEKDAYS.has(weekday) && (!isToday || beforeCutoff)) {
      return toLocalDateString(candidate);
    }

    candidate.setDate(candidate.getDate() + 1);
  }

  return toLocalDateString(candidate);
}

function safeAccount(account: VirtualAccount): Omit<VirtualAccount, 'passwordHash' | 'token'> {
  const { passwordHash: _passwordHash, token: _token, ...safe } = account;
  return safe;
}

export class DltBetService {
  constructor(
    private readonly accountRepository: VirtualAccountRepository,
    private readonly betRepository: DltBetRepository,
    private readonly drawRepository: LotteryDrawRepository
  ) {}

  getAccount(accountId: string): Omit<VirtualAccount, 'passwordHash' | 'token'> {
    const account = this.accountRepository.getById(accountId);

    if (!account) {
      throw new Error('账户不存在');
    }

    return safeAccount(account);
  }

  listTransactions(accountId: string, limit: number, offset: number) {
    return this.accountRepository.listTransactions(accountId, limit, offset);
  }

  createBet(accountId: string, input: unknown): {
    account: Omit<VirtualAccount, 'passwordHash' | 'token'>;
    bet: DltBet;
  } {
    const ticket = normalizeTicket(input);
    const account = this.accountRepository.getById(accountId);

    if (!account) {
      throw new Error('账户不存在');
    }

    if (account.balancePoints < BET_COST_POINTS) {
      throw new Error('积分不足，无法投注');
    }

    const now = new Date().toISOString();
    const bet: DltBet = {
      id: this.createId('bet'),
      accountId,
      frontNumbers: ticket.frontNumbers,
      backNumbers: ticket.backNumbers,
      costPoints: BET_COST_POINTS,
      status: 'pending',
      targetIssue: null,
      targetDrawDate: inferNextDrawDate(),
      settledIssue: null,
      frontHitCount: null,
      backHitCount: null,
      prizeLevel: null,
      prizePoints: 0,
      errorMessage: null,
      createdAt: now,
      settledAt: null
    };

    this.accountRepository.begin();

    try {
      this.betRepository.create(bet);
      const updatedAccount = this.accountRepository.adjustBalance(accountId, -BET_COST_POINTS, {
        betId: bet.id,
        type: 'bet_cost',
        description: `模拟投注扣除 ${BET_COST_POINTS} 积分`
      });
      this.accountRepository.commit();

      return {
        account: safeAccount(updatedAccount),
        bet
      };
    } catch (error) {
      this.accountRepository.rollback();
      throw error;
    }
  }

  listBets(accountId: string, limit: number, offset: number, status?: BetStatus): DltBet[] {
    return this.betRepository.listByAccount(accountId, limit, offset, status);
  }

  getBet(accountId: string, betId: string): DltBet | null {
    const bet = this.betRepository.getById(betId);
    return bet?.accountId === accountId ? bet : null;
  }

  settlePendingBets(): {
    checkedCount: number;
    settledCount: number;
    pendingCount: number;
    failedCount: number;
  } {
    const pendingBets = this.betRepository.listPending();
    let settledCount = 0;
    let pendingCount = 0;
    let failedCount = 0;

    for (const bet of pendingBets) {
      const draw = this.findSettlementDraw(bet);

      if (!draw) {
        pendingCount += 1;
        continue;
      }

      const result = evaluateDltTicket(
        {
          frontNumbers: bet.frontNumbers,
          backNumbers: bet.backNumbers
        },
        draw
      );
      const prize = this.resolvePrizePoints(result.prizeLevel, draw);

      if (prize.failed) {
        this.markSettled(bet, draw, result, 'settlement_failed', 0, prize.errorMessage);
        failedCount += 1;
        continue;
      }

      const status: BetStatus = result.isWinning ? 'settled_win' : 'settled_lose';
      const prizePoints = prize.points;

      this.accountRepository.begin();

      try {
        const changed = this.betRepository.settle(bet.id, {
          status,
          settledIssue: draw.issue,
          frontHitCount: result.frontHitCount,
          backHitCount: result.backHitCount,
          prizeLevel: result.prizeLevel,
          prizePoints,
          errorMessage: null,
          settledAt: new Date().toISOString()
        });

        if (changed && prizePoints > 0) {
          this.accountRepository.adjustBalance(bet.accountId, prizePoints, {
            betId: bet.id,
            type: 'prize_credit',
            description: `${result.prizeLevel} 中奖积分入账`
          });
        }

        this.accountRepository.commit();
        settledCount += changed ? 1 : 0;
      } catch (error) {
        this.accountRepository.rollback();
        throw error;
      }
    }

    return {
      checkedCount: pendingBets.length,
      settledCount,
      pendingCount,
      failedCount
    };
  }

  getNextDrawDate(): string {
    return inferNextDrawDate();
  }

  private findSettlementDraw(bet: DltBet): LotteryDraw | null {
    if (bet.targetIssue) {
      return this.drawRepository.getByIssue(bet.targetIssue);
    }

    const draws = this.drawRepository.listByDateRange(bet.targetDrawDate, bet.targetDrawDate);
    return draws[0] ?? null;
  }

  private resolvePrizePoints(
    prizeLevel: string | null,
    draw: LotteryDraw
  ): { failed: false; points: number } | { failed: true; errorMessage: string } {
    if (!prizeLevel) {
      return { failed: false, points: 0 };
    }

    if (FIXED_PRIZE_POINTS[prizeLevel] !== undefined) {
      const officialPrize = draw.prizeLevels.find((item) => item.prizeLevel === prizeLevel);
      return {
        failed: false,
        points: parsePrizeAmount(officialPrize?.stakeAmount) ?? FIXED_PRIZE_POINTS[prizeLevel]
      };
    }

    const officialPrize = draw.prizeLevels.find((item) => item.prizeLevel === prizeLevel);
    const points = parsePrizeAmount(officialPrize?.stakeAmount);

    if (points === null) {
      return {
        failed: true,
        errorMessage: `${prizeLevel}缺少官方奖金数据`
      };
    }

    return { failed: false, points };
  }

  private markSettled(
    bet: DltBet,
    draw: LotteryDraw,
    result: ReturnType<typeof evaluateDltTicket>,
    status: BetStatus,
    prizePoints: number,
    errorMessage: string | null
  ): void {
    this.betRepository.settle(bet.id, {
      status,
      settledIssue: draw.issue,
      frontHitCount: result.frontHitCount,
      backHitCount: result.backHitCount,
      prizeLevel: result.prizeLevel,
      prizePoints,
      errorMessage,
      settledAt: new Date().toISOString()
    });
  }

  private createId(prefix: string): string {
    return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  }
}

export { BET_COST_POINTS, PRIZE_LEVEL_ORDER };
