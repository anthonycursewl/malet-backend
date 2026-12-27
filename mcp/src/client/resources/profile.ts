import type { MaletHttpClient } from '../http.js'
import type { MeResponse } from '../types.js'

export class ProfileResource {
  constructor(private readonly http: MaletHttpClient) {}

  me(): Promise<MeResponse> {
    return this.http.get<MeResponse>('/api-tokens/me')
  }
}
