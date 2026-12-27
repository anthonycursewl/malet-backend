import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Inject,
  Logger,
  Param,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from 'src/auth/jwt-auth.guard';
import { CurrentUser } from 'src/auth/decorators/current-user.decorator';
import { AllowScopes } from 'src/auth/decorators/api-scopes.decorator';
import type { AiRunEvent } from 'src/context/ai/domain/run-events';
import {
  AI_RUNS_USECASE,
  type AiRunsUseCase,
  type AiRunStartCommand,
} from 'src/context/ai/domain/ports/in/ai-runs.usecase';
import {
  AiApprovalDecisionDto,
  AiChatRequestDto,
} from 'src/context/ai/infrastructure/adapters/dtos/ai.dto';
import { toAiHttpException } from 'src/context/ai/infrastructure/adapters/controllers/ai-http-error.mapper';
import {
  openSseStream,
  writeSseComment,
  writeSseEvent,
} from 'src/context/ai/infrastructure/adapters/controllers/ai-sse';

const SSE_KEEPALIVE_MS = 15_000;

@Controller('ai')
@UseGuards(JwtAuthGuard)
export class AiRunsController {
  private readonly logger = new Logger(AiRunsController.name);

  constructor(
    @Inject(AI_RUNS_USECASE)
    private readonly runs: AiRunsUseCase,
  ) {}

  @Post('runs')
  @HttpCode(HttpStatus.OK)
  @AllowScopes('ai:write')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async create(
    @CurrentUser() user: { userId: string },
    @Body() dto: AiChatRequestDto,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    const command = this.toCommand(dto);
    if (!this.wantsStream(req, dto.stream)) {
      try {
        const detail = await this.runs.run(user.userId, command);
        res.status(HttpStatus.OK).json(detail);
      } catch (error) {
        this.sendError(res, error);
      }
      return;
    }

    const abort = this.linkClose(res);
    try {
      const stream = await this.runs.start(user.userId, {
        ...command,
        signal: abort.signal,
      });
      await this.pipeEvents(res, stream.events, abort);
    } catch (error) {
      this.sendError(res, error);
    }
  }

  @Get('runs/:id')
  @AllowScopes('ai:read')
  async get(@CurrentUser() user: { userId: string }, @Param('id') id: string) {
    try {
      return await this.runs.get(user.userId, id);
    } catch (error) {
      throw toAiHttpException(error);
    }
  }

  @Get('runs/:id/events')
  @AllowScopes('ai:read')
  async events(
    @CurrentUser() user: { userId: string },
    @Param('id') id: string,
    @Res() res: Response,
  ): Promise<void> {
    const abort = this.linkClose(res);
    try {
      await this.runs.listEvents(user.userId, id);
      await this.pipeEvents(
        res,
        this.runs.watchEvents(user.userId, id, abort.signal),
        abort,
      );
    } catch (error) {
      this.sendError(res, error);
    }
  }

  @Post('runs/:id/approvals/:approvalId')
  @HttpCode(HttpStatus.OK)
  @AllowScopes('ai:write')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async decideApproval(
    @CurrentUser() user: { userId: string },
    @Param('id') id: string,
    @Param('approvalId') approvalId: string,
    @Body() dto: AiApprovalDecisionDto,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    if (!this.wantsStream(req, undefined)) {
      try {
        const detail = await this.runs.resumeToCompletion(
          user.userId,
          id,
          approvalId,
          dto.decision,
          dto.reason,
        );
        res.status(HttpStatus.OK).json(detail);
      } catch (error) {
        this.sendError(res, error);
      }
      return;
    }

    const abort = this.linkClose(res);
    try {
      const stream = await this.runs.resume(
        user.userId,
        id,
        approvalId,
        dto.decision,
        dto.reason,
        abort.signal,
      );
      await this.pipeEvents(res, stream.events, abort);
    } catch (error) {
      this.sendError(res, error);
    }
  }

  @Post('runs/:id/cancel')
  @HttpCode(HttpStatus.OK)
  @AllowScopes('ai:write')
  async cancel(
    @CurrentUser() user: { userId: string },
    @Param('id') id: string,
  ) {
    try {
      return await this.runs.cancel(user.userId, id);
    } catch (error) {
      throw toAiHttpException(error);
    }
  }

  private toCommand(dto: AiChatRequestDto): AiRunStartCommand {
    return {
      messages: dto.messages,
      providerConfigId: dto.providerConfigId,
      conversationId: dto.conversationId,
      model: dto.model,
      maxTokens: dto.maxTokens,
      temperature: dto.temperature,
      locale: dto.locale,
    };
  }

  private wantsStream(req: Request, stream?: boolean): boolean {
    const accept = req.headers?.accept ?? '';
    return (
      stream === true ||
      (typeof accept === 'string' && accept.includes('text/event-stream'))
    );
  }

  private linkClose(res: Response): AbortController {
    const abort = new AbortController();
    res.on?.('close', () => abort.abort());
    return abort;
  }

  private async pipeEvents(
    res: Response,
    events: AsyncIterable<AiRunEvent>,
    abort: AbortController,
  ): Promise<void> {
    openSseStream(res);
    const keepAlive = setInterval(() => {
      if (!res.writableEnded) writeSseComment(res);
    }, SSE_KEEPALIVE_MS);

    try {
      for await (const event of events) {
        if (res.writableEnded) {
          abort.abort();
          break;
        }
        writeSseEvent(res, event);
      }
    } catch (error) {
      if (!res.headersSent) throw error;
      this.logger.warn(
        `SSE stream failed: ${(error as Error)?.message ?? 'unknown error'}`,
      );
    } finally {
      clearInterval(keepAlive);
      if (!res.writableEnded) res.end();
    }
  }

  private sendError(res: Response, error: unknown): void {
    if (res.headersSent || res.writableEnded) {
      if (!res.writableEnded) res.end();
      return;
    }

    const exception: HttpException = toAiHttpException(error);
    res.status(exception.getStatus()).json(exception.getResponse());
  }
}
