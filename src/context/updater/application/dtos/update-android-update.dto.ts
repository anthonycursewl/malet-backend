import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';
import { Transform } from 'class-transformer';

export const ANDROID_UPDATE_MODES = ['sideload', 'playstore', 'off'] as const;
export type AndroidUpdateMode = (typeof ANDROID_UPDATE_MODES)[number];

/**
 * Body accepted by `PUT /updates/android`.
 *
 * Todos los campos son opcionales: el servicio mezcla el patch con el manifest
 * actual para que publicar una actualización no obligue a reenviar todo.
 */
export class UpdateAndroidUpdateDto {
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsIn([...ANDROID_UPDATE_MODES], {
    message: `mode must be one of: ${ANDROID_UPDATE_MODES.join(', ')}`,
  })
  mode?: AndroidUpdateMode;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  @Matches(/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/, {
    message: 'latestVersion must look like 1.2.3',
  })
  latestVersion?: string;

  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' && value.trim() !== '' ? Number(value) : value,
  )
  @IsInt()
  @Min(0)
  latestVersionCode?: number;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  @Matches(/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/, {
    message: 'minSupportedVersion must look like 1.2.3',
  })
  minSupportedVersion?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(2048)
  apkUrl?: string | null;

  @IsOptional()
  @IsString()
  @Matches(/^[a-fA-F0-9]{64}$/, {
    message: 'sha256 must be a 64 character hex string',
  })
  sha256?: string | null;

  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' && value.trim() !== '' ? Number(value) : value,
  )
  @IsInt()
  @Min(1)
  sizeBytes?: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(10_000)
  notes?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  publishedAt?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2048)
  playStoreUrl?: string;
}
