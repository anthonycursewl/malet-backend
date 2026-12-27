import { TOOL_ANNOTATIONS, tool } from '../tool-kit.js'
import type { ToolModule } from './types.js'

export const profileTools: ToolModule = {
  register(server, client) {
    server.registerTool(
      'profile_me',
      {
        title: 'Get current account',
        description:
          'Show the Malet user and the scopes granted to the current API token.',
        inputSchema: {},
        annotations: TOOL_ANNOTATIONS.readOnly,
      },
      tool(() => client.profile.me()),
    )
  },
}
