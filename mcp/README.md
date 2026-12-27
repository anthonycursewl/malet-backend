# Malet MCP

Servidor [Model Context Protocol](https://modelcontextprotocol.io/) para usar Malet desde agentes como OpenCode, Claude Desktop o Cursor.

Expone herramientas para crear y consultar **notas**, **transacciones**, **cuentas** y **ventas**. Las herramientas disponibles dependen de los scopes del token: un token solo de notas no puede leer transacciones.

## 1. Crear un token

En la app web: **Ajustes → Acceso por API → Crear token**.

Elige las entidades que quieres permitir. El token en claro se muestra una sola vez; guárdalo en un lugar seguro. En la base de datos solo se guarda su hash SHA-256.

Scopes disponibles:

| Scope | Permite |
| --- | --- |
| `notes:read` | Listar, buscar y leer notas. |
| `notes:write` | Crear, editar, añadir, eliminar y restaurar notas. |
| `transactions:read` | Consultar cuentas e historial de transacciones. |
| `transactions:write` | Crear, completar, eliminar y restaurar transacciones. |
| `accounts:read` / `accounts:write` | Consultar o gestionar cuentas del monedero. |
| `sales:read` / `sales:write` | Consultar o gestionar ventas de tiendas. |
| `customers:read` / `customers:write` | Consultar o gestionar clientes. |
| `stores:read` / `stores:write` | Consultar o gestionar tiendas. |
| `profile:read` | Consultar el perfil asociado al token. |

## 2. Instalar y compilar

```sh
cd mcp
npm ci
npm run build
```

> Si el editor o TypeScript marca `Cannot find module '@modelcontextprotocol/sdk/server/mcp.js'`, faltan las dependencias del paquete `mcp`: ejecuta `npm ci` dentro de `mcp/`.

## 3. Variables de entorno

| Variable | Obligatoria | Descripción |
| --- | --- | --- |
| `MALET_API_TOKEN` | Sí | Token `mlt_...` creado en Ajustes. |
| `MALET_API_URL` | No | URL del backend. Por defecto `https://api.fn.malet.app`. Usa `http://localhost:4005` solo para desarrollo local. |
| `MALET_API_TIMEOUT_MS` | No | Timeout de cada petición. Por defecto `20000`. |

Puedes crear un `.env` en `mcp/`:

```env
# Producción
MALET_API_URL=https://api.fn.malet.app
MALET_API_TOKEN=mlt_tu_token

# Desarrollo local (opcional)
# MALET_API_URL=http://localhost:4005
```

No subas ese archivo a git.

## 4. Configurar OpenCode

Añade el servidor a tu configuración (`opencode.jsonc` global o del proyecto):

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "servers": {
      "malet": {
        "type": "local",
        "command": [
          "node",
          "C:/ruta/a/malet-backend/mcp/dist/index.js"
        ],
        "environment": {
          "MALET_API_URL": "https://api.fn.malet.app",
          "MALET_API_TOKEN": "{env:MALET_API_TOKEN}"
        }
      }
    }
  }
}
```

Exporta `MALET_API_TOKEN` en el entorno donde corre OpenCode. En PowerShell:

```powershell
$env:MALET_API_TOKEN = 'mlt_tu_token'
```

Luego revisa la conexión:

```sh
opencode mcp list
```

## 5. Herramientas

Según los scopes:

### Notas

- `notes_list`: lista o busca notas.
- `notes_get`: devuelve una nota con su Markdown, enlaces y backlinks.
- `notes_create`: crea una nota Markdown.
- `notes_update`: actualiza campos concretos.
- `notes_append`: añade una sección sin reemplazar el contenido.
- `notes_delete`: mueve a la papelera (`permanent: true` para borrado definitivo).
- `notes_restore`: restaura una nota de la papelera.
- `notes_graph`: grafo de notas y enlaces wiki.
- `notes_link_targets`: notas disponibles para `[[enlaces]]`.

### Transacciones y cuentas

- `accounts_list`
- `transactions_list`
- `transactions_create`
- `transactions_complete`
- `transactions_delete`
- `transactions_restore`

### Ventas

- `stores_list`
- `sales_list`
- `sales_get`

### Perfil

- `profile_me`: usuario y scopes del token actual.

## Estructura del código

```txt
src/
├─ index.ts                # Arranque y transporte stdio
├─ config.ts               # Variables de entorno y logs a stderr
├─ client/
│  ├─ http.ts              # Cliente HTTP base y MaletApiError
│  ├─ types.ts             # Contratos de la API
│  ├─ malet-client.ts      # Composición de recursos por dominio
│  └─ resources/           # notes, accounts, transactions, sales, profile
└─ server/
   ├─ create-server.ts     # Creación del McpServer y wiring
   ├─ scopes.ts            # Resolución de scopes del token
   ├─ tool-kit.ts          # ToolResult, ok/fail, wrapper y anotaciones
   └─ tools/               # Módulos de herramientas por dominio y scope
```

Cada módulo de `server/tools` declara su scope y registra solo sus herramientas; `create-server.ts` no conoce los detalles de cada tool.

## Seguridad

- Los tokens se guardan como hash SHA-256, nunca en claro.
- Se pueden revocar de inmediato desde Ajustes.
- La API rechaza un token de API en cualquier ruta que no declare scopes.
- Un token sin el scope requerido recibe `403`.
- Los tokens expiran si se configura un vencimiento.
- El servidor MCP solo escribe logs por `stderr`; `stdout` queda reservado para el protocolo.
