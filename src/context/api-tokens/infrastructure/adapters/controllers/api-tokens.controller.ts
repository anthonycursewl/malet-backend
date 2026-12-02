import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from 'src/auth/jwt-auth.guard';
import { CurrentUser } from 'src/auth/decorators/current-user.decorator';
import { AllowScopes } from 'src/auth/decorators/api-scopes.decorator';
import { ApiTokenService } from '../../../application/api-token.service';
import { CreateApiTokenDto } from '../../../application/dtos/create-api-token.dto';
import { API_SCOPE_GROUPS } from '../../../domain/api-scopes';

type AuthUser = {
  userId: string;
  email?: string;
  authType?: 'api_token';
  scopes?: string[];
  apiTokenId?: string;
  apiTokenName?: string;
  apiTokenExpiresAt?: Date | null;
};

@Controller('api-tokens')
@UseGuards(JwtAuthGuard)
export class ApiTokensController {
  constructor(private readonly apiTokens: ApiTokenService) {}

  /** Catálogo de scopes disponibles para la UI y la documentación. */
  @Get('scopes')
  scopes() {
    return { groups: API_SCOPE_GROUPS };
  }

  /**
   * Identidad del token actual. También funciona con JWT, pero el MCP lo usa
   * al arrancar para descubrir qué herramientas puede exponer.
   */
  @Get('me')
  @AllowScopes('*')
  async me(@CurrentUser() auth: AuthUser) {
    const user = await this.apiTokens.getProfile(auth.userId);

    if (auth.authType === 'api_token') {
      return {
        user,
        auth: {
          type: 'api_token',
          token_id: auth.apiTokenId,
          name: auth.apiTokenName,
          scopes: auth.scopes ?? [],
          expires_at: auth.apiTokenExpiresAt ?? null,
        },
      };
    }

    return { user, auth: { type: 'session' } };
  }

  @Get()
  async list(@CurrentUser() auth: AuthUser) {
    const data = await this.apiTokens.list(auth.userId);
    return { data };
  }

  @Post()
  async create(@CurrentUser() auth: AuthUser, @Body() dto: CreateApiTokenDto) {
    return this.apiTokens.create(auth.userId, dto);
  }

  @Delete(':id')
  async revoke(@CurrentUser() auth: AuthUser, @Param('id') id: string) {
    return this.apiTokens.revoke(auth.userId, id);
  }
}
