export const NOTE_ANALYTICS_USECASE = Symbol('NOTE_ANALYTICS_USECASE');

/** Datos de red/geo derivados de headers del proxy (nunca de APIs externas). */
export interface VisitorContext {
  ip: string | null;
  user_agent: string | null;
  country: string | null;
  region: string | null;
  city: string | null;
  isp: string | null;
  asn: string | null;
}

export interface StartViewInput {
  visitor_id?: string;
  session_id?: string;
  referrer?: string;
  language?: string;
  screen?: string;
}

export interface UpdateViewInput {
  duration_ms?: number;
  scroll_depth?: number;
}

export interface NoteEventInput {
  type: string;
  target?: string;
  label?: string;
  occurred_at?: Date;
}

export interface NoteAnalyticsBucket {
  key: string;
  count: number;
}

export interface NoteAnalyticsResult {
  totals: {
    views: number;
    uniqueVisitors: number;
    sessions: number;
    avgDurationMs: number;
    medianDurationMs: number;
    events: number;
  };
  byDay: { date: string; views: number; visitors: number }[];
  quality: {
    validViews: number;
    discardedViews: number;
    suspiciousViews: number;
    botViews: number;
    topReasons: NoteAnalyticsBucket[];
  };
  devices: NoteAnalyticsBucket[];
  browsers: NoteAnalyticsBucket[];
  os: NoteAnalyticsBucket[];
  countries: NoteAnalyticsBucket[];
  isps: NoteAnalyticsBucket[];
  asns: NoteAnalyticsBucket[];
  referrers: NoteAnalyticsBucket[];
  topEvents: { type: string; target: string | null; count: number }[];
  recent: {
    viewedAt: Date;
    country: string | null;
    region: string | null;
    city: string | null;
    deviceType: string | null;
    browser: string | null;
    os: string | null;
    isp: string | null;
    asn: string | null;
    ip: string | null;
    durationMs: number;
    scrollDepth: number;
    referrer: string | null;
  }[];
}

export interface NoteAnalyticsUseCase {
  /** Registra una vista de una nota pública; 404 si no es visible. */
  startView(
    note_id: string,
    input: StartViewInput,
    context: VisitorContext,
  ): Promise<{ viewId: string }>;

  /** Actualiza tiempo/scroll; 404 si la vista no pertenece a la nota. */
  updateView(
    note_id: string,
    view_id: string,
    input: UpdateViewInput,
  ): Promise<void>;

  /** Inserta hasta 50 eventos y toca `last_seen_at`. */
  addEvents(
    note_id: string,
    view_id: string,
    events: NoteEventInput[],
  ): Promise<number>;

  /** Solo el dueño: agregados del rango (30 días por defecto, máx. 365). */
  getAnalytics(
    user_id: string,
    note_id: string,
    from?: string,
    to?: string,
  ): Promise<NoteAnalyticsResult>;

  /** Retención: borra vistas (y sus eventos) anteriores a `days` días. */
  cleanupOlderThan(days: number): Promise<number>;

  /** Privacidad: elimina la IP cruda de vistas anteriores a `days` días. */
  anonymizeIpsOlderThan(days: number): Promise<number>;
}
