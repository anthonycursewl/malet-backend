import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  BlockInput,
  NOTE_RISK_REPOSITORY_PORT,
  NoteRiskRepository,
} from '../domain/ports/out/note-risk.repository';

const CACHE_TTL_MS = 60_000;

/**
 * Caché en memoria de bloqueos activos. Se refresca cada minuto y también
 * después de insertar un bloqueo, para que el guard no consulte Postgres en
 * cada request.
 */
@Injectable()
export class BlocklistService {
  private readonly logger = new Logger('BlocklistService');
  private readonly cache = new Map<string, number | null>();
  private loadedAt = 0;
  private loading: Promise<void> | null = null;

  constructor(
    @Inject(NOTE_RISK_REPOSITORY_PORT)
    private readonly repository: NoteRiskRepository,
  ) {}

  async isBlocked(ipHash: string, asn: string | null): Promise<boolean> {
    await this.ensureLoaded();
    const now = Date.now();

    const isActive = (key: string) => {
      if (!this.cache.has(key)) return false;
      const expiresAt = this.cache.get(key);
      if (expiresAt === null || expiresAt > now) return true;
      this.cache.delete(key);
      return false;
    };

    if (isActive(`ip:${ipHash}`)) return true;
    return asn ? isActive(`asn:${asn}`) : false;
  }

  async blockIp(
    ipHash: string,
    reason: string,
    severity: BlockInput['severity'],
    ttlMs: number,
  ): Promise<void> {
    const expiresAt = new Date(Date.now() + ttlMs);

    try {
      await this.repository.upsertBlock({
        scope: 'ip',
        value_hash: ipHash,
        reason,
        severity,
        expires_at: expiresAt,
      });
      this.cache.set(`ip:${ipHash}`, expiresAt.getTime());
    } catch (error) {
      this.logger.warn(
        `Could not block IP: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  private async ensureLoaded(): Promise<void> {
    if (Date.now() - this.loadedAt < CACHE_TTL_MS) return;
    if (this.loading) return this.loading;

    this.loading = (async () => {
      try {
        const blocks = await this.repository.listActiveBlocks(new Date());
        this.cache.clear();
        for (const block of blocks) {
          this.cache.set(
            `${block.scope}:${block.value_hash}`,
            block.expires_at ? block.expires_at.getTime() : null,
          );
        }
        this.loadedAt = Date.now();
      } catch (error) {
        this.logger.warn(
          `Could not load blocklist: ${error instanceof Error ? error.message : String(error)}`,
        );
        // Se reintenta en el siguiente request sin tumbar la ingesta.
        this.loadedAt = 0;
      } finally {
        this.loading = null;
      }
    })();

    return this.loading;
  }
}
