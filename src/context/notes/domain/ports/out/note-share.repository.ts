import { Note } from '../../entities/note.entity';

export const NOTE_SHARE_REPOSITORY_PORT = Symbol('NOTE_SHARE_REPOSITORY_PORT');

export type NoteShareKind = 'link' | 'user';

/** Datos públicos y mínimos de un usuario (sin email ni credenciales). */
export interface NoteShareUser {
  id: string;
  name: string;
  username: string;
  avatar_url: string | null;
  verified: boolean;
}

/** Autor de una nota privada: incluye su tipo de verificación real. */
export interface NoteShareAuthor extends NoteShareUser {
  verification_type: {
    id: string;
    type: string;
    icon_url: string;
  } | null;
}

export interface NoteShareRecord {
  id: string;
  note_id: string;
  created_by: string;
  kind: NoteShareKind;
  label: string | null;
  expires_at: Date | null;
  revoked_at: Date | null;
  created_at: Date;
  last_viewed_at: Date | null;
  view_count: number;
  shared_with_user_id: string | null;
}

/** Compartición con el usuario destinatario resuelto (nunca su email). */
export interface NoteShareWithRecipient extends NoteShareRecord {
  shared_with: NoteShareUser | null;
}

export interface CreateNoteShareData {
  id: string;
  note_id: string;
  created_by: string;
  kind: NoteShareKind;
  token_hash?: string | null;
  shared_with_user_id?: string | null;
  label?: string | null;
  expires_at?: Date | null;
}

export interface UpdateNoteShareData {
  label?: string | null;
  expires_at?: Date | null;
}

/** Nota + autor, usado por el artículo privado. */
export interface NoteWithOwner {
  note: Note;
  author: NoteShareAuthor;
}

/** Enlace privado válido resuelto desde su hash. */
export interface ActiveLinkShareResult extends NoteWithOwner {
  share: NoteShareRecord;
}

/** Fila de `shared-with-me`: nota + dueño + caducidad de la compartición. */
export interface SharedWithMeRecord {
  share: NoteShareRecord;
  note: Note;
  owner: NoteShareUser;
}

export interface NoteShareRepository {
  create(data: CreateNoteShareData): Promise<NoteShareRecord>;

  /** Comparticiones de una nota (incluye revocadas) con destinatario. */
  listByNote(note_id: string): Promise<NoteShareWithRecipient[]>;

  /** Enlaces activos (no revocados y no expirados) de la nota. */
  countActiveLinkShares(note_id: string): Promise<number>;

  /**
   * Compartición activa con un usuario (`revoked_at` nulo y sin expirar).
   * Se usa para conceder acceso y para reutilizarla al recrearla.
   */
  findActiveUserShare(
    note_id: string,
    shared_with_user_id: string,
  ): Promise<NoteShareRecord | null>;

  /**
   * Compartición con el usuario aunque esté expirada, siempre que no esté
   * revocada. Permite reactivarla actualizando `expires_at`.
   */
  findUserShare(
    note_id: string,
    shared_with_user_id: string,
  ): Promise<NoteShareRecord | null>;

  update(
    id: string,
    data: UpdateNoteShareData,
  ): Promise<NoteShareRecord | null>;

  /** Revoca solo si sigue activa; `false` si no existe o ya estaba revocada. */
  revoke(
    note_id: string,
    id: string,
    revoked_at: Date,
  ): Promise<boolean>;

  /**
   * Resuelve un token por su hash: compartición `link` activa, no expirada,
   * no revocada y nota no borrada. `null` en cualquier otro caso.
   */
  findActiveLinkByTokenHash(
    token_hash: string,
  ): Promise<ActiveLinkShareResult | null>;

  /** Nota no borrada + autor (dueño). `null` si no existe o está borrada. */
  findNoteWithOwner(note_id: string): Promise<NoteWithOwner | null>;

  /** Comparticiones `user` activas recibidas por el usuario. */
  listSharedWithMe(user_id: string): Promise<SharedWithMeRecord[]>;

  /** Búsqueda de destinatarios por `username` o `name` (sin email). */
  searchUsers(
    exclude_user_id: string,
    query: string,
    take?: number,
  ): Promise<NoteShareUser[]>;

  findUserById(id: string): Promise<NoteShareUser | null>;

  /** Incrementa el contador de vistas (best-effort desde el servicio). */
  recordView(id: string, viewed_at: Date): Promise<void>;
}
