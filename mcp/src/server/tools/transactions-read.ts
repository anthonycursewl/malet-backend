import { z } from 'zod'
import { TOOL_ANNOTATIONS, tool } from '../tool-kit.js'
import type { ToolModule } from './types.js'

export const transactionsReadTools: ToolModule = {
  scope: 'transactions:read',
  register(server, client) {
    server.registerTool(
      'accounts_list',
      {
        title: 'List accounts',
        description:
          'List the personal wallet accounts. Use the account id when creating a transaction.',
        inputSchema: {
          take: z.number().int().min(1).max(50).optional(),
          cursor: z.string().optional(),
        },
        annotations: TOOL_ANNOTATIONS.readOnly,
      },
      tool((args: { take?: number; cursor?: string }) =>
        client.accounts.list(args),
      ),
    )

    server.registerTool(
      'transactions_list',
      {
        title: 'List transactions',
        description:
          'List or filter personal wallet transactions. Dates use ISO 8601.',
        inputSchema: {
          take: z.number().int().min(1).max(50).optional(),
          cursor: z.string().optional(),
          account_id: z.string().optional(),
          types: z
            .array(z.enum(['expense', 'saving', 'pending_payment']))
            .optional(),
          tags: z.array(z.string()).optional(),
          start_date: z.string().optional(),
          end_date: z.string().optional(),
          deleted: z.boolean().optional(),
        },
        annotations: TOOL_ANNOTATIONS.readOnly,
      },
      tool(
        (args: {
          take?: number
          cursor?: string
          account_id?: string
          types?: string[]
          tags?: string[]
          start_date?: string
          end_date?: string
          deleted?: boolean
        }) =>
          client.transactions.list({
            take: args.take,
            cursor: args.cursor,
            account_id: args.account_id,
            types: args.types,
            tags: args.tags,
            startDate: args.start_date,
            endDate: args.end_date,
            deleted: args.deleted,
          }),
      ),
    )
  },
}
