import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PublicNotesController } from './public-notes.controller';
import {
  NOTES_USECASE,
  NotesUseCase,
} from '../../../domain/ports/in/notes.usecase';
import { Note } from '../../../domain/entities/note.entity';

describe('PublicNotesController', () => {
  let controller: PublicNotesController;
  let useCase: jest.Mocked<NotesUseCase>;

  const makePublicNote = (show_author = true) =>
    Note.fromPrimitives({
      id: 'note-1',
      user_id: 'user-1',
      title: 'Mi artículo',
      slug: 'mi-articulo',
      content: '# Hola\n\nMira [[Receta]] y [[Otra nota|alias]]',
      pinned: false,
      is_public: true,
      show_author,
      created_at: new Date('2026-01-01T00:00:00.000Z'),
      updated_at: new Date('2026-01-02T00:00:00.000Z'),
      deleted_at: null,
    });

  const makeRes = () => {
    const res: any = {
      headers: {} as Record<string, string>,
      statusCode: 200,
      body: undefined as unknown,
      setHeader: jest.fn((key: string, value: string) => {
        res.headers[key] = value;
        return res;
      }),
      append: jest.fn((key: string, value: string) => {
        res.headers[key] = res.headers[key]
          ? `${res.headers[key]}, ${value}`
          : value;
        return res;
      }),
      status: jest.fn((code: number) => {
        res.statusCode = code;
        return res;
      }),
      json: jest.fn((body: unknown) => {
        res.body = body;
        return res;
      }),
      end: jest.fn(() => res),
    };
    return res;
  };

  const callGet = async (ref: string, headers: Record<string, string> = {}) => {
    const res = makeRes();
    await controller.get(ref, { headers } as any, res);
    return { result: res.body as any, res };
  };

  beforeEach(async () => {
    useCase = {
      getPublicById: jest.fn(),
    } as any;

    const module: TestingModule = await Test.createTestingModule({
      controllers: [PublicNotesController],
      providers: [{ provide: NOTES_USECASE, useValue: useCase }],
    }).compile();

    controller = module.get(PublicNotesController);
  });

  it('returns the public note with navigable links, linkMap and backlinks', async () => {
    useCase.getPublicById.mockResolvedValue({
      note: makePublicNote(),
      author: {
        id: 'user-1',
        name: 'Owner',
        username: 'owner',
        avatar_url: null,
        verified: false,
        verification_type: null,
      },
      links: [
        {
          raw_title: 'Receta',
          alias: null,
          target_note_id: 'note-public-2',
          target_slug: 'receta',
        },
        {
          raw_title: 'Otra nota',
          alias: 'alias',
          target_note_id: 'note-public-3',
          target_slug: 'otra-nota',
        },
      ],
      backlinks: [
        Note.create({
          user_id: 'user-1',
          title: 'Índice público',
          content: '[[Mi artículo]]',
        }),
      ],
    });

    const { result } = await callGet('note-1');

    expect(result).toEqual(
      expect.objectContaining({
        id: 'note-1',
        slug: 'mi-articulo',
        title: 'Mi artículo',
        is_public: true,
        author: expect.objectContaining({ username: 'owner' }),
      }),
    );
    expect(result.links).toEqual([
      {
        raw_title: 'Receta',
        alias: null,
        target_note_id: 'note-public-2',
        target_slug: 'receta',
        normalized_title: 'receta',
      },
      {
        raw_title: 'Otra nota',
        alias: 'alias',
        target_note_id: 'note-public-3',
        target_slug: 'otra-nota',
        normalized_title: 'otra nota',
      },
    ]);
    expect(result.linkMap).toEqual({
      receta: 'note-public-2',
      'otra nota': 'note-public-3',
    });
    expect(result.backlinks).toEqual([
      expect.objectContaining({
        title: 'Índice público',
        slug: expect.any(String),
      }),
    ]);
    // Campos de artículo calculados sin exponer el contenido crudo extra.
    expect(result.word_count).toBeGreaterThan(0);
    expect(result.excerpt).toContain('Hola');
    expect(result.show_author).toBe(true);
  });

  it('forwards a slug ref to the use case (legacy UUID keeps working)', async () => {
    useCase.getPublicById.mockResolvedValue({
      note: makePublicNote(),
      author: null,
      links: [],
      backlinks: [],
    });

    const { result } = await callGet('mi-articulo');

    expect(useCase.getPublicById).toHaveBeenCalledWith('mi-articulo');
    expect(result.slug).toBe('mi-articulo');
    expect(result.id).toBe('note-1');
  });

  it('hides every author field when show_author is false', async () => {
    useCase.getPublicById.mockResolvedValue({
      note: makePublicNote(false),
      author: null,
      links: [],
      backlinks: [],
    });

    const { result } = await callGet('note-1');

    expect(result.show_author).toBe(false);
    expect(result.author).toBeNull();
    expect(JSON.stringify(result)).not.toContain('owner');
    expect(JSON.stringify(result)).not.toContain('Owner');
  });

  it('returns empty link structures when the note has none', async () => {
    useCase.getPublicById.mockResolvedValue({
      note: makePublicNote(),
      author: {
        id: 'user-1',
        name: 'Owner',
        username: 'owner',
        avatar_url: null,
        verified: false,
        verification_type: null,
      },
      links: [],
      backlinks: [],
    });

    const { result } = await callGet('note-1');

    expect(result.links).toEqual([]);
    expect(result.linkMap).toEqual({});
    expect(result.backlinks).toEqual([]);
  });

  it('propagates the 404 for private or missing notes', async () => {
    useCase.getPublicById.mockRejectedValue(
      new NotFoundException('Note not found'),
    );

    await expect(callGet('private')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('sets a revalidating ETag and answers 304 when it matches', async () => {
    useCase.getPublicById.mockResolvedValue({
      note: makePublicNote(),
      author: null,
      links: [],
      backlinks: [],
    });

    const first = await callGet('mi-articulo');

    expect(first.res.headers.ETag).toMatch(/^"[A-Za-z0-9_-]+"$/);
    expect(first.res.headers['Cache-Control']).toContain('must-revalidate');
    expect(first.res.headers['Last-Modified']).toBe(
      new Date('2026-01-02T00:00:00.000Z').toUTCString(),
    );

    const second = await callGet('mi-articulo', {
      'if-none-match': first.res.headers.ETag,
    });

    expect(second.res.statusCode).toBe(304);
    expect(second.res.end).toHaveBeenCalled();
    expect(second.res.json).not.toHaveBeenCalled();
  });

  it('accepts weak or listed If-None-Match values', async () => {
    useCase.getPublicById.mockResolvedValue({
      note: makePublicNote(),
      author: null,
      links: [],
      backlinks: [],
    });

    const first = await callGet('mi-articulo');
    const second = await callGet('mi-articulo', {
      'if-none-match': `"otro", W/${first.res.headers.ETag}`,
    });

    expect(second.res.statusCode).toBe(304);
  });
});
