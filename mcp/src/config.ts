import { config as loadEnv } from 'dotenv'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

// Carga el .env del paquete aunque OpenCode arranque el proceso desde otro
// directorio. Las variables ya presentes en el entorno tienen prioridad.
const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
loadEnv({ path: resolve(packageRoot, '.env') })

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

  const apiUrl = (
    process.env.MALET_API_URL ?? 'https://api.fn.malet.app'
  ).trim()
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
