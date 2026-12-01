-- Fase 2: bloqueos activos y retención por capas.
CREATE TABLE "ip_blocks" (
  "id" VARCHAR(32) NOT NULL,
  "scope" VARCHAR(8) NOT NULL,
  "value_hash" VARCHAR(64) NOT NULL,
  "reason" VARCHAR(255) NOT NULL,
  "severity" VARCHAR(8) NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "expires_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "ip_blocks_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ip_blocks_scope_value_hash_key"
  ON "ip_blocks" ("scope", "value_hash");

CREATE INDEX "ip_blocks_active_expires_at_idx"
  ON "ip_blocks" ("active", "expires_at");
