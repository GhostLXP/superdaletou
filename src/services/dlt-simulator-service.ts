import type { DltBacktestMatch, DltBacktestSummary, DltPrizeResult, DltTicket, LotteryDraw } from '../types.js';
import type { DltService } from './dlt-service.js';

const PRIZE_LEVEL_COUNTS: Record<string, string> = {
  '5-2': '一等奖',
  '5-1': '二等奖',
  '5-0': '三等奖',
  '4-2': '三等奖',
  '4-1': '四等奖',
  '4-0': '五等奖',
  '3-2': '五等奖',
  '3-1': '六等奖',
  '2-2': '六等奖',
  '3-0': '七等奖',
  '2-1': '七等奖',
  '1-2': '七等奖',
  '0-2': '七等奖'
};

const PRIZE_LEVEL_ORDER = [
  '一等奖',
  '二等奖',
  '三等奖',
  '四等奖',
  '五等奖',
  '六等奖',
  '七等奖'
];

function normalizeNumber(value: unknown): string {
  const normalized = String(value ?? '').trim();

  if (!/^\d{1,2}$/.test(normalized)) {
    throw new Error(`号码格式无效: ${normalized}`);
  }

  return normalized.padStart(2, '0');
}

function validateAreaNumbers(
  values: unknown,
  expectedCount: number,
  max: number,
  areaName: string
): string[] {
  if (!Array.isArray(values)) {
    throw new Error(`${areaName}号码必须是数组`);
  }

  if (values.length !== expectedCount) {
    throw new Error(`${areaName}必须选择 ${expectedCount} 个号码`);
  }

  const numbers = values.map((value) => normalizeNumber(value));
  const uniqueNumbers = new Set(numbers);

  if (uniqueNumbers.size !== numbers.length) {
    throw new Error(`${areaName}号码不能重复`);
  }

  for (const number of numbers) {
    const parsed = Number.parseInt(number, 10);

    if (parsed < 1 || parsed > max) {
      throw new Error(`${areaName}号码必须在 01-${String(max).padStart(2, '0')} 之间`);
    }
  }

  return [...numbers].sort((a, b) => Number.parseInt(a, 10) - Number.parseInt(b, 10));
}

function validateDate(value: unknown, fieldName: string): string {
  const normalized = String(value ?? '').trim();

  if (!/^\d{4}-\d{2}-\d{2}$/.test(normalized)) {
    throw new Error(`${fieldName}必须是 YYYY-MM-DD 格式`);
  }

  const date = new Date(`${normalized}T00:00:00.000Z`);

  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== normalized) {
    throw new Error(`${fieldName}不是有效日期`);
  }

  return normalized;
}

function countHits(ticketNumbers: string[], drawNumbers: string[]): number {
  const drawSet = new Set(drawNumbers);
  return ticketNumbers.filter((number) => drawSet.has(number)).length;
}

export function normalizeTicket(input: unknown): DltTicket {
  const payload = input as { frontNumbers?: unknown; backNumbers?: unknown };

  return {
    frontNumbers: validateAreaNumbers(payload.frontNumbers, 5, 35, '前区'),
    backNumbers: validateAreaNumbers(payload.backNumbers, 2, 12, '后区')
  };
}

export function normalizeDateRange(input: unknown): { startDate: string; endDate: string } {
  const payload = input as { startDate?: unknown; endDate?: unknown };
  const startDate = validateDate(payload.startDate, 'startDate');
  const endDate = validateDate(payload.endDate, 'endDate');

  if (startDate > endDate) {
    throw new Error('startDate不能晚于endDate');
  }

  return { startDate, endDate };
}

export function evaluateDltTicket(ticket: DltTicket, draw: LotteryDraw): DltPrizeResult {
  const frontHitCount = countHits(ticket.frontNumbers, draw.frontNumbers);
  const backHitCount = countHits(ticket.backNumbers, draw.backNumbers);
  const prizeLevel = PRIZE_LEVEL_COUNTS[`${frontHitCount}-${backHitCount}`] ?? null;

  return {
    prizeLevel,
    frontHitCount,
    backHitCount,
    isWinning: prizeLevel !== null
  };
}

export class DltSimulatorService {
  constructor(private readonly dltService: DltService) {}

  async simulateLatest(input: unknown): Promise<{
    ticket: DltTicket;
    draw: LotteryDraw;
    result: DltPrizeResult;
  }> {
    const ticket = normalizeTicket(input);
    let draw = this.dltService.getLatestStored();

    if (!draw) {
      draw = (await this.dltService.syncLatest()).draw;
    }

    return {
      ticket,
      draw,
      result: evaluateDltTicket(ticket, draw)
    };
  }

  backtest(input: unknown): {
    ticket: DltTicket;
    range: {
      startDate: string;
      endDate: string;
    };
    summary: DltBacktestSummary;
    matches: DltBacktestMatch[];
  } {
    const ticket = normalizeTicket(input);
    const range = normalizeDateRange(input);
    const draws = this.dltService.listByDateRange(range.startDate, range.endDate);
    const matches = draws.map((draw) => {
      const result = evaluateDltTicket(ticket, draw);

      return {
        issue: draw.issue,
        drawDate: draw.drawDate,
        winningNumbers: draw.winningNumbers,
        drawFrontNumbers: draw.frontNumbers,
        drawBackNumbers: draw.backNumbers,
        ...result
      };
    });
    const prizeLevelCounts = Object.fromEntries(
      PRIZE_LEVEL_ORDER.map((level) => [level, 0])
    ) as Record<string, number>;

    for (const match of matches) {
      if (match.prizeLevel) {
        prizeLevelCounts[match.prizeLevel] += 1;
      }
    }

    const winningDraws = matches.filter((match) => match.isWinning).length;
    const totalDraws = matches.length;

    return {
      ticket,
      range,
      summary: {
        totalDraws,
        winningDraws,
        losingDraws: totalDraws - winningDraws,
        winRate: totalDraws === 0 ? 0 : Number((winningDraws / totalDraws).toFixed(4)),
        prizeLevelCounts
      },
      matches
    };
  }
}
