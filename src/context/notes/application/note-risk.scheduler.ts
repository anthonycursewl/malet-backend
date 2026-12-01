import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { NoteRiskService } from './note-risk.service';

/** Drena la cola de reputación cada 10 s sin bloquear la ingesta. */
@Injectable()
export class NoteRiskScheduler {
  private readonly logger = new Logger('NoteRiskScheduler');

  constructor(private readonly risk: NoteRiskService) {}

  @Cron('*/10 * * * * *')
  async run(): Promise<void> {
    if (process.env.RISK_SCHEDULER_ENABLED === 'false') return;

    try {
      const processed = await this.risk.processJobs();
      if (processed > 0) {
        this.logger.debug(`Processed ${processed} risk jobs`);
      }
    } catch (error) {
      this.logger.error(
        `Risk scheduler failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}
