import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { MaletClient } from '../../client/index.js'
import type { RegisteredScopes } from '../scopes.js'
import { notesReadTools } from './notes-read.js'
import { notesWriteTools } from './notes-write.js'
import { profileTools } from './profile.js'
import { salesReadTools } from './sales-read.js'
import { transactionsReadTools } from './transactions-read.js'
import { transactionsWriteTools } from './transactions-write.js'
import type { ToolModule } from './types.js'

export const TOOL_MODULES: readonly ToolModule[] = [
  profileTools,
  notesReadTools,
  notesWriteTools,
  transactionsReadTools,
  transactionsWriteTools,
  salesReadTools,
]

export function registerToolModules(
  server: McpServer,
  client: MaletClient,
  scopes: RegisteredScopes,
): void {
  for (const module of TOOL_MODULES) {
    if (module.scope && !scopes.has(module.scope)) continue
    module.register(server, client)
  }
}
