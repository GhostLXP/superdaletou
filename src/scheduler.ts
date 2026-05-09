import cron, { type ScheduledTask } from 'node-cron';
import type { AppConfig } from './config.js';
import type { DltBetService } from './services/dlt-bet-service.js';
import type { DltService } from './services/dlt-service.js';

export function startScheduler(
  config: AppConfig,
  dltService: DltService,
  betService: DltBetService
): ScheduledTask {
  return cron.schedule(
    config.syncCron,
    async () => {
      try {
        const result = await dltService.syncLatest();
        const action = result.saved ? 'saved' : 'skipped';
        const settlement = betService.settlePendingBets();
        console.info(`[scheduler] latest sync ${action}: ${result.draw.issue}`);
        console.info('[scheduler] bet settlement completed', settlement);
      } catch (error) {
        console.error('[scheduler] latest sync failed', error);
      }
    },
    {
      timezone: config.timezone
    }
  );
}
