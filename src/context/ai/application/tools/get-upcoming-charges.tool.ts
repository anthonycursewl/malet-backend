import { Inject, Injectable } from '@nestjs/common';
import { z } from 'zod';
import {
  SUBSCRIPTIONS_USECASE,
  type SubscriptionsUseCase,
} from 'src/context/subscriptions/domain/ports/in/subscriptions.usecase';
import type {
  AiTool,
  AiToolContext,
} from 'src/context/ai/domain/ports/out/ai-tool.port';
import { toToolParameters } from 'src/context/ai/application/tools/tool-schema';

const inputSchema = z.object({
  days: z.number().int().min(1).max(365).optional(),
});

@Injectable()
export class GetUpcomingChargesTool implements AiTool {
  readonly name = 'get_upcoming_charges';
  readonly description =
    'Devuelve los próximos cobros de suscripciones dentro de una ventana de días.';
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
    const { days } = inputSchema.parse(input);
    const upcoming = await this.subscriptions.upcoming(
      context.userId,
      days ?? 30,
    );

    return upcoming.map((item) => ({
      id: item.subscription.getId(),
      name: item.subscription.getName(),
      amount: item.subscription.getAmount(),
      currency: item.subscription.toPrimitives().currency,
      nextChargeDate: item.subscription.getNextChargeDate().toISOString(),
      daysUntil: item.days_until,
    }));
  }
}
