export const NOTE_ANALYTICS_REPOSITORY_PORT = Symbol(
  'NOTE_ANALYTICS_REPOSITORY_PORT',
);

/** Vista anónima de una nota pública. */
export interface NoteViewCreateInput {
  note_id: string;
  visitor_id: string | null;
  session_id: string | null;
  ip: string | null;
  user_agent: string | null;
  country: string | null;
  region: string | null;
  city: string | null;
  isp: string | null;
  asn: string | null;
  referrer: string | null;
  language: string | null;
  screen: string | null;
  device_type: string | null;
  browser: string | null;
  browser_version: string | null;
  os: string | null;
  viewed_at: Date;
  last_seen_at: Date;
  ip_hash: string | null;
  dedup_bucket: Date | null;
}

/** Vista ya guardada, para validar que pertenece a la nota. */
export interface NoteViewSnapshot {
  id: string;
  duration_ms: number;
  scroll_depth: number;
  viewed_at: Date;
}

export interface NoteViewUpdatePatch {
  last_seen_at: Date;
  duration_ms: number;
  scroll_depth: number;
}

export interface NoteEventCreateInput {
  view_id: string;
  note_id: string;
  type: string;
  target: string | null;
  label: string | null;
  occurred_at: Date;
}

export interface NoteAnalyticsTotals {
  views: number;
  unique_visitors: number;
  sessions: number;
  avg_duration_ms: number;
  median_duration_ms: number;
}

export interface NoteAnalyticsDay {
  date: string;
  views: number;
  visitors: number;
}

export interface NoteAnalyticsBucket {
  key: string;
  count: number;
}

export interface NoteAnalyticsTopEvent {
  type: string;
  target: string | null;
  count: number;
}

export interface NoteAnalyticsRecent {
  viewed_at: Date;
  country: string | null;
  region: string | null;
  city: string | null;
  device_type: string | null;
  browser: string | null;
  os: string | null;
  isp: string | null;
  asn: string | null;
  ip: string | null;
  duration_ms: number;
  scroll_depth: number;
  referrer: string | null;
}

export interface NoteAnalyticsQuality {
  valid_views: number;
  discarded_views: number;
  suspicious_views: number;
  bot_views: number;
  top_reasons: NoteAnalyticsBucket[];
}

/** Agregados de un rango; el servicio los mapea al contrato camelCase. */
export interface NoteAnalyticsData {
  totals: NoteAnalyticsTotals;
  events: number;
  quality: NoteAnalyticsQuality;
  by_day: NoteAnalyticsDay[];
  devices: NoteAnalyticsBucket[];
  browsers: NoteAnalyticsBucket[];
  os: NoteAnalyticsBucket[];
  countries: NoteAnalyticsBucket[];
  isps: NoteAnalyticsBucket[];
  asns: NoteAnalyticsBucket[];
  referrers: NoteAnalyticsBucket[];
  top_events: NoteAnalyticsTopEvent[];
  recent: NoteAnalyticsRecent[];
}

export interface NoteAnalyticsRepository {
  /** Solo notas públicas y no borradas (404 en el resto). */
  isPublicNote(note_id: string): Promise<boolean>;

  /** Solo notas del dueño y no borradas (404 en el resto). */
  isOwnedNote(user_id: string, note_id: string): Promise<boolean>;

  createView(input: NoteViewCreateInput): Promise<{ id: string }>;

  /** `null` si la vista no existe o no pertenece a la nota. */
  findView(note_id: string, view_id: string): Promise<NoteViewSnapshot | null>;

  updateView(view_id: string, patch: NoteViewUpdatePatch): Promise<void>;

  /** Total de eventos guardados para una vista (cuota anti-abuso). */
  countEvents(view_id: string): Promise<number>;

  /** Inserta los eventos y actualiza `last_seen_at` en una transacción. */
  createEvents(
    events: NoteEventCreateInput[],
    view_id: string,
    last_seen_at: Date,
  ): Promise<number>;

  getAnalytics(
    note_id: string,
    from: Date,
    to: Date,
  ): Promise<NoteAnalyticsData>;

  /** Borra vistas anteriores a `cutoff` (los eventos caen por cascade). */
  deleteViewsOlderThan(cutoff: Date): Promise<number>;

  /** Anonimiza la IP de vistas anteriores a `cutoff`. */
  anonymizeIpsOlderThan(cutoff: Date): Promise<number>;
}
