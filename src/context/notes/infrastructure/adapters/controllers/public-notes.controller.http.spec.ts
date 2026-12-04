import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import { Note } from '../../../domain/entities/note.entity';
import {
  NOTES_USECASE,
  NotesUseCase,
} from '../../../domain/ports/in/notes.usecase';
import { PublicNotesController } from './public-notes.controller';

describe('PublicNotesController (HTTP cache)', () => {
  let app: INestApplication;
  let useCase: jest.Mocked<NotesUseCase>;

  beforeAll(async () => {
    useCase = { getPublicById: jest.fn() } as any;

    const moduleRef = await Test.createTestingModule({
      controllers: [PublicNotesController],
      providers: [{ provide: NOTES_USECASE, useValue: useCase }],
    }).compile();

    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    useCase.getPublicById.mockResolvedValue({
      note: Note.fromPrimitives({
        id: '3f2504e0-4f89-41d3-9a0c-0305e82c3301',
        user_id: 'user-1',
        title: 'Mi artículo',
        slug: 'mi-articulo',
        content: '# Hola',
        pinned: false,
        is_public: true,
        show_author: false,
        created_at: new Date('2026-01-01T00:00:00.000Z'),
        updated_at: new Date('2026-01-02T00:00:00.000Z'),
        deleted_at: null,
      }),
      author: null,
      links: [],
      backlinks: [],
    });
  });

  it('sirve 200 con ETag y responde 304 al revalidar', async () => {
    const first = await request(app.getHttpServer())
      .get('/public/notes/mi-articulo')
      .expect(200);

    expect(first.headers.etag).toMatch(/^"[A-Za-z0-9_-]+"$/);
    expect(first.headers['cache-control']).toContain('must-revalidate');
    expect(first.headers['last-modified']).toBe(
      new Date('2026-01-02T00:00:00.000Z').toUTCString(),
    );

    const second = await request(app.getHttpServer())
      .get('/public/notes/mi-articulo')
      .set('If-None-Match', first.headers.etag)
      .expect(304);

    expect(second.text).toBe('');
  });

  it('cambia el ETag cuando cambia la nota', async () => {
    const first = await request(app.getHttpServer())
      .get('/public/notes/mi-articulo')
      .expect(200);

    useCase.getPublicById.mockResolvedValue({
      note: Note.fromPrimitives({
        id: '3f2504e0-4f89-41d3-9a0c-0305e82c3301',
        user_id: 'user-1',
        title: 'Mi artículo actualizado',
        slug: 'mi-articulo',
        content: '# Hola de nuevo',
        pinned: false,
        is_public: true,
        show_author: false,
        created_at: new Date('2026-01-01T00:00:00.000Z'),
        updated_at: new Date('2026-01-03T00:00:00.000Z'),
        deleted_at: null,
      }),
      author: null,
      links: [],
      backlinks: [],
    });

    const second = await request(app.getHttpServer())
      .get('/public/notes/mi-articulo')
      .set('If-None-Match', first.headers.etag)
      .expect(200);

    expect(second.headers.etag).not.toBe(first.headers.etag);
  });
});
