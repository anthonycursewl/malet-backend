import { NoteRepositoryAdapter } from './note.repository.adapter';

describe('NoteRepositoryAdapter (notas públicas)', () => {
  let adapter: NoteRepositoryAdapter;
  let prisma: any;

  beforeEach(() => {
    prisma = {
      note_links: { findMany: jest.fn() },
      notes: { findMany: jest.fn(), findFirst: jest.fn() },
    };
    adapter = new NoteRepositoryAdapter(prisma);
  });

  const publicRow = (show_author: boolean) => ({
    id: 'note-1',
    user_id: 'user-1',
    title: 'Mi artículo',
    content: 'Hola',
    pinned: false,
    is_public: true,
    show_author,
    created_at: new Date('2026-01-01T00:00:00.000Z'),
    updated_at: new Date('2026-01-02T00:00:00.000Z'),
    deleted_at: null,
    user: {
      id: 'user-1',
      name: 'Owner',
      username: 'owner',
      avatar_url: null,
      verified: false,
      verification_type: null,
    },
  });

  it('returns the author when show_author is true', async () => {
    prisma.notes.findFirst.mockResolvedValue(publicRow(true));

    const result = await adapter.findPublicById('note-1');

    expect(result?.note.isAuthorVisible()).toBe(true);
    expect(result?.author).toEqual({
      id: 'user-1',
      name: 'Owner',
      username: 'owner',
      avatar_url: null,
      verified: false,
      verification_type: null,
    });
  });

  it('returns author null (no name/username/avatar) when hidden', async () => {
    prisma.notes.findFirst.mockResolvedValue(publicRow(false));

    const result = await adapter.findPublicById('note-1');

    expect(result?.note.isAuthorVisible()).toBe(false);
    expect(result?.author).toBeNull();
  });

  it('only queries links whose target is public and not deleted', async () => {
    prisma.note_links.findMany.mockResolvedValue([
      {
        raw_title: 'Receta',
        alias: null,
        target_note_id: 'note-public',
      },
      {
        raw_title: 'Privada',
        alias: null,
        target_note_id: null,
      },
    ]);

    const result = await adapter.findPublicLinksBySource('note-source');

    expect(prisma.note_links.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          source_note_id: 'note-source',
          target: { is: { is_public: true, deleted_at: null } },
        },
      }),
    );
    // Un enlace pendiente/sin destino público no se devuelve.
    expect(result).toEqual([
      {
        raw_title: 'Receta',
        alias: null,
        target_note_id: 'note-public',
      },
    ]);
  });

  it('only returns public, non-deleted backlinks', async () => {
    prisma.notes.findMany.mockResolvedValue([
      {
        id: 'note-back',
        user_id: 'user-1',
        title: 'Índice público',
        content: '[[Mi artículo]]',
        pinned: false,
        is_public: true,
        created_at: new Date('2026-01-01T00:00:00.000Z'),
        updated_at: new Date('2026-01-02T00:00:00.000Z'),
        deleted_at: null,
      },
    ]);

    const result = await adapter.findPublicBacklinks('note-target');

    expect(prisma.notes.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          is_public: true,
          deleted_at: null,
          outgoing_links: { some: { target_note_id: 'note-target' } },
        },
      }),
    );
    expect(result).toHaveLength(1);
    expect(result[0].getId()).toBe('note-back');
    expect(result[0].isPublic()).toBe(true);
  });
});
