import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from 'src/auth/decorators/current-user.decorator';
import { JwtAuthGuard } from 'src/auth/jwt-auth.guard';
import {
  NOTE_SHARE_USECASE,
  NoteShareUseCase,
} from '../../../domain/ports/in/note-share.usecase';
import {
  CreateNoteShareDto,
  NoteShareTargetsQueryDto,
} from '../dtos/note-share.dto';

/**
 * Comparticiones privadas de una nota. Todo exige JWT y pertenencia de la nota
 * (el servicio devuelve 404 tanto si no existe como si es de otro usuario).
 */
@Controller('notes')
@UseGuards(JwtAuthGuard)
export class NoteShareController {
  constructor(
    @Inject(NOTE_SHARE_USECASE)
    private readonly noteShareUseCase: NoteShareUseCase,
  ) {}

  /** Destinatarios posibles. Nunca expone email. */
  @Get('share-targets')
  async shareTargets(
    @CurrentUser() user: { userId: string },
    @Query() query: NoteShareTargetsQueryDto,
  ) {
    const data = await this.noteShareUseCase.searchTargets(
      user.userId,
      query.q,
    );
    return { data };
  }

  /** Notas que otros usuarios han compartido conmigo. */
  @Get('shared-with-me')
  async sharedWithMe(@CurrentUser() user: { userId: string }) {
    const data = await this.noteShareUseCase.sharedWithMe(user.userId);
    return { data };
  }

  @Post(':id/shares')
  @Throttle({
    default: { limit: 30, ttl: 60_000 },
    long: { limit: 200, ttl: 3_600_000 },
  })
  async create(
    @CurrentUser() user: { userId: string },
    @Param('id') id: string,
    @Body() dto: CreateNoteShareDto,
  ) {
    return this.noteShareUseCase.create(user.userId, id, dto);
  }

  /** Listado del dueño: sin token ni hash. */
  @Get(':id/shares')
  async list(
    @CurrentUser() user: { userId: string },
    @Param('id') id: string,
  ) {
    const data = await this.noteShareUseCase.list(user.userId, id);
    return { data };
  }

  @Delete(':id/shares/:shareId')
  @HttpCode(200)
  async revoke(
    @CurrentUser() user: { userId: string },
    @Param('id') id: string,
    @Param('shareId') shareId: string,
  ) {
    await this.noteShareUseCase.revoke(user.userId, id, shareId);
    return { success: true };
  }
}
