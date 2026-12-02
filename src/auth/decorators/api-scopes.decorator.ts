import { SetMetadata } from '@nestjs/common';
import type { ApiScopeRequirement } from 'src/context/api-tokens/domain/api-scopes';

export const API_SCOPES_KEY = 'malet_api_scopes';

/**
 * Declara qué scopes puede usar un token de API en esta ruta. Basta con que
 * el token tenga **uno** de los scopes indicados. `*` permite cualquier token
 * válido (solo para endpoints de identidad).
 */
export const AllowScopes = (...scopes: ApiScopeRequirement[]) =>
  SetMetadata(API_SCOPES_KEY, scopes);
