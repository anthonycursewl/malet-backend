-- Hardening de analítica de notas: deduplicación de vistas y validez.
ALTER TABLE "note_views"
  ADD COLUMN "ip_hash" VARCHAR(64),
  ADD COLUMN "dedup_bucket" TIMESTAMPTZ(6),
  ADD COLUMN "is_valid" BOOLEAN NOT NULL DEFAULT true;

-- Una vista por nota + IP pseudonimizada + ventana de 30 minutos.
-- Las filas antiguas tienen ip_hash/dedup_bucket NULL y no colisionan.
CREATE UNIQUE INDEX "note_views_note_id_ip_hash_dedup_bucket_key"
  ON "note_views" ("note_id", "ip_hash", "dedup_bucket");

CREATE INDEX "note_views_ip_hash_viewed_at_idx"
  ON "note_views" ("ip_hash", "viewed_at");

CREATE INDEX "note_views_viewed_at_idx"
  ON "note_views" ("viewed_at");
