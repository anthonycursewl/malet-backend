import { Module } from '@nestjs/common';
import { PrismaModule } from 'src/prisma.module';
import { WalletModule } from 'src/context/wallet/wallet.module';
import { SubscriptionsModule } from 'src/context/subscriptions/subscriptions.module';
import { NotesModule } from 'src/context/notes/notes.module';
import { AI_PROVIDER_CONFIG_REPOSITORY } from 'src/context/ai/domain/ports/out/ai-provider-config.repository';
import { AI_USAGE_REPOSITORY } from 'src/context/ai/domain/ports/out/ai-usage.repository';
import { SECRET_CIPHER_PORT } from 'src/context/ai/domain/ports/out/secret-cipher.port';
import { LLM_PROVIDER_FACTORY } from 'src/context/ai/domain/ports/out/llm-provider.port';
import { AI_TOOLS } from 'src/context/ai/domain/ports/out/ai-tool.port';
import { AI_CHAT_USECASE } from 'src/context/ai/domain/ports/in/ai-chat.usecase';
import { AI_PROVIDERS_USECASE } from 'src/context/ai/domain/ports/in/ai-providers.usecase';
import { AiProviderConfigRepositoryAdapter } from 'src/context/ai/infrastructure/persistence/ai-provider-config.repository.adapter';
import { AiUsageRepositoryAdapter } from 'src/context/ai/infrastructure/persistence/ai-usage.repository.adapter';
import { AesSecretCipherAdapter } from 'src/context/ai/infrastructure/crypto/aes-secret-cipher.adapter';
import { OpenAiCompatibleProviderFactory } from 'src/context/ai/infrastructure/providers/openai-compatible.provider';
import { AiChatController } from 'src/context/ai/infrastructure/adapters/controllers/ai-chat.controller';
import { AiProvidersController } from 'src/context/ai/infrastructure/adapters/controllers/ai-providers.controller';
import { ProviderRegistryService } from 'src/context/ai/application/harness/provider-registry.service';
import { ToolRegistryService } from 'src/context/ai/application/harness/tool-registry.service';
import { PromptBuilderService } from 'src/context/ai/application/harness/prompt-builder.service';
import { AiUsageService } from 'src/context/ai/application/harness/ai-usage.service';
import { HarnessService } from 'src/context/ai/application/harness/harness.service';
import { AiChatService } from 'src/context/ai/application/ai-chat.service';
import { AiProvidersService } from 'src/context/ai/application/ai-providers.service';
import { AiConfigService } from 'src/context/ai/application/ai-config.service';
import { AiUrlPolicy } from 'src/context/ai/application/policies/ai-url-policy';
import { GetAccountsTool } from 'src/context/ai/application/tools/get-accounts.tool';
import { GetSubscriptionsTool } from 'src/context/ai/application/tools/get-subscriptions.tool';
import { GetUpcomingChargesTool } from 'src/context/ai/application/tools/get-upcoming-charges.tool';
import { SearchNotesTool } from 'src/context/ai/application/tools/search-notes.tool';

const OPENAI_COMPATIBLE_KINDS = [
  'openai',
  'gemini',
  'anthropic',
  'openrouter',
  'groq',
  'ollama',
  'openai-compatible',
] as const;

@Module({
  imports: [PrismaModule, WalletModule, SubscriptionsModule, NotesModule],
  controllers: [AiChatController, AiProvidersController],
  providers: [
    {
      provide: AI_PROVIDER_CONFIG_REPOSITORY,
      useClass: AiProviderConfigRepositoryAdapter,
    },
    {
      provide: AI_USAGE_REPOSITORY,
      useClass: AiUsageRepositoryAdapter,
    },
    {
      provide: SECRET_CIPHER_PORT,
      useClass: AesSecretCipherAdapter,
    },
    {
      provide: LLM_PROVIDER_FACTORY,
      useFactory: () =>
        OPENAI_COMPATIBLE_KINDS.map(
          (kind) => new OpenAiCompatibleProviderFactory(kind),
        ),
    },
    GetAccountsTool,
    GetSubscriptionsTool,
    GetUpcomingChargesTool,
    SearchNotesTool,
    {
      provide: AI_TOOLS,
      useFactory: (
        accounts: GetAccountsTool,
        subscriptions: GetSubscriptionsTool,
        upcoming: GetUpcomingChargesTool,
        notes: SearchNotesTool,
      ) => [accounts, subscriptions, upcoming, notes],
      inject: [
        GetAccountsTool,
        GetSubscriptionsTool,
        GetUpcomingChargesTool,
        SearchNotesTool,
      ],
    },
    ToolRegistryService,
    ProviderRegistryService,
    AiConfigService,
    AiUrlPolicy,
    PromptBuilderService,
    AiUsageService,
    HarnessService,
    {
      provide: AI_CHAT_USECASE,
      useClass: AiChatService,
    },
    {
      provide: AI_PROVIDERS_USECASE,
      useClass: AiProvidersService,
    },
  ],
  exports: [AI_CHAT_USECASE, AI_PROVIDERS_USECASE],
})
export class AiModule {}
