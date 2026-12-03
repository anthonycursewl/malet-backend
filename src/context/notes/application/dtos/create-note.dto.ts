import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';
import {
  MAX_NOTE_CONTENT_LENGTH,
  MAX_NOTE_TITLE_LENGTH,
} from '../../domain/constants';
import { NOTE_SLUG_MAX_LENGTH } from '../../domain/note-slug';

export class CreateNoteDto {
  /** Título visible. Vacío → la app muestra "Sin título". */
  @IsOptional()
  @IsString()
  @MaxLength(MAX_NOTE_TITLE_LENGTH, {
    message: `title must be ${MAX_NOTE_TITLE_LENGTH} characters or fewer`,
  })
  title?: string;

  /**
   * Slug explícito opcional. Se normaliza (minúsculas, sin acentos/emojis).
   * Si se omite, se genera a partir del título.
   */
  @IsOptional()
  @IsString()
  @MaxLength(NOTE_SLUG_MAX_LENGTH, {
    message: `slug must be ${NOTE_SLUG_MAX_LENGTH} characters or fewer`,
  })
  slug?: string;

  /** Markdown crudo (se renderiza en el cliente). */
  @IsOptional()
  @IsString()
  @MaxLength(MAX_NOTE_CONTENT_LENGTH, {
    message: `content must be ${MAX_NOTE_CONTENT_LENGTH} characters or fewer`,
  })
  content?: string;

  @IsOptional()
  @IsBoolean()
  pinned?: boolean;

  /** `true` expone la nota en la vista pública de solo lectura. */
  @IsOptional()
  @IsBoolean()
  is_public?: boolean;

  /** `false` oculta el autor en la vista pública. Por defecto `true`. */
  @IsOptional()
  @IsBoolean()
  show_author?: boolean;
}
