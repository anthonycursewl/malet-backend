import { z } from 'zod'
import { TOOL_ANNOTATIONS, tool } from '../tool-kit.js'
import type { ToolModule } from './types.js'

export const notesWriteTools: ToolModule = {
  scope: 'notes:write',
  register(server, client) {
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
        annotations: TOOL_ANNOTATIONS.write,
      },
      tool(
        (args: {
          title?: string
          content?: string
          pinned?: boolean
          is_public?: boolean
          show_author?: boolean
        }) => client.notes.create(args),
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
        annotations: { ...TOOL_ANNOTATIONS.write, idempotentHint: true },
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
          return client.notes.update(id, input)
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
        annotations: { ...TOOL_ANNOTATIONS.write, idempotentHint: false },
      },
      tool(async (args: { id: string; content: string; heading?: string }) => {
        const note = await client.notes.get(args.id)
        const chunk = args.heading
          ? `## ${args.heading}\n\n${args.content}`.trim()
          : args.content.trim()
        const base = note.content.trimEnd()
        const content = base ? `${base}\n\n${chunk}` : chunk
        return client.notes.update(args.id, { content })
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
        annotations: TOOL_ANNOTATIONS.destructive,
      },
      tool((args: { id: string; permanent?: boolean }) =>
        client.notes.remove(args.id, args.permanent ?? false),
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
        annotations: TOOL_ANNOTATIONS.write,
      },
      tool((args: { id: string }) => client.notes.restore(args.id)),
    )
  },
}
