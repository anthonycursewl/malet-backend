import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { MaletApiError, MaletClient, type MeResponse } from './client.js'
import { log } from './config.js'

type ToolResult = {
  content: Array<{ type: 'text'; text: string }>
  isError?: boolean
}

function ok(data: unknown): ToolResult {
  return {
    content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
  }
}

function fail(error: unknown): ToolResult {
  const message =
    error instanceof MaletApiError
      ? `Malet API ${error.status}: ${error.message}`
      : error instanceof Error
        ? error.message
        : String(error)

  return {
    isError: true,
    content: [{ type: 'text', text: message }],
  }
}

function tool<Args>(
  handler: (args: Args) => Promise<unknown>,
): (args: Args) => Promise<ToolResult> {
  return async (args) => {
    try {
      return ok(await handler(args))
    } catch (error) {
      return fail(error)
    }
  }
}

const READ_ONLY = { readOnlyHint: true, idempotentHint: true } as const
const WRITE = { readOnlyHint: false, destructiveHint: false } as const
const DESTRUCTIVE = { readOnlyHint: false, destructiveHint: true } as const

type RegisteredScopes = {
  has: (scope: string) => boolean
}

function registerNotesRead(
  server: McpServer,
  client: MaletClient,
): void {
  server.registerTool(
    'notes_list',
    {
      title: 'List notes',
      description:
        'List or search the authenticated user notes. Returns summaries with an excerpt, not the full content.',
      inputSchema: {
        search: z
          .string()
          .max(200)
          .optional()
          .describe('Text to search in title and content.'),
        take: z
          .number()
          .int()
          .min(1)
          .max(50)
          .optional()
          .describe('Page size (default 20).'),
        cursor: z.string().optional().describe('Cursor from the previous page.'),
      },
      annotations: READ_ONLY,
    },
    tool(
      (args: { search?: string; take?: number; cursor?: string }) =>
        client.listNotes(args),
    ),
  )

  server.registerTool(
    'notes_get',
    {
      title: 'Get note',
      description:
        'Get a note by UUID or human-readable slug, including its full Markdown content, outgoing wiki links and backlinks.',
      inputSchema: {
        id: z
          .string()
          .min(1)
          .describe('Note UUID or slug (for example `mi-primera-nota`).'),
      },
      annotations: READ_ONLY,
    },
    tool((args: { id: string }) => client.getNote(args.id)),
  )

  server.registerTool(
    'notes_graph',
    {
      title: 'Get notes graph',
      description:
        'Get the knowledge graph of notes and wiki links for the authenticated user.',
      inputSchema: {},
      annotations: READ_ONLY,
    },
    tool(() => client.noteGraph()),
  )

  server.registerTool(
    'notes_link_targets',
    {
      title: 'List note link targets',
      description:
        'List notes that can be used as `[[wiki link]]` targets. Useful before creating linked notes.',
      inputSchema: {
        search: z.string().max(200).optional(),
        take: z.number().int().min(1).max(50).optional(),
        exclude_id: z.string().optional(),
      },
      annotations: READ_ONLY,
    },
    tool(
      (args: { search?: string; take?: number; exclude_id?: string }) =>
        client.listNoteLinkTargets(args),
    ),
  )
}

function registerNotesWrite(
  server: McpServer,
  client: MaletClient,
): void {
  server.registerTool(
    'notes_create',
    {
      title: 'Create note',
      description:
        'Create a personal Markdown note. Supports headings, lists, tables, fenced code blocks with language and `[[wiki links]]`.',
      inputSchema: {
        title: z.string().max(255).optional().describe('Note title.'),
        content: z
          .string()
          .max(100_000)
          .optional()
          .describe('Markdown content.'),
        pinned: z.boolean().optional(),
        is_public: z
          .boolean()
          .optional()
          .describe('Publish a read-only public page.'),
        show_author: z
          .boolean()
          .optional()
          .describe('Show the author on the public page.'),
      },
      annotations: WRITE,
    },
    tool(
      (args: {
        title?: string
        content?: string
        pinned?: boolean
        is_public?: boolean
        show_author?: boolean
      }) => client.createNote(args),
    ),
  )

  server.registerTool(
    'notes_update',
    {
      title: 'Update note',
      description:
        'Update title, Markdown content or visibility flags of an existing note. Omitted fields are left unchanged.',
      inputSchema: {
        id: z.string().min(1).describe('Note UUID or slug.'),
        title: z.string().max(255).optional(),
        content: z.string().max(100_000).optional(),
        pinned: z.boolean().optional(),
        is_public: z.boolean().optional(),
        show_author: z.boolean().optional(),
      },
      annotations: { ...WRITE, idempotentHint: true },
    },
    tool(
      (args: {
        id: string
        title?: string
        content?: string
        pinned?: boolean
        is_public?: boolean
        show_author?: boolean
      }) => {
        const { id, ...input } = args
        return client.updateNote(id, input)
      },
    ),
  )

  server.registerTool(
    'notes_append',
    {
      title: 'Append to note',
      description:
        'Append a Markdown section to an existing note without replacing its current content. Great for journals and running logs.',
      inputSchema: {
        id: z.string().min(1).describe('Note UUID or slug.'),
        content: z.string().min(1).max(100_000).describe('Markdown to append.'),
        heading: z
          .string()
          .max(200)
          .optional()
          .describe('Optional `##` heading added before the content.'),
      },
      annotations: { ...WRITE, idempotentHint: false },
    },
    tool(async (args: { id: string; content: string; heading?: string }) => {
      const note = await client.getNote(args.id)
      const chunk = args.heading
        ? `## ${args.heading}\n\n${args.content}`.trim()
        : args.content.trim()
      const base = note.content.trimEnd()
      const content = base ? `${base}\n\n${chunk}` : chunk
      return client.updateNote(args.id, { content })
    }),
  )

  server.registerTool(
    'notes_delete',
    {
      title: 'Delete note',
      description:
        'Move a note to the trash (recoverable). Set `permanent` to true only when the user explicitly wants irreversible deletion.',
      inputSchema: {
        id: z.string().min(1).describe('Note UUID or slug.'),
        permanent: z.boolean().optional().default(false),
      },
      annotations: DESTRUCTIVE,
    },
    tool((args: { id: string; permanent?: boolean }) =>
      client.deleteNote(args.id, args.permanent ?? false),
    ),
  )

  server.registerTool(
    'notes_restore',
    {
      title: 'Restore note',
      description: 'Restore a note that was moved to the trash.',
      inputSchema: {
        id: z.string().min(1).describe('Note UUID or slug.'),
      },
      annotations: WRITE,
    },
    tool((args: { id: string }) => client.restoreNote(args.id)),
  )
}

function registerTransactionsRead(
  server: McpServer,
  client: MaletClient,
): void {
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
      annotations: READ_ONLY,
    },
    tool((args: { take?: number; cursor?: string }) =>
      client.listAccounts(args),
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
      annotations: READ_ONLY,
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
        client.listTransactions({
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
}

function registerTransactionsWrite(
  server: McpServer,
  client: MaletClient,
): void {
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
      annotations: WRITE,
    },
    tool(
      (args: {
        name: string
        amount: number
        account_id: string
        type?: string
        currency_code?: string
        tag_ids?: string[]
      }) => client.createTransaction(args),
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
      annotations: { ...WRITE, idempotentHint: true },
    },
    tool((args: { id: string; type: 'saving' | 'expense' }) =>
      client.completeTransaction(args.id, args.type),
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
      annotations: DESTRUCTIVE,
    },
    tool((args: { index_id: string }) =>
      client.deleteTransaction(args.index_id),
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
      annotations: WRITE,
    },
    tool((args: { index_id: string }) =>
      client.restoreTransaction(args.index_id),
    ),
  )
}

function registerSalesRead(
  server: McpServer,
  client: MaletClient,
): void {
  server.registerTool(
    'stores_list',
    {
      title: 'List stores',
      description:
        'List stores where the authenticated user is owner or member.',
      inputSchema: {},
      annotations: READ_ONLY,
    },
    tool(() => client.listStores()),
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
      annotations: READ_ONLY,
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
        return client.listSales(store_id, filters)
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
      annotations: READ_ONLY,
    },
    tool((args: { store_id: string; sale_id: string }) =>
      client.getSale(args.store_id, args.sale_id),
    ),
  )
}

function registerProfile(server: McpServer, client: MaletClient): void {
  server.registerTool(
    'profile_me',
    {
      title: 'Get current account',
      description:
        'Show the Malet user and the scopes granted to the current API token.',
      inputSchema: {},
      annotations: READ_ONLY,
    },
    tool(() => client.me()),
  )
}

export function createMaletServer(
  client: MaletClient,
  me: MeResponse,
): McpServer {
  const server = new McpServer(
    { name: 'malet', version: '0.1.0' },
    {
      instructions:
        'Malet MCP exposes personal notes and wallet transactions. The available tools depend on the scopes of MALET_API_TOKEN. Use notes_list before creating a note if you need to avoid duplicates, and notes_get before updating or appending.',
    },
  )

  const scopes: RegisteredScopes = {
    has: (scope) =>
      me.auth.type === 'api_token' && me.auth.scopes.includes(scope),
  }

  // La identidad siempre está disponible: no expone datos de negocio.
  registerProfile(server, client)

  if (scopes.has('notes:read')) registerNotesRead(server, client)
  if (scopes.has('notes:write')) registerNotesWrite(server, client)
  if (scopes.has('transactions:read')) {
    registerTransactionsRead(server, client)
  }
  if (scopes.has('transactions:write')) {
    registerTransactionsWrite(server, client)
  }
  if (scopes.has('sales:read')) registerSalesRead(server, client)

  if (me.auth.type !== 'api_token') {
    log(
      'The configured credential is a session JWT, not an API token. Create an API token to use scoped tools.',
    )
  } else {
    const scopesText = me.auth.scopes.length
      ? me.auth.scopes.join(', ')
      : 'none'
    log(`Authenticated as ${me.user.username}. Scopes: ${scopesText}`)
  }

  return server
}
