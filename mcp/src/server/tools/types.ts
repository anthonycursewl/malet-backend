import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { MaletClient } from '../../client/index.js'

export type ToolRegistrar = (server: McpServer, client: MaletClient) => void

export type ToolModule = {
  /** Scope requerido; si se omite, la herramienta está disponible para cualquier identidad válida. */
  scope?: string
  register: ToolRegistrar
}
