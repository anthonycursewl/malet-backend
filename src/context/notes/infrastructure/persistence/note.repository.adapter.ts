import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'crypto';
import { PrismaService } from 'src/prisma.service';
import {
  ListLinkTargetsOptions,
  ListNotesOptions,
  NoteLinkInput,
  NoteLinkTarget,
  NoteRepository,
  PublicNoteLink,
  PublicNoteResult,
} from '../../domain/ports/out/note.repository';
import {
  Note,
  NoteLinkPrimitives,
  noteExcerpt,
  noteWordCount,
} from '../../domain/entities/note.entity';
import { NoteGraph } from '../../domain/graph';
import { isUuid } from '../../domain/note-slug';

interface NoteSummaryRow {
  id: string;
  user_id: string;
  title: string;
  slug: string;
  excerpt: string;
  word_count: number;
  pinned: boolean;
  is_public: boolean;
  show_author: boolean;
  created_at: Date;
  updated_at: Date;
  deleted_at: Date | null;
}

@Injectable()
export class NoteRepositoryAdapter implements NoteRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Filtro por UUID interno o slug legible (mismo parámetro `:ref`). */
  private referenceWhere(ref: string) {
    const value = (ref ?? '').trim();
    return isUuid(value) ? { id: value } : { slug: value.toLowerCase() };
  }

  private toEntity(row: any): Note {
    return Note.fromPrimitives({
      id: row.id,
      user_id: row.user_id,
      title: row.title,
      content: row.content,
      slug: row.slug,
      pinned: row.pinned === true,
      is_public: row.is_public === true,
      show_author: row.show_author !== false,
      created_at: row.created_at,
      updated_at: row.updated_at,
      deleted_at: row.deleted_at ?? null,
      excerpt: row.excerpt ?? undefined,
      word_count: row.word_count ?? undefined,
    });
  }

  async save(note: Note): Promise<Note> {
    const data = note.toPrimitives();

    const created = await this.prisma.notes.create({
      data: {
        id: data.id,
        user_id: data.user_id,
        title: data.title,
        content: data.content,
        excerpt: noteExcerpt(data.content),
        word_count: noteWordCount(data.content),
        slug: data.slug,
        pinned: data.pinned,
        is_public: data.is_public,
        show_author: data.show_author,
        created_at: data.created_at,
        updated_at: data.updated_at,
        deleted_at: null,
      },
    });

    return this.toEntity(created);
  }

  async findById(
    user_id: string,
    ref: string,
    include_deleted = false,
  ): Promise<Note | null> {
    const result = await this.prisma.notes.findFirst({
      where: { user_id, ...this.referenceWhere(ref) },
    });

    if (!result || (!include_deleted && result.deleted_at !== null)) {
      return null;
    }

    return this.toEntity(result);
  }

  async findPublicById(ref: string): Promise<PublicNoteResult | null> {
    const row = await this.prisma.notes.findFirst({
      where: {
        ...this.referenceWhere(ref),
        is_public: true,
        deleted_at: null,
      },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            username: true,
            avatar_url: true,
            verified: true,
            verification_type: {
              select: { id: true, type: true, icon_url: true },
            },
          },
        },
      },
    });

    if (!row) return null;

    return {
      note: this.toEntity(row),
      // Sin autor visible no se devuelve ni nombre, ni usuario, ni avatar.
      author:
        row.show_author === false
          ? null
          : {
              id: row.user.id,
              name: row.user.name,
              username: row.user.username,
              avatar_url: row.user.avatar_url ?? null,
              verified: row.user.verified === true,
              verification_type: row.user.verification_type
                ? {
                    id: row.user.verification_type.id,
                    type: row.user.verification_type.type,
                    icon_url: row.user.verification_type.icon_url,
                  }
                : null,
            },
    };
  }

  async findPublicLinksBySource(note_id: string): Promise<PublicNoteLink[]> {
    const rows = await this.prisma.note_links.findMany({
      where: {
        source_note_id: note_id,
        // Solo destinos públicos y no borrados: una nota privada nunca se
        // revela (ni su id) desde la página pública.
        target: { is: { is_public: true, deleted_at: null } },
      },
      select: {
        raw_title: true,
        alias: true,
        target_note_id: true,
        target: { select: { slug: true } },
      },
      orderBy: { raw_title: 'asc' },
    });

    const links: PublicNoteLink[] = [];
    for (const row of rows) {
      if (!row.target_note_id) continue;
      links.push({
        raw_title: row.raw_title,
        alias: row.alias ?? null,
        target_note_id: row.target_note_id,
        target_slug: row.target?.slug ?? null,
      });
    }
    return links;
  }

  async findPublicBacklinks(
    target_note_id: string,
    take = 50,
  ): Promise<Note[]> {
    const rows = await this.prisma.notes.findMany({
      where: {
        is_public: true,
        deleted_at: null,
        outgoing_links: { some: { target_note_id } },
      },
      take,
      orderBy: [{ updated_at: 'desc' }, { id: 'desc' }],
    });

    return rows.map((row) => this.toEntity(row));
  }

  async findMany(options: ListNotesOptions): Promise<Note[]> {
    const { user_id, take = 20, cursor, search, only_deleted } = options;
    const onlyDeleted = only_deleted === true;

    // El cursor es el UUID del último elemento de la página anterior. Se
    // resuelve a su tupla (pinned, updated_at, id) para hacer keyset real.
    const cursorRow =
      cursor && isUuid(cursor)
        ? await this.prisma.notes.findFirst({
            where: {
              id: cursor,
              user_id,
              deleted_at: onlyDeleted ? { not: null } : null,
            },
            select: { pinned: true, updated_at: true, id: true },
          })
        : null;

    // Trigram sobre título+contenido + full-text en español. Los índices GIN
    // se crean en la migración; así se conserva la semántica de "contiene".
    const searchClause = search
      ? Prisma.sql`AND (
          (coalesce(title, '') || ' ' || coalesce(content, '')) ILIKE ${`%${search}%`}
          OR to_tsvector('spanish', coalesce(title, '') || ' ' || coalesce(content, ''))
             @@ websearch_to_tsquery('spanish', ${search})
        )`
      : Prisma.empty;

    const keysetClause = cursorRow
      ? Prisma.sql`AND (pinned, updated_at, id) < (${cursorRow.pinned}, ${cursorRow.updated_at}, ${cursorRow.id}::uuid)`
      : Prisma.empty;

    // Proyección de resumen: nunca se lee `content` para listar.
    const deletedFilter = onlyDeleted
      ? Prisma.sql`deleted_at IS NOT NULL`
      : Prisma.sql`deleted_at IS NULL`;

    const rows = await this.prisma.$queryRaw<NoteSummaryRow[]>(Prisma.sql`
      SELECT id, user_id, title, slug, excerpt, word_count, pinned, is_public,
             show_author, created_at, updated_at, deleted_at
      FROM notes
      WHERE user_id = ${user_id} AND ${deletedFilter}
      ${searchClause}
      ${keysetClause}
      ORDER BY pinned DESC, updated_at DESC, id DESC
      LIMIT ${take}
    `);

    return rows.map((row) => this.toEntity({ ...row, content: '' }));
  }

  async update(note: Note): Promise<Note> {
    const data = note.toPrimitives();

    const updated = await this.prisma.notes.update({
      where: { id: data.id },
      data: {
        title: data.title,
        content: data.content,
        excerpt: noteExcerpt(data.content),
        word_count: noteWordCount(data.content),
        slug: data.slug,
        pinned: data.pinned,
        is_public: data.is_public,
        show_author: data.show_author,
        updated_at: data.updated_at,
        deleted_at: data.deleted_at ?? null,
      },
    });

    return this.toEntity(updated);
  }

  async delete(id: string): Promise<Note> {
    const deleted = await this.prisma.notes.update({
      where: { id },
      data: { deleted_at: new Date() },
    });

    return this.toEntity(deleted);
  }

  async restore(id: string): Promise<Note> {
    const restored = await this.prisma.notes.update({
      where: { id },
      data: { deleted_at: null, updated_at: new Date() },
    });

    return this.toEntity(restored);
  }

  async hardDelete(id: string): Promise<void> {
    await this.prisma.notes.delete({ where: { id } });
  }

  async softDeleteMany(user_id: string, ids: string[]): Promise<number> {
    if (ids.length === 0) return 0;

    // Un único `updateMany` es atómico: o se marcan todas las notas activas
    // del usuario o ninguna. Los ids ajenos/inexistentes no coinciden.
    const now = new Date();
    const result = await this.prisma.notes.updateMany({
      where: { id: { in: ids }, user_id, deleted_at: null },
      data: { deleted_at: now, updated_at: now },
    });

    return result.count;
  }

  async restoreMany(user_id: string, ids: string[]): Promise<number> {
    if (ids.length === 0) return 0;

    // Solo las que están en la papelera del usuario: restaurar una activa no
    // cuenta y no altera `updated_at`.
    const result = await this.prisma.notes.updateMany({
      where: { id: { in: ids }, user_id, deleted_at: { not: null } },
      data: { deleted_at: null, updated_at: new Date() },
    });

    return result.count;
  }

  async purgeDeletedBefore(cutoff: Date, batchSize: number): Promise<number> {
    // Lote acotado en una sola sentencia: el DELETE y la selección ven el mismo
    // snapshot. `ORDER BY deleted_at` libera primero lo más antiguo.
    return this.prisma.$executeRaw(Prisma.sql`
      WITH batch AS (
        SELECT id
        FROM notes
        WHERE deleted_at IS NOT NULL AND deleted_at < ${cutoff}
        ORDER BY deleted_at ASC, id ASC
        LIMIT ${batchSize}
      )
      DELETE FROM notes AS n
      USING batch AS b
      WHERE n.id = b.id
    `);
  }

  async slugExists(slug: string, exclude_id?: string): Promise<boolean> {
    const row = await this.prisma.notes.findFirst({
      where: {
        slug,
        ...(exclude_id && { id: { not: exclude_id } }),
      },
      select: { id: true },
    });

    return row !== null;
  }

  async findByTitle(
    user_id: string,
    title: string,
    exclude_id?: string,
  ): Promise<Note | null> {
    const result = await this.prisma.notes.findFirst({
      where: {
        user_id,
        deleted_at: null,
        title: { equals: title.trim(), mode: 'insensitive' as const },
        ...(exclude_id && { id: { not: exclude_id } }),
      },
    });

    return result ? this.toEntity(result) : null;
  }

  async findTitles(user_id: string): Promise<NoteLinkTarget[]> {
    return this.prisma.notes.findMany({
      where: { user_id, deleted_at: null },
      select: { id: true, title: true },
    });
  }

  async findLinkTargets(
    options: ListLinkTargetsOptions,
  ): Promise<NoteLinkTarget[]> {
    const { user_id, search, take, exclude_id } = options;
    return this.prisma.notes.findMany({
      where: {
        user_id,
        deleted_at: null,
        ...(search && {
          title: { contains: search, mode: 'insensitive' as const },
        }),
        ...(exclude_id && { id: { not: exclude_id } }),
      },
      select: { id: true, title: true },
      take: take ?? 20,
      orderBy: [{ pinned: 'desc' }, { updated_at: 'desc' }, { id: 'desc' }],
    });
  }

  async replaceLinks(
    user_id: string,
    source_note_id: string,
    links: NoteLinkInput[],
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.note_links.deleteMany({ where: { source_note_id } });
      if (links.length === 0) return;

      await tx.note_links.createMany({
        data: links.map((link) => ({
          id: randomUUID(),
          user_id,
          source_note_id,
          target_note_id: link.target_note_id,
          raw_title: link.raw_title,
          alias: link.alias,
        })),
      });
    });
  }

  async findLinksBySource(
    user_id: string,
    source_note_id: string,
  ): Promise<NoteLinkPrimitives[]> {
    const rows = await this.prisma.note_links.findMany({
      where: { user_id, source_note_id },
      select: {
        source_note_id: true,
        target_note_id: true,
        raw_title: true,
        alias: true,
      },
    });

    return rows.map((row) => ({
      source_note_id: row.source_note_id,
      target_note_id: row.target_note_id ?? null,
      raw_title: row.raw_title,
      alias: row.alias ?? null,
    }));
  }

  async findBacklinks(
    user_id: string,
    target_note_id: string,
    take = 50,
  ): Promise<Note[]> {
    const rows = await this.prisma.notes.findMany({
      where: {
        user_id,
        deleted_at: null,
        outgoing_links: { some: { target_note_id } },
      },
      take,
      orderBy: [{ pinned: 'desc' }, { updated_at: 'desc' }, { id: 'desc' }],
    });

    return rows.map((row) => this.toEntity(row));
  }

  async resolvePendingLinks(
    user_id: string,
    title: string,
    target_note_id: string,
  ): Promise<number> {
    const result = await this.prisma.note_links.updateMany({
      where: {
        user_id,
        target_note_id: null,
        raw_title: { equals: title.trim(), mode: 'insensitive' as const },
      },
      data: { target_note_id },
    });

    return result.count;
  }

  async findSourceNotesByTarget(
    user_id: string,
    target_note_id: string,
    raw_title?: string,
  ): Promise<Note[]> {
    const rows = await this.prisma.notes.findMany({
      where: {
        user_id,
        deleted_at: null,
        outgoing_links: {
          some: {
            OR: [
              { target_note_id },
              ...(raw_title
                ? [
                    {
                      raw_title: {
                        equals: raw_title,
                        mode: 'insensitive' as const,
                      },
                    },
                  ]
                : []),
            ],
          },
        },
      },
      take: 500,
      orderBy: [{ updated_at: 'desc' }],
    });

    return rows.map((row) => this.toEntity(row));
  }

  async getGraph(user_id: string, limit = 500): Promise<NoteGraph> {
    const notes = await this.prisma.notes.findMany({
      where: { user_id, deleted_at: null },
      select: { id: true, title: true, pinned: true, is_public: true },
      take: limit,
      orderBy: [{ pinned: 'desc' }, { updated_at: 'desc' }, { id: 'desc' }],
    });

    const ids = notes.map((note) => note.id);
    if (ids.length === 0) {
      return { nodes: [], edges: [], truncated: false };
    }

    const rows = await this.prisma.note_links.findMany({
      where: {
        user_id,
        source_note_id: { in: ids },
        target_note_id: { in: ids },
      },
      select: { source_note_id: true, target_note_id: true },
    });

    const edges = new Map<string, { source: string; target: string }>();
    for (const row of rows) {
      if (!row.target_note_id) continue;
      const key = `${row.source_note_id}:${row.target_note_id}`;
      if (!edges.has(key)) {
        edges.set(key, {
          source: row.source_note_id,
          target: row.target_note_id,
        });
      }
    }

    return {
      nodes: notes.map((note) => ({
        id: note.id,
        title: note.title,
        pinned: note.pinned,
        is_public: note.is_public,
      })),
      edges: [...edges.values()],
      truncated: notes.length === limit,
    };
  }
}
