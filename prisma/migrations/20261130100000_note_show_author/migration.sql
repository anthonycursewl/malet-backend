-- Visibilidad del autor en la página pública: por defecto se muestra.
ALTER TABLE "notes" ADD COLUMN "show_author" BOOLEAN NOT NULL DEFAULT true;
