import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Post,
  Put,
  Query,
  UploadedFile,
  UseFilters,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from 'src/auth/jwt-auth.guard';
import { CurrentUser } from 'src/auth/decorators/current-user.decorator';
import { AllowScopes } from 'src/auth/decorators/api-scopes.decorator';
import {
  DEFAULT_NOTES_TAKE,
  NOTE_IMAGE_MAX_BYTES,
} from '../../../domain/constants';
import { NoteImageSizeFilter } from '../filters/note-image-size.filter';
import {
  NOTES_USECASE,
  NotesUseCase,
} from '../../../domain/ports/in/notes.usecase';
import { CreateNoteDto } from '../../../application/dtos/create-note.dto';
import { UpdateNoteDto } from '../../../application/dtos/update-note.dto';
import { NotesQueryDto } from '../dtos/notes-query.dto';
import { LinkTargetsQueryDto } from '../dtos/link-targets-query.dto';
import { TrashQueryDto } from '../dtos/trash-query.dto';
import { BulkNoteIdsDto } from '../dtos/bulk-note-ids.dto';

/**
 * Imagen de una nota: **una** por petición, máximo 5 MB. El servidor la
 * reencoda a JPEG con el pipeline `sharp` compartido.
 */
const NOTE_IMAGE_INTERCEPTOR = FileInterceptor('file', {
  limits: { fileSize: NOTE_IMAGE_MAX_BYTES },
  fileFilter: (_req, file, callback) => {
    if (!file.mimetype.match(/^image\/(jpe?g|png|gif|webp)$/i)) {
      return callback(
        new BadRequestException(
          'Only image files are allowed (jpg, jpeg, png, webp, gif)',
        ),
        false,
      );
    }
    callback(null, true);
  },
});

/** Notas personales en Markdown. Aislamiento por `user_id` del JWT. */
@Controller('notes')
@UseGuards(JwtAuthGuard)
export class NotesController {
  constructor(
    @Inject(NOTES_USECASE)
    private readonly notesUseCase: NotesUseCase,
  ) {}

  /** Lista liviana: extracto en vez del contenido completo. */
  @Get()
  @AllowScopes('notes:read')
  async list(
    @CurrentUser() user: { userId: string },
    @Query() query: NotesQueryDto,
  ) {
    const take = query.take ?? DEFAULT_NOTES_TAKE;
    const results = await this.notesUseCase.list({
      user_id: user.userId,
      take,
      cursor: query.cursor,
      search: query.search,
    });

    const nextCursor =
      results.length === take ? results[results.length - 1].getId() : null;

    return {
      data: results.map((note) => note.toSummary()),
      nextCursor,
    };
  }

  @Post()
  @AllowScopes('notes:write')
  async create(
    @CurrentUser() user: { userId: string },
    @Body() dto: CreateNoteDto,
  ) {
    const note = await this.notesUseCase.create(user.userId, dto);
    return note.toPrimitives();
  }

  /**
   * Sube una imagen para insertar en una nota con Markdown.
   * Devuelve una URL **absoluta** (CDN/S3) lista para usar en la nota y en la
   * página pública. Campo multipart: `file`.
   */
  @Post('images')
  @AllowScopes('notes:write')
  @Throttle({ default: { limit: 10, ttl: 3_600_000 } })
  @UseFilters(NoteImageSizeFilter)
  @UseInterceptors(NOTE_IMAGE_INTERCEPTOR)
  async uploadImage(
    @CurrentUser() user: { userId: string },
    @UploadedFile() file?: Express.Multer.File,
  ) {
    if (!file) {
      throw new BadRequestException('The image file is required');
    }
    return this.notesUseCase.uploadImage(user.userId, file);
  }

  /** Mapa completo de conocimiento (nodos y aristas). */
  @Get('graph')
  @AllowScopes('notes:read')
  async graph(@CurrentUser() user: { userId: string }) {
    return this.notesUseCase.graph(user.userId);
  }

  /** Picker liviano para enlazar notas con `[[`. */
  @Get('link-targets')
  @AllowScopes('notes:read')
  async linkTargets(
    @CurrentUser() user: { userId: string },
    @Query() query: LinkTargetsQueryDto,
  ) {
    const targets = await this.notesUseCase.linkTargets(
      user.userId,
      query.search,
      query.take ?? DEFAULT_NOTES_TAKE,
      query.exclude_id,
    );
    return { data: targets };
  }

  /**
   * Papelera: notas eliminadas del usuario, con la misma proyección liviana
   * y paginación keyset que `GET /notes`. Debe declararse antes de `:ref`.
   */
  @Get('trash')
  @AllowScopes('notes:read')
  async trash(
    @CurrentUser() user: { userId: string },
    @Query() query: TrashQueryDto,
  ) {
    const take = query.take ?? DEFAULT_NOTES_TAKE;
    const results = await this.notesUseCase.listTrash({
      user_id: user.userId,
      take,
      cursor: query.cursor,
    });

    const nextCursor =
      results.length === take ? results[results.length - 1].getId() : null;

    return {
      data: results.map((note) => note.toSummary()),
      nextCursor,
    };
  }

  /**
   * Borrado lógico masivo. Los ids de otro usuario o inexistentes se ignoran
   * silenciosamente (`deleted` solo cuenta las notas activas del usuario).
   */
  @Post('bulk-delete')
  @AllowScopes('notes:write')
  async bulkDelete(
    @CurrentUser() user: { userId: string },
    @Body() dto: BulkNoteIdsDto,
  ) {
    return this.notesUseCase.bulkDelete(user.userId, dto.ids);
  }

  /** Restauración masiva desde la papelera; ignora ids ajenos/inexistentes. */
  @Post('bulk-restore')
  @AllowScopes('notes:write')
  async bulkRestore(
    @CurrentUser() user: { userId: string },
    @Body() dto: BulkNoteIdsDto,
  ) {
    return this.notesUseCase.bulkRestore(user.userId, dto.ids);
  }

  @Get(':ref')
  @AllowScopes('notes:read')
  async detail(
    @CurrentUser() user: { userId: string },
    @Param('ref') ref: string,
  ) {
    const { note, links, backlinks } = await this.notesUseCase.getDetail(
      user.userId,
      ref,
    );

    return {
      ...note.toPrimitives(),
      links,
      backlinks: backlinks.map((backlink) => backlink.toSummary()),
    };
  }

  @Put(':ref')
  @AllowScopes('notes:write')
  async update(
    @CurrentUser() user: { userId: string },
    @Param('ref') ref: string,
    @Body() dto: UpdateNoteDto,
  ) {
    const note = await this.notesUseCase.update(user.userId, ref, dto);
    return note.toPrimitives();
  }

  @Delete(':ref')
  @AllowScopes('notes:write')
  async softDelete(
    @CurrentUser() user: { userId: string },
    @Param('ref') ref: string,
  ) {
    const note = await this.notesUseCase.softDelete(user.userId, ref);
    return note.toPrimitives();
  }

  @Put(':ref/restore')
  @AllowScopes('notes:write')
  async restore(
    @CurrentUser() user: { userId: string },
    @Param('ref') ref: string,
  ) {
    const note = await this.notesUseCase.restore(user.userId, ref);
    return note.toPrimitives();
  }

  @Delete(':ref/hard')
  @AllowScopes('notes:write')
  async hardDelete(
    @CurrentUser() user: { userId: string },
    @Param('ref') ref: string,
  ) {
    await this.notesUseCase.hardDelete(user.userId, ref);
    return { success: true };
  }
}
