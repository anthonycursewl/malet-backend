import { Inject, Injectable, Logger } from '@nestjs/common';
import { AiError } from 'src/context/ai/domain/errors';
import type { AiToolSchema } from 'src/context/ai/domain/types';
import {
  AI_TOOLS,
  type AiTool,
} from 'src/context/ai/domain/ports/out/ai-tool.port';

@Injectable()
export class ToolRegistryService {
  private readonly logger = new Logger(ToolRegistryService.name);
  private readonly tools = new Map<string, AiTool>();

  constructor(@Inject(AI_TOOLS) tools: AiTool[]) {
    for (const tool of tools) {
      if (this.tools.has(tool.name)) {
        throw new Error(`Duplicate AI tool name: ${tool.name}`);
      }
      this.tools.set(tool.name, tool);
    }
    this.logger.log(`Registered ${this.tools.size} AI tools`);
  }

  list(): AiTool[] {
    return [...this.tools.values()];
  }

  get(name: string): AiTool | null {
    return this.tools.get(name) ?? null;
  }

  schemas(): AiToolSchema[] {
    return this.list().map((tool) => ({
      name: tool.name,
      description: tool.description,
      parameters: tool.parameters,
    }));
  }

  parseInput(tool: AiTool, input: unknown): Record<string, unknown> {
    const result = tool.schema.safeParse(input ?? {});
    if (!result.success) {
      const detail = result.error.issues
        .map((issue) => `${issue.path.join('.') || 'input'}: ${issue.message}`)
        .join('; ');
      throw new AiError(
        'AI_TOOL_FAILED',
        `Argumentos inválidos para ${tool.name}: ${detail}`,
      );
    }
    return result.data as Record<string, unknown>;
  }
}
