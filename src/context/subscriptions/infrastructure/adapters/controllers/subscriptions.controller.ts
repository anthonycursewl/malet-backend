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
  DEFAULT_UPCOMING_DAYS,
  SUBSCRIPTION_ICON_MAX_BYTES,
} from '../../../domain/constants';
import { toSubscriptionView } from '../../../domain/subscription-view';
import {
  SUBSCRIPTIONS_USECASE,
  SubscriptionsUseCase,
} from '../../../domain/ports/in/subscriptions.usecase';
import { CreateSubscriptionDto } from '../../../application/dtos/create-subscription.dto';
import { UpdateSubscriptionDto } from '../../../application/dtos/update-subscription.dto';
import { SubscriptionsQueryDto } from '../dtos/subscriptions-query.dto';
import { UpcomingSubscriptionsQueryDto } from '../dtos/upcoming-subscriptions-query.dto';
import { SubscriptionImageSizeFilter } from '../filters/subscription-image-size.filter';

/**
 * Icono de suscripción: **una** imagen por petición, máximo 5 MB. El servidor
 * la reencoda a JPEG con el pipeline `sharp` compartido.
 */
const SUBSCRIPTION_ICON_INTERCEPTOR = FileInterceptor('file', {
  limits: { fileSize: SUBSCRIPTION_ICON_MAX_BYTES },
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

/** Tracker de suscripciones personales. Aislamiento por `user_id` del JWT. */
@Controller('subscriptions')
@UseGuards(JwtAuthGuard)
export class SubscriptionsController {
  constructor(
    @Inject(SUBSCRIPTIONS_USECASE)
    private readonly subscriptionsUseCase: SubscriptionsUseCase,
  ) {}

  @Get()
  @AllowScopes('subscriptions:read')
  async list(
    @CurrentUser() user: { userId: string },
    @Query() query: SubscriptionsQueryDto,
  ) {
    const subscriptions = await this.subscriptionsUseCase.list(
      user.userId,
      query.status,
    );

    return { data: subscriptions.map(toSubscriptionView) };
  }

  /** Suscripciones con borrado lógico, listas para restaurar o purgar. */
  @Get('trash')
  @AllowScopes('subscriptions:read')
  async trash(@CurrentUser() user: { userId: string }) {
    const subscriptions = await this.subscriptionsUseCase.listDeleted(
      user.userId,
    );

    return { data: subscriptions.map(toSubscriptionView) };
  }

  /** Conteos y gasto mensual/anual normalizado de las suscripciones activas. */
  @Get('summary')
  @AllowScopes('subscriptions:read')
  async summary(@CurrentUser() user: { userId: string }) {
    return this.subscriptionsUseCase.summary(user.userId);
  }

  /** Activas, con renovación automática y cobro entre hoy y hoy+`days`. */
  @Get('upcoming')
  @AllowScopes('subscriptions:read')
  async upcoming(
    @CurrentUser() user: { userId: string },
    @Query() query: UpcomingSubscriptionsQueryDto,
  ) {
    const rows = await this.subscriptionsUseCase.upcoming(
      user.userId,
      query.days ?? DEFAULT_UPCOMING_DAYS,
    );

    return {
      data: rows.map(({ subscription, days_until }) => ({
        ...toSubscriptionView(subscription),
        days_until,
      })),
    };
  }

  @Get(':id')
  @AllowScopes('subscriptions:read')
  async detail(
    @CurrentUser() user: { userId: string },
    @Param('id') id: string,
  ) {
    const subscription = await this.subscriptionsUseCase.getById(
      user.userId,
      id,
    );

    return toSubscriptionView(subscription);
  }

  @Post()
  @AllowScopes('subscriptions:write')
  async create(
    @CurrentUser() user: { userId: string },
    @Body() dto: CreateSubscriptionDto,
  ) {
    const subscription = await this.subscriptionsUseCase.create(
      user.userId,
      dto,
    );

    return toSubscriptionView(subscription);
  }

  @Put(':id')
  @AllowScopes('subscriptions:write')
  async update(
    @CurrentUser() user: { userId: string },
    @Param('id') id: string,
    @Body() dto: UpdateSubscriptionDto,
  ) {
    const subscription = await this.subscriptionsUseCase.update(
      user.userId,
      id,
      dto,
    );

    return toSubscriptionView(subscription);
  }

  /** Sube el icono de una suscripción y devuelve `{ url }`. */
  @Post('icon')
  @AllowScopes('subscriptions:write')
  @Throttle({ default: { limit: 10, ttl: 3_600_000 } })
  @UseFilters(SubscriptionImageSizeFilter)
  @UseInterceptors(SUBSCRIPTION_ICON_INTERCEPTOR)
  async uploadIcon(
    @CurrentUser() user: { userId: string },
    @UploadedFile() file?: Express.Multer.File,
  ) {
    if (!file) {
      throw new BadRequestException('The image file is required');
    }
    return this.subscriptionsUseCase.uploadIcon(user.userId, file);
  }

  @Post(':id/mark-charged')
  @AllowScopes('subscriptions:write')
  async markCharged(
    @CurrentUser() user: { userId: string },
    @Param('id') id: string,
  ) {
    const subscription = await this.subscriptionsUseCase.markCharged(
      user.userId,
      id,
    );

    return toSubscriptionView(subscription);
  }

  @Delete(':id')
  @AllowScopes('subscriptions:write')
  async softDelete(
    @CurrentUser() user: { userId: string },
    @Param('id') id: string,
  ) {
    const subscription = await this.subscriptionsUseCase.softDelete(
      user.userId,
      id,
    );

    return toSubscriptionView(subscription);
  }

  @Put(':id/restore')
  @AllowScopes('subscriptions:write')
  async restore(
    @CurrentUser() user: { userId: string },
    @Param('id') id: string,
  ) {
    const subscription = await this.subscriptionsUseCase.restore(
      user.userId,
      id,
    );

    return toSubscriptionView(subscription);
  }

  @Delete(':id/hard')
  @AllowScopes('subscriptions:write')
  async hardDelete(
    @CurrentUser() user: { userId: string },
    @Param('id') id: string,
  ) {
    await this.subscriptionsUseCase.hardDelete(user.userId, id);
    return { success: true };
  }
}
