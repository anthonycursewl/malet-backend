import type { MaletHttpClient } from '../http.js'
import type {
  Note,
  NoteDetail,
  NoteGraph,
  NoteInput,
  NotesPage,
  NoteLinkTarget,
} from '../types.js'

export class NotesResource {
  constructor(private readonly http: MaletHttpClient) {}

  list(filters: {
    search?: string
    take?: number
    cursor?: string
  }): Promise<NotesPage> {
    return this.http.get<NotesPage>('/notes', filters)
  }

  get(id: string): Promise<NoteDetail> {
    return this.http.get<NoteDetail>(`/notes/${encodeURIComponent(id)}`)
  }

  create(input: NoteInput): Promise<Note> {
    return this.http.post<Note>('/notes', input)
  }

  update(id: string, input: NoteInput): Promise<Note> {
    return this.http.put<Note>(`/notes/${encodeURIComponent(id)}`, input)
  }

  remove(id: string, permanent = false): Promise<{ success?: boolean }> {
    const path = `/notes/${encodeURIComponent(id)}${permanent ? '/hard' : ''}`
    return this.http.delete<{ success?: boolean }>(path)
  }

  restore(id: string): Promise<Note> {
    return this.http.put<Note>(`/notes/${encodeURIComponent(id)}/restore`)
  }

  graph(): Promise<NoteGraph> {
    return this.http.get<NoteGraph>('/notes/graph')
  }

  linkTargets(filters: {
    search?: string
    take?: number
    exclude_id?: string
  }): Promise<{ data: NoteLinkTarget[] }> {
    return this.http.get<{ data: NoteLinkTarget[] }>(
      '/notes/link-targets',
      filters,
    )
  }
}
