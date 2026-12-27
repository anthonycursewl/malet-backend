import { Module } from '@nestjs/common';
import { PrismaModule } from 'src/prisma.module';
import { WalletModule } from 'src/context/wallet/wallet.module';
import { SubscriptionsModule } from 'src/context/subscriptions/subscriptions.module';
import { NotesModule } from 'src/context/notes/notes.module';
import { AI_PROVIDER_CONFIG_REPOSITORY } from 'src/context/ai/domain/ports/out/ai-provider-config.repository';
import { AI_USAGE_REPOSITORY } from 'src/context/ai/domain/ports/out/ai-usage.repository';
import { AI_RUN_REPOSITORY } from 'src/context/ai/domain/ports/out/ai-run.repository';
import { AI_RUN_MESSAGE_REPOSITORY } from 'src/context/ai/domain/ports/out/ai-run-message.repository';
import { AI_APPROVAL_REPOSITORY } from 'src/context/ai/domain/ports/out/ai-approval.repository';
import { AI_CONVERSATION_REPOSITORY } from 'src/context/ai/domain/ports/out/ai-conversation.repository';
import { AI_FEEDBACK_REPOSITORY } from 'src/context/ai/domain/ports/out/ai-feedback.repository';
import { SECRET_CIPHER_PORT } from 'src/context/ai/domain/ports/out/secret-cipher.port';
import { LLM_PROVIDER_FACTORY } from 'src/context/ai/domain/ports/out/llm-provider.port';
import { AI_TOOLS } from 'src/context/ai/domain/ports/out/ai-tool.port';
import { AI_CHAT_USECASE } from 'src/context/ai/domain/ports/in/ai-chat.usecase';
import { AI_PROVIDERS_USECASE } from 'src/context/ai/domain/ports/in/ai-providers.usecase';
import { AI_RUNS_USECASE } from 'src/context/ai/domain/ports/in/ai-runs.usecase';
import { AI_CONVERSATIONS_USECASE } from 'src/context/ai/domain/ports/in/ai-conversations.usecase';
import { AI_FEEDBACK_USECASE } from 'src/context/ai/domain/ports/in/ai-feedback.usecase';
import { AiProviderConfigRepositoryAdapter } from 'src/context/ai/infrastructure/persistence/ai-provider-config.repository.adapter';
import { AiUsageRepositoryAdapter } from 'src/context/ai/infrastructure/persistence/ai-usage.repository.adapter';
import { AiRunRepositoryAdapter } from 'src/context/ai/infrastructure/persistence/ai-run.repository.adapter';
import { AiRunMessageRepositoryAdapter } from 'src/context/ai/infrastructure/persistence/ai-run-message.repository.adapter';
import { AiApprovalRepositoryAdapter } from 'src/context/ai/infrastructure/persistence/ai-approval.repository.adapter';
import { AiConversationRepositoryAdapter } from 'src/context/ai/infrastructure/persistence/ai-conversation.repository.adapter';
import { AiFeedbackRepositoryAdapter } from 'src/context/ai/infrastructure/persistence/ai-feedback.repository.adapter';
import { AesSecretCipherAdapter } from 'src/context/ai/infrastructure/crypto/aes-secret-cipher.adapter';
import { OpenAiCompatibleProviderFactory } from 'src/context/ai/infrastructure/providers/openai-compatible.provider';
import { AnthropicProviderFactory } from 'src/context/ai/infrastructure/providers/anthropic.provider';
import { AiChatController } from 'src/context/ai/infrastructure/adapters/controllers/ai-chat.controller';
import { AiRunsController } from 'src/context/ai/infrastructure/adapters/controllers/ai-runs.controller';
import { AiConversationsController } from 'src/context/ai/infrastructure/adapters/controllers/ai-conversations.controller';
import { AiProvidersController } from 'src/context/ai/infrastructure/adapters/controllers/ai-providers.controller';
import { AiFeedbackController } from 'src/context/ai/infrastructure/adapters/controllers/ai-feedback.controller';
import { ProviderRegistryService } from 'src/context/ai/application/harness/provider-registry.service';
import { ToolRegistryService } from 'src/context/ai/application/harness/tool-registry.service';
import { PromptBuilderService } from 'src/context/ai/application/harness/prompt-builder.service';
import { AiUsageService } from 'src/context/ai/application/harness/ai-usage.service';
import { HarnessService } from 'src/context/ai/application/harness/harness.service';
import { AiChatService } from 'src/context/ai/application/ai-chat.service';
import { AiRunsService } from 'src/context/ai/application/ai-runs.service';
import { AiConversationsService } from 'src/context/ai/application/ai-conversations.service';
import { AiProvidersService } from 'src/context/ai/application/ai-providers.service';
import { AiFeedbackService } from 'src/context/ai/application/ai-feedback.service';
import { AiConfigService } from 'src/context/ai/application/ai-config.service';
import { AiUrlPolicy } from 'src/context/ai/application/policies/ai-url-policy';
import { GetAccountsTool } from 'src/context/ai/application/tools/get-accounts.tool';
import { GetSubscriptionsTool } from 'src/context/ai/application/tools/get-subscriptions.tool';
import { GetUpcomingChargesTool } from 'src/context/ai/application/tools/get-upcoming-charges.tool';
import { SearchNotesTool } from 'src/context/ai/application/tools/search-notes.tool';

@Module({
  imports: [PrismaModule, WalletModule, SubscriptionsModule, NotesModule],
  controllers: [
    AiChatController,
    AiRunsController,
    AiConversationsController,
    AiProvidersController,
    AiFeedbackController,
  ],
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
      provide: AI_RUN_REPOSITORY,
      useClass: AiRunRepositoryAdapter,
    },
    {
      provide: AI_RUN_MESSAGE_REPOSITORY,
      useClass: AiRunMessageRepositoryAdapter,
    },
    {
      provide: AI_APPROVAL_REPOSITORY,
      useClass: AiApprovalRepositoryAdapter,
    },
    {
      provide: AI_CONVERSATION_REPOSITORY,
      useClass: AiConversationRepositoryAdapter,
    },
    {
      provide: AI_FEEDBACK_REPOSITORY,
      useClass: AiFeedbackRepositoryAdapter,
    },
    {
      provide: SECRET_CIPHER_PORT,
      useClass: AesSecretCipherAdapter,
    },
    {
      provide: LLM_PROVIDER_FACTORY,
      useFactory: () => [
        new OpenAiCompatibleProviderFactory(),
        new AnthropicProviderFactory(),
      ],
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
      provide: AI_RUNS_USECASE,
      useClass: AiRunsService,
    },
    {
      provide: AI_PROVIDERS_USECASE,
      useClass: AiProvidersService,
    },
    {
      provide: AI_CONVERSATIONS_USECASE,
      useClass: AiConversationsService,
    },
    {
      provide: AI_FEEDBACK_USECASE,
      useClass: AiFeedbackService,
    },
  ],
  exports: [
    AI_CHAT_USECASE,
    AI_RUNS_USECASE,
    AI_PROVIDERS_USECASE,
    AI_CONVERSATIONS_USECASE,
    AI_FEEDBACK_USECASE,
  ],
})
export class AiModule {}
