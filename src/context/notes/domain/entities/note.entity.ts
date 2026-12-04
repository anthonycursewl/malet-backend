import { MAX_NOTE_TITLE_LENGTH, NOTE_EXCERPT_LENGTH } from '../constants';
import { uuidv7 } from '../uuid-v7';
import { normalizeSlug, slugifyTitle } from '../note-slug';

export interface NotePrimitives {
  id: string;
  user_id: string;
  title: string;
  content: string;
  /** Identificador legible y estable (único global). */
  slug: string;
  pinned: boolean;
  is_public: boolean;
  show_author: boolean;
  created_at: Date;
  updated_at: Date;
  deleted_at?: Date | null;
  /** Extracto persistido; si falta se calcula desde `content`. */
  excerpt?: string;
  /** Conteo de palabras persistido; si falta se calcula desde `content`. */
  word_count?: number;
}

/** Lightweight shape for the list (no full content). */
export interface NoteSummaryPrimitives {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  word_count: number;
  pinned: boolean;
  is_public: boolean;
  show_author: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface NoteCreateInput {
  user_id: string;
  title?: string;
  content?: string;
  /** Slug explícito (se normaliza); por defecto se deriva del título. */
  slug?: string;
  pinned?: boolean;
  is_public?: boolean;
  show_author?: boolean;
}

export interface NoteUpdateInput {
  title?: string;
  content?: string;
  /** Cambio explícito de slug; el título nunca lo modifica por sí solo. */
  slug?: string;
  pinned?: boolean;
  is_public?: boolean;
  show_author?: boolean;
}

/** Enlace saliente de una nota, tal como quedó guardado. */
export interface NoteLinkPrimitives {
  source_note_id: string;
  target_note_id: string | null;
  raw_title: string;
  alias: string | null;
}

/** Quita la sintaxis Markdown para extractos y conteos. */
export function stripMarkdown(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/~~~[\s\S]*?~~~/g, ' ')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s{0,3}>\s?/gm, '')
    .replace(/^\s*[-*+]\s+\[[ xX]\]\s+/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\d+\.\s+/gm, '')
    .replace(/^\s*([-*_])\1{2,}\s*$/gm, ' ')
    .replace(/^\s*\|?[\s:|-]{3,}\|?\s*$/gm, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[`*_~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Extracto plano para la lista. */
export function noteExcerpt(
  markdown: string,
  maxLength = NOTE_EXCERPT_LENGTH,
): string {
  const plain = stripMarkdown(markdown);
  if (plain.length <= maxLength) return plain;
  return `${plain.slice(0, maxLength).trimEnd()}…`;
}

/** Conteo aproximado de palabras (sin código ni marcas). */
export function noteWordCount(markdown: string): number {
  const plain = stripMarkdown(markdown);
  if (!plain) return 0;
  return plain.split(/\s+/).filter(Boolean).length;
}

const normalizeTitle = (title?: string): string =>
  (title ?? '').trim().slice(0, MAX_NOTE_TITLE_LENGTH);

/**
 * Nota personal en Markdown. El contenido se guarda **crudo** (sin HTML): el
 * render vive en el cliente, así que editar es barato y el contrato es estable.
 */
export class Note {
  private readonly id: string;
  private readonly user_id: string;
  private readonly title: string;
  private readonly content: string;
  private readonly slug: string;
  private readonly pinned: boolean;
  private readonly is_public: boolean;
  private readonly show_author: boolean;
  private readonly created_at: Date;
  private readonly updated_at: Date;
  private readonly deleted_at: Date | null;
  /** Persistidos para que el listado no tenga que leer `content`. */
  private readonly excerpt?: string;
  private readonly word_count?: number;

  constructor(
    id: string,
    user_id: string,
    title: string,
    content: string,
    pinned: boolean,
    is_public: boolean,
    show_author: boolean,
    created_at: Date,
    updated_at: Date,
    deleted_at: Date | null,
    slug: string,
    excerpt?: string,
    word_count?: number,
  ) {
    this.id = id;
    this.user_id = user_id;
    this.title = title;
    this.content = content;
    this.slug = normalizeSlug(slug) || slugifyTitle(title);
    this.pinned = pinned;
    this.is_public = is_public;
    this.show_author = show_author;
    this.created_at = created_at;
    this.updated_at = updated_at;
    this.deleted_at = deleted_at;
    this.excerpt = excerpt;
    this.word_count = word_count;
  }

  static create(data: NoteCreateInput): Note {
    const now = new Date();
    const title = normalizeTitle(data.title);

    return new Note(
      uuidv7(),
      data.user_id,
      title,
      data.content ?? '',
      data.pinned === true,
      data.is_public === true,
      data.show_author === true,
      now,
      now,
      null,
      data.slug !== undefined ? data.slug : slugifyTitle(title),
    );
  }

  static fromPrimitives(primitives: NotePrimitives): Note {
    return new Note(
      primitives.id,
      primitives.user_id,
      primitives.title,
      primitives.content,
      primitives.pinned === true,
      primitives.is_public === true,
      primitives.show_author === true,
      primitives.created_at,
      primitives.updated_at,
      primitives.deleted_at ?? null,
      primitives.slug,
      primitives.excerpt,
      primitives.word_count,
    );
  }

  toPrimitives(): NotePrimitives {
    return {
      id: this.id,
      user_id: this.user_id,
      title: this.title,
      content: this.content,
      slug: this.slug,
      pinned: this.pinned,
      is_public: this.is_public,
      show_author: this.show_author,
      created_at: this.created_at,
      updated_at: this.updated_at,
      deleted_at: this.deleted_at,
    };
  }

  /** Payload de lista: sin contenido completo. */
  toSummary(): NoteSummaryPrimitives {
    return {
      id: this.id,
      slug: this.slug,
      title: this.title,
      excerpt: this.excerpt ?? noteExcerpt(this.content),
      word_count: this.word_count ?? noteWordCount(this.content),
      pinned: this.pinned,
      is_public: this.is_public,
      show_author: this.show_author,
      created_at: this.created_at,
      updated_at: this.updated_at,
    };
  }

  getId(): string {
    return this.id;
  }

  getSlug(): string {
    return this.slug;
  }

  getUserId(): string {
    return this.user_id;
  }

  getTitle(): string {
    return this.title;
  }

  getContent(): string {
    return this.content;
  }

  isPinned(): boolean {
    return this.pinned;
  }

  isPublic(): boolean {
    return this.is_public;
  }

  /** `false` oculta el autor en la página pública. */
  isAuthorVisible(): boolean {
    return this.show_author;
  }

  getShowAuthor(): boolean {
    return this.show_author;
  }

  getCreatedAt(): Date {
    return this.created_at;
  }

  getUpdatedAt(): Date {
    return this.updated_at;
  }

  getDeletedAt(): Date | null {
    return this.deleted_at;
  }

  isDeleted(): boolean {
    return this.deleted_at != null;
  }

  /** Reemplaza los campos editables y actualiza `updated_at`. */
  update(data: NoteUpdateInput): Note {
    return new Note(
      this.id,
      this.user_id,
      data.title !== undefined ? normalizeTitle(data.title) : this.title,
      data.content !== undefined ? data.content : this.content,
      data.pinned !== undefined ? data.pinned : this.pinned,
      data.is_public !== undefined ? data.is_public : this.is_public,
      data.show_author !== undefined ? data.show_author : this.show_author,
      this.created_at,
      new Date(),
      this.deleted_at,
      // El título no cambia el slug: solo un `slug` explícito lo reemplaza.
      data.slug !== undefined ? data.slug : this.slug,
    );
  }

  softDelete(): Note {
    const now = new Date();
    return new Note(
      this.id,
      this.user_id,
      this.title,
      this.content,
      this.pinned,
      this.is_public,
      this.show_author,
      this.created_at,
      now,
      now,
      this.slug,
    );
  }

  restore(): Note {
    return new Note(
      this.id,
      this.user_id,
      this.title,
      this.content,
      this.pinned,
      this.is_public,
      this.show_author,
      this.created_at,
      new Date(),
      null,
      this.slug,
    );
  }
}
