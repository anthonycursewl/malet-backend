import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  isAiApiFormat,
  isAiProviderKind,
  type AiApiFormat,
  type AiProviderConfig,
  type AiProviderConfigWithSecret,
  type AiProviderKind,
} from 'src/context/ai/domain/types';
import { AiError } from 'src/context/ai/domain/errors';
import type {
  AiProvidersList,
  AiProvidersUseCase,
  ConnectProviderInput,
  UpdateProviderInput,
} from 'src/context/ai/domain/ports/in/ai-providers.usecase';
import {
  AI_PROVIDER_CONFIG_REPOSITORY,
  type AiProviderConfigRepository,
} from 'src/context/ai/domain/ports/out/ai-provider-config.repository';
import {
  SECRET_CIPHER_PORT,
  type SecretCipherPort,
} from 'src/context/ai/domain/ports/out/secret-cipher.port';
import { ProviderRegistryService } from 'src/context/ai/application/harness/provider-registry.service';
import { AiConfigService } from 'src/context/ai/application/ai-config.service';
import { AiUrlPolicy } from 'src/context/ai/application/policies/ai-url-policy';

@Injectable()
export class AiProvidersService implements AiProvidersUseCase {
  constructor(
    @Inject(AI_PROVIDER_CONFIG_REPOSITORY)
    private readonly configs: AiProviderConfigRepository,
    @Inject(SECRET_CIPHER_PORT)
    private readonly cipher: SecretCipherPort,
    private readonly providers: ProviderRegistryService,
    private readonly config: AiConfigService,
    private readonly urlPolicy: AiUrlPolicy,
  ) {}

  async list(userId: string): Promise<AiProvidersList> {
    return {
      catalog: this.catalog(),
      connections: await this.configs.list(userId),
    };
  }

  catalog() {
    return this.providers.catalog();
  }

  async connect(
    userId: string,
    input: ConnectProviderInput,
  ): Promise<AiProviderConfig> {
    const provider = this.assertProvider(input.provider);
    const format = this.resolveFormat(provider, input.format);
    const apiKey = this.requireApiKey(input.apiKey);
    const model = input.model?.trim() || this.defaultModelFor(provider, format);
    const baseUrl = this.urlPolicy.resolve(
      provider,
      input.baseUrl,
      this.defaultBaseUrlFor(provider, format),
    );
    const existing = await this.configs.list(userId);
    const label = this.uniqueLabel(
      existing,
      input.label?.trim() || this.labelFor(provider),
    );
    const isDefault = input.isDefault === true || existing.length === 0;

    const created = await this.configs.create({
      userId,
      provider,
      format,
      label,
      model,
      baseUrl,
      isDefault,
      secret: this.encryptApiKey(apiKey),
    });
    return this.toPublic(created);
  }

  async update(
    userId: string,
    id: string,
    input: UpdateProviderInput,
  ): Promise<AiProviderConfig> {
    const current = await this.getOrThrow(userId, id);
    const apiKey =
      input.apiKey !== undefined ? this.requireApiKey(input.apiKey) : undefined;

    if (input.label !== undefined && !input.label.trim()) {
      throw new BadRequestException('El nombre no puede estar vacío.');
    }
    if (input.model !== undefined && !input.model.trim()) {
      throw new BadRequestException('El modelo no puede estar vacío.');
    }
    if (input.label !== undefined) {
      const existing = await this.configs.list(userId);
      this.assertLabelAvailable(existing, input.label.trim(), id);
    }

    const format =
      input.format !== undefined
        ? this.resolveFormat(current.provider, input.format)
        : current.format;
    const formatChanged = format !== current.format;
    const model =
      input.model !== undefined
        ? input.model.trim()
        : formatChanged
          ? this.defaultModelFor(current.provider, format)
          : undefined;

    let baseUrl: string | undefined;
    if (input.baseUrl !== undefined) {
      baseUrl = this.urlPolicy.resolve(
        current.provider,
        input.baseUrl,
        current.baseUrl || this.defaultBaseUrlFor(current.provider, format),
      );
    } else if (formatChanged) {
      baseUrl =
        this.defaultBaseUrlFor(current.provider, format) ||
        current.baseUrl ||
        undefined;
      if (!baseUrl) {
        throw new BadRequestException(
          'La URL base es obligatoria para este formato.',
        );
      }
    }

    const updated = await this.configs.update(userId, id, {
      ...(input.label !== undefined ? { label: input.label.trim() } : {}),
      ...(model !== undefined ? { model } : {}),
      ...(input.format !== undefined ? { format } : {}),
      ...(baseUrl !== undefined ? { baseUrl } : {}),
      ...(input.isDefault !== undefined ? { isDefault: input.isDefault } : {}),
      ...(apiKey ? { secret: this.encryptApiKey(apiKey) } : {}),
    });

    if (current.isDefault && input.isDefault === false) {
      await this.promoteAnother(userId, id);
    }

    return this.toPublic(updated);
  }

  async remove(userId: string, id: string): Promise<void> {
    const current = await this.getOrThrow(userId, id);
    await this.configs.remove(userId, id);
    if (current.isDefault) {
      await this.promoteAnother(userId, id);
    }
  }

  async test(userId: string, id: string) {
    try {
      return await this.providers.testConnection(userId, id);
    } catch (error) {
      return {
        ok: false,
        error: (error as Error)?.message ?? 'No se pudo probar la conexión',
      };
    }
  }

  async models(userId: string, id: string) {
    try {
      return await this.providers.modelsForConfig(userId, id);
    } catch (error) {
      if (error instanceof AiError && error.code === 'AI_NOT_CONFIGURED') {
        throw error;
      }
      return [];
    }
  }

  private async getOrThrow(
    userId: string,
    id: string,
  ): Promise<AiProviderConfigWithSecret> {
    const config = await this.configs.get(userId, id);
    if (!config) {
      throw new NotFoundException('Conexión de IA no encontrada');
    }
    return config;
  }

  private async promoteAnother(userId: string, excludeId: string) {
    const remaining = await this.configs.list(userId);
    const next = remaining.find((config) => config.id !== excludeId);
    if (next) await this.configs.setDefault(userId, next.id);
  }

  private assertProvider(value: string): AiProviderKind {
    if (!isAiProviderKind(value)) {
      throw new BadRequestException(`Proveedor no soportado: ${value}`);
    }
    if (!this.providers.getCatalogItem(value)) {
      throw new BadRequestException(`Proveedor no soportado: ${value}`);
    }
    return value;
  }

  private resolveFormat(provider: AiProviderKind, value?: string): AiApiFormat {
    const catalog = this.providers.getCatalogItem(provider);
    if (!catalog) {
      throw new BadRequestException(`Proveedor no soportado: ${provider}`);
    }
    const raw = value?.trim() || catalog.defaultFormat;
    if (!isAiApiFormat(raw) || !catalog.formats.includes(raw)) {
      throw new BadRequestException(
        `El proveedor ${catalog.label} no soporta el formato ${raw}.`,
      );
    }
    return raw;
  }

  private requireApiKey(value: string | undefined): string {
    const apiKey = value?.trim();
    if (!apiKey) {
      throw new BadRequestException('La API key es obligatoria.');
    }
    if (apiKey.length < 4) {
      throw new BadRequestException('La API key no es válida.');
    }
    return apiKey;
  }

  private encryptApiKey(apiKey: string) {
    try {
      return this.cipher.encrypt(apiKey);
    } catch {
      throw new ServiceUnavailableException(
        'El almacenamiento seguro de API keys no está configurado.',
      );
    }
  }

  private assertLabelAvailable(
    configs: AiProviderConfig[],
    label: string,
    excludeId?: string,
  ): void {
    const normalized = label.trim().toLowerCase();
    if (
      configs.some(
        (config) =>
          config.id !== excludeId && config.label.toLowerCase() === normalized,
      )
    ) {
      throw new ConflictException(
        'Ya existe una conexión con ese nombre. Usa otro label.',
      );
    }
  }

  private uniqueLabel(configs: AiProviderConfig[], base: string): string {
    const taken = new Set(configs.map((config) => config.label.toLowerCase()));
    if (!taken.has(base.toLowerCase())) return base;
    for (let index = 2; index < 100; index += 1) {
      const candidate = `${base} ${index}`;
      if (!taken.has(candidate.toLowerCase())) return candidate;
    }
    return `${base} ${Date.now()}`;
  }

  private labelFor(provider: AiProviderKind): string {
    return this.providers.getCatalogItem(provider)?.label ?? 'Proveedor de IA';
  }

  private defaultModelFor(
    provider: AiProviderKind,
    format: AiApiFormat,
  ): string {
    const catalog = this.providers.getCatalogItem(provider);
    return (
      catalog?.defaultModels?.[format] ??
      catalog?.defaultModel ??
      this.config.defaultModel
    );
  }

  private defaultBaseUrlFor(
    provider: AiProviderKind,
    format: AiApiFormat,
  ): string {
    const catalog = this.providers.getCatalogItem(provider);
    return catalog?.baseUrls[format] ?? catalog?.defaultBaseUrl ?? '';
  }

  private toPublic(config: AiProviderConfigWithSecret): AiProviderConfig {
    const { secret: _secret, ...publicConfig } = config;
    return publicConfig;
  }
}
