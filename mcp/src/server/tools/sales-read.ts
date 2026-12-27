import { z } from 'zod'
import { TOOL_ANNOTATIONS, tool } from '../tool-kit.js'
import type { ToolModule } from './types.js'

export const salesReadTools: ToolModule = {
  scope: 'sales:read',
  register(server, client) {
    server.registerTool(
      'stores_list',
      {
        title: 'List stores',
        description:
          'List stores where the authenticated user is owner or member.',
        inputSchema: {},
        annotations: TOOL_ANNOTATIONS.readOnly,
      },
      tool(() => client.sales.listStores()),
    )

    server.registerTool(
      'sales_list',
      {
        title: 'List sales',
        description:
          'List sales of a store with optional date range and filters.',
        inputSchema: {
          store_id: z.string().min(1),
          take: z.number().int().min(1).max(50).optional(),
          cursor: z.string().optional(),
          preset: z
            .string()
            .optional()
            .describe('Preset range supported by the store, e.g. this_month.'),
          from: z.string().optional(),
          to: z.string().optional(),
          payment_method_id: z.string().optional(),
          product_id: z.string().optional(),
        },
        annotations: TOOL_ANNOTATIONS.readOnly,
      },
      tool(
        (args: {
          store_id: string
          take?: number
          cursor?: string
          preset?: string
          from?: string
          to?: string
          payment_method_id?: string
          product_id?: string
        }) => {
          const { store_id, ...filters } = args
          return client.sales.list(store_id, filters)
        },
      ),
    )

    server.registerTool(
      'sales_get',
      {
        title: 'Get sale',
        description: 'Get a sale by id, including its items and totals.',
        inputSchema: {
          store_id: z.string().min(1),
          sale_id: z.string().min(1),
        },
        annotations: TOOL_ANNOTATIONS.readOnly,
      },
      tool((args: { store_id: string; sale_id: string }) =>
        client.sales.get(args.store_id, args.sale_id),
      ),
    )
  },
}
