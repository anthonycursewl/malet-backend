import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from 'src/auth/jwt-auth.guard';
import { CurrentUser } from 'src/auth/decorators/current-user.decorator';
import {
  AI_PROVIDERS_USECASE,
  type AiProvidersUseCase,
} from 'src/context/ai/domain/ports/in/ai-providers.usecase';
import {
  AiConnectProviderDto,
  AiUpdateProviderDto,
} from 'src/context/ai/infrastructure/adapters/dtos/ai.dto';

@Controller('ai/providers')
@UseGuards(JwtAuthGuard)
export class AiProvidersController {
  constructor(
    @Inject(AI_PROVIDERS_USECASE)
    private readonly providers: AiProvidersUseCase,
  ) {}

  @Get()
  async list(@CurrentUser() user: { userId: string }) {
    return this.providers.list(user.userId);
  }

  @Get('catalog')
  catalog() {
    return { data: this.providers.catalog() };
  }

  @Post()
  async connect(
    @CurrentUser() user: { userId: string },
    @Body() dto: AiConnectProviderDto,
  ) {
    return this.providers.connect(user.userId, {
      provider: dto.provider,
      format: dto.format,
      label: dto.label,
      apiKey: dto.apiKey,
      model: dto.model,
      baseUrl: dto.baseUrl,
      isDefault: dto.isDefault,
    });
  }

  @Patch(':id')
  async update(
    @CurrentUser() user: { userId: string },
    @Param('id') id: string,
    @Body() dto: AiUpdateProviderDto,
  ) {
    return this.providers.update(user.userId, id, dto);
  }

  @Delete(':id')
  async remove(
    @CurrentUser() user: { userId: string },
    @Param('id') id: string,
  ) {
    await this.providers.remove(user.userId, id);
    return { success: true };
  }

  @Post(':id/test')
  async test(@CurrentUser() user: { userId: string }, @Param('id') id: string) {
    return this.providers.test(user.userId, id);
  }

  @Get(':id/models')
  async models(
    @CurrentUser() user: { userId: string },
    @Param('id') id: string,
  ) {
    return { data: await this.providers.models(user.userId, id) };
  }
}
