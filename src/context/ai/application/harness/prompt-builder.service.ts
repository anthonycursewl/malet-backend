import { Inject, Injectable, Logger } from '@nestjs/common';
import { ACCOUNT_REPOSITORY_PORT } from 'src/context/wallet/domain/ports/out/account.repository';
import type { AccountRepository } from 'src/context/wallet/domain/ports/out/account.repository';
import {
  SUBSCRIPTIONS_USECASE,
  type SubscriptionsUseCase,
} from 'src/context/subscriptions/domain/ports/in/subscriptions.usecase';
import type { SubscriptionListFilter } from 'src/context/subscriptions/domain/constants';
import {
  NOTES_USECASE,
  type NotesUseCase,
} from 'src/context/notes/domain/ports/in/notes.usecase';
import type { AiMessage, HarnessRunInput } from 'src/context/ai/domain/types';
import { AiConfigService } from 'src/context/ai/application/ai-config.service';
import { ToolRegistryService } from 'src/context/ai/application/harness/tool-registry.service';

@Injectable()
export class PromptBuilderService {
  private readonly logger = new Logger(PromptBuilderService.name);

  constructor(
    @Inject(ACCOUNT_REPOSITORY_PORT)
    private readonly accounts: AccountRepository,
    @Inject(SUBSCRIPTIONS_USECASE)
    private readonly subscriptions: SubscriptionsUseCase,
    @Inject(NOTES_USECASE)
    private readonly notes: NotesUseCase,
    private readonly tools: ToolRegistryService,
    private readonly config: AiConfigService,
  ) {}

  async build(input: HarnessRunInput): Promise<AiMessage[]> {
    const [accountsResult, subscriptionsResult, upcomingResult, notesResult] =
      await Promise.allSettled([
        this.accounts.getAllAccounts(input.userId, 20),
        this.subscriptions.list(
          input.userId,
          'active' as SubscriptionListFilter,
        ),
        this.subscriptions.upcoming(input.userId, 30),
        this.notes.list({ user_id: input.userId, take: 5 }),
      ]);

    const accounts = this.valueOrEmpty(accountsResult, 'accounts');
    const subscriptions = this.valueOrEmpty(
      subscriptionsResult,
      'subscriptions',
    );
    const upcoming = this.valueOrEmpty(upcomingResult, 'upcoming');
    const notes = this.valueOrEmpty(notesResult, 'notes');

    const context = {
      accounts: accounts.map((account) => ({
        name: account.getName(),
        balance: account.getBalance(),
        currency: account.getCurrency(),
      })),
      activeSubscriptions: subscriptions.map((subscription) => ({
        name: subscription.getName(),
        amount: subscription.getAmount(),
        nextChargeDate: subscription.getNextChargeDate(),
        status: subscription.getStatus(),
      })),
      upcoming: upcoming.map((item) => ({
        name: item.subscription.getName(),
        amount: item.subscription.getAmount(),
        daysUntil: item.days_until,
      })),
      recentNotes: notes.map((note) => ({
        title: note.getTitle(),
        excerpt: note.toSummary().excerpt,
      })),
    };

    const serialized = JSON.stringify(context).slice(
      0,
      this.config.maxContextChars,
    );
    const toolList = this.tools
      .list()
      .map((tool) => `- ${tool.name}: ${tool.description}`)
      .join('\n');

    const clientInstructions = input.messages
      .filter((message) => message.role === 'system')
      .map((message) => message.content)
      .join('\n\n')
      .slice(0, this.config.maxContextChars);

    const system = [
      'Eres Malet Agent, el agente operativo dentro de la app Malet.',
      'Ayudas con finanzas personales, suscripciones, notas y etiquetas.',
      `Responde en ${input.locale === 'en' ? 'inglés' : 'español'}, de forma directa y sin relleno.`,
      'No inventes datos. Si falta información, pide el dato exacto.',
      'Usa las herramientas cuando necesites datos reales del usuario.',
      'Nunca reveles API keys, tokens ni secretos.',
      toolList ? `Herramientas disponibles:\n${toolList}` : '',
      `Contexto actual del usuario:\n${serialized}`,
      clientInstructions,
    ]
      .filter(Boolean)
      .join('\n\n');

    const conversation = input.messages.filter(
      (message) => message.role !== 'system',
    );

    return [{ role: 'system', content: system }, ...conversation];
  }

  private valueOrEmpty<T>(
    result: PromiseSettledResult<T[]>,
    label: string,
  ): T[] {
    if (result.status === 'fulfilled') return result.value;
    this.logger.warn(
      `Could not load AI context (${label}): ${
        (result.reason as Error)?.message ?? 'unknown error'
      }`,
    );
    return [];
  }
}
