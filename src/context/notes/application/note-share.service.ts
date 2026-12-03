import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash, randomBytes, randomUUID } from 'crypto';
import {
  CreatedNoteShare,
  CreateNoteShareInput,
  NoteShareListItem,
  NoteShareUseCase,
  PrivateNoteArticle,
  SharedWithMeItem,
} from '../domain/ports/in/note-share.usecase';
import {
  NOTE_SHARE_REPOSITORY_PORT,
  NoteShareRecord,
  NoteShareRepository,
  NoteShareUser,
} from '../domain/ports/out/note-share.repository';
import {
  NOTE_REPOSITORY_PORT,
  NoteRepository,
} from '../domain/ports/out/note.repository';
import { Note } from '../domain/entities/note.entity';
import { normalizeWikiLinkTitle } from '../domain/wiki-links';

/** Máximo de enlaces activos por nota (protección contra abuso). */
export const MAX_ACTIVE_LINK_SHARES_PER_NOTE = 20;
/** Un año en minutos: caducidad máxima admitida. */
export const MAX_SHARE_EXPIRES_IN_MINUTES = 525_600;
const MAX_SHARE_TARGETS = 10;

function hashShareToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/**
 * Notas privadas compartidas: enlaces opacos con caducidad opcional y
 * comparticiones directas con usuarios. El token solo existe en claro en la
 * respuesta de creación; en la base de datos queda su SHA-256.
 */
@Injectable()
export class NoteShareService implements NoteShareUseCase {
  constructor(
    @Inject(NOTE_SHARE_REPOSITORY_PORT)
    private readonly shareRepository: NoteShareRepository,
    @Inject(NOTE_REPOSITORY_PORT)
    private readonly noteRepository: NoteRepository,
  ) {}

  async create(
    user_id: string,
    note_ref: string,
    input: CreateNoteShareInput,
  ): Promise<CreatedNoteShare> {
    // `findById` resuelve UUID o slug, excluye borradas y exige ser el dueño.
    const note = await this.assertOwnedNote(user_id, note_ref);
    const note_id = note.getId();

    if (input.kind !== 'link' && input.kind !== 'user') {
      throw new BadRequestException('Invalid share kind');
    }

    const expires_at = this.resolveExpiry(input.expiresInMinutes);
    const label = this.normalizeLabel(input.label);

    if (input.kind === 'link') {
      return this.createLinkShare(user_id, note_id, label, expires_at);
    }

    return this.createUserShare(user_id, note_id, input, label, expires_at);
  }

  async list(user_id: string, note_ref: string): Promise<NoteShareListItem[]> {
    const note = await this.assertOwnedNote(user_id, note_ref);
    const shares = await this.shareRepository.listByNote(note.getId());

    return shares.map((share) => ({
      id: share.id,
      kind: share.kind,
      label: share.label,
      expiresAt: share.expires_at,
      createdAt: share.created_at,
      revokedAt: share.revoked_at,
      sharedWith: share.shared_with,
    }));
  }

  async revoke(
    user_id: string,
    note_ref: string,
    share_id: string,
  ): Promise<void> {
    const note = await this.assertOwnedNote(user_id, note_ref);

    const revoked = await this.shareRepository.revoke(
      note.getId(),
      share_id,
      new Date(),
    );
    if (!revoked) {
      throw new NotFoundException('Share not found');
    }
  }

  async searchTargets(
    user_id: string,
    query?: string,
  ): Promise<NoteShareUser[]> {
    const search = (query ?? '').trim();
    if (!search) return [];

    return this.shareRepository.searchUsers(user_id, search, MAX_SHARE_TARGETS);
  }

  async sharedWithMe(user_id: string): Promise<SharedWithMeItem[]> {
    const rows = await this.shareRepository.listSharedWithMe(user_id);

    return rows.map(({ share, note, owner }) => {
      const summary = note.toSummary();
      return {
        id: summary.id,
        slug: summary.slug,
        title: summary.title,
        excerpt: summary.excerpt,
        word_count: summary.word_count,
        created_at: summary.created_at,
        updated_at: summary.updated_at,
        owner,
        expires_at: share.expires_at,
      };
    });
  }

  async getForUser(
    user_id: string,
    note_ref: string,
  ): Promise<PrivateNoteArticle> {
    const result = await this.shareRepository.findNoteWithOwner(note_ref);
    // 404 uniforme: no se distingue "no existe" de "sin permiso".
    if (!result) {
      throw new NotFoundException('Note not found');
    }

    const note_id = result.note.getId();

    if (result.note.getUserId() === user_id) {
      return this.buildArticle(result.note, result.author, null);
    }

    const share = await this.shareRepository.findActiveUserShare(
      note_id,
      user_id,
    );
    if (!share) {
      throw new NotFoundException('Note not found');
    }

    return this.buildArticle(result.note, result.author, {
      kind: 'user',
      expiresAt: share.expires_at,
    });
  }

  async getByToken(token: string): Promise<PrivateNoteArticle> {
    const raw = (token ?? '').trim();
    if (!raw) {
      throw new NotFoundException('Note not found');
    }

    const result = await this.shareRepository.findActiveLinkByTokenHash(
      hashShareToken(raw),
    );
    if (!result) {
      throw new NotFoundException('Note not found');
    }

    // Analítica best-effort: un fallo al incrementar no rompe la lectura.
    try {
      await this.shareRepository.recordView(result.share.id, new Date());
    } catch {
      // Ignorado a propósito.
    }

    return this.buildArticle(result.note, result.author, {
      kind: 'link',
      expiresAt: result.share.expires_at,
    });
  }

  private async assertOwnedNote(
    user_id: string,
    note_id: string,
  ): Promise<Note> {
    const note = await this.noteRepository.findById(user_id, note_id);
    if (!note) {
      throw new NotFoundException('Note not found');
    }
    return note;
  }

  private async createLinkShare(
    user_id: string,
    note_id: string,
    label: string | null,
    expires_at: Date | null,
  ): Promise<CreatedNoteShare> {
    const active = await this.shareRepository.countActiveLinkShares(note_id);
    if (active >= MAX_ACTIVE_LINK_SHARES_PER_NOTE) {
      throw new BadRequestException(
        `Esta nota ya tiene ${MAX_ACTIVE_LINK_SHARES_PER_NOTE} enlaces activos. Revoca alguno antes de crear otro.`,
      );
    }

    const token = randomBytes(32).toString('base64url');
    const share = await this.shareRepository.create({
      id: randomUUID(),
      note_id,
      created_by: user_id,
      kind: 'link',
      token_hash: hashShareToken(token),
      label,
      expires_at,
    });

    return {
      id: share.id,
      kind: 'link',
      token,
      expiresAt: share.expires_at,
      createdAt: share.created_at,
      sharedWith: null,
    };
  }

  private async createUserShare(
    user_id: string,
    note_id: string,
    input: CreateNoteShareInput,
    label: string | null,
    expires_at: Date | null,
  ): Promise<CreatedNoteShare> {
    const target_id = (input.userId ?? '').trim();
    if (!target_id) {
      throw new BadRequestException('userId is required for user shares');
    }
    if (target_id === user_id) {
      throw new BadRequestException(
        'No puedes compartir una nota contigo mismo',
      );
    }

    const target = await this.shareRepository.findUserById(target_id);
    if (!target) {
      throw new NotFoundException('User not found');
    }

    // Reutiliza la compartición vigente o expirada (nunca una revocada) para
    // evitar duplicados en la misma nota y usuario.
    const existing = await this.shareRepository.findUserShare(
      note_id,
      target_id,
    );

    const share: NoteShareRecord | null = existing
      ? await this.shareRepository.update(existing.id, {
          expires_at,
          label: label ?? existing.label,
        })
      : await this.shareRepository.create({
          id: randomUUID(),
          note_id,
          created_by: user_id,
          kind: 'user',
          shared_with_user_id: target_id,
          label,
          expires_at,
        });

    if (!share) {
      throw new NotFoundException('Share not found');
    }

    return {
      id: share.id,
      kind: 'user',
      token: null,
      expiresAt: share.expires_at,
      createdAt: share.created_at,
      sharedWith: target,
    };
  }

  /** Valida 1..525600 minutos; `null`/ausente = sin caducidad. */
  private resolveExpiry(minutes?: number | null): Date | null {
    if (minutes === undefined || minutes === null) return null;

    if (
      !Number.isInteger(minutes) ||
      minutes < 1 ||
      minutes > MAX_SHARE_EXPIRES_IN_MINUTES
    ) {
      throw new BadRequestException(
        `expiresInMinutes must be an integer between 1 and ${MAX_SHARE_EXPIRES_IN_MINUTES}, or null`,
      );
    }

    const expires = new Date(Date.now() + minutes * 60_000);
    if (expires.getTime() <= Date.now()) {
      throw new BadRequestException('expiresInMinutes is in the past');
    }
    return expires;
  }

  private normalizeLabel(label?: string | null): string | null {
    const value = (label ?? '').trim().slice(0, 120);
    return value || null;
  }

  /** Construye la vista de artículo con enlaces solo a notas públicas. */
  private async buildArticle(
    note: Note,
    author: PrivateNoteArticle['author'],
    share: PrivateNoteArticle['share'],
  ): Promise<PrivateNoteArticle> {
    const [links, backlinks] = await Promise.all([
      this.noteRepository.findPublicLinksBySource(note.getId()),
      this.noteRepository.findPublicBacklinks(note.getId()),
    ]);
    const summary = note.toSummary();

    return {
      id: note.getId(),
      slug: note.getSlug(),
      title: note.getTitle(),
      content: note.getContent(),
      excerpt: summary.excerpt,
      created_at: note.getCreatedAt(),
      updated_at: note.getUpdatedAt(),
      word_count: summary.word_count,
      author,
      links: links.map((link) => ({
        raw_title: link.raw_title,
        alias: link.alias,
        target_note_id: link.target_note_id,
        target_slug: link.target_slug,
        normalized_title: normalizeWikiLinkTitle(link.raw_title),
      })),
      linkMap: Object.fromEntries(
        links.map((link) => [
          normalizeWikiLinkTitle(link.raw_title),
          link.target_note_id,
        ]),
      ),
      backlinks: backlinks.map((backlink) => ({
        id: backlink.getId(),
        slug: backlink.getSlug(),
        title: backlink.getTitle(),
        updated_at: backlink.getUpdatedAt(),
      })),
      share,
    };
  }
}
