import type { MeResponse } from '../client/index.js'

export type RegisteredScopes = {
  has: (scope: string) => boolean
}

export function createScopes(me: MeResponse): RegisteredScopes {
  return {
    has: (scope) =>
      me.auth.type === 'api_token' && me.auth.scopes.includes(scope),
  }
}
