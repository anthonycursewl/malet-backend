import { Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PrismaService } from 'src/prisma.service';
import {
  NoteAnalyticsBucket,
  NoteAnalyticsData,
  NoteAnalyticsDay,
  NoteAnalyticsRecent,
  NoteAnalyticsRepository,
  NoteAnalyticsTopEvent,
  NoteAnalyticsTotals,
  NoteEventCreateInput,
  NoteViewCreateInput,
  NoteViewSnapshot,
  NoteViewUpdatePatch,
} from '../../domain/ports/out/note-analytics.repository';

/** Tope de filas de cada desglose (dispositivos, referrers, etc.). */
const BUCKET_LIMIT = 10;
/** Tope de eventos distintos en `topEvents`. */
const TOP_EVENTS_LIMIT = 10;
/** Tope de vistas en `recent`. */
const RECENT_LIMIT = 50;

interface BucketRow {
  _count: { _all: number };
  [field: string]: unknown;
}

@Injectable()
export class NoteAnalyticsRepositoryAdapter implements NoteAnalyticsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async isPublicNote(note_id: string): Promise<boolean> {
    const note = await this.prisma.notes.findFirst({
      where: { id: note_id, is_public: true, deleted_at: null },
      select: { id: true },
    });
    return note !== null;
  }

  async isOwnedNote(user_id: string, note_id: string): Promise<boolean> {
    const note = await this.prisma.notes.findFirst({
      where: { id: note_id, user_id, deleted_at: null },
      select: { id: true },
    });
    return note !== null;
  }

  async createView(input: NoteViewCreateInput): Promise<{ id: string }> {
    const data = {
      note_id: input.note_id,
      visitor_id: input.visitor_id,
      session_id: input.session_id,
      ip: input.ip,
      user_agent: input.user_agent,
      country: input.country,
      region: input.region,
      city: input.city,
      isp: input.isp,
      asn: input.asn,
      referrer: input.referrer,
      language: input.language,
      screen: input.screen,
      device_type: input.device_type,
      browser: input.browser,
      browser_version: input.browser_version,
      os: input.os,
      viewed_at: input.viewed_at,
      last_seen_at: input.last_seen_at,
      ip_hash: input.ip_hash,
      dedup_bucket: input.dedup_bucket,
    };

    // Sin IP no hay deduplicación posible: se inserta una vista normal.
    if (!input.ip_hash || !input.dedup_bucket) {
      const created = await this.prisma.note_views.create({
        data: { id: randomUUID(), ...data },
        select: { id: true },
      });
      return { id: created.id };
    }

    // Recargas y reintentos dentro de la misma ventana reutilizan la vista.
    const created = await this.prisma.note_views.upsert({
      where: {
        note_id_ip_hash_dedup_bucket: {
          note_id: input.note_id,
          ip_hash: input.ip_hash,
          dedup_bucket: input.dedup_bucket,
        },
      },
      create: { id: randomUUID(), ...data },
      update: { last_seen_at: input.last_seen_at },
      select: { id: true },
    });

    return { id: created.id };
  }

  async findView(
    note_id: string,
    view_id: string,
  ): Promise<NoteViewSnapshot | null> {
    return this.prisma.note_views.findFirst({
      where: { id: view_id, note_id },
      select: {
        id: true,
        duration_ms: true,
        scroll_depth: true,
        viewed_at: true,
      },
    });
  }

  async countEvents(view_id: string): Promise<number> {
    return this.prisma.note_events.count({ where: { view_id } });
  }

  async updateView(view_id: string, patch: NoteViewUpdatePatch): Promise<void> {
    await this.prisma.note_views.update({
      where: { id: view_id },
      data: {
        last_seen_at: patch.last_seen_at,
        duration_ms: patch.duration_ms,
        scroll_depth: patch.scroll_depth,
      },
    });
  }

  async createEvents(
    events: NoteEventCreateInput[],
    view_id: string,
    last_seen_at: Date,
  ): Promise<number> {
    if (events.length === 0) return 0;

    const [created] = await this.prisma.$transaction([
      this.prisma.note_events.createMany({
        data: events.map((event) => ({
          id: randomUUID(),
          view_id: event.view_id,
          note_id: event.note_id,
          type: event.type,
          target: event.target,
          label: event.label,
          occurred_at: event.occurred_at,
        })),
      }),
      this.prisma.note_views.update({
        where: { id: view_id },
        data: { last_seen_at },
      }),
    ]);

    return created.count;
  }

  async getAnalytics(
    note_id: string,
    from: Date,
    to: Date,
  ): Promise<NoteAnalyticsData> {
    const viewWhere = { note_id, viewed_at: { gte: from, lte: to } };
    const eventWhere = { note_id, occurred_at: { gte: from, lte: to } };

    const [
      totals,
      byDay,
      deviceRows,
      browserRows,
      osRows,
      countryRows,
      ispRows,
      asnRows,
      referrerRows,
      eventRows,
      recentRows,
      validViews,
      discardedViews,
      suspiciousViews,
      botViews,
      reasonRows,
    ] = await Promise.all([
      this.getTotals(note_id, from, to),
      this.getByDay(note_id, from, to),
      this.prisma.note_views.groupBy({
        by: ['device_type'],
        where: viewWhere,
        _count: { _all: true },
      }),
      this.prisma.note_views.groupBy({
        by: ['browser'],
        where: viewWhere,
        _count: { _all: true },
      }),
      this.prisma.note_views.groupBy({
        by: ['os'],
        where: viewWhere,
        _count: { _all: true },
      }),
      this.prisma.note_views.groupBy({
        by: ['country'],
        where: viewWhere,
        _count: { _all: true },
      }),
      this.prisma.note_views.groupBy({
        by: ['isp'],
        where: viewWhere,
        _count: { _all: true },
      }),
      this.prisma.note_views.groupBy({
        by: ['asn'],
        where: viewWhere,
        _count: { _all: true },
      }),
      this.prisma.note_views.groupBy({
        by: ['referrer'],
        where: viewWhere,
        _count: { _all: true },
      }),
      this.prisma.note_events.groupBy({
        by: ['type', 'target'],
        where: eventWhere,
        _count: { _all: true },
      }),
      this.prisma.note_views.findMany({
        where: viewWhere,
        orderBy: { viewed_at: 'desc' },
        take: RECENT_LIMIT,
        select: {
          viewed_at: true,
          country: true,
          region: true,
          city: true,
          device_type: true,
          browser: true,
          os: true,
          isp: true,
          asn: true,
          ip: true,
          duration_ms: true,
          scroll_depth: true,
          referrer: true,
        },
      }),
      this.prisma.note_views.count({
        where: { ...viewWhere, is_valid: true },
      }),
      this.prisma.note_views.count({
        where: { ...viewWhere, is_valid: false },
      }),
      this.prisma.note_views.count({
        where: { ...viewWhere, risk_score: { gte: 30 } },
      }),
      this.prisma.note_views.count({
        where: { ...viewWhere, risk_score: { gte: 70 } },
      }),
      this.prisma.$queryRaw<NoteAnalyticsBucket[]>`
        SELECT reason AS "key", COUNT(*)::int AS "count"
        FROM "note_views" AS v, unnest(v."risk_reasons") AS reason
        WHERE v."note_id" = ${note_id}
          AND v."viewed_at" >= ${from}
          AND v."viewed_at" <= ${to}
        GROUP BY reason
        ORDER BY "count" DESC
        LIMIT 5
      `,
    ]);

    return {
      totals,
      events: await this.prisma.note_events.count({ where: eventWhere }),
      quality: {
        valid_views: Number(validViews),
        discarded_views: Number(discardedViews),
        suspicious_views: Number(suspiciousViews),
        bot_views: Number(botViews),
        top_reasons: reasonRows.map((row) => ({
          key: String(row.key),
          count: Number(row.count),
        })),
      },
      by_day: byDay,
      devices: this.toBuckets(deviceRows, 'device_type', 'unknown'),
      browsers: this.toBuckets(browserRows, 'browser', 'unknown'),
      os: this.toBuckets(osRows, 'os', 'unknown'),
      countries: this.toBuckets(countryRows, 'country', 'unknown'),
      isps: this.toBuckets(ispRows, 'isp', 'unknown'),
      asns: this.toBuckets(asnRows, 'asn', 'unknown'),
      referrers: this.toBuckets(referrerRows, 'referrer', 'direct'),
      top_events: this.toTopEvents(eventRows),
      recent: recentRows.map((row): NoteAnalyticsRecent => ({
        viewed_at: row.viewed_at,
        country: row.country ?? null,
        region: row.region ?? null,
        city: row.city ?? null,
        device_type: row.device_type ?? null,
        browser: row.browser ?? null,
        os: row.os ?? null,
        isp: row.isp ?? null,
        asn: row.asn ?? null,
        ip: row.ip ?? null,
        duration_ms: row.duration_ms,
        scroll_depth: row.scroll_depth,
        referrer: row.referrer ?? null,
      })),
    };
  }

  async deleteViewsOlderThan(cutoff: Date): Promise<number> {
    let total = 0;
    const batchSize = 10_000;

    // Borrado por lotes para no bloquear la tabla en tablas grandes.
    for (;;) {
      const deleted = await this.prisma.$executeRaw`
        DELETE FROM "note_views"
        WHERE "id" IN (
          SELECT "id" FROM "note_views"
          WHERE "viewed_at" < ${cutoff}
          LIMIT ${batchSize}
        )
      `;
      total += deleted;
      if (deleted < batchSize) break;
    }

    return total;
  }

  async anonymizeIpsOlderThan(cutoff: Date): Promise<number> {
    return this.prisma.$executeRaw`
      UPDATE "note_views"
      SET "ip" = NULL
      WHERE "ip" IS NOT NULL
        AND "viewed_at" < ${cutoff}
    `;
  }

  private async getTotals(
    note_id: string,
    from: Date,
    to: Date,
  ): Promise<NoteAnalyticsTotals> {
    const [row] = await this.prisma.$queryRaw<NoteAnalyticsTotals[]>`
      SELECT
        COUNT(*)::int AS "views",
        COUNT(DISTINCT "visitor_id")::int AS "unique_visitors",
        COUNT(DISTINCT "session_id")::int AS "sessions",
        COALESCE(AVG("duration_ms"), 0)::float AS "avg_duration_ms",
        COALESCE(
          percentile_cont(0.5) WITHIN GROUP (ORDER BY "duration_ms"),
          0
        )::float AS "median_duration_ms"
      FROM "note_views"
      WHERE "note_id" = ${note_id}
        AND "viewed_at" >= ${from}
        AND "viewed_at" <= ${to}
    `;

    return {
      views: Number(row?.views ?? 0),
      unique_visitors: Number(row?.unique_visitors ?? 0),
      sessions: Number(row?.sessions ?? 0),
      avg_duration_ms: Number(row?.avg_duration_ms ?? 0),
      median_duration_ms: Number(row?.median_duration_ms ?? 0),
    };
  }

  private async getByDay(
    note_id: string,
    from: Date,
    to: Date,
  ): Promise<NoteAnalyticsDay[]> {
    const rows = await this.prisma.$queryRaw<NoteAnalyticsDay[]>`
      SELECT
        to_char(("viewed_at" AT TIME ZONE 'UTC')::date, 'YYYY-MM-DD') AS "date",
        COUNT(*)::int AS "views",
        COUNT(DISTINCT "visitor_id")::int AS "visitors"
      FROM "note_views"
      WHERE "note_id" = ${note_id}
        AND "viewed_at" >= ${from}
        AND "viewed_at" <= ${to}
      GROUP BY 1
      ORDER BY 1 ASC
    `;

    return rows.map((row) => ({
      date: row.date,
      views: Number(row.views),
      visitors: Number(row.visitors),
    }));
  }

  private toBuckets(
    rows: BucketRow[],
    field: string,
    fallback: string,
  ): NoteAnalyticsBucket[] {
    return rows
      .map((row) => ({
        key: ((row[field] as string | null) ?? '').trim() || fallback,
        count: Number(row._count._all),
      }))
      .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key))
      .slice(0, BUCKET_LIMIT);
  }

  private toTopEvents(rows: BucketRow[]): NoteAnalyticsTopEvent[] {
    return rows
      .map((row) => ({
        type: (row.type as string | null) ?? 'unknown',
        target: ((row.target as string | null) ?? null) || null,
        count: Number(row._count._all),
      }))
      .sort(
        (a, b) =>
          b.count - a.count ||
          a.type.localeCompare(b.type) ||
          (a.target ?? '').localeCompare(b.target ?? ''),
      )
      .slice(0, TOP_EVENTS_LIMIT);
  }
}
