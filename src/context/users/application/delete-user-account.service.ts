import { Inject, Injectable, Logger } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { PrismaService } from 'src/prisma.service';
import {
  FILE_STORAGE_PORT,
  FileStoragePort,
} from 'src/shared/infrastructure/file-storage/file-storage.port';
import {
  DeleteUserAccountResult,
  DeleteUserAccountUseCase,
} from '../domain/ports/in/delete-user-account.usecase';

/** URLs de imagen dentro del Markdown de una nota (mismo criterio que NotesService). */
function extractImageUrls(content: string): string[] {
  const urls = new Set<string>();
  const markdown =
    /!\[[^\]]*\]\(\s*<?(https?:\/\/[^\s)>]+)>?\s*(?:"[^"]*")?\s*\)/g;
  const html = /<img[^>]+src=["'](https?:\/\/[^"']+)["']/gi;

  for (const match of content.matchAll(markdown)) {
    if (match[1]) urls.add(match[1]);
  }
  for (const match of content.matchAll(html)) {
    if (match[1]) urls.add(match[1]);
  }

  return [...urls];
}

/**
 * Borrado de cuenta con anonimización.
 *
 * Decisión de retención (documentada también en la Política de Privacidad):
 * - Se eliminan de forma definitiva los datos personales/de contenido:
 *   notas, gimnasio, tareas Taskiti, cuentas compartidas, membresías de tienda,
 *   tokens de verificación/refresh, operaciones de sincronización y módulos.
 * - Se conservan los registros financieros/contables (wallet, créditos, ventas,
 *   facturas y recibos) porque pueden estar sujetos a obligaciones fiscales y
 *   contables. Se conserva solo el importe, las fechas y las líneas necesarias;
 *   se anonimizan los nombres descriptivos y los datos de contacto directos.
 * - Los datos de terceros (clientes de una tienda, notas de otros usuarios)
 *   no se borran: solo se elimina la relación del usuario eliminado con ellos.
 *
 * La operación es idempotente: si la cuenta ya está borrada devuelve
 * `already_deleted: true` sin volver a tocar nada.
 */
@Injectable()
export class DeleteUserAccountService implements DeleteUserAccountUseCase {
  private readonly logger = new Logger(DeleteUserAccountService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(FILE_STORAGE_PORT)
    private readonly fileStorage: FileStoragePort,
  ) {}

  async execute(userId: string): Promise<DeleteUserAccountResult> {
    const existing = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        deleted_at: true,
        avatar_url: true,
        banner_url: true,
        notes: { select: { content: true } },
      },
    });

    if (!existing?.id) {
      return { success: true, already_deleted: true };
    }

    if (existing.deleted_at) {
      return { success: true, already_deleted: true };
    }

    const now = new Date();
    // Sufijo determinista y no reversible: no permite recuperar el email
    // original, pero mantiene la idempotencia si se reintenta la operación.
    const suffix = createHash('sha256')
      .update(userId)
      .digest('hex')
      .slice(0, 32);

    const applied = await this.prisma.$transaction(async (tx) => {
      // Marcar primero (con `deleted_at: null`) resuelve carreras entre dos
      // peticiones simultáneas: solo una transacción aplica la limpieza.
      const marked = await tx.user.updateMany({
        where: { id: userId, deleted_at: null },
        data: {
          deleted_at: now,
          deletion_requested_at: now,
          email: `deleted+${suffix}@malet.invalid`,
          username: `deleted_${suffix}`,
          name: 'Cuenta eliminada',
          password: null,
          google_id: null,
          avatar_url: null,
          banner_url: null,
          verified: false,
          verification_type_id: null,
          email_verified: false,
          email_verified_at: null,
        },
      });

      if (marked.count === 0) return false;

      // Sesiones y tokens: revocar API tokens y borrar tokens temporales.
      await tx.api_tokens.updateMany({
        where: { user_id: userId, revoked_at: null },
        data: { revoked_at: now },
      });
      await tx.email_verification_token.deleteMany({
        where: { user_id: userId },
      });
      await tx.taskiti_refresh_tokens.deleteMany({
        where: { user_id: userId },
      });

      // Contenido personal: se elimina (hard delete) o se anonimiza.
      await tx.note_private_shares.deleteMany({
        where: {
          OR: [{ created_by: userId }, { shared_with_user_id: userId }],
        },
      });
      await tx.note_links.deleteMany({ where: { user_id: userId } });
      await tx.notes.deleteMany({ where: { user_id: userId } });

      await tx.gym_sessions.deleteMany({ where: { user_id: userId } });
      await tx.gym_routines.deleteMany({ where: { user_id: userId } });
      await tx.gym_body_metrics.deleteMany({ where: { user_id: userId } });
      // Los ejercicios propios pueden estar referenciados por rutinas de
      // otros usuarios: se conserva la fila sin contenido identificable.
      await tx.gym_exercises.updateMany({
        where: { user_id: userId },
        data: {
          name: 'Ejercicio eliminado',
          equipment: null,
          deleted_at: now,
        },
      });

      await tx.taskiti_tasks.deleteMany({ where: { user_id: userId } });
      await tx.taskiti_analytics.deleteMany({ where: { user_id: userId } });
      await tx.client_ops.deleteMany({ where: { user_id: userId } });
      await tx.user_modules.deleteMany({ where: { user_id: userId } });
      await tx.shared_accounts.deleteMany({ where: { user_id: userId } });

      // Membresías: se revoca el acceso, pero no se borran tiendas de otros
      // usuarios ni los registros de ventas asociados.
      await tx.store_members.deleteMany({ where: { user_id: userId } });
      await tx.store_invites.updateMany({
        where: { created_by: userId, revoked_at: null },
        data: { revoked_at: now },
      });

      // Datos de contacto del negocio y del emisor de recibos (PII directa).
      // Solo se tocan las tiendas del usuario: los recibos de tiendas de
      // terceros se conservan intactos.
      const ownStores = await tx.stores.findMany({
        where: { user_id: userId },
        select: { id: true },
      });
      const ownStoreIds = ownStores.map((store) => store.id);

      await tx.stores.updateMany({
        where: { user_id: userId },
        data: { phone: null, email: null, address: null },
      });
      await tx.store_receipts.updateMany({
        where: { store_id: { in: ownStoreIds } },
        data: {
          store_phone: null,
          store_email: null,
          store_address: null,
        },
      });

      // Registros financieros retenidos: se conservan importes/fechas, pero se
      // eliminan descripciones y partes que puedan contener PII.
      await tx.credit_entries.updateMany({
        where: { user_id: userId },
        data: { party: null, notes: null },
      });

      const accounts = await tx.accounts.findMany({
        where: { user_id: userId },
        select: { id: true },
      });
      const accountIds = accounts.map((account) => account.id);

      await tx.transactions.updateMany({
        where: { account_id: { in: accountIds } },
        data: { name: 'Movimiento anonimizado' },
      });
      await tx.accounts.updateMany({
        where: { user_id: userId },
        data: { name: 'Cuenta anonimizada', icon: null },
      });

      const tags = await tx.transaction_tag.findMany({
        where: { user_id: userId },
        select: { id: true },
      });
      const tagIds = tags.map((tag) => tag.id);
      await tx.transaction_tag_assignment.deleteMany({
        where: { tag_id: { in: tagIds } },
      });
      await tx.transaction_tag.deleteMany({ where: { user_id: userId } });

      return true;
    });

    if (applied) {
      // Los objetos del storage no participan en la transacción: se borran
      // después y en modo best-effort para no dejar imágenes públicas.
      const imageUrls = existing.notes.flatMap((note) =>
        extractImageUrls(note.content),
      );
      const files = [
        existing.avatar_url,
        existing.banner_url,
        ...imageUrls,
      ].filter((url): url is string => !!url);

      await Promise.allSettled(
        files.map((url) => this.fileStorage.deleteFile(url)),
      );

      this.logger.log(`Cuenta eliminada y anonimizada: ${userId}`);
    }

    return { success: true, already_deleted: !applied };
  }
}
