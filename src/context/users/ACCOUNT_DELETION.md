# Eliminación de cuenta y retención de datos

Implementación del borrado in-app exigido por Google Play (`DELETE /users/me`)
y de la base para la página pública de solicitud (`/account-deletion`).

## Flujo

1. El usuario autenticado llama a `DELETE /users/me`.
2. `DeleteUserAccountService` marca la cuenta con `deleted_at` y
   `deletion_requested_at`. La operación es idempotente: si ya estaba borrada
   devuelve `{ success: true, already_deleted: true }`.
3. En la misma transacción:
   - anonimiza el perfil (`email`, `username`, `name`, `password`, `google_id`,
     avatar, banner, verificación);
   - revoca `api_tokens` y borra `email_verification_token`,
     `taskiti_refresh_tokens`;
   - borra contenido personal y operativo;
   - conserva los registros financieros/contables y anonimiza sus descripciones
     y datos de contacto directos.
4. Los guards/repositorios rechazan usuarios con `deleted_at != null`:
   `JwtStrategy`, `TaskitiJwtStrategy`, `ApiTokenService.validate`,
   `UserRepositoryAdapter` (login/búsquedas) y los servicios de login/refresh
   de Taskiti.

`deleted_at` invalida la sesión aunque el JWT siga firmado y vigente. Por eso
una segunda llamada con el mismo token puede responder `401`: el efecto de
negocio sigue siendo idempotente y no se vuelve a borrar nada.

## Qué se elimina

| Dato | Acción |
| --- | --- |
| Perfil y credenciales | Anonimización de PII; contraseña y Google ID a `NULL` |
| `notes`, `note_links`, `note_private_shares` | Hard delete (las vistas/eventos caen por cascada) |
| `gym_sessions`, `gym_routines`, `gym_body_metrics` | Hard delete |
| `gym_exercises` propios | Soft delete + nombre anonimizado (pueden estar referenciados) |
| `taskiti_tasks`, `taskiti_analytics` | Hard delete |
| `shared_accounts` | Hard delete (solo las del usuario) |
| `client_ops`, `user_modules` | Hard delete |
| `store_members` del usuario | Se elimina la membresía, no la tienda |
| `store_invites` creadas por el usuario | Se revocan |
| Avatar/banner del usuario e imágenes de notas | Se borran del storage en modo best-effort tras la transacción |
| Fotos/URLs de tienda | No se borran para no romper tiendas compartidas; revisar limpieza de objetos en S3 aparte |

## Qué se conserva y por qué

Los registros financieros y de ventas se conservan porque pueden estar sujetos
a obligaciones fiscales y contables. **Plazo orientativo: 5 años** desde la
última operación, o el que exija la jurisdicción aplicable. Debe validarse con
asesoría legal antes de fijar el plazo definitivo.

| Dato | Tratamiento |
| --- | --- |
| `accounts`, `transactions` | Se conservan importes/fechas; nombres descriptivos e iconos se anonimizan |
| `credit_entries` | Se conservan importes/fechas/estado; `party` y `notes` a `NULL` |
| `store_sales`, `store_sale_items` | Se conservan (importes, fechas, líneas) |
| `store_receipts`, `store_invoices` | Se conservan; se limpian teléfono/email/dirección del emisor |
| `store_customers`, `customers` | No se borran: son datos de terceros y pueden ser necesarios para la contabilidad de la tienda |
| `store_products`, `store_payment_methods` | Se conservan como catálogo histórico de la tienda |
| Analítica de notas | IP cruda 30 días, vistas agregadas 90 días (configurable) |

Los datos de clientes de una tienda y las notas de otros usuarios **no** se
borran al eliminar una cuenta: solo se elimina la relación del usuario
eliminado con ellos.

## Migración pendiente

Archivo:

`prisma/migrations/20261204130000_user_account_deletion/migration.sql`

No se ha aplicado a ninguna base real. Para aplicarla:

```bash
npx prisma migrate deploy   # producción/CI
# o, en desarrollo:
npx prisma migrate dev
```

El schema Prisma ya está actualizado y el cliente se regeneró con
`npx prisma generate`.
