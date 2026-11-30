import { IsISO8601, IsOptional } from 'class-validator';

/** Rango de la analítica; por defecto últimos 30 días, máximo 365. */
export class NoteAnalyticsQueryDto {
  @IsOptional()
  @IsISO8601({ strict: false })
  from?: string;

  @IsOptional()
  @IsISO8601({ strict: false })
  to?: string;
}
