import type { MaletHttpClient } from '../http.js'
import type {
  Transaction,
  TransactionFilters,
  TransactionInput,
} from '../types.js'

export class TransactionsResource {
  constructor(private readonly http: MaletHttpClient) {}

  list(
    filters: TransactionFilters,
  ): Promise<{ data: Transaction[]; nextCursor: string | null }> {
    return this.http.get<{ data: Transaction[]; nextCursor: string | null }>(
      '/transactions/history',
      filters,
    )
  }

  create(input: TransactionInput): Promise<Transaction> {
    return this.http.post<Transaction>('/transactions/save', input)
  }

  complete(
    id: string,
    type: 'saving' | 'expense',
  ): Promise<Transaction> {
    return this.http.put<Transaction>(
      `/transactions/complete/${encodeURIComponent(id)}`,
      { type },
    )
  }

  remove(indexId: string): Promise<Transaction> {
    return this.http.delete<Transaction>(
      `/transactions/${encodeURIComponent(indexId)}`,
    )
  }

  restore(indexId: string): Promise<Transaction> {
    return this.http.post<Transaction>(
      `/transactions/restore/${encodeURIComponent(indexId)}`,
    )
  }
}
