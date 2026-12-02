import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  NoteAnalyticsResult,
  NoteAnalyticsUseCase,
  NoteEventInput,
  StartViewInput,
  UpdateViewInput,
  VisitorContext,
} from '../domain/ports/in/note-analytics.usecase';
import {
  NOTE_ANALYTICS_REPOSITORY_PORT,
  NoteAnalyticsRepository,
} from '../domain/ports/out/note-analytics.repository';
import { parseUserAgent } from '../domain/user-agent';
import { NoteRiskService } from './note-risk.service';
import {
  hashIp,
  maskIp,
  trimUrl,
} from 'src/shared/common/http/client-ip';

/** Rango por defecto y máximo de la analítica. */
const DEFAULT_RANGE_DAYS = 30;
const MAX_RANGE_DAYS = 365;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Ventana de deduplicación de vistas por nota + IP. */
const DEDUP_WINDOW_MS = 30 * 60 * 1000;
/** Margen de reloj aceptado al comparar la duración reportada. */
const DURATION_GRACE_MS = 5 * 1000;
/** Ventana de aceptación de `occurred_at` para eventos. */
const EVENT_PAST_WINDOW_MS = 5 * 60 * 1000;
const EVENT_FUTURE_WINDOW_MS = 5 * 1000;
/** Cuota total de eventos por vista. */
const MAX_NOTE_EVENTS_PER_VIEW = 500;

export const NOTE_EVENT_TYPES = [
  'click',
  'copy',
  'link',
  'share',
  'scroll',
] as const;

export const MAX_NOTE_EVENTS_PER_BATCH = 50;

const EVENT_TYPE_SET = new Set<string>(NOTE_EVENT_TYPES);

const truncate = (value: string | undefined, max: number): string | null => {
  const trimmed = (value ?? '').trim();
  return trimmed ? trimmed.slice(0, max) : null;
};

/** Inicio de la ventana de deduplicación que contiene `date`. */
const dedupBucket = (date: Date): Date =>
  new Date(Math.floor(date.getTime() / DEDUP_WINDOW_MS) * DEDUP_WINDOW_MS);

/** `occurred_at` fuera de una ventana razonable se sustituye por `now`. */
const clampOccurredAt = (value: Date | undefined, now: Date): Date => {
  if (!value) return now;

  const time = value.getTime();
  if (Number.isNaN(time)) return now;

  const min = now.getTime() - EVENT_PAST_WINDOW_MS;
  const max = now.getTime() + EVENT_FUTURE_WINDOW_MS;
  return time >= min && time <= max ? value : now;
};

/**
 * `YYYY-MM-DD` se interpreta como el día completo: `from` empieza a las 00:00
 * UTC y `to` termina a las 23:59:59.999 UTC. Un ISO completo se respeta.
 */
const parseRangeDate = (value: string, endOfDay: boolean): Date => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new BadRequestException('Dates must be valid ISO 8601 values');
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    date.setUTCHours(
      endOfDay ? 23 : 0,
      endOfDay ? 59 : 0,
      endOfDay ? 59 : 0,
      endOfDay ? 999 : 0,
    );
  }
  return date;
};

@Injectable()
export class NoteAnalyticsService implements NoteAnalyticsUseCase {
  constructor(
    @Inject(NOTE_ANALYTICS_REPOSITORY_PORT)
    private readonly analyticsRepository: NoteAnalyticsRepository,
    private readonly noteRisk: NoteRiskService,
  ) {}

  async startView(
    note_id: string,
    input: StartViewInput,
    context: VisitorContext,
  ): Promise<{ viewId: string }> {
    if (!(await this.analyticsRepository.isPublicNote(note_id))) {
      throw new NotFoundException('Note not found');
    }

    const now = new Date();
    const parsed = parseUserAgent(context.user_agent);
    const ipHash = hashIp(context.ip);
    const view = await this.analyticsRepository.createView({
      note_id,
      visitor_id: truncate(input.visitor_id, 128),
      session_id: truncate(input.session_id, 128),
      ip: truncate(context.ip ?? undefined, 64),
      user_agent: truncate(context.user_agent ?? undefined, 512),
      country: truncate(context.country ?? undefined, 2),
      region: truncate(context.region ?? undefined, 255),
      city: truncate(context.city ?? undefined, 255),
      isp: truncate(context.isp ?? undefined, 255),
      asn: truncate(context.asn ?? undefined, 64),
      referrer: trimUrl(input.referrer),
      language: truncate(input.language, 32),
      screen: truncate(input.screen, 32),
      device_type: parsed.device_type,
      browser: parsed.browser,
      browser_version: parsed.browser_version,
      os: parsed.os,
      viewed_at: now,
      last_seen_at: now,
      ip_hash: ipHash,
      dedup_bucket: ipHash ? dedupBucket(now) : null,
    });

    await this.noteRisk.enqueueView(view.id, ipHash);

    return { viewId: view.id };
  }

  async updateView(
    note_id: string,
    view_id: string,
    input: UpdateViewInput,
  ): Promise<void> {
    if (!(await this.analyticsRepository.isPublicNote(note_id))) {
      throw new NotFoundException('Note not found');
    }

    const view = await this.analyticsRepository.findView(note_id, view_id);
    if (!view) {
      throw new NotFoundException('View not found');
    }

    const now = new Date();
    const elapsed = Math.max(
      0,
      now.getTime() - view.viewed_at.getTime(),
    );
    const maxDuration = elapsed + DURATION_GRACE_MS;
    const requested =
      input.duration_ms !== undefined
        ? Math.max(0, input.duration_ms)
        : view.duration_ms;
    const duration = Math.min(
      Math.max(view.duration_ms, requested),
      maxDuration,
    );
    const scroll =
      input.scroll_depth !== undefined
        ? Math.min(100, Math.max(0, input.scroll_depth))
        : view.scroll_depth;

    await this.analyticsRepository.updateView(view_id, {
      last_seen_at: now,
      duration_ms: duration,
      scroll_depth: scroll,
    });
  }

  async addEvents(
    note_id: string,
    view_id: string,
    events: NoteEventInput[],
  ): Promise<number> {
    if (!(await this.analyticsRepository.isPublicNote(note_id))) {
      throw new NotFoundException('Note not found');
    }

    const view = await this.analyticsRepository.findView(note_id, view_id);
    if (!view) {
      throw new NotFoundException('View not found');
    }

    if (events.length > MAX_NOTE_EVENTS_PER_BATCH) {
      throw new BadRequestException(
        `A maximum of ${MAX_NOTE_EVENTS_PER_BATCH} events is allowed per request`,
      );
    }

    const now = new Date();
    const existing = await this.analyticsRepository.countEvents(view_id);
    const remaining = Math.max(0, MAX_NOTE_EVENTS_PER_VIEW - existing);
    if (remaining === 0) {
      throw new BadRequestException(
        'This view reached the maximum number of events',
      );
    }

    const seen = new Set<string>();
    const normalized = events
      .filter((event) => {
        if (!EVENT_TYPE_SET.has(event.type)) {
          throw new BadRequestException(
            `Unsupported event type: ${event.type}`,
          );
        }

        // Deduplica el mismo evento repetido dentro del lote.
        const key = `${event.type}|${event.target ?? ''}|${event.label ?? ''}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, remaining)
      .map((event) => ({
        view_id,
        note_id,
        type: event.type,
        target: truncate(event.target, 512),
        label: truncate(event.label, 255),
        occurred_at: clampOccurredAt(event.occurred_at, now),
      }));

    if (normalized.length === 0) return 0;

    return this.analyticsRepository.createEvents(normalized, view_id, now);
  }

  async getAnalytics(
    user_id: string,
    note_id: string,
    from?: string,
    to?: string,
  ): Promise<NoteAnalyticsResult> {
    if (!(await this.analyticsRepository.isOwnedNote(user_id, note_id))) {
      throw new NotFoundException('Note not found');
    }

    const now = new Date();
    let rangeTo: Date;

    try {
      rangeTo = to ? parseRangeDate(to, true) : now;
    } catch {
      throw new BadRequestException('"to" must be a valid date');
    }

    let rangeFrom: Date;
    try {
      rangeFrom = from
        ? parseRangeDate(from, false)
        : new Date(rangeTo.getTime() - DEFAULT_RANGE_DAYS * DAY_MS);
    } catch {
      throw new BadRequestException('"from" must be a valid date');
    }

    if (rangeFrom.getTime() > rangeTo.getTime()) {
      throw new BadRequestException('"from" must be before "to"');
    }

    if (rangeTo.getTime() - rangeFrom.getTime() > MAX_RANGE_DAYS * DAY_MS) {
      throw new BadRequestException(
        `The range cannot exceed ${MAX_RANGE_DAYS} days`,
      );
    }

    const data = await this.analyticsRepository.getAnalytics(
      note_id,
      rangeFrom,
      rangeTo,
    );

    return {
      totals: {
        views: data.totals.views,
        uniqueVisitors: data.totals.unique_visitors,
        sessions: data.totals.sessions,
        avgDurationMs: Math.round(data.totals.avg_duration_ms),
        medianDurationMs: Math.round(data.totals.median_duration_ms),
        events: data.events,
      },
      quality: {
        validViews: data.quality.valid_views,
        discardedViews: data.quality.discarded_views,
        suspiciousViews: data.quality.suspicious_views,
        botViews: data.quality.bot_views,
        topReasons: data.quality.top_reasons,
      },
      byDay: data.by_day.map((day) => ({
        date: day.date,
        views: day.views,
        visitors: day.visitors,
      })),
      devices: data.devices,
      browsers: data.browsers,
      os: data.os,
      countries: data.countries,
      isps: data.isps,
      asns: data.asns,
      referrers: data.referrers,
      topEvents: data.top_events.map((event) => ({
        type: event.type,
        target: event.target,
        count: event.count,
      })),
      recent: data.recent.map((view) => ({
        viewedAt: view.viewed_at,
        country: view.country,
        region: view.region,
        city: view.city,
        deviceType: view.device_type,
        browser: view.browser,
        os: view.os,
        isp: view.isp,
        asn: view.asn,
        // Nunca se entrega la IP completa del visitante al dueño de la nota.
        ip: maskIp(view.ip),
        durationMs: view.duration_ms,
        scrollDepth: view.scroll_depth,
        referrer: trimUrl(view.referrer),
      })),
    };
  }

  async cleanupOlderThan(days: number): Promise<number> {
    if (!Number.isFinite(days) || days < 1) {
      throw new BadRequestException('Retention must be at least 1 day');
    }

    const cutoff = new Date(Date.now() - days * DAY_MS);
    return this.analyticsRepository.deleteViewsOlderThan(cutoff);
  }

  async anonymizeIpsOlderThan(days: number): Promise<number> {
    if (!Number.isFinite(days) || days < 1) {
      throw new BadRequestException('Retention must be at least 1 day');
    }

    const cutoff = new Date(Date.now() - days * DAY_MS);
    return this.analyticsRepository.anonymizeIpsOlderThan(cutoff);
  }
}
