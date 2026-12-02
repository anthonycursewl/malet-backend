import 'dotenv/config'

export type McpConfig = {
  apiUrl: string
  token: string
  timeoutMs: number
}

export function loadConfig(): McpConfig {
  const token = process.env.MALET_API_TOKEN?.trim()
  if (!token) {
    throw new Error(
      'MALET_API_TOKEN is required. Create a token in Malet > Ajustes > Acceso por API and pass it to the MCP server.',
    )
  }

  const apiUrl = (process.env.MALET_API_URL ?? 'http://localhost:4005').trim()
  const timeoutMs = Number(process.env.MALET_API_TIMEOUT_MS ?? 20_000)

  return {
    apiUrl: apiUrl.replace(/\/+$/, ''),
    token,
    timeoutMs: Number.isFinite(timeoutMs) ? timeoutMs : 20_000,
  }
}

/** En stdio, stdout es el protocolo MCP: los logs van siempre a stderr. */
export function log(message: string): void {
  process.stderr.write(`[malet-mcp] ${message}\n`)
}
