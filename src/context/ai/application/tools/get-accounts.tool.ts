import { Inject, Injectable } from '@nestjs/common';
import { z } from 'zod';
import {
  ACCOUNT_REPOSITORY_PORT,
  type AccountRepository,
} from 'src/context/wallet/domain/ports/out/account.repository';
import type {
  AiTool,
  AiToolContext,
} from 'src/context/ai/domain/ports/out/ai-tool.port';
import { toToolParameters } from 'src/context/ai/application/tools/tool-schema';

const inputSchema = z.object({
  take: z.number().int().min(1).max(50).optional(),
});

@Injectable()
export class GetAccountsTool implements AiTool {
  readonly name = 'get_accounts';
  readonly description =
    'Lista las cuentas del usuario con su saldo y moneda actual.';
  readonly scope = 'read' as const;
  readonly schema = inputSchema;
  readonly parameters = toToolParameters(inputSchema);

  constructor(
    @Inject(ACCOUNT_REPOSITORY_PORT)
    private readonly accounts: AccountRepository,
  ) {}

  async execute(
    context: AiToolContext,
    input: Record<string, unknown>,
  ): Promise<unknown> {
    const { take } = inputSchema.parse(input);
    const accounts = await this.accounts.getAllAccounts(
      context.userId,
      take ?? 20,
    );

    return accounts.map((account) => ({
      id: account.getId(),
      name: account.getName(),
      balance: account.getBalance(),
      currency: account.getCurrency(),
    }));
  }
}
