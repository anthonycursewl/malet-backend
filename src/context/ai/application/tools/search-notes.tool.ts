import { Inject, Injectable } from '@nestjs/common';
import { z } from 'zod';
import {
  NOTES_USECASE,
  type NotesUseCase,
} from 'src/context/notes/domain/ports/in/notes.usecase';
import type {
  AiTool,
  AiToolContext,
} from 'src/context/ai/domain/ports/out/ai-tool.port';
import { toToolParameters } from 'src/context/ai/application/tools/tool-schema';

const inputSchema = z.object({
  query: z.string().trim().min(1).max(200).optional(),
  take: z.number().int().min(1).max(20).optional(),
});

@Injectable()
export class SearchNotesTool implements AiTool {
  readonly name = 'search_notes';
  readonly description =
    'Busca notas del usuario por texto y devuelve título, extracto y fecha de actualización.';
  readonly scope = 'read' as const;
  readonly schema = inputSchema;
  readonly parameters = toToolParameters(inputSchema);

  constructor(
    @Inject(NOTES_USECASE)
    private readonly notes: NotesUseCase,
  ) {}

  async execute(
    context: AiToolContext,
    input: Record<string, unknown>,
  ): Promise<unknown> {
    const { query, take } = inputSchema.parse(input);
    const notes = await this.notes.list({
      user_id: context.userId,
      take: take ?? 10,
      search: query,
    });

    return notes.map((note) => {
      const summary = note.toSummary();
      return {
        id: note.getId(),
        title: note.getTitle(),
        slug: note.getSlug(),
        excerpt: summary.excerpt,
        updatedAt: note.getUpdatedAt().toISOString(),
      };
    });
  }
}
