import type { AppConfig } from '../config.js';
import type { LotteryDraw, SportteryDrawPayload } from '../types.js';

const LATEST_ENDPOINT =
  'https://webapi.sporttery.cn/gateway/lottery/getDigitalDrawInfoV1.qry?param=85,0&isVerify=1';
const HISTORY_ENDPOINT =
  'https://webapi.sporttery.cn/gateway/lottery/getHistoryPageListV1.qry';

function splitNumbers(result: string): { frontNumbers: string[]; backNumbers: string[] } {
  const numbers = result.trim().split(/\s+/).filter(Boolean);

  if (numbers.length < 7) {
    throw new Error(`Unexpected 大乐透号码格式: ${result}`);
  }

  return {
    frontNumbers: numbers.slice(0, 5),
    backNumbers: numbers.slice(5, 7)
  };
}

function normalizeDraw(
  payload: SportteryDrawPayload,
  sourceUrl: string,
  source: string
): LotteryDraw {
  const issue = payload.lotteryDrawNum;
  const rawResult = payload.lotteryDrawResult;

  if (!issue || !rawResult) {
    throw new Error('官方接口缺少期号或开奖号码字段');
  }

  const { frontNumbers, backNumbers } = splitNumbers(rawResult);
  const drawTime = typeof payload.lotteryDrawTime === 'string' ? payload.lotteryDrawTime : null;
  const drawDate = drawTime ? drawTime.slice(0, 10) : new Date().toISOString().slice(0, 10);

  return {
    issue,
    lotteryType: 'dlt',
    drawDate,
    drawTime,
    winningNumbers: `${frontNumbers.join(' ')} + ${backNumbers.join(' ')}`,
    frontNumbers,
    backNumbers,
    saleAmount:
      typeof payload.lotterySaleAmount === 'string' ? payload.lotterySaleAmount : null,
    poolBalance:
      typeof payload.poolBalanceAfterdraw === 'string' ? payload.poolBalanceAfterdraw : null,
    drawFlowFund: typeof payload.drawFlowFund === 'string' ? payload.drawFlowFund : null,
    drawPdfUrl: typeof payload.drawPdfUrl === 'string' ? payload.drawPdfUrl : null,
    source,
    sourceUrl,
    prizeLevels: Array.isArray(payload.prizeLevelList) ? payload.prizeLevelList : [],
    rawPayload: payload,
    syncedAt: new Date().toISOString()
  };
}

async function fetchJson<T>(url: string, config: AppConfig): Promise<T> {
  const response = await fetch(url, {
    headers: {
      accept: 'application/json',
      'user-agent': config.userAgent
    },
    signal: AbortSignal.timeout(config.requestTimeoutMs)
  });

  if (!response.ok) {
    throw new Error(`请求体彩接口失败: ${response.status} ${response.statusText}`);
  }

  return (await response.json()) as T;
}

interface LatestApiResponse {
  success?: boolean;
  value?: {
    dlt?: {
      lastPoolDraw?: SportteryDrawPayload;
      [key: string]: unknown;
    };
  };
}

interface HistoryApiResponse {
  success?: boolean;
  value?: {
    list?: SportteryDrawPayload[];
  };
}

export class SportteryClient {
  constructor(private readonly config: AppConfig) {}

  async fetchLatest(): Promise<LotteryDraw> {
    const response = await fetchJson<LatestApiResponse>(LATEST_ENDPOINT, this.config);
    const payload = response.value?.dlt?.lastPoolDraw;

    if (!response.success || !payload) {
      throw new Error('体彩最新一期接口返回异常');
    }

    return normalizeDraw(payload, LATEST_ENDPOINT, 'sporttery-latest-api');
  }

  async fetchHistoryPage(pageNo: number, pageSize: number): Promise<LotteryDraw[]> {
    const url = new URL(HISTORY_ENDPOINT);
    url.searchParams.set('gameNo', '85');
    url.searchParams.set('provinceId', '0');
    url.searchParams.set('pageSize', String(pageSize));
    url.searchParams.set('isVerify', '1');
    url.searchParams.set('pageNo', String(pageNo));

    const response = await fetchJson<HistoryApiResponse>(url.toString(), this.config);
    const list = response.value?.list ?? [];

    if (!response.success) {
      throw new Error('体彩历史开奖接口返回异常');
    }

    return list.map((item) => normalizeDraw(item, url.toString(), 'sporttery-history-api'));
  }
}

export { splitNumbers, normalizeDraw };
