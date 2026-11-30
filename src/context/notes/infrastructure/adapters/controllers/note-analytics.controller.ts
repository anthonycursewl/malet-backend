import {
  Controller,
  Get,
  Inject,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from 'src/auth/jwt-auth.guard';
import { CurrentUser } from 'src/auth/decorators/current-user.decorator';
import {
  NOTE_ANALYTICS_USECASE,
  NoteAnalyticsUseCase,
} from '../../../domain/ports/in/note-analytics.usecase';
import { NoteAnalyticsQueryDto } from '../dtos/note-analytics-query.dto';

/** Analítica de una nota: solo el dueño; 404 para el resto. */
@Controller('notes')
@UseGuards(JwtAuthGuard)
export class NoteAnalyticsController {
  constructor(
    @Inject(NOTE_ANALYTICS_USECASE)
    private readonly analytics: NoteAnalyticsUseCase,
  ) {}

  @Get(':id/analytics')
  async get(
    @CurrentUser() user: { userId: string },
    @Param('id') id: string,
    @Query() query: NoteAnalyticsQueryDto,
  ) {
    return this.analytics.getAnalytics(user.userId, id, query.from, query.to);
  }
}
