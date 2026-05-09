import { loadEnvFile } from 'node:process';
import { loadConfig } from './config.js';
import { createDatabase } from './db.js';
import { DltBetRepository } from './repositories/dlt-bet-repository.js';
import { LotteryDrawRepository } from './repositories/lottery-draw-repository.js';
import { VirtualAccountRepository } from './repositories/virtual-account-repository.js';
import { buildApp } from './app.js';
import { startScheduler } from './scheduler.js';
import { AuthService } from './services/auth-service.js';
import { DltBetService } from './services/dlt-bet-service.js';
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
  const accountRepository = new VirtualAccountRepository(database);
  const betRepository = new DltBetRepository(database);
  const client = new SportteryClient(config);
  const dltService = new DltService(repository, client);
  const authService = new AuthService(accountRepository);
  const betService = new DltBetService(accountRepository, betRepository, repository);
  const app = buildApp(config, dltService, authService, betService);

  if (config.syncOnBoot) {
    try {
      const result = await dltService.syncLatest();
      const action = result.saved ? 'saved' : 'skipped';
      const settlement = betService.settlePendingBets();
      app.log.info({ issue: result.draw.issue }, `boot sync ${action}`);
      app.log.info(settlement, 'boot bet settlement completed');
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
      const settlement = betService.settlePendingBets();
      app.log.info(result, 'boot sync history completed');
      app.log.info(settlement, 'boot history settlement completed');
    } catch (error) {
      app.log.error({ err: error }, 'boot sync history failed');
    }
  }

  const task = startScheduler(config, dltService, betService);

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
