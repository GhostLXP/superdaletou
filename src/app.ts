import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import type { AppConfig } from './config.js';
import type { DltService } from './services/dlt-service.js';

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

export function buildApp(config: AppConfig, dltService: DltService) {
  const app = Fastify({ logger: true });
  const syncGuard = createSyncGuard(config);

  app.get('/health', async () => ({
    status: 'ok',
    service: 'daletou-service',
    time: new Date().toISOString()
  }));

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

  app.post('/api/v1/dlt/sync/latest', { preHandler: syncGuard }, async () => {
    const result = await dltService.syncLatest();

    return {
      message: result.saved ? 'latest issue synced' : 'latest issue already up to date',
      saved: result.saved,
      reason: result.reason,
      data: result.draw
    };
  });

  app.post('/api/v1/dlt/sync/history', { preHandler: syncGuard }, async (request) => {
    const query = request.query as { pageSize?: string; pages?: string };
    const pageSize = Math.min(Math.max(parsePositiveInteger(query.pageSize, config.syncPageSize), 1), 100);
    const pages = Math.min(Math.max(parsePositiveInteger(query.pages, config.syncPageCount), 1), 10);
    const result = await dltService.syncHistory({ pageSize, pages });

    return {
      message: 'history synced',
      ...result,
      pageSize,
      pages
    };
  });

  return app;
}
