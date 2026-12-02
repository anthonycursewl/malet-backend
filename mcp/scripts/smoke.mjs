import { createServer } from 'node:http'
import assert from 'node:assert/strict'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'

const scopes = [
  'notes:read',
  'notes:write',
  'transactions:read',
  'transactions:write',
  'sales:read',
  'profile:read',
]

function json(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json' })
  response.end(JSON.stringify(body))
}

const api = createServer((request, response) => {
  const url = new URL(request.url ?? '/', 'http://127.0.0.1')

  if (url.pathname === '/api-tokens/me') {
    return json(response, 200, {
      user: {
        id: 'user-1',
        name: 'Smoke Test',
        username: 'smoke',
        email: 'smoke@example.com',
        avatar_url: null,
      },
      auth: {
        type: 'api_token',
        token_id: 'token-1',
        name: 'Smoke',
        scopes,
        expires_at: null,
      },
    })
  }

  if (url.pathname === '/notes' && request.method === 'GET') {
    return json(response, 200, { data: [], nextCursor: null })
  }

  if (url.pathname === '/notes' && request.method === 'POST') {
    return json(response, 201, {
      id: 'note-1',
      title: 'Desde MCP',
      content: '# Hola',
      pinned: false,
      is_public: false,
      show_author: false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
  }

  return json(response, 404, { message: 'not found' })
})

await new Promise((resolve) => api.listen(0, '127.0.0.1', resolve))
const address = api.address()
assert(address && typeof address === 'object')

const transport = new StdioClientTransport({
  command: process.execPath,
  args: ['dist/index.js'],
  cwd: process.cwd(),
  env: {
    ...process.env,
    MALET_API_URL: `http://127.0.0.1:${address.port}`,
    MALET_API_TOKEN: 'mlt_smoke_test',
  },
  stderr: 'inherit',
})

const client = new Client({ name: 'malet-smoke', version: '0.0.0' })

try {
  await client.connect(transport)

  const tools = await client.listTools()
  const names = tools.tools.map((tool) => tool.name)
  assert(names.includes('notes_create'))
  assert(names.includes('transactions_create'))
  assert(names.includes('sales_list'))
  assert(!names.includes('customers_create'))

  const created = await client.callTool({
    name: 'notes_create',
    arguments: { title: 'Desde MCP', content: '# Hola' },
  })

  const text = created.content?.[0]?.text ?? ''
  assert(text.includes('note-1'))
  console.log(`OK: ${names.length} tools; notes_create returned ${text.length} chars`)
} finally {
  await client.close()
  api.close()
}
