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
