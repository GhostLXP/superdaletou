import path from 'node:path';

function parseInteger(value: string | undefined, fallback: number): number {
  if (!value) {
    return fallback;
  }

  const parsed = Number.parseInt(value, 10);
  return Number.isNaN(parsed) ? fallback : parsed;
}

function parseBoolean(value: string | undefined, fallback: boolean): boolean {
  if (!value) {
    return fallback;
  }

  return ['1', 'true', 'yes', 'on'].includes(value.toLowerCase());
}

export interface AppConfig {
  host: string;
  port: number;
  timezone: string;
  dbPath: string;
  syncOnBoot: boolean;
  syncHistoryOnBoot: boolean;
  syncCron: string;
  syncPageSize: number;
  syncPageCount: number;
  requestTimeoutMs: number;
  syncApiKey?: string;
  userAgent: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  return {
    host: env.HOST ?? '0.0.0.0',
    port: parseInteger(env.PORT, 3000),
    timezone: env.TZ ?? 'Asia/Shanghai',
    dbPath: env.DB_PATH === ':memory:' ? ':memory:' : path.resolve(process.cwd(), env.DB_PATH ?? './data/dlt.sqlite'),
    syncOnBoot: parseBoolean(env.SYNC_ON_BOOT, true),
    syncHistoryOnBoot: parseBoolean(env.SYNC_HISTORY_ON_BOOT, false),
    syncCron: env.SYNC_CRON ?? '40 21 * * *',
    syncPageSize: parseInteger(env.SYNC_PAGE_SIZE, 30),
    syncPageCount: parseInteger(env.SYNC_PAGE_COUNT, 1),
    requestTimeoutMs: parseInteger(env.REQUEST_TIMEOUT_MS, 10_000),
    syncApiKey: env.SYNC_API_KEY || undefined,
    userAgent: env.USER_AGENT ?? 'daletou-service/1.0'
  };
}
