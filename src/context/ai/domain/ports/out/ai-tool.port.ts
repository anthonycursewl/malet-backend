import type { ZodTypeAny } from 'zod';
import type { JsonSchema } from 'src/context/ai/domain/types';

export const AI_TOOLS = Symbol('AI_TOOLS');

export type AiToolScope = 'read' | 'write';

export interface AiToolContext {
  userId: string;
  runId: string;
  locale?: 'es' | 'en';
  signal?: AbortSignal;
}

/**
 * Una herramienta es una unidad aislada: declara su schema, su nivel de
 * riesgo y ejecuta con el contexto del usuario. El registro la expone al
 * modelo y valida los argumentos antes de ejecutarla.
 */
export interface AiTool {
  readonly name: string;
  readonly description: string;
  readonly scope: AiToolScope;
  readonly schema: ZodTypeAny;
  readonly parameters: JsonSchema;
  execute(
    context: AiToolContext,
    input: Record<string, unknown>,
  ): Promise<unknown>;
}
