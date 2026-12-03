-- Slugs human-readable y estables para notas.
--
-- Paso seguro sobre una base con datos: se añade la columna nullable, se
-- rellenan todas las filas existentes (incluidas las borradas, porque el slug
-- es único global) y solo entonces se aplica NOT NULL + índice único.
-- Ni se reinicia la base ni se tocan otras tablas.

ALTER TABLE "notes" ADD COLUMN "slug" VARCHAR(80);

DO $migration$
DECLARE
  note_row RECORD;
  base TEXT;
  candidate TEXT;
  suffix INTEGER;
  suffix_text TEXT;
BEGIN
  FOR note_row IN
    SELECT "id", "title"
    FROM "notes"
    ORDER BY "created_at" ASC, "id" ASC
  LOOP
    -- Misma normalización que `src/context/notes/domain/note-slug.ts`:
    -- minúsculas, sin acentos/ñ, todo lo no alfanumérico a guiones.
    base := lower(coalesce(note_row."title", ''));
    base := translate(
      base,
      'áàäâãéèëêíìïîóòöôõúùüûñç',
      'aaaaaeeeeiiiiooooouuuunc'
    );
    base := regexp_replace(base, '[^a-z0-9]+', '-', 'g');
    base := regexp_replace(base, '^-+|-+$', '', 'g');

    IF base = '' THEN
      base := 'nota';
    END IF;

    base := left(base, 80);
    base := regexp_replace(base, '-+$', '', 'g');

    candidate := base;
    suffix := 2;

    -- Colisión global: `nota`, `nota-2`, `nota-3`…
    WHILE EXISTS (SELECT 1 FROM "notes" WHERE "slug" = candidate) LOOP
      suffix_text := '-' || suffix::text;
      candidate := rtrim(left(base, 80 - length(suffix_text)), '-') || suffix_text;
      suffix := suffix + 1;
    END LOOP;

    UPDATE "notes" SET "slug" = candidate WHERE "id" = note_row."id";
  END LOOP;
END
$migration$;

ALTER TABLE "notes" ALTER COLUMN "slug" SET NOT NULL;

CREATE UNIQUE INDEX "notes_slug_key" ON "notes"("slug");
