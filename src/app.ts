import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import type { AppConfig } from './config.js';
import type { AuthService } from './services/auth-service.js';
import type { DltBetService } from './services/dlt-bet-service.js';
import { DltSimulatorService } from './services/dlt-simulator-service.js';
import type { DltService } from './services/dlt-service.js';
import type { BetStatus } from './types.js';

const SOURCE_DIR = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(SOURCE_DIR, '../public');
const CONTENT_TYPES: Record<string, string> = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8'
};

function parsePositiveInteger(value: unknown, fallback: number): number {
  const normalized = String(value ?? '');

  if (normalized === '') {
    return fallback;
  }

  const parsed = Number.parseInt(normalized, 10);

  if (Number.isNaN(parsed)) {
    return fallback;
  }

  return parsed;
}

function createSyncGuard(config: AppConfig) {
  return async function guard(
    request: FastifyRequest,
    reply: FastifyReply
  ): Promise<void | FastifyReply> {
    if (!config.syncApiKey) {
      return;
    }

    const providedKey = request.headers['x-api-key'];

    if (providedKey !== config.syncApiKey) {
      return reply.code(401).send({
        message: 'Unauthorized'
      });
    }
  };
}

function extractToken(request: FastifyRequest): string | null {
  const authorization = request.headers.authorization;

  if (!authorization) {
    return null;
  }

  const [scheme, token] = authorization.split(' ');
  return scheme?.toLowerCase() === 'bearer' && token ? token : null;
}

function createAuthGuard(authService: AuthService) {
  return async function guard(
    request: FastifyRequest,
    reply: FastifyReply
  ): Promise<void | FastifyReply> {
    const token = extractToken(request);
    const account = token ? authService.getByToken(token) : null;

    if (!account) {
      return reply.code(401).send({
        message: '请先登录'
      });
    }

    request.account = account;
  };
}

export function buildApp(
  config: AppConfig,
  dltService: DltService,
  authService: AuthService,
  betService: DltBetService
) {
  const app = Fastify({ logger: true });
  const syncGuard = createSyncGuard(config);
  const authGuard = createAuthGuard(authService);
  const simulatorService = new DltSimulatorService(dltService);

  async function sendPublicFile(reply: FastifyReply, fileName: string) {
    const filePath = path.join(PUBLIC_DIR, fileName);

    if (!filePath.startsWith(PUBLIC_DIR) || !fs.existsSync(filePath)) {
      reply.code(404);
      return { message: 'Not found' };
    }

    const extension = path.extname(filePath);
    reply.type(CONTENT_TYPES[extension] ?? 'application/octet-stream');
    return fs.createReadStream(filePath);
  }

  app.get('/', async (_request, reply) => sendPublicFile(reply, 'index.html'));

  app.get('/app.js', async (_request, reply) => sendPublicFile(reply, 'app.js'));

  app.get('/styles.css', async (_request, reply) => sendPublicFile(reply, 'styles.css'));

  app.get('/health', async () => ({
    status: 'ok',
    service: 'daletou-service',
    time: new Date().toISOString()
  }));

  app.post('/api/v1/auth/register', async (request, reply) => {
    try {
      return {
        data: await authService.register(request.body)
      };
    } catch (error) {
      reply.code(400);
      return {
        message: error instanceof Error ? error.message : '注册失败'
      };
    }
  });

  app.post('/api/v1/auth/login', async (request, reply) => {
    try {
      return {
        data: await authService.login(request.body)
      };
    } catch (error) {
      reply.code(401);
      return {
        message: error instanceof Error ? error.message : '登录失败'
      };
    }
  });

  app.get('/api/v1/account', { preHandler: authGuard }, async (request) => ({
    data: betService.getAccount(request.account.id),
    nextDrawDate: betService.getNextDrawDate()
  }));

  app.get('/api/v1/account/transactions', { preHandler: authGuard }, async (request) => {
    const query = request.query as { limit?: string; offset?: string };
    const limit = Math.min(Math.max(parsePositiveInteger(query.limit, 20), 1), 100);
    const offset = Math.max(parsePositiveInteger(query.offset, 0), 0);

    return {
      data: betService.listTransactions(request.account.id, limit, offset),
      pagination: {
        limit,
        offset
      }
    };
  });

  app.get('/api/v1/dlt/latest', async () => {
    const latest = dltService.getLatestStored();

    if (latest) {
      return { data: latest, source: 'database' };
    }

    const synced = await dltService.syncLatest();
    return { data: synced.draw, source: 'remote' };
  });

  app.get('/api/v1/dlt/issues/:issue', async (request, reply) => {
    const issue = String((request.params as { issue: string }).issue);
    const draw = dltService.getByIssue(issue);

    if (!draw) {
      reply.code(404);
      return { message: `Issue ${issue} not found` };
    }

    return { data: draw };
  });

  app.get('/api/v1/dlt/history', async (request) => {
    const query = request.query as { limit?: string; offset?: string };
    const limit = Math.min(Math.max(parsePositiveInteger(query.limit, 20), 1), 100);
    const offset = Math.max(parsePositiveInteger(query.offset, 0), 0);

    return {
      data: dltService.listHistory(limit, offset),
      pagination: {
        limit,
        offset
      }
    };
  });

  app.post('/api/v1/dlt/simulate/latest', async (request, reply) => {
    try {
      return {
        data: await simulatorService.simulateLatest(request.body)
      };
    } catch (error) {
      reply.code(400);
      return {
        message: error instanceof Error ? error.message : '请求参数无效'
      };
    }
  });

  app.post('/api/v1/dlt/simulate/backtest', async (request, reply) => {
    try {
      return {
        data: simulatorService.backtest(request.body)
      };
    } catch (error) {
      reply.code(400);
      return {
        message: error instanceof Error ? error.message : '请求参数无效'
      };
    }
  });

  app.post('/api/v1/dlt/bets', { preHandler: authGuard }, async (request, reply) => {
    try {
      return {
        data: betService.createBet(request.account.id, request.body)
      };
    } catch (error) {
      reply.code(400);
      return {
        message: error instanceof Error ? error.message : '投注失败'
      };
    }
  });

  app.get('/api/v1/dlt/bets', { preHandler: authGuard }, async (request) => {
    const query = request.query as { limit?: string; offset?: string; status?: BetStatus };
    const limit = Math.min(Math.max(parsePositiveInteger(query.limit, 20), 1), 100);
    const offset = Math.max(parsePositiveInteger(query.offset, 0), 0);

    return {
      data: betService.listBets(request.account.id, limit, offset, query.status),
      pagination: {
        limit,
        offset
      }
    };
  });

  app.get('/api/v1/dlt/bets/:id', { preHandler: authGuard }, async (request, reply) => {
    const id = String((request.params as { id: string }).id);
    const bet = betService.getBet(request.account.id, id);

    if (!bet) {
      reply.code(404);
      return { message: `Bet ${id} not found` };
    }

    return { data: bet };
  });

  app.post('/api/v1/dlt/bets/settle', { preHandler: authGuard }, async () => ({
    data: betService.settlePendingBets()
  }));

  app.post('/api/v1/dlt/sync/latest', { preHandler: syncGuard }, async () => {
    const result = await dltService.syncLatest();
    const settlement = betService.settlePendingBets();

    return {
      message: result.saved ? 'latest issue synced' : 'latest issue already up to date',
      saved: result.saved,
      reason: result.reason,
      data: result.draw,
      settlement
    };
  });

  app.post('/api/v1/dlt/sync/history', { preHandler: syncGuard }, async (request) => {
    const query = request.query as { pageSize?: string; pages?: string };
    const pageSize = Math.min(Math.max(parsePositiveInteger(query.pageSize, config.syncPageSize), 1), 100);
    const pages = Math.min(Math.max(parsePositiveInteger(query.pages, config.syncPageCount), 1), 10);
    const result = await dltService.syncHistory({ pageSize, pages });
    const settlement = betService.settlePendingBets();

    return {
      message: 'history synced',
      ...result,
      settlement,
      pageSize,
      pages
    };
  });

  return app;
}
