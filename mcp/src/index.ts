#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { MaletApiError, MaletClient } from './client/index.js'
import { loadConfig, log } from './config.js'
import { createMaletServer } from './server/create-server.js'

async function main(): Promise<void> {
  const config = loadConfig()
  const client = new MaletClient({
    baseUrl: config.apiUrl,
    token: config.token,
    timeoutMs: config.timeoutMs,
  })
  const me = await client.me()

  const server = createMaletServer(client, me)
  const transport = new StdioServerTransport()
  await server.connect(transport)

  log(`Connected to ${config.apiUrl}`)
}

main().catch((error: unknown) => {
  if (error instanceof MaletApiError) {
    log(`Malet API ${error.status}: ${error.message}`)
  } else if (error instanceof Error) {
    log(`Failed to start: ${error.message}`)
  } else {
    log(`Failed to start: ${String(error)}`)
  }
  process.exit(1)
})
