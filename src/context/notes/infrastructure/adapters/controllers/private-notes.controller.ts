import { Controller, Get, Inject, Param, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from 'src/auth/decorators/current-user.decorator';
import { JwtAuthGuard } from 'src/auth/jwt-auth.guard';
import {
  NOTE_SHARE_USECASE,
  NoteShareUseCase,
} from '../../../domain/ports/in/note-share.usecase';

/**
 * Vista de artículo privado. `by-id` exige JWT (dueño o usuario invitado);
 * el token de enlace es público pero opaco y limitado por IP.
 */
@Controller('private/notes')
export class PrivateNotesController {
  constructor(
    @Inject(NOTE_SHARE_USECASE)
    private readonly noteShareUseCase: NoteShareUseCase,
  ) {}

  @Get('by-id/:ref')
  @UseGuards(JwtAuthGuard)
  async getForUser(
    @CurrentUser() user: { userId: string },
    @Param('ref') ref: string,
  ) {
    return this.noteShareUseCase.getForUser(user.userId, ref);
  }

  /** 60 lecturas/min por IP; el 404 es uniforme para cualquier token inválido. */
  @Get(':token')
  @Throttle({
    default: { limit: 60, ttl: 60_000 },
    long: { limit: 600, ttl: 3_600_000 },
  })
  async getByToken(@Param('token') token: string) {
    return this.noteShareUseCase.getByToken(token);
  }
}
