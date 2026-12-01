-- Nuevas notas ocultan el autor por defecto; las existentes conservan su valor.
ALTER TABLE "notes" ALTER COLUMN "show_author" SET DEFAULT false;
