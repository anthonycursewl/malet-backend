import type { IpReputationSnapshot } from '../../ip-reputation';
import type { RiskAction } from '../../risk-scoring';

export const NOTE_RISK_REPOSITORY_PORT = Symbol('NOTE_RISK_REPOSITORY_PORT');

export interface NoteRiskViewSnapshot {
  id: string;
  note_id: string;
  ip: string | null;
  ip_hash: string | null;
  user_agent: string | null;
  language: string | null;
  viewed_at: Date;
  last_seen_at: Date;
  duration_ms: number;
}

export interface RiskJob {
  id: string;
  view_id: string;
  ip_hash: string;
  attempts: number;
}

export interface RiskUpdate {
  risk_score: number;
  risk_action: RiskAction;
  risk_reasons: string[];
  risk_status: 'pending' | 'scored' | 'degraded' | 'error';
  is_valid?: boolean;
  no_js?: boolean;
}

export interface SecurityEventInput {
  type: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  ip_hash: string | null;
  note_id: string | null;
  view_id: string | null;
  payload?: Record<string, unknown>;
}

export interface BlockEntry {
  scope: 'ip' | 'asn';
  value_hash: string;
  expires_at: Date | null;
}

export interface BlockInput {
  scope: 'ip' | 'asn';
  value_hash: string;
  reason: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  expires_at: Date | null;
}

export interface ViewEnrichment {
  country: string | null;
  region: string | null;
  city: string | null;
  asn: string | null;
  isp: string | null;
}

export interface NoteRiskRepository {
  findReputation(ip_hash: string): Promise<IpReputationSnapshot | null>;
  saveReputation(snapshot: IpReputationSnapshot): Promise<void>;

  findView(view_id: string): Promise<NoteRiskViewSnapshot | null>;
  updateRisk(view_id: string, update: RiskUpdate): Promise<void>;

  /** Encola la vista para enriquecimiento; idempotente por `view_id`. */
  enqueue(view_id: string, ip_hash: string, available_at: Date): Promise<void>;

  /** Reclama hasta `limit` jobs y extiende su lease. */
  claimJobs(limit: number): Promise<RiskJob[]>;
  completeJob(id: string): Promise<void>;
  rescheduleJob(id: string, error: string, available_at: Date): Promise<void>;

  createSecurityEvent(input: SecurityEventInput): Promise<void>;

  countRecentViews(ip_hash: string, since: Date): Promise<number>;
  countDistinctNotes(ip_hash: string, since: Date): Promise<number>;

  listActiveBlocks(now: Date): Promise<BlockEntry[]>;
  upsertBlock(input: BlockInput): Promise<void>;

  /** Completa país/región/ciudad/ASN/ISP sin pisar datos de headers. */
  enrichView(view_id: string, data: ViewEnrichment): Promise<void>;

  /** Rellena vistas antiguas usando la reputación ya cacheada. */
  backfillGeoFromReputation(): Promise<number>;
}
