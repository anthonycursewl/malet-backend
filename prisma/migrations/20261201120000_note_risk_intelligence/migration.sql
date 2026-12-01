-- Fase 1: inteligencia de visitantes, scoring y cola de enriquecimiento.
ALTER TABLE "note_views"
  ADD COLUMN "risk_score" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "risk_action" VARCHAR(16),
  ADD COLUMN "risk_reasons" VARCHAR(48)[] NOT NULL DEFAULT ARRAY[]::VARCHAR(48)[],
  ADD COLUMN "risk_status" VARCHAR(16) NOT NULL DEFAULT 'pending',
  ADD COLUMN "no_js" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX "note_views_risk_score_idx" ON "note_views" ("risk_score");
CREATE INDEX "note_views_is_valid_idx" ON "note_views" ("is_valid");

CREATE TABLE "ip_reputation" (
  "ip_hash" VARCHAR(64) NOT NULL,
  "asn" INTEGER,
  "as_org" VARCHAR(255),
  "country" VARCHAR(2),
  "is_proxy" BOOLEAN NOT NULL DEFAULT false,
  "is_vpn" BOOLEAN NOT NULL DEFAULT false,
  "is_tor" BOOLEAN NOT NULL DEFAULT false,
  "is_relay" BOOLEAN NOT NULL DEFAULT false,
  "is_datacenter" BOOLEAN NOT NULL DEFAULT false,
  "is_crawler" BOOLEAN NOT NULL DEFAULT false,
  "is_residential_proxy" BOOLEAN NOT NULL DEFAULT false,
  "abuse_score" INTEGER,
  "fraud_score" INTEGER,
  "raw" JSONB,
  "sources" VARCHAR(24)[] NOT NULL DEFAULT ARRAY[]::VARCHAR(24)[],
  "status" VARCHAR(16) NOT NULL DEFAULT 'ok',
  "fetched_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  "expires_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "ip_reputation_pkey" PRIMARY KEY ("ip_hash")
);

CREATE INDEX "ip_reputation_expires_at_idx" ON "ip_reputation" ("expires_at");
CREATE INDEX "ip_reputation_is_tor_idx" ON "ip_reputation" ("is_tor");
CREATE INDEX "ip_reputation_is_residential_proxy_idx" ON "ip_reputation" ("is_residential_proxy");

CREATE TABLE "view_risk_outbox" (
  "id" VARCHAR(32) NOT NULL,
  "view_id" VARCHAR(255) NOT NULL,
  "ip_hash" VARCHAR(64) NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "available_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  "processed_at" TIMESTAMPTZ(6),
  "last_error" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "view_risk_outbox_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "view_risk_outbox_view_id_key" ON "view_risk_outbox" ("view_id");
CREATE INDEX "view_risk_outbox_processed_at_available_at_idx"
  ON "view_risk_outbox" ("processed_at", "available_at");

CREATE TABLE "security_events" (
  "id" VARCHAR(32) NOT NULL,
  "type" VARCHAR(32) NOT NULL,
  "severity" VARCHAR(8) NOT NULL,
  "ip_hash" VARCHAR(64),
  "note_id" VARCHAR(255),
  "view_id" VARCHAR(255),
  "payload" JSONB,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "security_events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "security_events_created_at_idx" ON "security_events" ("created_at");
CREATE INDEX "security_events_type_created_at_idx" ON "security_events" ("type", "created_at");
CREATE INDEX "security_events_ip_hash_created_at_idx" ON "security_events" ("ip_hash", "created_at");
