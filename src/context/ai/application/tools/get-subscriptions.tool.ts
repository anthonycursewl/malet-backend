import { Inject, Injectable } from '@nestjs/common';
import { z } from 'zod';
import {
  SUBSCRIPTIONS_USECASE,
  type SubscriptionsUseCase,
} from 'src/context/subscriptions/domain/ports/in/subscriptions.usecase';
import type { SubscriptionListFilter } from 'src/context/subscriptions/domain/constants';
import type {
  AiTool,
  AiToolContext,
} from 'src/context/ai/domain/ports/out/ai-tool.port';
import { toToolParameters } from 'src/context/ai/application/tools/tool-schema';

const inputSchema = z.object({
  status: z.enum(['active', 'paused', 'cancelled', 'all']).optional(),
  take: z.number().int().min(1).max(50).optional(),
});

@Injectable()
export class GetSubscriptionsTool implements AiTool {
  readonly name = 'get_subscriptions';
  readonly description =
    'Lista las suscripciones del usuario con importe, moneda, estado y próximo cobro.';
  readonly scope = 'read' as const;
  readonly schema = inputSchema;
  readonly parameters = toToolParameters(inputSchema);

  constructor(
    @Inject(SUBSCRIPTIONS_USECASE)
    private readonly subscriptions: SubscriptionsUseCase,
  ) {}

  async execute(
    context: AiToolContext,
    input: Record<string, unknown>,
  ): Promise<unknown> {
    const { status, take } = inputSchema.parse(input);
    const subscriptions = await this.subscriptions.list(
      context.userId,
      (status ?? 'active') as SubscriptionListFilter,
    );

    return subscriptions.slice(0, take ?? 20).map((subscription) => ({
      id: subscription.getId(),
      name: subscription.getName(),
      category: subscription.getCategory(),
      amount: subscription.getAmount(),
      currency: subscription.toPrimitives().currency,
      status: subscription.getStatus(),
      nextChargeDate: subscription.getNextChargeDate().toISOString(),
      billingCycle: subscription.getBillingCycle(),
    }));
  }
}
