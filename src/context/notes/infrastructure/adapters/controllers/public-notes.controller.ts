import { Controller, Get, Inject, Param } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  NOTES_USECASE,
  NotesUseCase,
} from '../../../domain/ports/in/notes.usecase';
import { normalizeWikiLinkTitle } from '../../../domain/wiki-links';

/**
 * Lectura **pública** de una nota (sin JWT). Solo responde si la nota está
 * marcada como pública y no fue archivada; el resto devuelve 404 para no
 * revelar si existe. Limitada por rate limit para evitar enumeración de IDs.
 */
@Controller('public/notes')
export class PublicNotesController {
  constructor(
    @Inject(NOTES_USECASE)
    private readonly notesUseCase: NotesUseCase,
  ) {}

  @Throttle({
    default: { limit: 60, ttl: 60_000 },
    long: { limit: 600, ttl: 3_600_000 },
  })
  @Get(':ref')
  async get(@Param('ref') ref: string) {
    const { note, author, links, backlinks } =
      await this.notesUseCase.getPublicById(ref);
    const data = note.toPrimitives();
    const summary = note.toSummary();

    return {
      id: data.id,
      slug: data.slug,
      title: data.title,
      content: data.content,
      pinned: data.pinned,
      is_public: data.is_public,
      show_author: data.show_author,
      created_at: data.created_at,
      updated_at: data.updated_at,
      author,
      // Campos de artículo (aditivos): el extracto y el conteo ya se calculan
      // para la lista y sirven para previews/SEO.
      excerpt: summary.excerpt,
      word_count: summary.word_count,
      // `[[Título]]` navegables: solo destinos públicos y no borrados.
      links: links.map((link) => ({
        raw_title: link.raw_title,
        alias: link.alias,
        target_note_id: link.target_note_id,
        target_slug: link.target_slug,
        normalized_title: normalizeWikiLinkTitle(link.raw_title),
      })),
      /** Título normalizado → id de la nota destino pública. */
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
    };
  }
}
