import cron, { type ScheduledTask } from 'node-cron';
import type { AppConfig } from './config.js';
import type { DltService } from './services/dlt-service.js';

export function startScheduler(config: AppConfig, dltService: DltService): ScheduledTask {
  return cron.schedule(
    config.syncCron,
    async () => {
      try {
        const result = await dltService.syncLatest();
        const action = result.saved ? 'saved' : 'skipped';
        console.info(`[scheduler] latest sync ${action}: ${result.draw.issue}`);
      } catch (error) {
        console.error('[scheduler] latest sync failed', error);
      }
    },
    {
      timezone: config.timezone
    }
  );
}
