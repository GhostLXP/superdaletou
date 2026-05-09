import assert from 'node:assert/strict';
import test from 'node:test';
import { loadConfig } from '../src/config.js';
import { createDatabase } from '../src/db.js';
import { DltBetRepository } from '../src/repositories/dlt-bet-repository.js';
import { LotteryDrawRepository } from '../src/repositories/lottery-draw-repository.js';
import { VirtualAccountRepository } from '../src/repositories/virtual-account-repository.js';
import { buildApp } from '../src/app.js';
import { AuthService } from '../src/services/auth-service.js';
import { DltBetService } from '../src/services/dlt-bet-service.js';
import { DltService } from '../src/services/dlt-service.js';
import { evaluateDltTicket, normalizeTicket } from '../src/services/dlt-simulator-service.js';
import { normalizeDraw, splitNumbers } from '../src/services/sporttery-client.js';
import type { DltDataClient, LotteryDraw } from '../src/types.js';

const samplePayload = {
  drawFlowFund: '51736416.01',
  drawPdfUrl: 'https://pdf.sporttery.cn/33800/26043/26043.pdf',
  lotteryDrawNum: '26043',
  lotteryDrawResult: '08 12 14 19 22 11 12',
  lotteryDrawTime: '2026-04-22 21:20:49',
  poolBalanceAfterdraw: '835,097,420.18',
  prizeLevelList: [
    {
      prizeLevel: '一等奖',
      stakeAmount: '10,000,000',
      stakeCount: '1',
      totalPrizeamount: '10,000,000'
    }
  ]
};

class FakeClient implements DltDataClient {
  constructor(private readonly draw: LotteryDraw) {}

  async fetchLatest(): Promise<LotteryDraw> {
    return this.draw;
  }

  async fetchHistoryPage(): Promise<LotteryDraw[]> {
    return [this.draw];
  }
}

function createService(draw: LotteryDraw) {
  const database = createDatabase(':memory:');
  const repository = new LotteryDrawRepository(database);
  const accountRepository = new VirtualAccountRepository(database);
  const betRepository = new DltBetRepository(database);
  const service = new DltService(repository, new FakeClient(draw));
  const authService = new AuthService(accountRepository);
  const betService = new DltBetService(accountRepository, betRepository, repository);

  return { repository, service, authService, betService };
}

test('splitNumbers separates front and back area numbers', () => {
  const numbers = splitNumbers('08 12 14 19 22 11 12');

  assert.deepEqual(numbers.frontNumbers, ['08', '12', '14', '19', '22']);
  assert.deepEqual(numbers.backNumbers, ['11', '12']);
});

test('normalizeDraw maps the official payload into the service shape', () => {
  const draw = normalizeDraw(
    samplePayload,
    'https://webapi.sporttery.cn/gateway/lottery/getDigitalDrawInfoV1.qry?param=85,0&isVerify=1',
    'sporttery-latest-api'
  );

  assert.equal(draw.issue, '26043');
  assert.equal(draw.drawDate, '2026-04-22');
  assert.equal(draw.winningNumbers, '08 12 14 19 22 + 11 12');
  assert.equal(draw.poolBalance, '835,097,420.18');
});

test('syncLatest skips saving when the latest issue already exists', async () => {
  const draw = normalizeDraw(samplePayload, 'https://example.com/latest', 'test');
  const { repository, service } = createService(draw);

  repository.upsert(draw);

  const result = await service.syncLatest();

  assert.equal(result.saved, false);
  assert.equal(result.draw.issue, '26043');

  repository.close();
});

test('app serves the latest draw from the database', async () => {
  const config = loadConfig({
    HOST: '127.0.0.1',
    PORT: '3000',
    DB_PATH: ':memory:',
    TZ: 'Asia/Shanghai'
  });
  const draw = normalizeDraw(samplePayload, 'https://example.com/latest', 'test');
  const { repository, service, authService, betService } = createService(draw);
  repository.upsert(draw);
  const app = buildApp(config, service, authService, betService);

  const response = await app.inject({
    method: 'GET',
    url: '/api/v1/dlt/latest'
  });

  assert.equal(response.statusCode, 200);
  assert.equal(response.json().data.issue, '26043');

  await app.close();
  repository.close();
});

test('normalizeTicket validates and sorts ticket numbers', () => {
  const ticket = normalizeTicket({
    frontNumbers: [5, '01', '12', '03', '35'],
    backNumbers: [2, '12']
  });

  assert.deepEqual(ticket.frontNumbers, ['01', '03', '05', '12', '35']);
  assert.deepEqual(ticket.backNumbers, ['02', '12']);
});

test('evaluateDltTicket maps hit counts to prize levels', () => {
  const draw = normalizeDraw(samplePayload, 'https://example.com/latest', 'test');
  const firstPrize = evaluateDltTicket(
    {
      frontNumbers: ['08', '12', '14', '19', '22'],
      backNumbers: ['11', '12']
    },
    draw
  );
  const seventhPrize = evaluateDltTicket(
    {
      frontNumbers: ['01', '02', '03', '04', '08'],
      backNumbers: ['11', '12']
    },
    draw
  );
  const losing = evaluateDltTicket(
    {
      frontNumbers: ['01', '02', '03', '04', '05'],
      backNumbers: ['01', '02']
    },
    draw
  );

  assert.equal(firstPrize.prizeLevel, '一等奖');
  assert.equal(firstPrize.isWinning, true);
  assert.equal(seventhPrize.prizeLevel, '七等奖');
  assert.equal(losing.prizeLevel, null);
  assert.equal(losing.isWinning, false);
});

test('app simulates the latest draw and backtests a date range', async () => {
  const config = loadConfig({
    HOST: '127.0.0.1',
    PORT: '3000',
    DB_PATH: ':memory:',
    TZ: 'Asia/Shanghai'
  });
  const draw = normalizeDraw(samplePayload, 'https://example.com/latest', 'test');
  const { repository, service, authService, betService } = createService(draw);
  repository.upsert(draw);
  const app = buildApp(config, service, authService, betService);

  const latestResponse = await app.inject({
    method: 'POST',
    url: '/api/v1/dlt/simulate/latest',
    payload: {
      frontNumbers: ['08', '12', '14', '19', '22'],
      backNumbers: ['11', '12']
    }
  });
  const backtestResponse = await app.inject({
    method: 'POST',
    url: '/api/v1/dlt/simulate/backtest',
    payload: {
      frontNumbers: ['08', '12', '14', '19', '22'],
      backNumbers: ['11', '12'],
      startDate: '2026-01-01',
      endDate: '2026-12-31'
    }
  });

  assert.equal(latestResponse.statusCode, 200);
  assert.equal(latestResponse.json().data.result.prizeLevel, '一等奖');
  assert.equal(backtestResponse.statusCode, 200);
  assert.equal(backtestResponse.json().data.summary.totalDraws, 1);
  assert.equal(backtestResponse.json().data.summary.winningDraws, 1);

  await app.close();
  repository.close();
});

test('app registers users, persists balances, and creates user-scoped bets', async () => {
  const config = loadConfig({
    HOST: '127.0.0.1',
    PORT: '3000',
    DB_PATH: ':memory:',
    TZ: 'Asia/Shanghai'
  });
  const draw = normalizeDraw(samplePayload, 'https://example.com/latest', 'test');
  const { repository, service, authService, betService } = createService(draw);
  repository.upsert(draw);
  const app = buildApp(config, service, authService, betService);

  const registerResponse = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    payload: {
      username: 'alice',
      password: 'secret1'
    }
  });
  const token = registerResponse.json().data.token;
  const accountResponse = await app.inject({
    method: 'GET',
    url: '/api/v1/account',
    headers: {
      authorization: `Bearer ${token}`
    }
  });
  const betResponse = await app.inject({
    method: 'POST',
    url: '/api/v1/dlt/bets',
    headers: {
      authorization: `Bearer ${token}`
    },
    payload: {
      frontNumbers: ['08', '12', '14', '19', '22'],
      backNumbers: ['11', '12']
    }
  });
  const afterBetResponse = await app.inject({
    method: 'GET',
    url: '/api/v1/account',
    headers: {
      authorization: `Bearer ${token}`
    }
  });

  assert.equal(registerResponse.statusCode, 200);
  assert.equal(accountResponse.json().data.balancePoints, 100);
  assert.equal(betResponse.statusCode, 200);
  assert.equal(betResponse.json().data.bet.status, 'pending');
  assert.equal(afterBetResponse.json().data.balancePoints, 98);

  await app.close();
  repository.close();
});

test('settlement credits winning virtual points once', async () => {
  const config = loadConfig({
    HOST: '127.0.0.1',
    PORT: '3000',
    DB_PATH: ':memory:',
    TZ: 'Asia/Shanghai'
  });
  const draw = normalizeDraw(samplePayload, 'https://example.com/latest', 'test');
  const { repository, service, authService, betService } = createService(draw);
  const app = buildApp(config, service, authService, betService);

  const registerResponse = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    payload: {
      username: 'winner',
      password: 'secret1'
    }
  });
  const token = registerResponse.json().data.token;

  const betResponse = await app.inject({
    method: 'POST',
    url: '/api/v1/dlt/bets',
    headers: {
      authorization: `Bearer ${token}`
    },
    payload: {
      frontNumbers: ['08', '12', '14', '19', '22'],
      backNumbers: ['11', '12']
    }
  });
  draw.drawDate = betResponse.json().data.bet.targetDrawDate;
  repository.upsert(draw);

  const firstSettlementResponse = await app.inject({
    method: 'POST',
    url: '/api/v1/dlt/bets/settle',
    headers: {
      authorization: `Bearer ${token}`
    }
  });
  const accountAfterFirstSettlement = await app.inject({
    method: 'GET',
    url: '/api/v1/account',
    headers: {
      authorization: `Bearer ${token}`
    }
  });
  const secondSettlementResponse = await app.inject({
    method: 'POST',
    url: '/api/v1/dlt/bets/settle',
    headers: {
      authorization: `Bearer ${token}`
    }
  });
  const accountAfterSecondSettlement = await app.inject({
    method: 'GET',
    url: '/api/v1/account',
    headers: {
      authorization: `Bearer ${token}`
    }
  });

  assert.equal(firstSettlementResponse.json().data.settledCount, 1);
  assert.equal(accountAfterFirstSettlement.json().data.balancePoints, 10_000_098);
  assert.equal(secondSettlementResponse.json().data.settledCount, 0);
  assert.equal(accountAfterSecondSettlement.json().data.balancePoints, 10_000_098);

  await app.close();
  repository.close();
});
