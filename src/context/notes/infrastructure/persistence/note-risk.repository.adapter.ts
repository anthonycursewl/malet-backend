import { Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PrismaService } from 'src/prisma.service';
import type { IpReputationSnapshot } from '../../domain/ip-reputation';
import {
  NoteRiskRepository,
  NoteRiskViewSnapshot,
  RiskJob,
  RiskUpdate,
  SecurityEventInput,
  BlockEntry,
  BlockInput,
  ViewEnrichment,
} from '../../domain/ports/out/note-risk.repository';

@Injectable()
export class NoteRiskRepositoryAdapter implements NoteRiskRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findReputation(ip_hash: string): Promise<IpReputationSnapshot | null> {
    const row = await this.prisma.ip_reputation.findUnique({
      where: { ip_hash },
    });
    if (!row) return null;

    return {
      ipHash: row.ip_hash,
      asn: row.asn,
      asOrg: row.as_org,
      country: row.country,
      region: row.region,
      city: row.city,
      isProxy: row.is_proxy,
      isVpn: row.is_vpn,
      isTor: row.is_tor,
      isRelay: row.is_relay,
      isDatacenter: row.is_datacenter,
      isCrawler: row.is_crawler,
      isResidentialProxy: row.is_residential_proxy,
      abuseScore: row.abuse_score,
      fraudScore: row.fraud_score,
      sources: row.sources,
      status: row.status as IpReputationSnapshot['status'],
      expiresAt: row.expires_at,
      raw: row.raw ?? undefined,
    };
  }

  async saveReputation(snapshot: IpReputationSnapshot): Promise<void> {
    const data = {
      asn: snapshot.asn,
      as_org: snapshot.asOrg,
      country: snapshot.country,
      region: snapshot.region,
      city: snapshot.city,
      is_proxy: snapshot.isProxy,
      is_vpn: snapshot.isVpn,
      is_tor: snapshot.isTor,
      is_relay: snapshot.isRelay,
      is_datacenter: snapshot.isDatacenter,
      is_crawler: snapshot.isCrawler,
      is_residential_proxy: snapshot.isResidentialProxy,
      abuse_score: snapshot.abuseScore,
      fraud_score: snapshot.fraudScore,
      sources: snapshot.sources,
      status: snapshot.status,
      fetched_at: new Date(),
      expires_at: snapshot.expiresAt,
      raw: snapshot.raw as never,
    };

    await this.prisma.ip_reputation.upsert({
      where: { ip_hash: snapshot.ipHash },
      create: { ip_hash: snapshot.ipHash, ...data },
      update: data,
    });
  }

  async findView(view_id: string): Promise<NoteRiskViewSnapshot | null> {
    return this.prisma.note_views.findUnique({
      where: { id: view_id },
      select: {
        id: true,
        note_id: true,
        ip: true,
        ip_hash: true,
        user_agent: true,
        language: true,
        viewed_at: true,
        last_seen_at: true,
        duration_ms: true,
      },
    });
  }

  async updateRisk(view_id: string, update: RiskUpdate): Promise<void> {
    await this.prisma.note_views.update({
      where: { id: view_id },
      data: {
        risk_score: update.risk_score,
        risk_action: update.risk_action,
        risk_reasons: update.risk_reasons,
        risk_status: update.risk_status,
        ...(update.is_valid !== undefined ? { is_valid: update.is_valid } : {}),
        ...(update.no_js !== undefined ? { no_js: update.no_js } : {}),
      },
    });
  }

  async enqueue(
    view_id: string,
    ip_hash: string,
    available_at: Date,
  ): Promise<void> {
    await this.prisma.view_risk_outbox.upsert({
      where: { view_id },
      create: {
        id: randomUUID().replace(/-/g, '').slice(0, 32),
        view_id,
        ip_hash,
        available_at,
      },
      update: {},
    });
  }

  async claimJobs(limit: number): Promise<RiskJob[]> {
    const safeLimit = Math.max(1, Math.min(100, Math.trunc(limit)));

    const rows = await this.prisma.$queryRaw<RiskJob[]>`
      UPDATE "view_risk_outbox"
      SET "available_at" = now() + interval '5 minutes',
          "attempts" = "attempts" + 1
      WHERE "id" IN (
        SELECT "id"
        FROM "view_risk_outbox"
        WHERE "processed_at" IS NULL
          AND "available_at" <= now()
        ORDER BY "available_at" ASC
        LIMIT ${safeLimit}
        FOR UPDATE SKIP LOCKED
      )
      RETURNING "id", "view_id", "ip_hash", "attempts"
    `;

    return rows.map((row) => ({
      id: row.id,
      view_id: row.view_id,
      ip_hash: row.ip_hash,
      attempts: Number(row.attempts),
    }));
  }

  async completeJob(id: string): Promise<void> {
    await this.prisma.view_risk_outbox.update({
      where: { id },
      data: { processed_at: new Date(), last_error: null },
    });
  }

  async rescheduleJob(
    id: string,
    error: string,
    available_at: Date,
  ): Promise<void> {
    await this.prisma.view_risk_outbox.update({
      where: { id },
      data: {
        last_error: error.slice(0, 2000),
        available_at,
      },
    });
  }

  async createSecurityEvent(input: SecurityEventInput): Promise<void> {
    await this.prisma.security_events.create({
      data: {
        id: randomUUID().replace(/-/g, '').slice(0, 32),
        type: input.type,
        severity: input.severity,
        ip_hash: input.ip_hash,
        note_id: input.note_id,
        view_id: input.view_id,
        payload: input.payload as never,
      },
    });
  }

  async countRecentViews(ip_hash: string, since: Date): Promise<number> {
    return this.prisma.note_views.count({
      where: { ip_hash, viewed_at: { gte: since } },
    });
  }

  async countDistinctNotes(ip_hash: string, since: Date): Promise<number> {
    const rows = await this.prisma.note_views.findMany({
      where: { ip_hash, viewed_at: { gte: since } },
      distinct: ['note_id'],
      select: { note_id: true },
    });
    return rows.length;
  }

  async listActiveBlocks(now: Date): Promise<BlockEntry[]> {
    const rows = await this.prisma.ip_blocks.findMany({
      where: {
        active: true,
        OR: [{ expires_at: null }, { expires_at: { gt: now } }],
      },
      select: { scope: true, value_hash: true, expires_at: true },
    });

    return rows.map((row) => ({
      scope: row.scope === 'asn' ? 'asn' : 'ip',
      value_hash: row.value_hash,
      expires_at: row.expires_at,
    }));
  }

  async upsertBlock(input: BlockInput): Promise<void> {
    const data = {
      reason: input.reason.slice(0, 255),
      severity: input.severity,
      active: true,
      expires_at: input.expires_at,
    };

    await this.prisma.ip_blocks.upsert({
      where: {
        scope_value_hash: {
          scope: input.scope,
          value_hash: input.value_hash,
        },
      },
      create: {
        id: randomUUID().replace(/-/g, '').slice(0, 32),
        scope: input.scope,
        value_hash: input.value_hash,
        ...data,
      },
      update: { ...data, created_at: new Date() },
    });
  }

  async enrichView(view_id: string, data: ViewEnrichment): Promise<void> {
    if (
      !data.country &&
      !data.region &&
      !data.city &&
      !data.asn &&
      !data.isp
    ) {
      return;
    }

    await this.prisma.$executeRaw`
      UPDATE "note_views"
      SET "country" = COALESCE("country", ${data.country}),
          "region" = COALESCE("region", ${data.region}),
          "city" = COALESCE("city", ${data.city}),
          "asn" = COALESCE("asn", ${data.asn}),
          "isp" = COALESCE("isp", ${data.isp})
      WHERE "id" = ${view_id}
    `;
  }

  async backfillGeoFromReputation(): Promise<number> {
    return this.prisma.$executeRaw`
      UPDATE "note_views" AS v
      SET "country" = COALESCE(v."country", r."country"),
          "region" = COALESCE(v."region", r."region"),
          "city" = COALESCE(v."city", r."city"),
          "asn" = COALESCE(v."asn", r."asn"::text),
          "isp" = COALESCE(v."isp", r."as_org")
      FROM "ip_reputation" AS r
      WHERE v."ip_hash" = r."ip_hash"
        AND (
          (v."country" IS NULL AND r."country" IS NOT NULL) OR
          (v."region" IS NULL AND r."region" IS NOT NULL) OR
          (v."city" IS NULL AND r."city" IS NOT NULL) OR
          (v."asn" IS NULL AND r."asn" IS NOT NULL) OR
          (v."isp" IS NULL AND r."as_org" IS NOT NULL)
        )
    `;
  }
}
