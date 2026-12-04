import { Transform, Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { MAX_NOTES_TAKE } from '../../../domain/constants';

/** Paginación de la papelera: mismo cursor keyset que `GET /notes`. */
export class TrashQueryDto {
  @IsOptional()
  @Transform(({ value }) => (value != null ? Number(value) : undefined))
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_NOTES_TAKE)
  take?: number;

  @IsOptional()
  @IsString()
  cursor?: string;
}
