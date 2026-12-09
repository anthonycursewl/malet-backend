import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Inject,
  Post,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from 'src/auth/jwt-auth.guard';
import { CurrentUser } from 'src/auth/decorators/current-user.decorator';
import { AllowScopes } from 'src/auth/decorators/api-scopes.decorator';
import { AiError } from 'src/context/ai/domain/errors';
import {
  AI_CHAT_USECASE,
  type AiChatUseCase,
} from 'src/context/ai/domain/ports/in/ai-chat.usecase';
import { AiChatRequestDto } from 'src/context/ai/infrastructure/adapters/dtos/ai.dto';

@Controller('ai')
@UseGuards(JwtAuthGuard)
export class AiChatController {
  constructor(
    @Inject(AI_CHAT_USECASE)
    private readonly chatUseCase: AiChatUseCase,
  ) {}

  @Post('chat')
  @HttpCode(HttpStatus.OK)
  @AllowScopes('ai:write')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async chat(
    @CurrentUser() user: { userId: string },
    @Body() dto: AiChatRequestDto,
  ) {
    try {
      const result = await this.chatUseCase.chat(user.userId, {
        messages: dto.messages,
        providerConfigId: dto.providerConfigId,
        model: dto.model,
        maxTokens: dto.maxTokens,
        temperature: dto.temperature,
      });

      return {
        id: result.runId,
        content: result.content,
        model: result.model,
        provider: result.provider,
        usage: {
          promptTokens: result.usage.inputTokens,
          completionTokens: result.usage.outputTokens,
          totalTokens: result.usage.totalTokens,
        },
        finishReason: result.finishReason,
        truncated: result.finishReason === 'length',
        steps: result.steps.map(({ name, status, durationMs }) => ({
          name,
          status,
          durationMs,
        })),
        pendingApprovals: result.pendingApprovals ?? [],
        createdAt: result.createdAt.toISOString(),
      };
    } catch (error) {
      throw this.toHttpException(error);
    }
  }

  @Get('models')
  @AllowScopes('ai:read')
  async models(@CurrentUser() user: { userId: string }) {
    return this.chatUseCase.models(user.userId);
  }

  @Get('health')
  @AllowScopes('ai:read')
  async health() {
    return this.chatUseCase.health();
  }

  private toHttpException(error: unknown): HttpException {
    if (!(error instanceof AiError)) {
      return new HttpException(
        {
          code: 'AI_UNAVAILABLE',
          message: 'El servicio de IA no está disponible.',
        },
        HttpStatus.BAD_GATEWAY,
      );
    }

    const body = {
      code: error.code,
      message: error.message,
      ...(error.retryAfterSeconds
        ? { retryAfterSeconds: error.retryAfterSeconds }
        : {}),
    };

    switch (error.code) {
      case 'AI_AUTH_FAILED':
        return new UnauthorizedException(body);
      case 'AI_RATE_LIMIT':
        return new HttpException(body, HttpStatus.TOO_MANY_REQUESTS);
      case 'AI_BAD_REQUEST':
        return new BadRequestException(body);
      case 'AI_CONTENT_FILTERED':
        return new HttpException(body, 422);
      default:
        return new HttpException(body, HttpStatus.BAD_GATEWAY);
    }
  }
}
