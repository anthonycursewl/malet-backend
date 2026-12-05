import { NoteRepositoryAdapter } from './note.repository.adapter';

describe('NoteRepositoryAdapter (notas públicas)', () => {
  let adapter: NoteRepositoryAdapter;
  let prisma: any;

  beforeEach(() => {
    prisma = {
      note_links: { findMany: jest.fn() },
      notes: { findMany: jest.fn(), findFirst: jest.fn() },
      $queryRaw: jest.fn(),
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
        target_slug: null,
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

  describe('listado optimizado (resumen + keyset + búsqueda)', () => {
    const summaryRow = {
      id: '3f2504e0-4f89-41d3-9a0c-0305e82c3301',
      user_id: 'user-1',
      title: 'Mi nota',
      slug: 'mi-nota',
      excerpt: 'Extracto persistido',
      word_count: 12,
      pinned: true,
      is_public: false,
      show_author: true,
      created_at: new Date('2026-01-01T00:00:00.000Z'),
      updated_at: new Date('2026-01-02T00:00:00.000Z'),
      deleted_at: null,
    };

    it('usa el resumen persistido y no lee content', async () => {
      prisma.$queryRaw.mockResolvedValue([summaryRow]);

      const notes = await adapter.findMany({ user_id: 'user-1' });

      const sql = prisma.$queryRaw.mock.calls[0][0];
      expect(sql.strings.join(' ')).not.toContain('content');
      expect(notes[0].getContent()).toBe('');
      expect(notes[0].toSummary()).toMatchObject({
        id: summaryRow.id,
        slug: 'mi-nota',
        excerpt: 'Extracto persistido',
        word_count: 12,
      });
    });

    it('añade trigram + full-text cuando hay búsqueda', async () => {
      prisma.$queryRaw.mockResolvedValue([]);

      await adapter.findMany({ user_id: 'user-1', search: 'rust' });

      const sql = prisma.$queryRaw.mock.calls[0][0];
      expect(sql.strings.join(' ')).toContain('websearch_to_tsquery');
      expect(sql.values).toContain('%rust%');
      expect(sql.values).toContain('rust');
    });

    it('resuelve el cursor a su tupla para keyset real', async () => {
      const cursor = summaryRow.id;
      prisma.notes.findFirst.mockResolvedValue({
        id: cursor,
        pinned: true,
        updated_at: summaryRow.updated_at,
      });
      prisma.$queryRaw.mockResolvedValue([]);

      await adapter.findMany({ user_id: 'user-1', cursor });

      expect(prisma.notes.findFirst).toHaveBeenCalledWith({
        where: { id: cursor, user_id: 'user-1', deleted_at: null },
        select: { pinned: true, updated_at: true, id: true },
      });
      expect(prisma.$queryRaw.mock.calls[0][0].strings.join(' ')).toContain(
        '(pinned, updated_at, id) <',
      );
    });

    it('ignora un cursor que no es UUID', async () => {
      prisma.$queryRaw.mockResolvedValue([]);

      await adapter.findMany({ user_id: 'user-1', cursor: 'no-es-uuid' });

      expect(prisma.notes.findFirst).not.toHaveBeenCalled();
    });

    it('la papelera lista solo notas eliminadas del usuario, sin content', async () => {
      prisma.$queryRaw.mockResolvedValue([summaryRow]);

      const notes = await adapter.findMany({
        user_id: 'user-1',
        only_deleted: true,
      });

      const sql = prisma.$queryRaw.mock.calls[0][0];
      expect(sql.strings.join(' ')).toContain('deleted_at IS NOT NULL');
      expect(sql.strings.join(' ')).not.toContain('deleted_at IS NULL');
      expect(sql.strings.join(' ')).not.toContain('content');
      expect(sql.values).toContain('user-1');
      expect(notes[0].getContent()).toBe('');
    });

    it('el feed normal no mezcla notas eliminadas', async () => {
      prisma.$queryRaw.mockResolvedValue([]);

      await adapter.findMany({ user_id: 'user-1' });

      const sql = prisma.$queryRaw.mock.calls[0][0];
      expect(sql.strings.join(' ')).toContain('deleted_at IS NULL');
      expect(sql.strings.join(' ')).not.toContain('deleted_at IS NOT NULL');
    });

    it('pagina la papelera con cursor keyset y límite', async () => {
      const cursor = summaryRow.id;
      prisma.notes.findFirst.mockResolvedValue({
        id: cursor,
        pinned: false,
        updated_at: summaryRow.updated_at,
      });
      prisma.$queryRaw.mockResolvedValue([]);

      await adapter.findMany({
        user_id: 'user-1',
        only_deleted: true,
        cursor,
        take: 5,
      });

      expect(prisma.notes.findFirst).toHaveBeenCalledWith({
        where: {
          id: cursor,
          user_id: 'user-1',
          deleted_at: { not: null },
        },
        select: { pinned: true, updated_at: true, id: true },
      });
      const sql = prisma.$queryRaw.mock.calls[0][0];
      expect(sql.strings.join(' ')).toContain('(pinned, updated_at, id) <');
      expect(sql.values).toContain(5);
    });
  });

  describe('reference resolution (UUID or slug)', () => {
    const row = {
      id: '3f2504e0-4f89-41d3-9a0c-0305e82c3301',
      user_id: 'user-1',
      title: 'Mi nota',
      slug: 'mi-nota',
      content: 'Hola',
      pinned: false,
      is_public: true,
      show_author: true,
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
    };

    it('findById queries by UUID when the ref is a UUID', async () => {
      prisma.notes.findFirst.mockResolvedValue(row);

      const note = await adapter.findById('user-1', row.id);

      expect(prisma.notes.findFirst).toHaveBeenCalledWith({
        where: { user_id: 'user-1', id: row.id },
      });
      expect(note?.getSlug()).toBe('mi-nota');
    });

    it('findById queries by slug when the ref is not a UUID', async () => {
      prisma.notes.findFirst.mockResolvedValue(row);

      await adapter.findById('user-1', 'Mi-Nota');

      expect(prisma.notes.findFirst).toHaveBeenCalledWith({
        where: { user_id: 'user-1', slug: 'mi-nota' },
      });
    });

    it('findPublicById resolves a slug and keeps the UUID in the entity', async () => {
      prisma.notes.findFirst.mockResolvedValue(row);

      const result = await adapter.findPublicById('mi-nota');

      expect(prisma.notes.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            slug: 'mi-nota',
            is_public: true,
            deleted_at: null,
          },
        }),
      );
      expect(result?.note.getId()).toBe(row.id);
      expect(result?.note.getSlug()).toBe('mi-nota');
    });
  });

  describe('papelera masiva y purga física', () => {
    const idA = '0190a5c8-7abc-7def-8abc-0123456789ab';
    const idB = '0190a5c8-7abc-7def-9abc-0123456789ab';

    beforeEach(() => {
      prisma.notes.updateMany = jest.fn().mockResolvedValue({ count: 2 });
      prisma.$executeRaw = jest.fn().mockResolvedValue(2);
    });

    it('softDeleteMany solo toca notas activas del usuario y sella ambas fechas', async () => {
      const deleted = await adapter.softDeleteMany('user-1', [idA, idB]);

      expect(deleted).toBe(2);
      expect(prisma.notes.updateMany).toHaveBeenCalledWith({
        where: {
          id: { in: [idA, idB] },
          user_id: 'user-1',
          deleted_at: null,
        },
        data: {
          deleted_at: expect.any(Date),
          updated_at: expect.any(Date),
        },
      });

      const { data } = prisma.notes.updateMany.mock.calls[0][0];
      expect(data.deleted_at.getTime()).toBe(data.updated_at.getTime());
    });

    it('restoreMany solo restaura notas borradas del usuario', async () => {
      prisma.notes.updateMany.mockResolvedValue({ count: 1 });

      const restored = await adapter.restoreMany('user-1', [idA]);

      expect(restored).toBe(1);
      expect(prisma.notes.updateMany).toHaveBeenCalledWith({
        where: {
          id: { in: [idA] },
          user_id: 'user-1',
          deleted_at: { not: null },
        },
        data: { deleted_at: null, updated_at: expect.any(Date) },
      });
    });

    it('purgeDeletedBefore borra un lote con el cutoff y devuelve las filas', async () => {
      const cutoff = new Date('2026-11-05T03:30:00.000Z');

      const deleted = await adapter.purgeDeletedBefore(cutoff, 500);

      expect(deleted).toBe(2);
      const sql = prisma.$executeRaw.mock.calls[0][0];
      expect(sql.strings.join(' ')).toContain('deleted_at <');
      expect(sql.values).toContain(cutoff);
      expect(sql.values).toContain(500);
    });

    it('no ejecuta SQL con listas vacías', async () => {
      await expect(adapter.softDeleteMany('user-1', [])).resolves.toBe(0);
      await expect(adapter.restoreMany('user-1', [])).resolves.toBe(0);
      expect(prisma.notes.updateMany).not.toHaveBeenCalled();
    });
  });
});
