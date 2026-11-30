import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDate,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { NOTE_EVENT_TYPES } from '../../../application/note-analytics.service';

/** Inicio de una vista. El dispositivo se detecta en el servidor. */
export class StartNoteViewDto {
  @IsOptional()
  @IsString()
  @MaxLength(128)
  visitorId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  sessionId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2048)
  referrer?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  language?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  screen?: string;
}

/** Actualización periódica (beat) de una vista. */
export class UpdateNoteViewDto {
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(86_400_000)
  durationMs?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  scrollDepth?: number;
}

export class NoteViewEventDto {
  @IsIn(NOTE_EVENT_TYPES)
  type: (typeof NOTE_EVENT_TYPES)[number];

  @IsOptional()
  @IsString()
  @MaxLength(512)
  target?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  label?: string;

  @IsOptional()
  @Type(() => Date)
  @IsDate()
  at?: Date;
}

/** Lote de eventos de una vista (máximo 50). */
export class NoteViewEventsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => NoteViewEventDto)
  events: NoteViewEventDto[];
}
