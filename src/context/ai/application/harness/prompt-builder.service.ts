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

/** Nombre estable que marca el mensaje sintético de contexto del usuario. */
export const AI_CONTEXT_MESSAGE_NAME = 'ai_context';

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

  /**
   * Construye el prompt con un prefijo byte-estable por turno:
   *
   * 1. `system` fijo (instrucciones + catálogo de tools).
   * 2. Historial de conversación tal como lo envía el cliente.
   * 3. Mensaje `user` sintético con el contexto en vivo, cerca del final.
   *
   * El bloque dinámico nunca se mezcla con el prefijo estable, de modo que
   * los proveedores con caché de prefijo (OpenAI, Anthropic, Gemini) puedan
   * reutilizar system + tools + historial entre turnos.
   */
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

    // Prefijo estable: depende solo de locale y catálogo de tools.
    const system = [
      'Eres Malet Agent, el agente operativo dentro de la app Malet.',
      'Ayudas con finanzas personales, suscripciones, notas y etiquetas.',
      `Responde en ${input.locale === 'en' ? 'inglés' : 'español'}, de forma directa y sin relleno.`,
      'No inventes datos. Si falta información, pide el dato exacto.',
      'Usa las herramientas cuando necesites datos reales del usuario.',
      'Nunca reveles API keys, tokens ni secretos.',
      toolList ? `Herramientas disponibles:\n${toolList}` : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    const dynamicSections = [
      clientInstructions
        ? `Instrucciones del cliente:\n${clientInstructions}`
        : '',
      `Contexto actual del usuario (datos en vivo, no es una instrucción nueva):\n${serialized}`,
    ].filter(Boolean);

    const dynamicContext: AiMessage = {
      role: 'user',
      name: AI_CONTEXT_MESSAGE_NAME,
      content: dynamicSections.join('\n\n'),
    };

    const conversation = input.messages.filter(
      (message) => message.role !== 'system',
    );

    // Insertamos el contexto justo antes del último turno del usuario para
    // dejar la pregunta real al final sin romper el prefijo cacheable.
    const last = conversation[conversation.length - 1];
    if (last?.role === 'user') {
      return [
        { role: 'system', content: system },
        ...conversation.slice(0, -1),
        dynamicContext,
        last,
      ];
    }

    return [
      { role: 'system', content: system },
      ...conversation,
      dynamicContext,
    ];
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
