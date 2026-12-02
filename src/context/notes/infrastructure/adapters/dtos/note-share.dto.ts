import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { MAX_SHARE_EXPIRES_IN_MINUTES } from '../../../application/note-share.service';
import { NoteShareKind } from '../../../domain/ports/out/note-share.repository';

/**
 * Alta de compartición. `expiresInMinutes` admite `null` (sin caducidad);
 * para `kind = user` se exige además `userId`.
 */
export class CreateNoteShareDto {
  @IsIn(['link', 'user'])
  kind: NoteShareKind;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_SHARE_EXPIRES_IN_MINUTES)
  expiresInMinutes?: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  label?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  userId?: string | null;
}

/** Búsqueda de destinatarios por `username` o `name`. */
export class NoteShareTargetsQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  q?: string;
}
