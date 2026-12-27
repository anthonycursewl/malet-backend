# Malet AI Harness

Bounded context `src/context/ai`. Implementa un harness de agente multi-proveedor con BYOK (bring your own key), tools registrables y separación estricta de responsabilidades.

## Principios

- El **core** no conoce Nest, Prisma ni ningún proveedor. Solo contratos y orquestación.
- Los **adapters** traducen proveedores, persistencia, cifrado y HTTP.
- Las **tools** son unidades aisladas con schema Zod, scope (`read`/`write`) y contexto de usuario.
- El **usuario** decide qué proveedor/modelo usa; la plataforma solo actúa como fallback.
- Las API keys se cifran en reposo y nunca se devuelven al cliente.

## Capas

```
src/context/ai/
├── domain/
│   ├── types.ts                  # Provider, message, tool, run, usage
│   ├── errors.ts                 # AiError con códigos estables
│   └── ports/
│       ├── in/                   # Casos de uso (chat, providers)
│       └── out/                  # Provider LLM, tools, repositorios, cifrado
├── application/
│   ├── ai-config.service.ts      # Env tipado + defaults
│   ├── ai-chat.service.ts        # Implementa AiChatUseCase
│   ├── ai-runs.service.ts        # Corridas persistentes, replay y aprobaciones
│   ├── ai-conversations.service.ts # CRUD + restauración de chats
│   ├── ai-run-view.ts            # Vistas compartidas run/mensaje
│   ├── ai-providers.service.ts   # CRUD BYOK + catálogo
│   ├── policies/
│   │   └── ai-url-policy.ts      # Validación de URL base / SSRF
│   ├── harness/
│   │   ├── harness.service.ts    # Loop del agente + stream de eventos
│   │   ├── ai-cache.ts           # Clave/sesión estable de caché
│   │   ├── provider-registry.service.ts
│   │   ├── prompt-builder.service.ts
│   │   ├── tool-registry.service.ts
│   │   └── ai-usage.service.ts
│   └── tools/
│       ├── get-accounts.tool.ts
│       ├── get-subscriptions.tool.ts
│       ├── get-upcoming-charges.tool.ts
│       └── search-notes.tool.ts
└── infrastructure/
    ├── adapters/controllers/     # HTTP
    ├── adapters/dtos/            # class-validator
    ├── crypto/                   # AES-256-GCM
    ├── persistence/              # Prisma
    └── providers/                # OpenAI-compatible
```

## Flujo de una petición

```
POST /ai/chat
  → AiChatController
  → AiChatService
  → HarnessService
      → ProviderRegistry.resolve(user, providerConfigId?)
      → PromptBuilder.build(user context + tools)
      → LlmProvider.chat(...)
      → ToolRegistry.parseInput + tool.execute(...)
      → LlmProvider.chat(...)  (loop hasta maxSteps)
  → AiUsageService.record(...)
```

El loop termina cuando el modelo responde sin `toolCalls`, cuando se alcanza `AI_MAX_TOOL_STEPS`, o cuando una tool de escritura requiere aprobación.

`HarnessService.start()` devuelve `{ runId, events }` donde `events` es un `AsyncGenerator` de eventos normalizados (`run.started`, `text.delta`, `reasoning.delta`, `tool.started`, `tool.completed`, `tool.approval_required`, `run.completed`, `run.error`, `run.cancelled`). El modo síncrono `run()` consume ese mismo stream, de modo que `/ai/chat` mantiene su contrato.

### Corridas y aprobaciones

1. `POST /ai/runs` crea una fila en `ai_runs`, persiste el prompt en `ai_run_messages` y ejecuta el loop.
2. Si una tool de escritura no está aprobada, se crea una fila `ai_approvals` con estado `pending`, la corrida pasa a `awaiting_approval` y el stream termina con `tool.approval_required`.
3. `POST /ai/runs/:id/approvals/:approvalId` con `{ decision: "approve" | "reject" }` reanuda el loop. Al aprobar se ejecuta la tool; al rechazar se escribe un resultado de tool con `rejected: true` para que el modelo continúe.
4. `POST /ai/runs/:id/cancel` aborta la corrida activa y marca el estado `cancelled`.
5. `GET /ai/runs/:id/events` reproduce los eventos persistidos y sigue leyendo nuevos con keepalive hasta el estado terminal.

### Caché de prompt

El harness calcula una directiva `AiCacheDirective` por corrida con una clave
estable (`sha256` truncado) derivada de usuario + proveedor + formato +
conexión + modelo + conversación. El prefijo del prompt es byte-estable:

1. `system` fijo con instrucciones y catálogo de tools.
2. Historial de conversación.
3. Mensaje `user` sintético (`name: "ai_context"`) con el contexto en vivo,
   cerca del final.

Cada adapter materializa la caché según su contrato:

| Proveedor | Comportamiento |
| --- | --- |
| OpenAI / OpenAI-compatible | caché automática de prefijos + `prompt_cache_key` |
| Anthropic nativo | `cache_control: { type: "ephemeral" }` en system, última tool y penúltimo bloque del historial; `ttl: "1h"` opcional |
| OpenRouter | `prompt_cache_key` + `session_id` para routing pegajoso; `cache_control` cuando el formato es Anthropic |
| Gemini / OpenCode | caché implícita; solo se mantiene el prefijo estable y se parsea el uso cacheado |

Uso normalizado: `cachedInputTokens` (lectura/hit) y
`cacheCreationInputTokens` (escritura Anthropic). Se persisten en
`ai_runs` y `ai_usage_events`, y viajan en `run.completed` / `GET /ai/runs/:id`.

### Conversaciones

`ai_conversations` agrupa corridas para restaurar un chat. Todas las consultas
se filtran por `user_id`; borrar una conversación conserva sus corridas con
`conversation_id = NULL` (`ON DELETE SET NULL`).

- Crear una conversación (`POST /ai/conversations`) acepta título, conexión y modelo por defecto.
- `POST /ai/runs` acepta `conversationId`; la corrida queda vinculada y se actualiza `last_message_at`. Si el título sigue siendo el default, se deriva del primer mensaje del usuario. La conexión/modelo de la conversación se usan como defaults cuando el request no los envía.
- `GET /ai/conversations/:id` devuelve `conversation`, `runs` (con sus mensajes) y `messages` aplanados en orden para reconstruir la UI.
- El cliente sigue enviando el historial en `messages`; la conversación es el agrupador persistente y la sesión estable de caché.
- `POST /ai/feedback` guarda like/dislike por usuario y respuesta (`message_id`), con `run_id` opcional para vincularlo a la corrida.

## Añadir una tool

1. Crea un provider en `application/tools/`.
2. Implementa `AiTool`:

```ts
const schema = z.object({ query: z.string().min(1) });

@Injectable()
export class MyTool implements AiTool {
  readonly name = 'my_tool';
  readonly description = 'Qué hace y cuándo usarla.';
  readonly scope = 'read' as const;
  readonly schema = schema;
  readonly parameters = toToolParameters(schema);

  constructor(@Inject(MY_USECASE) private readonly useCase: MyUseCase) {}

  async execute(ctx: AiToolContext, input: Record<string, unknown>) {
    const { query } = schema.parse(input);
    return this.useCase.run(ctx.userId, query);
  }
}
```

3. Regístrala en `ai.module.ts` dentro de `AI_TOOLS`.
4. Si es de escritura, usa `scope: 'write'`; el harness la pausará hasta que exista un flujo de aprobación.

Las tools reciben `userId` y deben filtrar siempre por él. No reciben Prisma por defecto: dependen de casos de uso o repositorios existentes.

## Añadir un proveedor

El adapter `OpenAiCompatibleProvider` cubre el formato **OpenAI Chat Completions** (`/chat/completions`). El `AnthropicProvider` cubre el formato **Anthropic Messages** (`/messages`).

| Proveedor | Formato OpenAI | Formato Anthropic |
| --- | --- | --- |
| OpenAI | `https://api.openai.com/v1` | — |
| Gemini | `https://generativelanguage.googleapis.com/v1beta/openai` | — |
| Anthropic | compatibilidad | `https://api.anthropic.com/v1` |
| OpenRouter | `https://openrouter.ai/api/v1` | `https://openrouter.ai/api/v1` |
| OpenCode API | `https://opencode.ai/inference/openai/v1` | `https://opencode.ai/inference/anthropic/v1` |
| OpenCode Go | `https://opencode.ai/inference/go/openai/v1` | `https://opencode.ai/inference/go/anthropic/v1` |
| Groq | `https://api.groq.com/openai/v1` | — |
| Ollama | `http://localhost:11434/v1` | — |

El catálogo de modelos de OpenCode API se consulta en `https://opencode.ai/inference/v1/models` y se cobra contra el saldo del workspace. OpenCode Go es una conexión separada (`provider: "opencode-go"`), consulta `https://opencode.ai/inference/go/v1/models`, usa la allowance de la suscripción y envía `x-opencode-session` estable por conversación.

Para un proveedor con protocolo distinto:

1. Implementa `LlmProvider` (`chat`, `listModels`, `testConnection`).
2. Implementa `LlmProviderFactory` para construir el adapter con `apiKey`, `baseUrl`, `model`, `format` y `timeoutMs`.
3. Añade la factory a `LLM_PROVIDER_FACTORY` en `ai.module.ts`. Se indexa por `format` (`openai` o `anthropic`).
4. Añade su entrada en `AI_PROVIDER_CATALOG` con `formats`, `defaultFormat`, `baseUrls`, `defaultModel`, docs y capabilities.

El harness no cambia.

## BYOK y seguridad

- `ai_provider_configs` guarda `api_key_ciphertext`, `iv`, `tag` y `last4`.
- `AesSecretCipherAdapter` usa AES-256-GCM con clave derivada de `TOKEN_ENCRYPTION_KEY` (`scrypt`).
- La API devuelve solo `apiKeyLast4`; nunca la key.
- `AiUrlPolicy` bloquea `http://` público y redes privadas salvo flags explícitos.
- Todas las consultas se filtran por `user_id`.
- El harness nunca registra prompts completos ni secretos.

## Variables de entorno

```env
TOKEN_ENCRYPTION_KEY=            # obligatoria para BYOK
AI_DEFAULT_PROVIDER=gemini
AI_DEFAULT_MODEL=gemini-2.5-flash
AI_PLATFORM_API_KEY=             # fallback de plataforma
AI_PLATFORM_BASE_URL=
AI_MAX_TOOL_STEPS=5
AI_MAX_CONTEXT_CHARS=8000
AI_MAX_HISTORY_MESSAGES=20
AI_REQUEST_TIMEOUT_MS=60000
AI_RUN_EVENT_POLL_MS=1000         # refresco de GET /ai/runs/:id/events
AI_CACHE_ENABLED=true             # prefijos estables + breakpoints
AI_CACHE_TTL=5m                   # 5m (default) | 1h
AI_ALLOW_INSECURE_BASE_URL=false
AI_ALLOW_PRIVATE_BASE_URL=false
GEMINI_API_KEY=
OPENAI_API_KEY=
ANTHROPIC_API_KEY=
OPENROUTER_API_KEY=
GROQ_API_KEY=
```

Los defaults viven en `AiConfigService`; ningún servicio lee `process.env` directamente.

## Endpoints

```
POST   /ai/chat                       # compatibilidad con la app
POST   /ai/runs                       # crear corrida (JSON o SSE con Accept/stream)
GET    /ai/runs/:id                   # estado + mensajes + aprobaciones pendientes
GET    /ai/runs/:id/events            # replay + tail SSE
POST   /ai/runs/:id/approvals/:approvalId  # aprobar o rechazar
POST   /ai/runs/:id/cancel            # cancelar
POST   /ai/feedback                   # like/dislike de una respuesta
GET    /ai/conversations              # listar (incluye ?includeArchived=true)
POST   /ai/conversations              # crear conversación
GET    /ai/conversations/:id          # conversación + runs + mensajes
PATCH  /ai/conversations/:id          # título, archivar, conexión/modelo
DELETE /ai/conversations/:id          # borrar agrupador
GET    /ai/models                     # modelos del proveedor activo
GET    /ai/health
GET    /ai/providers                  # catálogo + conexiones
GET    /ai/providers/catalog
POST   /ai/providers                  # conectar API key
PATCH  /ai/providers/:id
DELETE /ai/providers/:id
POST   /ai/providers/:id/test
GET    /ai/providers/:id/models
```

Scopes de API token: `ai:read` y `ai:write`.

## Persistencia

Modelos Prisma añadidos:

- `ai_provider_configs`: conexiones BYOK cifradas.
- `ai_usage_events`: tokens (incluidos caché), tool calls y latencia por ejecución.
- `ai_runs`: estado, proveedor/formato/modelo, conversación, uso acumulado, pasos y log de eventos.
- `ai_run_messages`: transcrito ordenado (system/user/assistant/tool) para reanudar.
- `ai_approvals`: payload de la tool, decisión, resultado y timestamps.
- `ai_conversations`: agrupador de corridas con título, conexión/modelo, `last_message_at` y `archived_at`.
- `ai_feedback`: like/dislike del usuario por mensaje/respuesta y corrida.

Migraciones aditivas: `20261209120000_ai_harness`, `20261209130000_ai_api_format`,
`20261209140000_ai_runs_approvals`, `20261209150000_ai_cache_conversations` y
`20261217120000_ai_feedback`.
No tocan tablas existentes. Para aplicarlas:

```bash
npx prisma migrate deploy
# en desarrollo, si quieres regenerar el client:
npx prisma migrate dev
```

## Tests

```bash
npx jest src/context/ai --runInBand
```

Cubren el loop del harness (tool calls, unknown tool, aprobación, max steps), streaming y persistencia, pausa/reanudación, rechazo, cancelación, el controller SSE, el wiring del módulo, el registro de tools, el cifrado, la política de URLs, los campos de caché en payloads y parsing de uso, la estabilidad del prefijo, el CRUD de conversaciones, aislamiento por usuario, agrupación de corridas, actualización de títulos, feedback (validación, ownership del run y upsert por usuario/mensaje) y extracción de capacidades de modelos para proveedores OpenAI-compatible y Anthropic.

## Siguientes pasos

1. **Streaming de proveedor**: los adapters actuales exponen la respuesta completa; el siguiente paso es consumir deltas nativos (SSE de OpenAI/Anthropic) manteniendo los mismos eventos.
2. **Cuotas**: `AiUsageService` ya registra; falta la política por plan y el dashboard.
3. **Más tools**: transacciones, tags, ventas y Garzón.
4. **MCP**: reutilizar el `ToolRegistry` para exponer las mismas tools por MCP.
5. **Reintentos**: si el proceso cae entre aprobar y ejecutar una tool, `ai_approvals` queda `approved` sin resultado; conviene un reconciliador.
