import { Note, NoteLinkPrimitives } from '../../entities/note.entity';
import { NoteGraph } from '../../graph';
import {
  NoteLinkTarget,
  PublicNoteLink,
  PublicNoteResult,
} from '../out/note.repository';
import { CreateNoteDto } from '../../../application/dtos/create-note.dto';
import { UpdateNoteDto } from '../../../application/dtos/update-note.dto';

export const NOTES_USECASE = Symbol('NOTES_USECASE');

export interface ListNotesFilters {
  user_id: string;
  take?: number;
  cursor?: string;
  search?: string;
}

export interface NoteDetailResult {
  note: Note;
  links: NoteLinkPrimitives[];
  backlinks: Note[];
}

/** Resultado de la página pública: nota + autor + enlaces navegables. */
export interface PublicNoteDetailResult extends PublicNoteResult {
  /** Solo enlaces a notas destino públicas y no borradas. */
  links: PublicNoteLink[];
  /** Notas públicas (no borradas) que enlazan a esta. */
  backlinks: Note[];
}

/** Imagen insertable en una nota (URL absoluta devuelta por el storage). */
export interface NoteImageResult {
  url: string;
  mime_type: string;
}

export interface NotesUseCase {
  list(filters: ListNotesFilters): Promise<Note[]>;
  /** Papelera: solo notas con `deleted_at` dentro del usuario. */
  listTrash(filters: ListNotesFilters): Promise<Note[]>;
  getById(
    user_id: string,
    id: string,
    include_deleted?: boolean,
  ): Promise<Note>;
  getDetail(user_id: string, id: string): Promise<NoteDetailResult>;
  linkTargets(
    user_id: string,
    search?: string,
    take?: number,
    exclude_id?: string,
  ): Promise<NoteLinkTarget[]>;
  graph(user_id: string, limit?: number): Promise<NoteGraph>;
  /** Lectura sin JWT: solo si la nota está marcada como pública. */
  getPublicById(id: string): Promise<PublicNoteDetailResult>;
  /**
   * Sube una imagen para insertarla en una nota con Markdown y devuelve su
   * URL absoluta. Reutiliza el storage y el procesador de imágenes del backend.
   */
  uploadImage(
    user_id: string,
    file: Express.Multer.File,
  ): Promise<NoteImageResult>;
  create(user_id: string, dto: CreateNoteDto): Promise<Note>;
  update(user_id: string, id: string, dto: UpdateNoteDto): Promise<Note>;
  softDelete(user_id: string, id: string): Promise<Note>;
  restore(user_id: string, id: string): Promise<Note>;
  hardDelete(user_id: string, id: string): Promise<void>;
}
