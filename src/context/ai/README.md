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
│   ├── ai-providers.service.ts   # CRUD BYOK + catálogo
│   ├── policies/
│   │   └── ai-url-policy.ts      # Validación de URL base / SSRF
│   ├── harness/
│   │   ├── harness.service.ts    # Loop del agente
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
| OpenCode | `https://opencode.ai/inference/openai/v1` | `https://opencode.ai/inference/anthropic/v1` |
| Groq | `https://api.groq.com/openai/v1` | — |
| Ollama | `http://localhost:11434/v1` | — |

Cada conexión guarda `api_format` (`openai` o `anthropic`). El catálogo define qué formatos acepta cada proveedor y la UI solo muestra esos.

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
- `ai_usage_events`: tokens, tool calls y latencia por ejecución.

La migración `20261209120000_ai_harness` es aditiva; no toca tablas existentes. Para aplicarla:

```bash
npx prisma migrate deploy
# en desarrollo, si quieres regenerar el client:
npx prisma migrate dev
```

## Tests

```bash
npx jest src/context/ai --runInBand
```

Cubren el loop del harness (tool calls, unknown tool, aprobación, max steps), el registro de tools, el cifrado y la política de URLs.

## Siguientes pasos

1. **Streaming**: añadir `POST /ai/chat/stream` con SSE y eventos `text.delta`, `tool.started`, `tool.completed`.
2. **Aprobaciones**: persistir `ai_runs` + `ai_approvals` y exponer `POST /ai/runs/:id/approvals/:approvalId`.
3. **Historial**: `ai_runs` y `ai_run_messages` para conversaciones server-side.
4. **Cuotas**: `AiUsageService` ya registra; falta la política por plan y el dashboard.
5. **Más tools**: transacciones, tags, ventas y Garzón.
6. **MCP**: reutilizar el `ToolRegistry` para exponer las mismas tools por MCP.
