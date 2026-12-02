import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { API_SCOPES_KEY } from '../decorators/api-scopes.decorator';
import { ApiTokenService } from 'src/context/api-tokens/application/api-token.service';
import {
  ApiScope,
  ApiScopeRequirement,
} from 'src/context/api-tokens/domain/api-scopes';
import { isApiToken } from 'src/context/api-tokens/domain/api-token';

/**
 * Se ejecuta antes que `JwtAuthGuard`. Si la petición trae un token de API,
 * lo valida, comprueba los scopes declarados con `@AllowScopes` y deja el
 * usuario en `request.user`. Si no es un token de API, no hace nada y el
 * guard de JWT sigue su curso normal.
 */
@Injectable()
export class ApiTokenGuard implements CanActivate {
  constructor(
    private readonly apiTokens: ApiTokenService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const header = request.headers?.authorization;

    if (
      typeof header !== 'string' ||
      !header.toLowerCase().startsWith('bearer ')
    ) {
      return true;
    }

    const rawToken = header.slice(7).trim();
    if (!isApiToken(rawToken)) return true;

    const token = await this.apiTokens.validate(rawToken);
    if (!token) {
      throw new UnauthorizedException('Invalid or expired API token');
    }

    const required = this.reflector.getAllAndOverride<ApiScopeRequirement[]>(
      API_SCOPES_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!required || required.length === 0) {
      throw new ForbiddenException(
        'This endpoint is not available for API tokens',
      );
    }

    const allowed =
      required.includes('*') ||
      required.some((scope) => token.scopes.includes(scope as ApiScope));

    if (!allowed) {
      throw new ForbiddenException(
        `API token is missing one of these scopes: ${required.join(', ')}`,
      );
    }

    request.user = {
      userId: token.user_id,
      scopes: token.scopes,
      apiTokenId: token.id,
      apiTokenName: token.name,
      apiTokenExpiresAt: token.expires_at,
      authType: 'api_token',
    };

    return true;
  }
}
