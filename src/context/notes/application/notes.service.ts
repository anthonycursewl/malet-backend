import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  BulkDeleteResult,
  BulkRestoreResult,
  ListNotesFilters,
  NoteDetailResult,
  NoteImageResult,
  NotesUseCase,
  PublicNoteDetailResult,
} from '../domain/ports/in/notes.usecase';
import {
  NOTE_REPOSITORY_PORT,
  NoteLinkTarget,
  NoteRepository,
} from '../domain/ports/out/note.repository';
import { Note } from '../domain/entities/note.entity';
import { NoteGraph } from '../domain/graph';
import {
  normalizeSlug,
  resolveUniqueSlug,
  slugifyTitle,
} from '../domain/note-slug';
import {
  FILE_STORAGE_PORT,
  FileStoragePort,
} from 'src/shared/infrastructure/file-storage/file-storage.port';
import {
  IMAGE_PROCESSOR_PORT,
  ImageProcessorPort,
} from 'src/shared/infrastructure/image-processing/image-processor.port';
import {
  MAX_BULK_NOTE_IDS,
  NOTE_IMAGE_MAX_BYTES,
  NOTE_IMAGE_MAX_WIDTH,
  NOTE_IMAGE_QUALITY,
} from '../domain/constants';
import {
  extractWikiLinks,
  normalizeWikiLinkTitle,
  rewriteWikiLinkTitle,
} from '../domain/wiki-links';
import { CreateNoteDto } from './dtos/create-note.dto';
import { UpdateNoteDto } from './dtos/update-note.dto';
import { SafeBrowsingService } from './safe-browsing.service';

/**
 * URLs de imagen dentro del Markdown de una nota. Se usan para borrar los
 * objetos del storage cuando la nota se elimina definitivamente.
 */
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

@Injectable()
export class NotesService implements NotesUseCase {
  constructor(
    @Inject(NOTE_REPOSITORY_PORT)
    private readonly noteRepository: NoteRepository,
    @Inject(FILE_STORAGE_PORT)
    private readonly fileStorage: FileStoragePort,
    @Inject(IMAGE_PROCESSOR_PORT)
    private readonly imageProcessor: ImageProcessorPort,
    private readonly safeBrowsing: SafeBrowsingService,
  ) {}

  async list(filters: ListNotesFilters): Promise<Note[]> {
    return this.noteRepository.findMany({
      user_id: filters.user_id,
      take: filters.take,
      cursor: filters.cursor,
      search: filters.search?.trim() || undefined,
    });
  }

  /** Papelera: misma proyección/keyset que el feed, solo `deleted_at`. */
  async listTrash(filters: ListNotesFilters): Promise<Note[]> {
    return this.noteRepository.findMany({
      user_id: filters.user_id,
      take: filters.take,
      cursor: filters.cursor,
      only_deleted: true,
    });
  }

  async getById(
    user_id: string,
    id: string,
    include_deleted = false,
  ): Promise<Note> {
    const note = await this.noteRepository.findById(
      user_id,
      id,
      include_deleted,
    );
    if (!note) {
      throw new NotFoundException('Note not found');
    }
    return note;
  }

  async getDetail(user_id: string, id: string): Promise<NoteDetailResult> {
    const note = await this.getById(user_id, id);
    const [links, backlinks] = await Promise.all([
      this.noteRepository.findLinksBySource(user_id, note.getId()),
      this.noteRepository.findBacklinks(user_id, note.getId()),
    ]);

    return { note, links, backlinks };
  }

  async linkTargets(
    user_id: string,
    search?: string,
    take?: number,
    exclude_id?: string,
  ): Promise<NoteLinkTarget[]> {
    return this.noteRepository.findLinkTargets({
      user_id,
      search: search?.trim() || undefined,
      take,
      exclude_id,
    });
  }

  async graph(user_id: string, limit = 500): Promise<NoteGraph> {
    return this.noteRepository.getGraph(user_id, limit);
  }

  async getPublicById(id: string): Promise<PublicNoteDetailResult> {
    const result = await this.noteRepository.findPublicById(id);
    if (!result) {
      throw new NotFoundException('Note not found');
    }

    // El repositorio ya filtra destinos privados o borrados, así que la página
    // pública nunca expone títulos ni ids de notas privadas.
    const [links, backlinks] = await Promise.all([
      this.noteRepository.findPublicLinksBySource(result.note.getId()),
      this.noteRepository.findPublicBacklinks(result.note.getId()),
    ]);

    return { ...result, links, backlinks };
  }

  /**
   * Imagen para insertar en una nota: se valida tipo/tamaño, se reencoda con
   * el pipeline `sharp` compartido (máx. 1600 px de ancho, JPEG optimizado) y
   * se guarda en el storage del backend. La URL devuelta es **absoluta**.
   */
  async uploadImage(
    user_id: string,
    file: Express.Multer.File,
  ): Promise<NoteImageResult> {
    if (!file?.buffer?.length) {
      throw new BadRequestException('The image file is required');
    }

    if (!file.mimetype?.match(/^image\/(jpe?g|png|webp|gif)$/i)) {
      throw new BadRequestException(
        'Only image files are allowed (jpg, jpeg, png, webp, gif)',
      );
    }

    if (typeof file.size === 'number' && file.size > NOTE_IMAGE_MAX_BYTES) {
      throw new BadRequestException(
        `The image must be ${NOTE_IMAGE_MAX_BYTES / (1024 * 1024)} MB or smaller`,
      );
    }

    let resized;
    try {
      // El nombre original no se usa: el storage genera un UUID, y el prefijo
      // controlado evita nombres arbitrarios o path traversal.
      resized = await this.imageProcessor.resize(
        { buffer: file.buffer, originalname: 'note-image' },
        NOTE_IMAGE_MAX_WIDTH,
        NOTE_IMAGE_QUALITY,
      );
    } catch {
      throw new BadRequestException('The uploaded file is not a valid image');
    }

    const safeUserId = user_id.replace(/[^a-zA-Z0-9_-]/g, '') || 'unknown';
    const url = await this.fileStorage.uploadFile({
      file: resized.buffer,
      fileName: resized.fileName,
      mimeType: resized.mimeType,
      folder: `notes/${safeUserId}`,
    });

    return { url, mime_type: resized.mimeType };
  }

  async create(user_id: string, dto: CreateNoteDto): Promise<Note> {
    await this.assertTitleAvailable(user_id, dto.title);

    if (dto.is_public === true) {
      await this.safeBrowsing.assertSafe(dto.content ?? '');
    }

    const slug = await this.resolveSlug(dto.slug, dto.title);

    const note = await this.noteRepository.save(
      Note.create({
        user_id,
        title: dto.title,
        content: dto.content,
        slug,
        pinned: dto.pinned,
        is_public: dto.is_public,
        show_author: dto.show_author,
      }),
    );

    await this.syncLinks(note);
    await this.noteRepository.resolvePendingLinks(
      user_id,
      note.getTitle(),
      note.getId(),
    );

    return note;
  }

  async update(user_id: string, id: string, dto: UpdateNoteDto): Promise<Note> {
    const note = await this.getById(user_id, id);

    if (dto.title !== undefined) {
      const nextTitle = dto.title.trim();
      const currentTitle = note.getTitle().trim();
      if (nextTitle && nextTitle.toLowerCase() !== currentTitle.toLowerCase()) {
        await this.assertTitleAvailable(user_id, nextTitle, note.getId());
      }
    }

    // Solo un slug explícito cambia el slug; el título nunca lo hace.
    const slug =
      dto.slug !== undefined
        ? await this.resolveExplicitSlug(dto.slug, note)
        : undefined;

    const oldTitle = note.getTitle();
    const contentChanged = dto.content !== undefined;
    const publishing = dto.is_public === true && !note.isPublic();
    const editingPublic = note.isPublic() && dto.content !== undefined;

    if (publishing || editingPublic) {
      await this.safeBrowsing.assertSafe(dto.content ?? note.getContent());
    }

    const updated = await this.noteRepository.update(
      note.update({ ...dto, slug }),
    );
    const titleChanged =
      updated.getTitle().trim().toLowerCase() !== oldTitle.trim().toLowerCase();

    // El contenido cambia los enlaces; el título cambia los autoenlaces.
    if (contentChanged || titleChanged) {
      await this.syncLinks(updated);
    }

    if (titleChanged && oldTitle.trim()) {
      await this.rewriteBacklinks(
        user_id,
        updated.getId(),
        oldTitle,
        updated.getTitle(),
      );
    }

    if (updated.getTitle().trim()) {
      await this.noteRepository.resolvePendingLinks(
        user_id,
        updated.getTitle(),
        updated.getId(),
      );
    }

    return updated;
  }

  async softDelete(user_id: string, id: string): Promise<Note> {
    const note = await this.getById(user_id, id);
    return this.noteRepository.update(note.softDelete());
  }

  async restore(user_id: string, id: string): Promise<Note> {
    const note = await this.getById(user_id, id, true);
    return this.noteRepository.update(note.restore());
  }

  async hardDelete(user_id: string, id: string): Promise<void> {
    const note = await this.getById(user_id, id, true);
    const imageUrls = extractImageUrls(note.getContent());
    await this.noteRepository.hardDelete(note.getId());

    // Best-effort: la nota ya no existe, pero no queremos dejar imágenes
    // públicas accesibles por URL después del borrado definitivo.
    await Promise.allSettled(
      imageUrls.map((url) => this.fileStorage.deleteFile(url)),
    );
  }

  async bulkDelete(user_id: string, ids: string[]): Promise<BulkDeleteResult> {
    const unique = this.normalizeBulkIds(ids);
    const deleted = await this.noteRepository.softDeleteMany(user_id, unique);

    return { requested: unique.length, deleted };
  }

  async bulkRestore(
    user_id: string,
    ids: string[],
  ): Promise<BulkRestoreResult> {
    const unique = this.normalizeBulkIds(ids);
    const restored = await this.noteRepository.restoreMany(user_id, unique);

    return { requested: unique.length, restored };
  }

  /**
   * Deduplica y acota defensivamente a 100. El DTO ya rechaza lotes mayores o
   * ids inválidos, pero el caso de uso puede invocarse desde otros adaptadores.
   */
  private normalizeBulkIds(ids: string[]): string[] {
    const unique = [
      ...new Set(
        (Array.isArray(ids) ? ids : [])
          .map((id) => (typeof id === 'string' ? id.trim() : ''))
          .filter(Boolean),
      ),
    ];

    if (unique.length === 0) {
      throw new BadRequestException('ids must contain at least one note id');
    }

    return unique.slice(0, MAX_BULK_NOTE_IDS);
  }

  /** Slug de creación: derivado del título o el explícito del cliente. */
  private async resolveSlug(
    requested: string | undefined,
    title?: string,
  ): Promise<string> {
    if (requested === undefined) {
      return resolveUniqueSlug(slugifyTitle(title), (slug) =>
        this.noteRepository.slugExists(slug),
      );
    }

    return this.resolveExplicitSlug(requested);
  }

  /** El slug explícito se normaliza y no puede pisar el de otra nota. */
  private async resolveExplicitSlug(
    requested: string,
    note?: Note,
  ): Promise<string> {
    const slug = normalizeSlug(requested);
    if (!slug) {
      throw new BadRequestException('slug must contain letters or numbers');
    }

    if (await this.noteRepository.slugExists(slug, note?.getId())) {
      throw new ConflictException('Ya existe una nota con ese slug');
    }

    return slug;
  }

  /** Títulos únicos por usuario (case-insensitive; vacío se permite). */
  private async assertTitleAvailable(
    user_id: string,
    title?: string,
    exclude_id?: string,
  ): Promise<void> {
    const normalized = (title ?? '').trim();
    if (!normalized) return;

    const existing = await this.noteRepository.findByTitle(
      user_id,
      normalized,
      exclude_id,
    );
    if (existing) {
      throw new ConflictException('Ya existe una nota con ese título');
    }
  }

  /**
   * Recalcula los enlaces salientes: resuelve títulos en una sola lectura y
   * reemplaza las filas de la nota fuente. Ignora autoenlaces.
   */
  private async syncLinks(note: Note): Promise<void> {
    const selfTitle = normalizeWikiLinkTitle(note.getTitle());
    const parsed = extractWikiLinks(note.getContent()).filter(
      (link) => normalizeWikiLinkTitle(link.raw_title) !== selfTitle,
    );

    const targets = await this.noteRepository.findTitles(note.getUserId());
    const byTitle = new Map(
      targets.map((target) => [
        normalizeWikiLinkTitle(target.title),
        target.id,
      ]),
    );

    await this.noteRepository.replaceLinks(
      note.getUserId(),
      note.getId(),
      parsed.map((link) => ({
        raw_title: link.raw_title,
        alias: link.alias,
        target_note_id:
          byTitle.get(normalizeWikiLinkTitle(link.raw_title)) ?? null,
      })),
    );
  }

  /**
   * Al renombrar, reescribe `[[Viejo]]` → `[[Nuevo]]` en las notas que la
   * enlazan (preservando alias y sección) y recalcula sus enlaces.
   */
  private async rewriteBacklinks(
    user_id: string,
    note_id: string,
    old_title: string,
    new_title: string,
  ): Promise<void> {
    const sources = await this.noteRepository.findSourceNotesByTarget(
      user_id,
      note_id,
      old_title,
    );

    for (const source of sources) {
      const nextContent = rewriteWikiLinkTitle(
        source.getContent(),
        old_title,
        new_title,
      );
      if (nextContent === source.getContent()) continue;

      const updated = await this.noteRepository.update(
        source.update({ content: nextContent }),
      );
      await this.syncLinks(updated);
    }
  }
}
