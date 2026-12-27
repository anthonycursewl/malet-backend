/**
 * Catálogo de permisos que puede recibir un token de API. Los scopes se
 * agrupan por entidad para que la UI y el MCP puedan mostrarlos juntos.
 */
export type ApiScope =
  | 'notes:read'
  | 'notes:write'
  | 'transactions:read'
  | 'transactions:write'
  | 'accounts:read'
  | 'accounts:write'
  | 'subscriptions:read'
  | 'subscriptions:write'
  | 'sales:read'
  | 'sales:write'
  | 'customers:read'
  | 'customers:write'
  | 'stores:read'
  | 'stores:write'
  | 'profile:read'
  | 'ai:read'
  | 'ai:write';

export type ApiScopeDefinition = {
  value: ApiScope;
  label: string;
  description: string;
};

export type ApiScopeGroup = {
  id: string;
  label: string;
  description: string;
  scopes: ApiScopeDefinition[];
};

export const API_SCOPE_GROUPS: ApiScopeGroup[] = [
  {
    id: 'notes',
    label: 'Notas',
    description: 'Lectura y edición de notas personales en Markdown.',
    scopes: [
      {
        value: 'notes:read',
        label: 'Leer notas',
        description: 'Listar, buscar y abrir notas.',
      },
      {
        value: 'notes:write',
        label: 'Crear y editar notas',
        description: 'Crear, actualizar, eliminar y restaurar notas.',
      },
    ],
  },
  {
    id: 'transactions',
    label: 'Transacciones',
    description: 'Movimientos y cuentas del monedero personal.',
    scopes: [
      {
        value: 'transactions:read',
        label: 'Leer transacciones',
        description: 'Consultar el historial y las cuentas disponibles.',
      },
      {
        value: 'transactions:write',
        label: 'Crear y editar transacciones',
        description: 'Registrar, completar, eliminar y restaurar movimientos.',
      },
    ],
  },
  {
    id: 'accounts',
    label: 'Cuentas',
    description: 'Cuentas del monedero personal.',
    scopes: [
      {
        value: 'accounts:read',
        label: 'Leer cuentas',
        description: 'Consultar saldos y datos de las cuentas.',
      },
      {
        value: 'accounts:write',
        label: 'Gestionar cuentas',
        description: 'Crear, actualizar y eliminar cuentas.',
      },
    ],
  },
  {
    id: 'subscriptions',
    label: 'Suscripciones',
    description: 'Suscripciones personales y próximos cobros.',
    scopes: [
      {
        value: 'subscriptions:read',
        label: 'Leer suscripciones',
        description: 'Consultar suscripciones y próximos cobros.',
      },
      {
        value: 'subscriptions:write',
        label: 'Gestionar suscripciones',
        description:
          'Crear, actualizar, marcar cobros, eliminar, restaurar y subir iconos.',
      },
    ],
  },
  {
    id: 'sales',
    label: 'Ventas',
    description: 'Ventas, recibos y productos de las tiendas.',
    scopes: [
      {
        value: 'sales:read',
        label: 'Leer ventas',
        description: 'Consultar ventas, resúmenes y series.',
      },
      {
        value: 'sales:write',
        label: 'Gestionar ventas',
        description: 'Crear, actualizar, eliminar y restaurar ventas.',
      },
    ],
  },
  {
    id: 'customers',
    label: 'Clientes',
    description: 'Clientes de las tiendas.',
    scopes: [
      {
        value: 'customers:read',
        label: 'Leer clientes',
        description: 'Consultar clientes y sus estadísticas.',
      },
      {
        value: 'customers:write',
        label: 'Gestionar clientes',
        description: 'Crear, actualizar y eliminar clientes.',
      },
    ],
  },
  {
    id: 'stores',
    label: 'Tiendas',
    description: 'Datos y configuración de las tiendas.',
    scopes: [
      {
        value: 'stores:read',
        label: 'Leer tiendas',
        description: 'Consultar tiendas y sus miembros.',
      },
      {
        value: 'stores:write',
        label: 'Gestionar tiendas',
        description: 'Crear, actualizar y eliminar tiendas.',
      },
    ],
  },
  {
    id: 'profile',
    label: 'Perfil',
    description: 'Identidad de la cuenta que creó el token.',
    scopes: [
      {
        value: 'profile:read',
        label: 'Leer perfil',
        description: 'Consultar nombre, usuario y datos básicos.',
      },
    ],
  },
  {
    id: 'ai',
    label: 'Malet AI',
    description: 'Chat con el agente y conexiones de proveedores.',
    scopes: [
      {
        value: 'ai:read',
        label: 'Leer AI',
        description: 'Consultar modelos y conexiones configuradas.',
      },
      {
        value: 'ai:write',
        label: 'Usar AI',
        description: 'Enviar mensajes al agente y gestionar conexiones.',
      },
    ],
  },
];

export const API_SCOPES: ApiScopeDefinition[] = API_SCOPE_GROUPS.flatMap(
  (group) => group.scopes,
);

export const API_SCOPE_VALUES: ApiScope[] = API_SCOPES.map(
  (scope) => scope.value,
);

const API_SCOPE_SET = new Set<string>(API_SCOPE_VALUES);

export function isApiScope(value: string): value is ApiScope {
  return API_SCOPE_SET.has(value);
}

/** Deduplica y descarta scopes desconocidos. */
export function normalizeScopes(values: readonly string[]): ApiScope[] {
  return [...new Set(values.filter(isApiScope))];
}

/** `*` permite cualquier token válido en endpoints de identidad. */
export type ApiScopeRequirement = ApiScope | '*';
