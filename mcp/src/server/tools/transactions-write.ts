import { z } from 'zod'
import { TOOL_ANNOTATIONS, tool } from '../tool-kit.js'
import type { ToolModule } from './types.js'

export const transactionsWriteTools: ToolModule = {
  scope: 'transactions:write',
  register(server, client) {
    server.registerTool(
      'transactions_create',
      {
        title: 'Create transaction',
        description:
          'Register a wallet transaction. Requires an existing account id; use `accounts_list` first if needed.',
        inputSchema: {
          name: z.string().min(1).max(255),
          amount: z.number().positive().max(999_999_999.99),
          account_id: z.string().min(1),
          type: z
            .enum(['expense', 'saving', 'pending_payment'])
            .optional()
            .describe('Defaults to expense on the server.'),
          currency_code: z
            .string()
            .max(10)
            .optional()
            .describe('ISO currency code such as USD or VES.'),
          tag_ids: z.array(z.string()).optional(),
        },
        annotations: TOOL_ANNOTATIONS.write,
      },
      tool(
        (args: {
          name: string
          amount: number
          account_id: string
          type?: string
          currency_code?: string
          tag_ids?: string[]
        }) => client.transactions.create(args),
      ),
    )

    server.registerTool(
      'transactions_complete',
      {
        title: 'Complete transaction',
        description:
          'Complete a pending transaction as `saving` or `expense`.',
        inputSchema: {
          id: z.string().min(1),
          type: z.enum(['saving', 'expense']),
        },
        annotations: { ...TOOL_ANNOTATIONS.write, idempotentHint: true },
      },
      tool((args: { id: string; type: 'saving' | 'expense' }) =>
        client.transactions.complete(args.id, args.type),
      ),
    )

    server.registerTool(
      'transactions_delete',
      {
        title: 'Delete transaction',
        description:
          'Move a transaction to the trash. Requires its `index_id` (snowflake), not the internal id.',
        inputSchema: {
          index_id: z.string().min(1),
        },
        annotations: TOOL_ANNOTATIONS.destructive,
      },
      tool((args: { index_id: string }) =>
        client.transactions.remove(args.index_id),
      ),
    )

    server.registerTool(
      'transactions_restore',
      {
        title: 'Restore transaction',
        description: 'Restore a transaction from the trash by its `index_id`.',
        inputSchema: {
          index_id: z.string().min(1),
        },
        annotations: TOOL_ANNOTATIONS.write,
      },
      tool((args: { index_id: string }) =>
        client.transactions.restore(args.index_id),
      ),
    )
  },
}
