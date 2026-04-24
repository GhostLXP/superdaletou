import { loadEnvFile } from 'node:process';
import { loadConfig } from './config.js';
import { createDatabase } from './db.js';
import { LotteryDrawRepository } from './repositories/lottery-draw-repository.js';
import { buildApp } from './app.js';
import { startScheduler } from './scheduler.js';
import { DltService } from './services/dlt-service.js';
import { SportteryClient } from './services/sporttery-client.js';

async function bootstrap(): Promise<void> {
  try {
    loadEnvFile();
  } catch {
    // Ignore missing .env and fall back to process environment.
  }

  const config = loadConfig();
  const database = createDatabase(config.dbPath);
  const repository = new LotteryDrawRepository(database);
  const client = new SportteryClient(config);
  const dltService = new DltService(repository, client);
  const app = buildApp(config, dltService);

  if (config.syncOnBoot) {
    try {
      const result = await dltService.syncLatest();
      const action = result.saved ? 'saved' : 'skipped';
      app.log.info({ issue: result.draw.issue }, `boot sync ${action}`);
    } catch (error) {
      app.log.error({ err: error }, 'boot sync latest failed');
    }
  }

  if (config.syncHistoryOnBoot) {
    try {
      const result = await dltService.syncHistory({
        pageSize: config.syncPageSize,
        pages: config.syncPageCount
      });
      app.log.info(result, 'boot sync history completed');
    } catch (error) {
      app.log.error({ err: error }, 'boot sync history failed');
    }
  }

  const task = startScheduler(config, dltService);

  const shutdown = async (signal: string): Promise<void> => {
    app.log.info({ signal }, 'shutdown received');
    task.stop();
    await app.close();
    repository.close();
    process.exit(0);
  };

  process.on('SIGINT', () => {
    void shutdown('SIGINT');
  });

  process.on('SIGTERM', () => {
    void shutdown('SIGTERM');
  });

  await app.listen({
    host: config.host,
    port: config.port
  });
}

void bootstrap();
