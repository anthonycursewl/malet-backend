import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma.service';
import { Note } from '../../domain/entities/note.entity';
import { isUuid } from '../../domain/note-slug';
import {
  ActiveLinkShareResult,
  CreateNoteShareData,
  NoteShareAuthor,
  NoteShareKind,
  NoteShareRecord,
  NoteShareRepository,
  NoteShareUser,
  NoteShareWithRecipient,
  NoteWithOwner,
  SharedWithMeRecord,
  UpdateNoteShareData,
} from '../../domain/ports/out/note-share.repository';

const SHARE_USER_SELECT = {
  id: true,
  name: true,
  username: true,
  avatar_url: true,
  verified: true,
} as const;

const SHARE_AUTHOR_SELECT = {
  ...SHARE_USER_SELECT,
  verification_type: {
    select: { id: true, type: true, icon_url: true },
  },
} as const;

/**
 * Persistencia de comparticiones privadas. Todo acceso a `note_private_shares`
 * pasa por aquí; el token en claro nunca se guarda ni se expone.
 */
@Injectable()
export class NoteShareRepositoryAdapter implements NoteShareRepository {
  constructor(private readonly prisma: PrismaService) {}

  private toNote(row: any): Note {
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
    });
  }

  private toRecord(row: any): NoteShareRecord {
    return {
      id: row.id,
      note_id: row.note_id,
      created_by: row.created_by,
      kind: row.kind as NoteShareKind,
      label: row.label ?? null,
      expires_at: row.expires_at ?? null,
      revoked_at: row.revoked_at ?? null,
      created_at: row.created_at,
      last_viewed_at: row.last_viewed_at ?? null,
      view_count: row.view_count ?? 0,
      shared_with_user_id: row.shared_with_user_id ?? null,
    };
  }

  private toUser(row: any): NoteShareUser {
    return {
      id: row.id,
      name: row.name,
      username: row.username,
      avatar_url: row.avatar_url ?? null,
      verified: row.verified === true,
    };
  }

  private toAuthor(row: any): NoteShareAuthor {
    return {
      ...this.toUser(row),
      verification_type: row.verification_type
        ? {
            id: row.verification_type.id,
            type: row.verification_type.type,
            icon_url: row.verification_type.icon_url,
          }
        : null,
    };
  }

  /** Filtro de vigencia: sin caducidad o caducidad futura. */
  private activeWindow(now: Date) {
    return {
      revoked_at: null,
      OR: [{ expires_at: null }, { expires_at: { gt: now } }],
    };
  }

  async create(data: CreateNoteShareData): Promise<NoteShareRecord> {
    const row = await this.prisma.note_private_shares.create({
      data: {
        id: data.id,
        note_id: data.note_id,
        created_by: data.created_by,
        kind: data.kind,
        token_hash: data.token_hash ?? null,
        shared_with_user_id: data.shared_with_user_id ?? null,
        label: data.label ?? null,
        expires_at: data.expires_at ?? null,
      },
    });

    return this.toRecord(row);
  }

  async listByNote(note_id: string): Promise<NoteShareWithRecipient[]> {
    const rows = await this.prisma.note_private_shares.findMany({
      where: { note_id },
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      include: {
        shared_with: { select: SHARE_USER_SELECT },
      },
    });

    return rows.map((row) => ({
      ...this.toRecord(row),
      shared_with: row.shared_with ? this.toUser(row.shared_with) : null,
    }));
  }

  async countActiveLinkShares(note_id: string): Promise<number> {
    return this.prisma.note_private_shares.count({
      where: {
        note_id,
        kind: 'link',
        ...this.activeWindow(new Date()),
      },
    });
  }

  async findActiveUserShare(
    note_id: string,
    shared_with_user_id: string,
  ): Promise<NoteShareRecord | null> {
    const row = await this.prisma.note_private_shares.findFirst({
      where: {
        note_id,
        kind: 'user',
        shared_with_user_id,
        ...this.activeWindow(new Date()),
      },
    });

    return row ? this.toRecord(row) : null;
  }

  async findUserShare(
    note_id: string,
    shared_with_user_id: string,
  ): Promise<NoteShareRecord | null> {
    const row = await this.prisma.note_private_shares.findFirst({
      where: {
        note_id,
        kind: 'user',
        shared_with_user_id,
        revoked_at: null,
      },
      orderBy: [{ created_at: 'desc' }],
    });

    return row ? this.toRecord(row) : null;
  }

  async update(
    id: string,
    data: UpdateNoteShareData,
  ): Promise<NoteShareRecord | null> {
    try {
      const row = await this.prisma.note_private_shares.update({
        where: { id },
        data: {
          ...(data.label !== undefined && { label: data.label }),
          ...(data.expires_at !== undefined && {
            expires_at: data.expires_at,
          }),
        },
      });
      return this.toRecord(row);
    } catch {
      return null;
    }
  }

  async revoke(
    note_id: string,
    id: string,
    revoked_at: Date,
  ): Promise<boolean> {
    const result = await this.prisma.note_private_shares.updateMany({
      where: { id, note_id, revoked_at: null },
      data: { revoked_at },
    });

    return result.count > 0;
  }

  async findActiveLinkByTokenHash(
    token_hash: string,
  ): Promise<ActiveLinkShareResult | null> {
    const row = await this.prisma.note_private_shares.findFirst({
      where: {
        token_hash,
        kind: 'link',
        ...this.activeWindow(new Date()),
        note: { is: { deleted_at: null } },
      },
      include: {
        note: {
          include: {
            user: { select: SHARE_AUTHOR_SELECT },
          },
        },
      },
    });

    if (!row) return null;

    return {
      share: this.toRecord(row),
      note: this.toNote(row.note),
      author: this.toAuthor(row.note.user),
    };
  }

  async findNoteWithOwner(note_ref: string): Promise<NoteWithOwner | null> {
    const ref = (note_ref ?? '').trim();
    const row = await this.prisma.notes.findFirst({
      where: {
        ...(isUuid(ref) ? { id: ref } : { slug: ref.toLowerCase() }),
        deleted_at: null,
      },
      include: {
        user: { select: SHARE_AUTHOR_SELECT },
      },
    });

    if (!row) return null;

    return {
      note: this.toNote(row),
      author: this.toAuthor(row.user),
    };
  }

  async listSharedWithMe(user_id: string): Promise<SharedWithMeRecord[]> {
    const rows = await this.prisma.note_private_shares.findMany({
      where: {
        kind: 'user',
        shared_with_user_id: user_id,
        ...this.activeWindow(new Date()),
        note: { is: { deleted_at: null } },
      },
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      include: {
        note: {
          include: {
            user: { select: SHARE_USER_SELECT },
          },
        },
      },
    });

    return rows.map((row) => ({
      share: this.toRecord(row),
      note: this.toNote(row.note),
      owner: this.toUser(row.note.user),
    }));
  }

  async searchUsers(
    exclude_user_id: string,
    query: string,
    take = 10,
  ): Promise<NoteShareUser[]> {
    const rows = await this.prisma.user.findMany({
      where: {
        id: { not: exclude_user_id },
        OR: [
          { username: { contains: query, mode: 'insensitive' as const } },
          { name: { contains: query, mode: 'insensitive' as const } },
        ],
      },
      select: SHARE_USER_SELECT,
      take,
      orderBy: [{ username: 'asc' }, { id: 'asc' }],
    });

    return rows.map((row) => this.toUser(row));
  }

  async findUserById(id: string): Promise<NoteShareUser | null> {
    const row = await this.prisma.user.findUnique({
      where: { id },
      select: SHARE_USER_SELECT,
    });

    return row ? this.toUser(row) : null;
  }

  async recordView(id: string, viewed_at: Date): Promise<void> {
    await this.prisma.note_private_shares.update({
      where: { id },
      data: {
        view_count: { increment: 1 },
        last_viewed_at: viewed_at,
      },
    });
  }
}
