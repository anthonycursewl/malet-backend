import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import {
  NOTE_REPOSITORY_PORT,
  NoteRepository,
} from '../domain/ports/out/note.repository';

/** Retención por defecto de la papelera: 30 días desde `deleted_at`. */
const DEFAULT_RETENTION_DAYS = 30;
/** Notas borradas físicamente por lote. */
const DEFAULT_BATCH_SIZE = 500;
/** Tope de lotes por ejecución: evita que una purga enorme bloquee el cron. */
const MAX_BATCHES_PER_RUN = 1000;

function readPositiveInt(name: string, fallback: number): number | null {
  const configured = Number(process.env[name] ?? fallback);
  return Number.isFinite(configured) && configured >= 1
    ? Math.floor(configured)
    : null;
}

/**
 * Purga física diaria de la papelera. Una nota entra en la papelera con
 * borrado lógico (`deleted_at`) y a los `NOTE_TRASH_RETENTION_DAYS` días se
 * elimina definitivamente en lotes acotados. Las FKs `ON DELETE CASCADE` de
 * Postgres se encargan de links, vistas, eventos y comparticiones.
 */
@Injectable()
export class NoteTrashScheduler {
  private readonly logger = new Logger(NoteTrashScheduler.name);

  constructor(
    @Inject(NOTE_REPOSITORY_PORT)
    private readonly noteRepository: NoteRepository,
  ) {}

  @Cron('0 30 3 * * *')
  async purgeExpiredTrash(): Promise<void> {
    const retentionDays = readPositiveInt(
      'NOTE_TRASH_RETENTION_DAYS',
      DEFAULT_RETENTION_DAYS,
    );
    const batchSize = readPositiveInt(
      'NOTE_TRASH_PURGE_BATCH_SIZE',
      DEFAULT_BATCH_SIZE,
    );

    if (!retentionDays) {
      this.logger.warn(
        'NOTE_TRASH_RETENTION_DAYS inválido; se omite la purga de la papelera',
      );
      return;
    }
    if (!batchSize) {
      this.logger.warn(
        'NOTE_TRASH_PURGE_BATCH_SIZE inválido; se omite la purga de la papelera',
      );
      return;
    }

    const cutoff = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);
    let total = 0;

    try {
      for (let batch = 0; batch < MAX_BATCHES_PER_RUN; batch += 1) {
        const deleted = await this.noteRepository.purgeDeletedBefore(
          cutoff,
          batchSize,
        );
        total += deleted;

        // Un lote incompleto significa que ya no quedan notas elegibles.
        if (deleted < batchSize) break;
      }

      if (total > 0) {
        this.logger.log(
          `Papelera de notas: ${total} notas purgadas (retención ${retentionDays} días)`,
        );
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`La purga de la papelera de notas falló: ${message}`);
    }
  }
}
