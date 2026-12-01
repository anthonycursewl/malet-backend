import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import {
  NOTE_ANALYTICS_USECASE,
  NoteAnalyticsUseCase,
} from '../domain/ports/in/note-analytics.usecase';

/** Retención por defecto de vistas/eventos; se puede ampliar por entorno. */
const DEFAULT_RETENTION_DAYS = 90;
/** La IP cruda se conserva menos tiempo que la vista pseudonimizada. */
const DEFAULT_IP_RETENTION_DAYS = 30;

function readDays(name: string, fallback: number): number | null {
  const configured = Number(process.env[name] ?? fallback);
  return Number.isFinite(configured) && configured >= 1
    ? Math.floor(configured)
    : null;
}

/**
 * Retención de la analítica: borra vistas antiguas por lotes, anonimiza la IP
 * cruda después de la ventana de seguridad y conserva los agregados.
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
    const retentionDays = readDays(
      'NOTE_ANALYTICS_RETENTION_DAYS',
      DEFAULT_RETENTION_DAYS,
    );
    const ipRetentionDays = readDays(
      'NOTE_ANALYTICS_IP_RETENTION_DAYS',
      DEFAULT_IP_RETENTION_DAYS,
    );

    if (!retentionDays) {
      this.logger.warn(
        'NOTE_ANALYTICS_RETENTION_DAYS inválido; se omite la limpieza',
      );
      return;
    }

    try {
      const deleted = await this.analytics.cleanupOlderThan(retentionDays);
      if (deleted > 0) {
        this.logger.log(
          `Analítica de notas: ${deleted} vistas antiguas eliminadas`,
        );
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`La limpieza de analítica falló: ${message}`);
    }

    if (!ipRetentionDays) {
      this.logger.warn(
        'NOTE_ANALYTICS_IP_RETENTION_DAYS inválido; se omite la anonimización',
      );
      return;
    }

    try {
      const anonymized =
        await this.analytics.anonymizeIpsOlderThan(ipRetentionDays);
      if (anonymized > 0) {
        this.logger.log(
          `Analítica de notas: ${anonymized} IPs crudas anonimizadas`,
        );
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`La anonimización de IPs falló: ${message}`);
    }
  }
}
