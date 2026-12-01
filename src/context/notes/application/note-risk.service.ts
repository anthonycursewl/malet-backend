import { Inject, Injectable, Logger } from '@nestjs/common';
import { IpReputationService } from './ip-reputation.service';
import { BlocklistService } from './blocklist.service';
import {
  NOTE_RISK_REPOSITORY_PORT,
  NoteRiskRepository,
  NoteRiskViewSnapshot,
} from '../domain/ports/out/note-risk.repository';
import {
  RiskSignals,
  RiskThresholds,
  riskThresholdsFromEnv,
  scoreRisk,
} from '../domain/risk-scoring';
import type { IpReputationSnapshot } from '../domain/ip-reputation';

const QUEUE_DELAY_MS = 35 * 1000;
const RETRY_DELAY_MS = 60 * 1000;
const JOBS_PER_RUN = 25;
const NO_JS_GRACE_MS = 30 * 1000;
const VELOCITY_WINDOW_MS = 60 * 1000;
const CRAWL_WINDOW_MS = 60 * 60 * 1000;

function looksLikeScript(userAgent: string | null): boolean {
  if (!userAgent) return true;
  if (/Mozilla|Chrome|Safari|Firefox|Edg\//i.test(userAgent)) return false;
  return /curl|wget|python|node|go-http|java|okhttp|bot|crawler|spider/i.test(
    userAgent,
  );
}

@Injectable()
export class NoteRiskService {
  private readonly logger = new Logger('NoteRiskService');
  private running = false;

  constructor(
    @Inject(NOTE_RISK_REPOSITORY_PORT)
    private readonly repository: NoteRiskRepository,
    private readonly reputation: IpReputationService,
    private readonly blocklist: BlocklistService,
  ) {}

  /** Encola la vista para puntuarla después de la ventana de gracia. */
  async enqueueView(viewId: string, ipHash: string | null): Promise<void> {
    if (!ipHash) return;

    try {
      await this.repository.enqueue(
        viewId,
        ipHash,
        new Date(Date.now() + QUEUE_DELAY_MS),
      );
    } catch (error) {
      this.logger.warn(
        `Could not enqueue risk job: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  /**
   * Procesa la cola. En `shadow` calcula y guarda el score sin descartar
   * vistas; en `enforce` marca `is_valid=false` para throttle/challenge/block.
   */
  async processJobs(): Promise<number> {
    if (this.running) return 0;
    this.running = true;

    let processed = 0;

    try {
      const jobs = await this.repository.claimJobs(JOBS_PER_RUN);

      for (const job of jobs) {
        try {
          await this.processJob(job.view_id, job.ip_hash);
          await this.repository.completeJob(job.id);
          processed += 1;
        } catch (error) {
          const message =
            error instanceof Error ? error.message : String(error);
          this.logger.warn(`Risk job ${job.id} failed: ${message}`);
          await this.repository.rescheduleJob(
            job.id,
            message,
            new Date(Date.now() + RETRY_DELAY_MS * Math.max(1, job.attempts)),
          );
        }
      }
    } catch (error) {
      this.logger.error(
        `Could not process risk queue: ${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      this.running = false;
    }

    return processed;
  }

  private async processJob(viewId: string, ipHash: string): Promise<void> {
    const view = await this.repository.findView(viewId);
    if (!view) return;

    const reputation = await this.reputation.get(ipHash, view.ip);
    await this.repository.enrichView(viewId, {
      country: reputation.country,
      region: reputation.region,
      city: reputation.city,
      asn: reputation.asn !== null ? String(reputation.asn) : null,
      isp: reputation.asOrg,
    });
    const signals = await this.buildSignals(view, reputation);
    const thresholds = riskThresholdsFromEnv();
    const result = scoreRisk(signals, thresholds);
    const enforce = process.env.RISK_MODE === 'enforce';

    await this.repository.updateRisk(viewId, {
      risk_score: result.score,
      risk_action: result.action,
      risk_reasons: result.reasons,
      risk_status: reputation.status === 'degraded' ? 'degraded' : 'scored',
      no_js: signals.noJs,
      ...(enforce
        ? { is_valid: result.action === 'allow' || result.action === 'monitor' }
        : {}),
    });

    if (enforce && result.action === 'block') {
      await this.blocklist.blockIp(
        ipHash,
        'risk_score',
        result.score >= thresholds.block ? 'critical' : 'high',
        24 * 60 * 60 * 1000,
      );
    }

    if (result.score >= 60) {
      await this.repository.createSecurityEvent({
        type: 'suspicious_view',
        severity:
          result.score >= thresholds.block
            ? 'critical'
            : result.score >= thresholds.challenge
              ? 'high'
              : 'medium',
        ip_hash: ipHash,
        note_id: view.note_id,
        view_id: view.id,
        payload: {
          score: result.score,
          action: result.action,
          reasons: result.reasons,
          reputation:
            reputation.status === 'degraded' ? 'degraded' : reputation.sources,
        },
      });
    }
  }

  private async buildSignals(
    view: NoteRiskViewSnapshot,
    reputation: IpReputationSnapshot,
  ): Promise<RiskSignals> {
    const now = Date.now();
    const age = now - view.viewed_at.getTime();
    const quietFor = view.last_seen_at.getTime() - view.viewed_at.getTime();
    const noJs =
      view.duration_ms === 0 && age > NO_JS_GRACE_MS && quietFor < 1000;

    const [viewsPerMinute, distinctNotesPerHour] = await Promise.all([
      this.repository.countRecentViews(
        view.ip_hash ?? '',
        new Date(now - VELOCITY_WINDOW_MS),
      ),
      this.repository.countDistinctNotes(
        view.ip_hash ?? '',
        new Date(now - CRAWL_WINDOW_MS),
      ),
    ]);

    return {
      isTor: reputation.isTor,
      isProxy: reputation.isProxy,
      isVpn: reputation.isVpn,
      isDatacenter: reputation.isDatacenter,
      isResidentialProxy: reputation.isResidentialProxy,
      isCrawler: reputation.isCrawler,
      abuseScore: reputation.abuseScore,
      fraudScore: reputation.fraudScore,
      noJs,
      uaMismatch: looksLikeScript(view.user_agent),
      acceptLanguageMissing: !view.language?.trim(),
      viewsPerMinute,
      distinctNotesPerHour,
    };
  }

  /** Rellena vistas antiguas con la reputación ya cacheada (sin red). */
  async backfillGeoFromCache(): Promise<number> {
    try {
      return await this.repository.backfillGeoFromReputation();
    } catch (error) {
      this.logger.warn(
        `Geo backfill failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      return 0;
    }
  }

  thresholds(): RiskThresholds {
    return riskThresholdsFromEnv();
  }
}
