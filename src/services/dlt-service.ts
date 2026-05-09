import type { LotteryDrawRepository } from '../repositories/lottery-draw-repository.js';
import type { DltDataClient, LotteryDraw } from '../types.js';

export interface HistorySyncOptions {
  pageSize: number;
  pages: number;
}

export class DltService {
  constructor(
    private readonly repository: LotteryDrawRepository,
    private readonly client: DltDataClient
  ) {}

  getLatestStored(): LotteryDraw | null {
    return this.repository.getLatest();
  }

  getByIssue(issue: string): LotteryDraw | null {
    return this.repository.getByIssue(issue);
  }

  listHistory(limit: number, offset: number): LotteryDraw[] {
    return this.repository.list(limit, offset);
  }

  listByDateRange(startDate: string, endDate: string): LotteryDraw[] {
    return this.repository.listByDateRange(startDate, endDate);
  }

  async syncLatest(): Promise<{
    saved: boolean;
    draw: LotteryDraw;
    reason?: string;
  }> {
    const remoteDraw = await this.client.fetchLatest();
    const latestStored = this.repository.getLatest();

    if (latestStored?.issue === remoteDraw.issue) {
      return {
        saved: false,
        draw: latestStored,
        reason: 'latest issue already stored'
      };
    }

    this.repository.upsert(remoteDraw);

    return {
      saved: true,
      draw: remoteDraw
    };
  }

  async syncHistory(options: HistorySyncOptions): Promise<{
    savedCount: number;
    fetchedCount: number;
  }> {
    const mergedDraws: LotteryDraw[] = [];

    for (let pageNo = 1; pageNo <= options.pages; pageNo += 1) {
      const pageDraws = await this.client.fetchHistoryPage(pageNo, options.pageSize);

      if (pageDraws.length === 0) {
        break;
      }

      mergedDraws.push(...pageDraws);
    }

    const uniqueDraws = Array.from(
      new Map(mergedDraws.map((draw) => [draw.issue, draw])).values()
    );
    const existingIssues = this.repository.findExistingIssues(
      uniqueDraws.map((draw) => draw.issue)
    );

    this.repository.upsertMany(uniqueDraws);

    return {
      savedCount: uniqueDraws.filter((draw) => !existingIssues.has(draw.issue)).length,
      fetchedCount: uniqueDraws.length
    };
  }
}
