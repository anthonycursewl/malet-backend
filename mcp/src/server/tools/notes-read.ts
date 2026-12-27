import { z } from 'zod'
import { TOOL_ANNOTATIONS, tool } from '../tool-kit.js'
import type { ToolModule } from './types.js'

export const notesReadTools: ToolModule = {
  scope: 'notes:read',
  register(server, client) {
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
        annotations: TOOL_ANNOTATIONS.readOnly,
      },
      tool(
        (args: { search?: string; take?: number; cursor?: string }) =>
          client.notes.list(args),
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
        annotations: TOOL_ANNOTATIONS.readOnly,
      },
      tool((args: { id: string }) => client.notes.get(args.id)),
    )

    server.registerTool(
      'notes_graph',
      {
        title: 'Get notes graph',
        description:
          'Get the knowledge graph of notes and wiki links for the authenticated user.',
        inputSchema: {},
        annotations: TOOL_ANNOTATIONS.readOnly,
      },
      tool(() => client.notes.graph()),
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
        annotations: TOOL_ANNOTATIONS.readOnly,
      },
      tool(
        (args: { search?: string; take?: number; exclude_id?: string }) =>
          client.notes.linkTargets(args),
      ),
    )
  },
}
