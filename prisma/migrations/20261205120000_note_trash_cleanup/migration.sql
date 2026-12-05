-- Índices parciales para la papelera de notas.
--  1. Purga física: localizar las notas con `deleted_at` más antiguo sin
--     recorrer la tabla completa.
--  2. Listado de la papelera: keyset por usuario ordenado por `updated_at`
--     (que el borrado lógico sella junto con `deleted_at`), desempatando por id.
-- No modifica datos ni columnas: solo añade índices.

CREATE INDEX "notes_trash_cleanup_idx"
  ON "notes" ("deleted_at")
  WHERE "deleted_at" IS NOT NULL;

CREATE INDEX "notes_user_trash_idx"
  ON "notes" ("user_id", "updated_at" DESC, "id" DESC)
  WHERE "deleted_at" IS NOT NULL;
