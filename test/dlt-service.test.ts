import assert from 'node:assert/strict';
import test from 'node:test';
import { loadConfig } from '../src/config.js';
import { createDatabase } from '../src/db.js';
import { LotteryDrawRepository } from '../src/repositories/lottery-draw-repository.js';
import { buildApp } from '../src/app.js';
import { DltService } from '../src/services/dlt-service.js';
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
  const service = new DltService(repository, new FakeClient(draw));

  return { repository, service };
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
  const { repository, service } = createService(draw);
  repository.upsert(draw);
  const app = buildApp(config, service);

  const response = await app.inject({
    method: 'GET',
    url: '/api/v1/dlt/latest'
  });

  assert.equal(response.statusCode, 200);
  assert.equal(response.json().data.issue, '26043');

  await app.close();
  repository.close();
});
