import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from 'src/auth/jwt-auth.guard';
import { CurrentUser } from 'src/auth/decorators/current-user.decorator';
import { AllowScopes } from 'src/auth/decorators/api-scopes.decorator';
import {
  AI_CONVERSATIONS_USECASE,
  type AiConversationsUseCase,
} from 'src/context/ai/domain/ports/in/ai-conversations.usecase';
import {
  AiCreateConversationDto,
  AiListConversationsQueryDto,
  AiUpdateConversationDto,
} from 'src/context/ai/infrastructure/adapters/dtos/ai.dto';
import { toAiHttpException } from 'src/context/ai/infrastructure/adapters/controllers/ai-http-error.mapper';

@Controller('ai/conversations')
@UseGuards(JwtAuthGuard)
export class AiConversationsController {
  constructor(
    @Inject(AI_CONVERSATIONS_USECASE)
    private readonly conversations: AiConversationsUseCase,
  ) {}

  @Get()
  @AllowScopes('ai:read')
  async list(
    @CurrentUser() user: { userId: string },
    @Query() query: AiListConversationsQueryDto,
  ) {
    try {
      const limit = query.limit ? Number(query.limit) : undefined;
      const conversations = await this.conversations.list(user.userId, {
        includeArchived: query.includeArchived === 'true',
        ...(Number.isFinite(limit) ? { limit } : {}),
      });
      return { conversations };
    } catch (error) {
      throw toAiHttpException(error);
    }
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @AllowScopes('ai:write')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async create(
    @CurrentUser() user: { userId: string },
    @Body() dto: AiCreateConversationDto,
  ) {
    try {
      return await this.conversations.create(user.userId, {
        title: dto.title,
        providerConfigId: dto.providerConfigId,
        model: dto.model,
      });
    } catch (error) {
      throw toAiHttpException(error);
    }
  }

  @Get(':id')
  @AllowScopes('ai:read')
  async get(@CurrentUser() user: { userId: string }, @Param('id') id: string) {
    try {
      return await this.conversations.get(user.userId, id);
    } catch (error) {
      throw toAiHttpException(error);
    }
  }

  @Patch(':id')
  @AllowScopes('ai:write')
  async update(
    @CurrentUser() user: { userId: string },
    @Param('id') id: string,
    @Body() dto: AiUpdateConversationDto,
  ) {
    try {
      return await this.conversations.update(user.userId, id, {
        title: dto.title,
        archived: dto.archived,
        providerConfigId: dto.providerConfigId,
        model: dto.model,
      });
    } catch (error) {
      throw toAiHttpException(error);
    }
  }

  @Delete(':id')
  @AllowScopes('ai:write')
  async remove(
    @CurrentUser() user: { userId: string },
    @Param('id') id: string,
  ) {
    try {
      await this.conversations.delete(user.userId, id);
      return { success: true };
    } catch (error) {
      throw toAiHttpException(error);
    }
  }
}
