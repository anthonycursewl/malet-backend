-- Optimización estructural de notas:
--  1. Resumen persistido para listados sin leer `content`.
--  2. UUID nativo (16 bytes) en lugar de varchar(255) en PK y FKs.
--  3. UUIDv7 por defecto para inserciones ordenadas por tiempo.
--  4. Índice parcial que coincide con el ORDER BY real del listado.
--  5. Índices GIN (trigram + full-text español) para búsqueda.
--  6. fillfactor/autovacuum para una tabla con muchas ediciones.

-- 1. Resumen persistido -------------------------------------------------------
ALTER TABLE "notes" ADD COLUMN "excerpt" VARCHAR(500) NOT NULL DEFAULT '';
ALTER TABLE "notes" ADD COLUMN "word_count" INTEGER NOT NULL DEFAULT 0;

-- 2. Soltar FKs que referencian notes(id) para poder cambiar el tipo ----------
ALTER TABLE "note_events" DROP CONSTRAINT "note_events_note_id_fkey";
ALTER TABLE "note_links" DROP CONSTRAINT "note_links_source_note_id_fkey";
ALTER TABLE "note_links" DROP CONSTRAINT "note_links_target_note_id_fkey";
ALTER TABLE "note_private_shares" DROP CONSTRAINT "note_private_shares_note_id_fkey";
ALTER TABLE "note_views" DROP CONSTRAINT "note_views_note_id_fkey";

-- 3. varchar(255) -> uuid nativo ---------------------------------------------
ALTER TABLE "notes" ALTER COLUMN "id" TYPE UUID USING "id"::uuid;
ALTER TABLE "notes" ALTER COLUMN "id" SET DEFAULT uuidv7();

ALTER TABLE "note_events" ALTER COLUMN "note_id" TYPE UUID USING "note_id"::uuid;
ALTER TABLE "note_links" ALTER COLUMN "source_note_id" TYPE UUID USING "source_note_id"::uuid;
ALTER TABLE "note_links" ALTER COLUMN "target_note_id" TYPE UUID USING "target_note_id"::uuid;
ALTER TABLE "note_private_shares" ALTER COLUMN "note_id" TYPE UUID USING "note_id"::uuid;
ALTER TABLE "note_views" ALTER COLUMN "note_id" TYPE UUID USING "note_id"::uuid;

-- 4. Recrear FKs --------------------------------------------------------------
ALTER TABLE "note_events"
  ADD CONSTRAINT "note_events_note_id_fkey"
  FOREIGN KEY ("note_id") REFERENCES "notes"("id")
  ON UPDATE CASCADE ON DELETE CASCADE;

ALTER TABLE "note_links"
  ADD CONSTRAINT "note_links_source_note_id_fkey"
  FOREIGN KEY ("source_note_id") REFERENCES "notes"("id")
  ON UPDATE CASCADE ON DELETE CASCADE;

ALTER TABLE "note_links"
  ADD CONSTRAINT "note_links_target_note_id_fkey"
  FOREIGN KEY ("target_note_id") REFERENCES "notes"("id")
  ON UPDATE CASCADE ON DELETE SET NULL;

ALTER TABLE "note_private_shares"
  ADD CONSTRAINT "note_private_shares_note_id_fkey"
  FOREIGN KEY ("note_id") REFERENCES "notes"("id")
  ON UPDATE CASCADE ON DELETE CASCADE;

ALTER TABLE "note_views"
  ADD CONSTRAINT "note_views_note_id_fkey"
  FOREIGN KEY ("note_id") REFERENCES "notes"("id")
  ON UPDATE CASCADE ON DELETE CASCADE;

-- 5. Índices de lectura -------------------------------------------------------
-- Coincide exactamente con: WHERE user_id = ? AND deleted_at IS NULL
-- ORDER BY pinned DESC, updated_at DESC, id DESC.
CREATE INDEX "notes_user_active_list_idx"
  ON "notes" ("user_id", "pinned" DESC, "updated_at" DESC, "id" DESC)
  WHERE "deleted_at" IS NULL;

-- Baja selectividad y solo tenía 2 scans: el índice parcial lo reemplaza.
DROP INDEX IF EXISTS "notes_deleted_at_idx";

-- 6. Búsqueda ----------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Trigram sobre título+contenido: conserva la semántica de ILIKE '%texto%'.
CREATE INDEX "notes_search_trgm_idx"
  ON "notes"
  USING GIN ((coalesce("title", '') || ' ' || coalesce("content", '')) gin_trgm_ops);

-- Full-text en español (stemming y ranking futuro).
CREATE INDEX "notes_search_fts_idx"
  ON "notes"
  USING GIN (to_tsvector('spanish', coalesce("title", '') || ' ' || coalesce("content", '')));

-- 7. Menos bloat y vacuum más agresivo en una tabla muy editada ---------------
ALTER TABLE "notes" SET (
  fillfactor = 85,
  autovacuum_vacuum_scale_factor = 0.05,
  autovacuum_analyze_scale_factor = 0.02
);
