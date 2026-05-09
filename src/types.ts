export interface PrizeLevel {
  awardType?: number;
  group?: string;
  lotteryCondition?: string;
  prizeLevel: string;
  sort?: number;
  stakeAmount?: string;
  stakeAmountFormat?: string;
  stakeCount?: string;
  totalPrizeamount?: string;
}

export interface LotteryDraw {
  issue: string;
  lotteryType: 'dlt';
  drawDate: string;
  drawTime: string | null;
  winningNumbers: string;
  frontNumbers: string[];
  backNumbers: string[];
  saleAmount: string | null;
  poolBalance: string | null;
  drawFlowFund: string | null;
  drawPdfUrl: string | null;
  source: string;
  sourceUrl: string;
  prizeLevels: PrizeLevel[];
  rawPayload: Record<string, unknown>;
  syncedAt: string;
}

export interface SportteryDrawPayload {
  drawFlowFund?: string;
  drawPdfUrl?: string;
  lotteryDrawNum?: string;
  lotteryDrawResult?: string;
  lotteryDrawTime?: string;
  lotterySaleAmount?: string;
  poolBalanceAfterdraw?: string;
  prizeLevelList?: PrizeLevel[];
  [key: string]: unknown;
}

export interface DltDataClient {
  fetchLatest(): Promise<LotteryDraw>;
  fetchHistoryPage(pageNo: number, pageSize: number): Promise<LotteryDraw[]>;
}

export interface DltTicket {
  frontNumbers: string[];
  backNumbers: string[];
}

export interface DltPrizeResult {
  prizeLevel: string | null;
  frontHitCount: number;
  backHitCount: number;
  isWinning: boolean;
}

export interface DltBacktestMatch extends DltPrizeResult {
  issue: string;
  drawDate: string;
  winningNumbers: string;
  drawFrontNumbers: string[];
  drawBackNumbers: string[];
}

export interface DltBacktestSummary {
  totalDraws: number;
  winningDraws: number;
  losingDraws: number;
  winRate: number;
  prizeLevelCounts: Record<string, number>;
}

export type BetStatus =
  | 'pending'
  | 'settled_win'
  | 'settled_lose'
  | 'settlement_failed'
  | 'cancelled';

export type PointTransactionType =
  | 'initial_grant'
  | 'bet_cost'
  | 'prize_credit'
  | 'settlement_adjustment';

export interface VirtualAccount {
  id: string;
  username: string;
  displayName: string;
  passwordHash: string;
  token: string | null;
  balancePoints: number;
  initialPoints: number;
  createdAt: string;
  updatedAt: string;
}

export interface PointTransaction {
  id: string;
  accountId: string;
  betId: string | null;
  type: PointTransactionType;
  points: number;
  balanceAfter: number;
  description: string;
  createdAt: string;
}

export interface DltBet {
  id: string;
  accountId: string;
  frontNumbers: string[];
  backNumbers: string[];
  costPoints: number;
  status: BetStatus;
  targetIssue: string | null;
  targetDrawDate: string;
  settledIssue: string | null;
  frontHitCount: number | null;
  backHitCount: number | null;
  prizeLevel: string | null;
  prizePoints: number;
  errorMessage: string | null;
  createdAt: string;
  settledAt: string | null;
}
