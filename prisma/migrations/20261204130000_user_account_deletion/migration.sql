-- Borrado lógico de cuenta (requisito Google Play).
--
-- `deleted_at` invalida la sesión y oculta al usuario de login/búsquedas.
-- `deletion_requested_at` deja traza de cuándo se pidió el borrado.
-- La anonimización de PII y la limpieza de contenido personal la ejecuta
-- `DeleteUserAccountService` en la misma transacción que marca estas columnas.
--
-- No se aplica automáticamente: ejecutar con `npx prisma migrate deploy`
-- (producción/CI) o `npx prisma migrate dev` (desarrollo).

ALTER TABLE "user"
ADD COLUMN "deletion_requested_at" TIMESTAMPTZ(6),
ADD COLUMN "deleted_at" TIMESTAMPTZ(6);

CREATE INDEX "user_deleted_at_idx" ON "user"("deleted_at");
