import type { MaletHttpClient } from '../http.js'
import type { Account } from '../types.js'

export class AccountsResource {
  constructor(private readonly http: MaletHttpClient) {}

  list(filters: {
    take?: number
    cursor?: string
  }): Promise<{ data: Account[]; nextCursor: string | null }> {
    return this.http.get<{ data: Account[]; nextCursor: string | null }>(
      '/accounts/get/all',
      filters,
    )
  }
}
