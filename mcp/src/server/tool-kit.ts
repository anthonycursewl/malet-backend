import { MaletApiError } from '../client/index.js'

export type ToolResult = {
  content: Array<{ type: 'text'; text: string }>
  isError?: boolean
}

export function ok(data: unknown): ToolResult {
  return {
    content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
  }
}

export function fail(error: unknown): ToolResult {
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

export function tool<Args>(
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

export const TOOL_ANNOTATIONS = {
  readOnly: { readOnlyHint: true, idempotentHint: true },
  write: { readOnlyHint: false, destructiveHint: false },
  destructive: { readOnlyHint: false, destructiveHint: true },
} as const
