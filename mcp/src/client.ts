export type NoteSummary = {
  id: string
  title: string
  excerpt: string
  word_count: number
  pinned: boolean
  is_public: boolean
  show_author: boolean
  created_at: string
  updated_at: string
}

export type Note = {
  id: string
  user_id?: string
  title: string
  content: string
  pinned: boolean
  is_public: boolean
  show_author: boolean
  created_at: string
  updated_at: string
  deleted_at?: string | null
}

export type NoteLink = {
  source_note_id: string
  target_note_id: string | null
  raw_title: string
  alias: string | null
}

export type NoteDetail = Note & {
  links: NoteLink[]
  backlinks: NoteSummary[]
}

export type NoteInput = {
  title?: string
  content?: string
  pinned?: boolean
  is_public?: boolean
  show_author?: boolean
}

export type NotesPage = {
  data: NoteSummary[]
  nextCursor: string | null
}

export type NoteGraph = {
  nodes: Array<{ id: string; title: string; pinned: boolean; is_public: boolean }>
  edges: Array<{ source: string; target: string }>
  truncated: boolean
}

export type NoteLinkTarget = { id: string; title: string }

export type Store = {
  id: string
  name: string
  currency: string
  [key: string]: unknown
}

export type Sale = {
  id: string
  store_id: string
  total?: string | number
  created_at?: string
  [key: string]: unknown
}

export type Account = {
  id: string
  name: string
  currency: string
  balance: string | number
  [key: string]: unknown
}

export type Transaction = {
  id: string
  name: string
  amount: string | number
  type?: string
  account_id: string
  [key: string]: unknown
}

export type TransactionInput = {
  name: string
  amount: number
  account_id: string
  type?: string
  currency_code?: string
  tag_ids?: string[]
}

export type TransactionFilters = {
  take?: number
  cursor?: string
  account_id?: string
  types?: string[]
  tags?: string[]
  startDate?: string
  endDate?: string
  deleted?: boolean
}

export type MeResponse = {
  user: {
    id: string
    name: string
    username: string
    email: string
    avatar_url: string | null
  }
  auth:
    | {
        type: 'api_token'
        token_id: string
        name: string
        scopes: string[]
        expires_at: string | null
      }
    | { type: 'session' }
}

export class MaletApiError extends Error {
  readonly status: number
  readonly details: unknown

  constructor(message: string, status: number, details?: unknown) {
    super(message)
    this.name = 'MaletApiError'
    this.status = status
    this.details = details
  }
}

function errorMessage(body: unknown): string {
  if (typeof body === 'string') return body

  if (body && typeof body === 'object') {
    const message = (body as { message?: unknown }).message
    if (Array.isArray(message)) return message.join('. ')
    if (typeof message === 'string') return message
  }

  return 'Unexpected API error'
}

export class MaletClient {
  private readonly baseUrl: string
  private readonly token: string
  private readonly timeoutMs: number

  constructor(options: {
    baseUrl: string
    token: string
    timeoutMs?: number
  }) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, '')
    this.token = options.token
    this.timeoutMs = options.timeoutMs ?? 20_000
  }

  async request<T>(
    path: string,
    init: RequestInit = {},
  ): Promise<T> {
    const response = await fetch(`${this.baseUrl}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${this.token}`,
        Accept: 'application/json',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...(init.headers ?? {}),
      },
      signal: init.signal ?? AbortSignal.timeout(this.timeoutMs),
    })

    const text = await response.text()
    let body: unknown = null

    if (text) {
      try {
        body = JSON.parse(text)
      } catch {
        body = text
      }
    }

    if (!response.ok) {
      throw new MaletApiError(
        errorMessage(body) || response.statusText,
        response.status,
        body,
      )
    }

    return body as T
  }

  get<T>(path: string, query?: Record<string, unknown>): Promise<T> {
    const params = new URLSearchParams()
    for (const [key, value] of Object.entries(query ?? {})) {
      if (value === undefined || value === null || value === '') continue
      if (Array.isArray(value)) {
        if (value.length > 0) params.set(key, value.join(','))
      } else {
        params.set(key, String(value))
      }
    }
    const suffix = params.toString()
    return this.request<T>(`${path}${suffix ? `?${suffix}` : ''}`)
  }

  post<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>(path, {
      method: 'POST',
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  }

  put<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>(path, {
      method: 'PUT',
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  }

  delete<T>(path: string): Promise<T> {
    return this.request<T>(path, { method: 'DELETE' })
  }

  me(): Promise<MeResponse> {
    return this.get<MeResponse>('/api-tokens/me')
  }

  listNotes(filters: {
    search?: string
    take?: number
    cursor?: string
  }): Promise<NotesPage> {
    return this.get<NotesPage>('/notes', filters)
  }

  getNote(id: string): Promise<NoteDetail> {
    return this.get<NoteDetail>(`/notes/${encodeURIComponent(id)}`)
  }

  createNote(input: NoteInput): Promise<Note> {
    return this.post<Note>('/notes', input)
  }

  updateNote(id: string, input: NoteInput): Promise<Note> {
    return this.put<Note>(`/notes/${encodeURIComponent(id)}`, input)
  }

  deleteNote(id: string, permanent = false): Promise<{ success?: boolean }> {
    const path = `/notes/${encodeURIComponent(id)}${permanent ? '/hard' : ''}`
    return this.delete(path)
  }

  restoreNote(id: string): Promise<Note> {
    return this.put<Note>(`/notes/${encodeURIComponent(id)}/restore`)
  }

  noteGraph(): Promise<NoteGraph> {
    return this.get<NoteGraph>('/notes/graph')
  }

  listNoteLinkTargets(filters: {
    search?: string
    take?: number
    exclude_id?: string
  }): Promise<{ data: NoteLinkTarget[] }> {
    return this.get<{ data: NoteLinkTarget[] }>(
      '/notes/link-targets',
      filters,
    )
  }

  listStores(): Promise<{ data: Store[]; nextCursor: string | null }> {
    return this.get<{ data: Store[]; nextCursor: string | null }>('/stores')
  }

  listSales(
    storeId: string,
    filters: Record<string, unknown>,
  ): Promise<{ data: Sale[]; nextCursor: string | null }> {
    return this.get<{ data: Sale[]; nextCursor: string | null }>(
      `/stores/${encodeURIComponent(storeId)}/sales`,
      filters,
    )
  }

  getSale(storeId: string, saleId: string): Promise<Sale> {
    return this.get<Sale>(
      `/stores/${encodeURIComponent(storeId)}/sales/${encodeURIComponent(saleId)}`,
    )
  }

  listAccounts(filters: {
    take?: number
    cursor?: string
  }): Promise<{ data: Account[]; nextCursor: string | null }> {
    return this.get<{ data: Account[]; nextCursor: string | null }>(
      '/accounts/get/all',
      filters,
    )
  }

  listTransactions(
    filters: TransactionFilters,
  ): Promise<{ data: Transaction[]; nextCursor: string | null }> {
    return this.get<{ data: Transaction[]; nextCursor: string | null }>(
      '/transactions/history',
      filters,
    )
  }

  createTransaction(input: TransactionInput): Promise<Transaction> {
    return this.post<Transaction>('/transactions/save', input)
  }

  completeTransaction(
    id: string,
    type: 'saving' | 'expense',
  ): Promise<Transaction> {
    return this.put<Transaction>(
      `/transactions/complete/${encodeURIComponent(id)}`,
      { type },
    )
  }

  deleteTransaction(indexId: string): Promise<Transaction> {
    return this.delete<Transaction>(
      `/transactions/${encodeURIComponent(indexId)}`,
    )
  }

  restoreTransaction(indexId: string): Promise<Transaction> {
    return this.post<Transaction>(
      `/transactions/restore/${encodeURIComponent(indexId)}`,
    )
  }
}
