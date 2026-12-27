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
