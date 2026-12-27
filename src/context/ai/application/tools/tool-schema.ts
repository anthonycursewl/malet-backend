import type { ZodTypeAny } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';
import type { JsonSchema } from 'src/context/ai/domain/types';

/** Convierte un schema Zod al JSON Schema que espera el proveedor. */
export function toToolParameters(schema: ZodTypeAny): JsonSchema {
  const convert = zodToJsonSchema as unknown as (
    value: ZodTypeAny,
  ) => Record<string, unknown>;
  const { $schema: _schema, ...parameters } = convert(schema);
  return parameters;
}
