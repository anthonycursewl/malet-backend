import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  Max,
  MinLength,
} from 'class-validator';
import { API_SCOPE_VALUES, ApiScope } from '../../domain/api-scopes';

export class CreateApiTokenDto {
  /** Nombre visible para que el usuario identifique el token. */
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name: string;

  /** Entidades a las que el token puede acceder. */
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(API_SCOPE_VALUES.length)
  @IsIn(API_SCOPE_VALUES, {
    each: true,
    message: `scopes must be one of: ${API_SCOPE_VALUES.join(', ')}`,
  })
  scopes: ApiScope[];

  /** `null` u omitido = sin expiración. */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(3650)
  expires_in_days?: number;
}
