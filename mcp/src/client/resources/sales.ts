import type { MaletHttpClient } from '../http.js'
import type { Sale, Store } from '../types.js'

export class SalesResource {
  constructor(private readonly http: MaletHttpClient) {}

  listStores(): Promise<{ data: Store[]; nextCursor: string | null }> {
    return this.http.get<{ data: Store[]; nextCursor: string | null }>(
      '/stores',
    )
  }

  list(
    storeId: string,
    filters: Record<string, unknown>,
  ): Promise<{ data: Sale[]; nextCursor: string | null }> {
    return this.http.get<{ data: Sale[]; nextCursor: string | null }>(
      `/stores/${encodeURIComponent(storeId)}/sales`,
      filters,
    )
  }

  get(storeId: string, saleId: string): Promise<Sale> {
    return this.http.get<Sale>(
      `/stores/${encodeURIComponent(storeId)}/sales/${encodeURIComponent(saleId)}`,
    )
  }
}
