import {
  Body,
  Controller,
  Post,
  Get,
  UseGuards,
  Param,
  Put,
  Delete,
  BadRequestException,
  Query,
} from '@nestjs/common';
import { TransactionTagService } from '../../../application/transaction-tag.service';
import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsArray,
  ArrayMaxSize,
  IsHexColor,
  MaxLength,
} from 'class-validator';
import { JwtAuthGuard } from 'src/auth/jwt-auth.guard';
import { CurrentUser } from 'src/auth/decorators/current-user.decorator';

const HEX_COLOR_PATTERN = /^#[0-9a-f]{3}([0-9a-f]{3})?$/;

/** Normaliza un color hexadecimal y falla si no tiene un formato válido. */
function normalizeHexColor(value: string, field: string): string {
  const normalized = value.trim().toLowerCase();
  if (!HEX_COLOR_PATTERN.test(normalized)) {
    throw new BadRequestException(
      `${field} must be a hex color starting with # and lowercase`,
    );
  }
  return normalized;
}

/**
 * Normaliza la paleta de una etiqueta (máximo 4 colores). Acepta tanto
 * `palette` como `available_colors`, que son alias usados por la app.
 */
function normalizePalette(source?: string[]): string[] | undefined {
  if (source === undefined) return undefined;
  if (!Array.isArray(source)) {
    throw new BadRequestException(
      'available_colors must be an array of strings',
    );
  }
  if (source.length > 4) {
    throw new BadRequestException(
      'available_colors must have at most 4 colors',
    );
  }

  return source.map((color) =>
    normalizeHexColor(String(color), 'Each color in available_colors'),
  );
}

class CreateTagDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name: string;

  @IsOptional()
  @IsHexColor()
  color?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @ArrayMaxSize(4)
  available_colors?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @ArrayMaxSize(4)
  palette?: string[]; // compat con frontend que envía 'palette'
}

class UpdateTagDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @IsHexColor()
  color?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @ArrayMaxSize(4)
  available_colors?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @ArrayMaxSize(4)
  palette?: string[];
}

class AssignTagsDto {
  @IsArray()
  @IsString({ each: true })
  @ArrayMaxSize(20)
  tagIds: string[];
}

@Controller('tags')
@UseGuards(JwtAuthGuard)
export class TransactionTagController {
  constructor(private readonly tagService: TransactionTagService) {}

  @Post()
  async create(
    @CurrentUser() user: { userId: string; email: string },
    @Body() dto: CreateTagDto,
  ) {
    const normalizedColor = dto.color
      ? normalizeHexColor(dto.color, 'Color')
      : undefined;
    // `palette` y `available_colors` son alias: el frontend usa el primero.
    const normalizedAvailableColors = normalizePalette(
      dto.palette ?? dto.available_colors,
    );

    const tag = await this.tagService.createTag({
      name: dto.name,
      color: normalizedColor,
      userId: user.userId,
      available_colors: normalizedAvailableColors,
    });
    return tag.toPrimitives();
  }

  @Get()
  async getAll(
    @CurrentUser() user: { userId: string; email: string },
    @Query('take') take?: string,
    @Query('cursor') cursor?: string,
  ) {
    if (take) {
      const takeNum = Math.min(parseInt(take, 10) || 20, 50);
      const result = await this.tagService.getUserTagsPaginated(
        user.userId,
        takeNum,
        cursor,
      );
      return {
        data: result.data.map((tag) => tag.toPrimitives()),
        nextCursor: result.nextCursor,
      };
    }

    const tags = await this.tagService.getUserTags(user.userId);
    return tags.map((tag) => tag.toPrimitives());
  }

  @Get(':id')
  async getById(
    @CurrentUser() user: { userId: string; email: string },
    @Param('id') id: string,
  ) {
    const tag = await this.tagService.getTagById(id, user.userId);
    if (!tag) {
      return { error: 'Tag not found' };
    }
    return tag.toPrimitives();
  }

  @Put(':id')
  async update(
    @CurrentUser() user: { userId: string; email: string },
    @Param('id') id: string,
    @Body() dto: UpdateTagDto,
  ) {
    const normalizedColor = dto.color
      ? normalizeHexColor(dto.color, 'Color')
      : undefined;
    const normalizedPalette = normalizePalette(
      dto.palette ?? dto.available_colors,
    );

    const tag = await this.tagService.updateTag({
      id,
      name: dto.name,
      color: normalizedColor,
      palette: normalizedPalette,
      userId: user.userId,
    });
    return tag.toPrimitives();
  }

  @Delete(':id')
  async delete(
    @CurrentUser() user: { userId: string; email: string },
    @Param('id') id: string,
  ) {
    await this.tagService.deleteTag(id, user.userId);
    return { success: true };
  }

  @Post(':id/transactions/:transactionId')
  async assignToTransaction(
    @CurrentUser() user: { userId: string; email: string },
    @Param('transactionId') transactionId: string,
    @Param('id') tagId: string,
  ) {
    await this.tagService.assignTagsToTransaction({
      transactionId,
      tagIds: [tagId],
      userId: user.userId,
    });
    return { success: true };
  }

  @Post('transactions/:transactionId')
  async assignMultipleToTransaction(
    @CurrentUser() user: { userId: string; email: string },
    @Param('transactionId') transactionId: string,
    @Body() dto: AssignTagsDto,
  ) {
    await this.tagService.assignTagsToTransaction({
      transactionId,
      tagIds: dto.tagIds,
      userId: user.userId,
    });
    return { success: true };
  }

  @Delete(':tagId/transactions/:transactionId')
  async removeFromTransaction(
    @CurrentUser() user: { userId: string; email: string },
    @Param('transactionId') transactionId: string,
    @Param('tagId') tagId: string,
  ) {
    await this.tagService.removeTagFromTransaction(
      transactionId,
      tagId,
      user.userId,
    );
    return { success: true };
  }

  @Get('transactions/:transactionId')
  async getTransactionTags(
    @CurrentUser() user: { userId: string; email: string },
    @Param('transactionId') transactionId: string,
  ) {
    const tags = await this.tagService.getTransactionTags(
      transactionId,
      user.userId,
    );
    return tags.map((tag) => tag.toPrimitives());
  }
}
