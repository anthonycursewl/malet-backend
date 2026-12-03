import {
  NoteShareAuthor,
  NoteShareKind,
  NoteShareUser,
} from '../out/note-share.repository';

export const NOTE_SHARE_USECASE = Symbol('NOTE_SHARE_USECASE');

/** Alta de una compartición. `expiresInMinutes` nulo = sin caducidad. */
export interface CreateNoteShareInput {
  kind: NoteShareKind;
  expiresInMinutes?: number | null;
  label?: string | null;
  userId?: string | null;
}

/** Respuesta de creación: el token en claro solo se devuelve aquí. */
export interface CreatedNoteShare {
  id: string;
  kind: NoteShareKind;
  token: string | null;
  expiresAt: Date | null;
  createdAt: Date;
  sharedWith: NoteShareUser | null;
}

/** Fila del listado del dueño (nunca incluye token ni hash). */
export interface NoteShareListItem {
  id: string;
  kind: NoteShareKind;
  label: string | null;
  expiresAt: Date | null;
  createdAt: Date;
  revokedAt: Date | null;
  sharedWith: NoteShareUser | null;
}

export interface ArticleLink {
  raw_title: string;
  alias: string | null;
  target_note_id: string;
  target_slug: string | null;
  normalized_title: string;
}

export interface ArticleBacklink {
  id: string;
  slug: string;
  title: string;
  updated_at: Date | null;
}

/** Vista de artículo privado: enlaces solo a notas públicas y no borradas. */
export interface PrivateNoteArticle {
  id: string;
  slug: string;
  title: string;
  content: string;
  excerpt: string;
  created_at: Date;
  updated_at: Date;
  word_count: number;
  author: NoteShareAuthor;
  links: ArticleLink[];
  linkMap: Record<string, string>;
  backlinks: ArticleBacklink[];
  share: { kind: NoteShareKind; expiresAt: Date | null } | null;
}

export interface SharedWithMeItem {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  word_count: number;
  created_at: Date;
  updated_at: Date;
  owner: NoteShareUser;
  expires_at: Date | null;
}

export interface NoteShareUseCase {
  /** Crea un enlace (token en claro una vez) o comparte con un usuario. */
  create(
    user_id: string,
    note_id: string,
    input: CreateNoteShareInput,
  ): Promise<CreatedNoteShare>;

  /** Comparticiones de una nota; solo su dueño. */
  list(user_id: string, note_id: string): Promise<NoteShareListItem[]>;

  /** Revoca una compartición; 404 si no existe o ya estaba revocada. */
  revoke(user_id: string, note_id: string, share_id: string): Promise<void>;

  /** Usuarios a los que se puede compartir (sin email). */
  searchTargets(user_id: string, query?: string): Promise<NoteShareUser[]>;

  /** Notas compartidas conmigo (`kind = user`) activas. */
  sharedWithMe(user_id: string): Promise<SharedWithMeItem[]>;

  /**
   * Artículo privado accesible por el dueño o por un usuario con compartición
   * activa. 404 uniforme cuando no hay acceso.
   */
  getForUser(user_id: string, note_id: string): Promise<PrivateNoteArticle>;

  /** Artículo privado por token de enlace. 404 uniforme si no es válido. */
  getByToken(token: string): Promise<PrivateNoteArticle>;
}
