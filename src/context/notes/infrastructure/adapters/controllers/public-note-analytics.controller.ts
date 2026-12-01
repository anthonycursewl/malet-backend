import {
  Body,
  Controller,
  Inject,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import {
  NOTE_ANALYTICS_USECASE,
  NoteAnalyticsUseCase,
} from '../../../domain/ports/in/note-analytics.usecase';
import {
  NoteViewEventsDto,
  StartNoteViewDto,
  UpdateNoteViewDto,
} from '../dtos/note-view.dto';
import { NoteRiskGuard } from '../guards/note-risk.guard';
import { buildVisitorContext } from '../http/request-context';

/**
 * Ingesta **pública** de analítica de notas (sin JWT).
 *
 * Privacidad: se guardan IP, `User-Agent`, dispositivo/navegador/SO derivados y
 * geo/ASN **solo si el CDN/proxy los envía en headers** (`cf-*`/`x-vercel-*`);
 * no se consultan APIs externas. La retención se controla con
 * `NOTE_ANALYTICS_RETENTION_DAYS` (por defecto 365 días) y el cleanup diario.
 * Este endpoint no gestiona consentimiento: eso corresponde al frontend.
 */
@Controller('public/notes')
@UseGuards(NoteRiskGuard)
export class PublicNoteAnalyticsController {
  constructor(
    @Inject(NOTE_ANALYTICS_USECASE)
    private readonly analytics: NoteAnalyticsUseCase,
  ) {}

  @Throttle({
    default: { limit: 10, ttl: 60_000 },
    long: { limit: 60, ttl: 3_600_000 },
  })
  @Post(':id/views')
  async startView(
    @Param('id') id: string,
    @Body() dto: StartNoteViewDto,
    @Req() req: Request,
  ) {
    const result = await this.analytics.startView(
      id,
      {
        visitor_id: dto.visitorId,
        session_id: dto.sessionId,
        referrer: dto.referrer,
        language: dto.language,
        screen: dto.screen,
      },
      buildVisitorContext(req),
    );

    return { viewId: result.viewId };
  }

  @Throttle({
    default: { limit: 30, ttl: 60_000 },
    long: { limit: 200, ttl: 3_600_000 },
  })
  @Patch(':id/views/:viewId')
  async updateView(
    @Param('id') id: string,
    @Param('viewId') viewId: string,
    @Body() dto: UpdateNoteViewDto,
  ) {
    await this.analytics.updateView(id, viewId, {
      duration_ms: dto.durationMs,
      scroll_depth: dto.scrollDepth,
    });

    return { success: true };
  }

  @Throttle({
    default: { limit: 60, ttl: 60_000 },
    long: { limit: 300, ttl: 3_600_000 },
  })
  @Post(':id/views/:viewId/events')
  async addEvents(
    @Param('id') id: string,
    @Param('viewId') viewId: string,
    @Body() dto: NoteViewEventsDto,
  ) {
    const inserted = await this.analytics.addEvents(
      id,
      viewId,
      dto.events.map((event) => ({
        type: event.type,
        target: event.target,
        label: event.label,
        occurred_at: event.at,
      })),
    );

    return { inserted };
  }
}
