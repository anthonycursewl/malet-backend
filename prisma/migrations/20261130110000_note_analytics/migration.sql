-- Analítica de notas públicas: vistas y eventos de interacción.
-- Se guarda IP/User-Agent y datos derivados (dispositivo, geo por headers).
-- Retención recomendada: NOTE_ANALYTICS_RETENTION_DAYS (por defecto 365 días).
CREATE TABLE "note_views" (
    "id" VARCHAR(255) NOT NULL,
    "note_id" VARCHAR(255) NOT NULL,
    "visitor_id" VARCHAR(128),
    "session_id" VARCHAR(128),
    "viewed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "duration_ms" INTEGER NOT NULL DEFAULT 0,
    "scroll_depth" INTEGER NOT NULL DEFAULT 0,
    "country" VARCHAR(2),
    "region" VARCHAR(255),
    "city" VARCHAR(255),
    "isp" VARCHAR(255),
    "asn" VARCHAR(64),
    "ip" VARCHAR(64),
    "user_agent" TEXT,
    "device_type" VARCHAR(16),
    "browser" VARCHAR(64),
    "browser_version" VARCHAR(32),
    "os" VARCHAR(64),
    "referrer" TEXT,
    "language" VARCHAR(32),
    "screen" VARCHAR(32),
    "metadata" JSONB,

    CONSTRAINT "note_views_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "note_events" (
    "id" VARCHAR(255) NOT NULL,
    "view_id" VARCHAR(255) NOT NULL,
    "note_id" VARCHAR(255) NOT NULL,
    "type" VARCHAR(16) NOT NULL,
    "target" VARCHAR(512),
    "label" VARCHAR(255),
    "occurred_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "metadata" JSONB,

    CONSTRAINT "note_events_pkey" PRIMARY KEY ("id")
);

-- Consultas de la analítica por rango de fechas y por vista.
CREATE INDEX "note_views_note_id_viewed_at_idx" ON "note_views"("note_id", "viewed_at");
CREATE INDEX "note_views_visitor_id_idx" ON "note_views"("visitor_id");
CREATE INDEX "note_events_note_id_occurred_at_idx" ON "note_events"("note_id", "occurred_at");
CREATE INDEX "note_events_view_id_idx" ON "note_events"("view_id");

ALTER TABLE "note_views" ADD CONSTRAINT "note_views_note_id_fkey" FOREIGN KEY ("note_id") REFERENCES "notes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "note_events" ADD CONSTRAINT "note_events_view_id_fkey" FOREIGN KEY ("view_id") REFERENCES "note_views"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "note_events" ADD CONSTRAINT "note_events_note_id_fkey" FOREIGN KEY ("note_id") REFERENCES "notes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
