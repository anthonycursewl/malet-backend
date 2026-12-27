import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { MaletClient, MeResponse } from '../client/index.js'
import { log } from '../config.js'
import { createScopes } from './scopes.js'
import { registerToolModules } from './tools/index.js'

const SERVER_INSTRUCTIONS =
  'Malet MCP exposes personal notes and wallet transactions. The available tools depend on the scopes of MALET_API_TOKEN. Use notes_list before creating a note if you need to avoid duplicates, and notes_get before updating or appending.'

function logIdentity(me: MeResponse): void {
  if (me.auth.type !== 'api_token') {
    log(
      'The configured credential is a session JWT, not an API token. Create an API token to use scoped tools.',
    )
    return
  }

  const scopesText = me.auth.scopes.length
    ? me.auth.scopes.join(', ')
    : 'none'
  log(`Authenticated as ${me.user.username}. Scopes: ${scopesText}`)
}

export function createMaletServer(
  client: MaletClient,
  me: MeResponse,
): McpServer {
  const server = new McpServer(
    { name: 'malet', version: '0.1.0' },
    {
      instructions: SERVER_INSTRUCTIONS,
    },
  )

  const scopes = createScopes(me)

  // La identidad siempre está disponible: no expone datos de negocio.
  registerToolModules(server, client, scopes)
  logIdentity(me)

  return server
}
