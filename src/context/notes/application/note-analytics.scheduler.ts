import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import {
  NOTE_ANALYTICS_USECASE,
  NoteAnalyticsUseCase,
} from '../domain/ports/in/note-analytics.usecase';

const DEFAULT_RETENTION_DAYS = 365;

/**
 * Retención de la analítica: borra vistas (y sus eventos por cascade) más
 * antiguas que `NOTE_ANALYTICS_RETENTION_DAYS` (por defecto 365 días).
 */
@Injectable()
export class NoteAnalyticsScheduler {
  private readonly logger = new Logger(NoteAnalyticsScheduler.name);

  constructor(
    @Inject(NOTE_ANALYTICS_USECASE)
    private readonly analytics: NoteAnalyticsUseCase,
  ) {}

  @Cron('0 15 3 * * *')
  async purgeOldViews(): Promise<void> {
    const configured = Number(
      process.env.NOTE_ANALYTICS_RETENTION_DAYS ?? DEFAULT_RETENTION_DAYS,
    );

    if (!Number.isFinite(configured) || configured < 1) {
      this.logger.warn(
        'NOTE_ANALYTICS_RETENTION_DAYS inválido; se omite la limpieza',
      );
      return;
    }

    try {
      const deleted = await this.analytics.cleanupOlderThan(
        Math.floor(configured),
      );
      if (deleted > 0) {
        this.logger.log(
          `Analítica de notas: ${deleted} vistas antiguas eliminadas`,
        );
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`La limpieza de analítica falló: ${message}`);
    }
  }
}
