import { MaletHttpClient } from './http.js'
import type { MeResponse } from './types.js'
import { AccountsResource } from './resources/accounts.js'
import { NotesResource } from './resources/notes.js'
import { ProfileResource } from './resources/profile.js'
import { SalesResource } from './resources/sales.js'
import { TransactionsResource } from './resources/transactions.js'

export type MaletClientOptions = {
  baseUrl: string
  token: string
  timeoutMs?: number
}

export class MaletClient {
  private readonly http: MaletHttpClient
  readonly profile: ProfileResource
  readonly notes: NotesResource
  readonly accounts: AccountsResource
  readonly transactions: TransactionsResource
  readonly sales: SalesResource

  constructor(options: MaletClientOptions) {
    this.http = new MaletHttpClient(options)
    this.profile = new ProfileResource(this.http)
    this.notes = new NotesResource(this.http)
    this.accounts = new AccountsResource(this.http)
    this.transactions = new TransactionsResource(this.http)
    this.sales = new SalesResource(this.http)
  }

  me(): Promise<MeResponse> {
    return this.profile.me()
  }
}
