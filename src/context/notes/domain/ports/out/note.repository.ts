import { Note, NoteLinkPrimitives } from '../../entities/note.entity';
import { NoteGraph } from '../../graph';

export const NOTE_REPOSITORY_PORT = Symbol('NOTE_REPOSITORY_PORT');

export interface ListNotesOptions {
  user_id: string;
  take?: number;
  cursor?: string;
  search?: string;
  /** `true` lista solo la papelera (`deleted_at IS NOT NULL`). */
  only_deleted?: boolean;
}

export interface NoteLinkInput {
  raw_title: string;
  alias: string | null;
  target_note_id: string | null;
}

export interface NoteLinkTarget {
  id: string;
  title: string;
}

/** Autor visible en la página pública de una nota. */
export interface PublicNoteAuthor {
  id: string;
  name: string;
  username: string;
  avatar_url: string | null;
  verified: boolean;
  verification_type: {
    id: string;
    type: string;
    icon_url: string;
  } | null;
}

export interface PublicNoteResult {
  note: Note;
  /** `null` cuando la nota tiene `show_author = false`. */
  author: PublicNoteAuthor | null;
}

/**
 * Enlace saliente visible en la página pública. Solo se devuelven enlaces ya
 * resueltos a notas destino **públicas y no borradas**.
 */
export interface PublicNoteLink {
  raw_title: string;
  alias: string | null;
  target_note_id: string;
  /** Slug público del destino (para construir URLs legibles). */
  target_slug: string | null;
}

export interface ListLinkTargetsOptions {
  user_id: string;
  search?: string;
  take?: number;
  exclude_id?: string;
}

export interface NoteRepository {
  save(note: Note): Promise<Note>;
  /** `ref` puede ser el UUID interno o el slug legible. */
  findById(
    user_id: string,
    ref: string,
    include_deleted?: boolean,
  ): Promise<Note | null>;
  findMany(options: ListNotesOptions): Promise<Note[]>;
  /** Nota pública (no borrada) + autor; acepta UUID o slug. */
  findPublicById(ref: string): Promise<PublicNoteResult | null>;

  /** `true` si el slug ya está ocupado (incluye notas borradas). */
  slugExists(slug: string, exclude_id?: string): Promise<boolean>;

  /**
   * Enlaces salientes de la nota que apuntan a notas **públicas** y no
   * borradas. Los enlaces pendientes o a notas privadas se omiten.
   */
  findPublicLinksBySource(note_id: string): Promise<PublicNoteLink[]>;

  /** Notas públicas (no borradas) que enlazan a `target_note_id`. */
  findPublicBacklinks(target_note_id: string, take?: number): Promise<Note[]>;
  update(note: Note): Promise<Note>;
  delete(id: string): Promise<Note>;
  restore(id: string): Promise<Note>;
  hardDelete(id: string): Promise<void>;

  /**
   * Borrado lógico masivo. Solo afecta notas **activas** del usuario y sella
   * `deleted_at` y `updated_at` con el mismo instante (la papelera ordena por
   * `updated_at`). Devuelve cuántas filas cambiaron.
   */
  softDeleteMany(user_id: string, ids: string[]): Promise<number>;

  /** Restaura solo notas **borradas** del usuario. Devuelve las restauradas. */
  restoreMany(user_id: string, ids: string[]): Promise<number>;

  /**
   * Purga física de hasta `batchSize` notas con `deleted_at < cutoff`.
   * Las cascadas de Postgres limpian links/views/events/shares. Devuelve las
   * filas eliminadas en este lote.
   */
  purgeDeletedBefore(cutoff: Date, batchSize: number): Promise<number>;

  /** Comprueba títulos únicos (case-insensitive). */
  findByTitle(
    user_id: string,
    title: string,
    exclude_id?: string,
  ): Promise<Note | null>;

  /** Títulos del usuario para resolver `[[...]]` sin N+1. */
  findTitles(user_id: string): Promise<NoteLinkTarget[]>;

  /** Búsqueda liviana para el picker de enlaces. */
  findLinkTargets(options: ListLinkTargetsOptions): Promise<NoteLinkTarget[]>;

  /** Reemplaza todos los enlaces salientes de una nota. */
  replaceLinks(
    user_id: string,
    source_note_id: string,
    links: NoteLinkInput[],
  ): Promise<void>;

  findLinksBySource(
    user_id: string,
    source_note_id: string,
  ): Promise<NoteLinkPrimitives[]>;

  /** Notas que enlazan a `target_note_id`. */
  findBacklinks(
    user_id: string,
    target_note_id: string,
    take?: number,
  ): Promise<Note[]>;

  /** Resuelve enlaces pendientes cuando aparece/renombra una nota. */
  resolvePendingLinks(
    user_id: string,
    title: string,
    target_note_id: string,
  ): Promise<number>;

  /** Notas fuente que enlazan a una nota (para reescribir al renombrar). */
  findSourceNotesByTarget(
    user_id: string,
    target_note_id: string,
    raw_title?: string,
  ): Promise<Note[]>;

  /** Nodos y aristas del mapa de conocimiento. */
  getGraph(user_id: string, limit?: number): Promise<NoteGraph>;
}
