import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from 'src/auth/jwt-auth.guard';
import { CurrentUser } from 'src/auth/decorators/current-user.decorator';
import { AllowScopes } from 'src/auth/decorators/api-scopes.decorator';
import {
  AI_FEEDBACK_USECASE,
  type AiFeedbackUseCase,
} from 'src/context/ai/domain/ports/in/ai-feedback.usecase';
import { AiFeedbackDto } from 'src/context/ai/infrastructure/adapters/dtos/ai.dto';
import { toAiHttpException } from 'src/context/ai/infrastructure/adapters/controllers/ai-http-error.mapper';

@Controller('ai')
@UseGuards(JwtAuthGuard)
export class AiFeedbackController {
  constructor(
    @Inject(AI_FEEDBACK_USECASE)
    private readonly feedback: AiFeedbackUseCase,
  ) {}

  @Post('feedback')
  @HttpCode(HttpStatus.OK)
  @AllowScopes('ai:write')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  async submit(
    @CurrentUser() user: { userId: string },
    @Body() dto: AiFeedbackDto,
  ) {
    try {
      const feedback = await this.feedback.submit(user.userId, {
        messageId: dto.message_id,
        type: dto.type,
        runId: dto.run_id,
      });
      return { success: true, ...feedback };
    } catch (error) {
      throw toAiHttpException(error);
    }
  }
}
