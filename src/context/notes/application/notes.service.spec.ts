import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { NotesService } from './notes.service';
import {
  NOTE_REPOSITORY_PORT,
  NoteRepository,
} from '../domain/ports/out/note.repository';
import {
  Note,
  noteExcerpt,
  noteWordCount,
} from '../domain/entities/note.entity';
import {
  FILE_STORAGE_PORT,
  FileStoragePort,
} from 'src/shared/infrastructure/file-storage/file-storage.port';
import {
  IMAGE_PROCESSOR_PORT,
  ImageProcessorPort,
} from 'src/shared/infrastructure/image-processing/image-processor.port';
import { NOTE_IMAGE_MAX_WIDTH } from '../domain/constants';
import { SafeBrowsingService } from './safe-browsing.service';

describe('NotesService', () => {
  let service: NotesService;
  let repository: jest.Mocked<NoteRepository>;
  let fileStorage: jest.Mocked<FileStoragePort>;
  let imageProcessor: jest.Mocked<ImageProcessorPort>;

  const makeNote = () =>
    Note.create({
      user_id: 'user-1',
      title: 'Mi nota',
      content: 'Hola **mundo**',
    });

  beforeEach(async () => {
    fileStorage = {
      uploadFile: jest.fn().mockResolvedValue('https://cdn.test/note.jpg'),
      deleteFile: jest.fn().mockResolvedValue(undefined),
    } as any;

    imageProcessor = {
      resize: jest.fn().mockResolvedValue({
        buffer: Buffer.from('resized'),
        fileName: 'note-image_1600.jpg',
        mimeType: 'image/jpeg',
      }),
    } as any;

    repository = {
      save: jest.fn().mockImplementation(async (note: Note) => note),
      findById: jest.fn(),
      findMany: jest.fn(),
      findPublicById: jest.fn(),
      findPublicLinksBySource: jest.fn().mockResolvedValue([]),
      findPublicBacklinks: jest.fn().mockResolvedValue([]),
      update: jest.fn().mockImplementation(async (note: Note) => note),
      delete: jest.fn(),
      restore: jest.fn(),
      hardDelete: jest.fn().mockResolvedValue(undefined),
      softDeleteMany: jest.fn().mockResolvedValue(0),
      restoreMany: jest.fn().mockResolvedValue(0),
      purgeDeletedBefore: jest.fn().mockResolvedValue(0),
      findByTitle: jest.fn().mockResolvedValue(null),
      findTitles: jest.fn().mockResolvedValue([]),
      findLinkTargets: jest.fn().mockResolvedValue([]),
      replaceLinks: jest.fn().mockResolvedValue(undefined),
      findLinksBySource: jest.fn().mockResolvedValue([]),
      findBacklinks: jest.fn().mockResolvedValue([]),
      resolvePendingLinks: jest.fn().mockResolvedValue(0),
      findSourceNotesByTarget: jest.fn().mockResolvedValue([]),
      slugExists: jest.fn().mockResolvedValue(false),
      getGraph: jest
        .fn()
        .mockResolvedValue({ nodes: [], edges: [], truncated: false }),
    } as any;

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        NotesService,
        { provide: NOTE_REPOSITORY_PORT, useValue: repository },
        { provide: FILE_STORAGE_PORT, useValue: fileStorage },
        { provide: IMAGE_PROCESSOR_PORT, useValue: imageProcessor },
        {
          provide: SafeBrowsingService,
          useValue: { assertSafe: jest.fn().mockResolvedValue(undefined) },
        },
      ],
    }).compile();

    service = module.get<NotesService>(NotesService);
  });

  it('creates a note with defaults and trims the title', async () => {
    const note = await service.create('user-1', { title: '  Hola  ' });

    expect(note.getUserId()).toBe('user-1');
    expect(note.getTitle()).toBe('Hola');
    expect(note.getSlug()).toBe('hola');
    expect(note.getContent()).toBe('');
    expect(note.isPinned()).toBe(false);
    expect(note.isPublic()).toBe(false);
    expect(note.isAuthorVisible()).toBe(false);
    expect(repository.save).toHaveBeenCalled();
  });

  it('generates the slug from the title (accents, ñ and emojis removed)', async () => {
    const note = await service.create('user-1', {
      title: 'Canción de Año 🎉',
    });

    expect(note.getSlug()).toBe('cancion-de-ano');
  });

  it('adds a numeric suffix when the generated slug already exists', async () => {
    repository.slugExists.mockImplementation(
      async (slug) => slug === 'mi-nota',
    );

    const note = await service.create('user-1', { title: 'Mi nota' });

    expect(note.getSlug()).toBe('mi-nota-2');
  });

  it('keeps the slug stable when the title changes', async () => {
    const note = await service.create('user-1', { title: 'Título original' });
    repository.findById.mockResolvedValue(note);

    const updated = await service.update('user-1', note.getSlug(), {
      title: 'Título nuevo',
    });

    expect(updated.getTitle()).toBe('Título nuevo');
    expect(updated.getSlug()).toBe('titulo-original');
  });

  it('accepts an explicit slug, normalized, and rejects duplicates', async () => {
    const note = await service.create('user-1', {
      title: 'Otra',
      slug: 'Mi Slug Personal',
    });
    expect(note.getSlug()).toBe('mi-slug-personal');

    repository.slugExists.mockResolvedValue(true);
    await expect(
      service.create('user-1', { title: 'Tercera', slug: 'ocupado' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('creates a note with the author hidden and toggles it later', async () => {
    const note = await service.create('user-1', {
      title: 'Anónima',
      is_public: true,
      show_author: false,
    });

    expect(note.isAuthorVisible()).toBe(false);
    expect((repository.save.mock.calls[0][0] as Note).isAuthorVisible()).toBe(
      false,
    );

    repository.findById.mockResolvedValue(note);
    const updated = await service.update('user-1', note.getId(), {
      show_author: true,
    });

    expect(updated.isAuthorVisible()).toBe(true);
  });

  it('updates fields and bumps updated_at', async () => {
    const note = makeNote();
    repository.findById.mockResolvedValue(note);

    const updated = await service.update('user-1', note.getId(), {
      title: 'Nuevo título',
      content: '# Markdown',
      pinned: true,
    });

    expect(updated.getTitle()).toBe('Nuevo título');
    expect(updated.getContent()).toBe('# Markdown');
    expect(updated.isPinned()).toBe(true);
    expect(updated.getUpdatedAt().getTime()).toBeGreaterThanOrEqual(
      note.getUpdatedAt().getTime(),
    );
    expect(repository.update).toHaveBeenCalled();
  });

  it('passes search, take and cursor to the repository', async () => {
    repository.findMany.mockResolvedValue([]);

    await service.list({
      user_id: 'user-1',
      take: 10,
      cursor: 'note-1',
      search: '  receta  ',
    });

    expect(repository.findMany).toHaveBeenCalledWith({
      user_id: 'user-1',
      take: 10,
      cursor: 'note-1',
      search: 'receta',
    });
  });

  it('listTrash pide solo notas eliminadas y conserva take/cursor', async () => {
    repository.findMany.mockResolvedValue([]);

    await service.listTrash({
      user_id: 'user-1',
      take: 10,
      cursor: 'note-1',
    });

    expect(repository.findMany).toHaveBeenCalledWith({
      user_id: 'user-1',
      take: 10,
      cursor: 'note-1',
      only_deleted: true,
    });
  });

  it('throws NotFound when the note does not belong to the user', async () => {
    repository.findById.mockResolvedValue(null);

    await expect(service.getById('user-2', 'note-1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('soft deletes and restores', async () => {
    const note = makeNote();
    repository.findById.mockResolvedValue(note);

    const deleted = await service.softDelete('user-1', note.getId());
    expect(deleted.isDeleted()).toBe(true);

    const restored = await service.restore('user-1', note.getId());
    expect(restored.isDeleted()).toBe(false);
  });

  it('hard deletes only after finding the note', async () => {
    const note = makeNote();
    repository.findById.mockResolvedValue(note);

    await service.hardDelete('user-1', note.getId());

    expect(repository.hardDelete).toHaveBeenCalledWith(note.getId());
  });

  describe('operaciones masivas de papelera', () => {
    const idA = '0190a5c8-7abc-7def-8abc-0123456789ab';
    const idB = '0190a5c8-7abc-7def-9abc-0123456789ab';

    it('bulkDelete deduplica ids y devuelve requested/deleted', async () => {
      repository.softDeleteMany.mockResolvedValue(2);

      const result = await service.bulkDelete('user-1', [idA, idB, idA]);

      expect(repository.softDeleteMany).toHaveBeenCalledWith('user-1', [
        idA,
        idB,
      ]);
      expect(result).toEqual({ requested: 2, deleted: 2 });
    });

    it('bulkRestore deduplica ids y devuelve requested/restored', async () => {
      repository.restoreMany.mockResolvedValue(1);

      const result = await service.bulkRestore('user-1', [idA, idA]);

      expect(repository.restoreMany).toHaveBeenCalledWith('user-1', [idA]);
      expect(result).toEqual({ requested: 1, restored: 1 });
    });

    it('acota defensivamente a 100 ids únicos', async () => {
      const ids = Array.from(
        { length: 150 },
        (_, index) =>
          `00000000-0000-4000-8000-${index.toString(16).padStart(12, '0')}`,
      );

      const result = await service.bulkDelete('user-1', ids);

      expect(repository.softDeleteMany.mock.calls[0][1]).toHaveLength(100);
      expect(result.requested).toBe(100);
    });

    it('rechaza un lote vacío', async () => {
      await expect(service.bulkDelete('user-1', [])).rejects.toBeInstanceOf(
        BadRequestException,
      );
      await expect(service.bulkRestore('user-1', [])).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(repository.softDeleteMany).not.toHaveBeenCalled();
      expect(repository.restoreMany).not.toHaveBeenCalled();
    });
  });

  it('rejects a duplicated title for the same user', async () => {
    repository.findByTitle.mockResolvedValue(makeNote());

    await expect(
      service.create('user-1', { title: 'Mi nota' }),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(repository.save).not.toHaveBeenCalled();
  });

  it('extracts wiki links and resolves target ids', async () => {
    repository.findTitles.mockResolvedValue([
      { id: 'note-2', title: 'Receta' },
    ]);

    const note = await service.create('user-1', {
      title: 'Índice',
      content: 'Mira [[Receta]] y [[Otra|alias]] y `[[Ignorado]]`',
    });

    expect(repository.replaceLinks).toHaveBeenCalledWith(
      'user-1',
      note.getId(),
      [
        { raw_title: 'Receta', alias: null, target_note_id: 'note-2' },
        { raw_title: 'Otra', alias: 'alias', target_note_id: null },
      ],
    );
  });

  it('returns incoming and outgoing links in the detail', async () => {
    const note = makeNote();
    const backlink = Note.create({
      user_id: 'user-1',
      title: 'Otra',
      content: '[[Mi nota]]',
    });

    repository.findById.mockResolvedValue(note);
    repository.findLinksBySource.mockResolvedValue([
      {
        source_note_id: note.getId(),
        target_note_id: 'note-2',
        raw_title: 'Otra',
        alias: null,
      },
    ]);
    repository.findBacklinks.mockResolvedValue([backlink]);

    const detail = await service.getDetail('user-1', note.getId());

    expect(detail.links).toHaveLength(1);
    expect(detail.backlinks[0].getTitle()).toBe('Otra');
  });

  it('delegates the link target search', async () => {
    repository.findLinkTargets.mockResolvedValue([
      { id: 'n1', title: 'Receta' },
    ]);

    const result = await service.linkTargets('user-1', '  receta  ', 10, 'n2');

    expect(result).toEqual([{ id: 'n1', title: 'Receta' }]);
    expect(repository.findLinkTargets).toHaveBeenCalledWith({
      user_id: 'user-1',
      search: 'receta',
      take: 10,
      exclude_id: 'n2',
    });
  });

  it('delegates the knowledge graph', async () => {
    const graph = {
      nodes: [{ id: 'n1', title: 'Receta', pinned: false, is_public: true }],
      edges: [],
      truncated: false,
    };
    repository.getGraph.mockResolvedValue(graph);

    await expect(service.graph('user-1', 100)).resolves.toEqual(graph);
    expect(repository.getGraph).toHaveBeenCalledWith('user-1', 100);
  });

  it('updates visibility and reads public notes only', async () => {
    const note = makeNote();
    repository.findById.mockResolvedValue(note);

    const updated = await service.update('user-1', note.getId(), {
      is_public: true,
    });
    expect(updated.isPublic()).toBe(true);

    const author = {
      id: 'user-1',
      name: 'Owner',
      username: 'owner',
      avatar_url: null,
      verified: false,
      verification_type: null,
    };
    repository.findPublicById.mockResolvedValue({
      note: updated,
      author,
    });
    repository.findPublicLinksBySource.mockResolvedValue([
      {
        raw_title: 'Receta',
        alias: null,
        target_note_id: 'note-public-2',
        target_slug: 'receta',
      },
    ]);
    repository.findPublicBacklinks.mockResolvedValue([makeNote()]);

    const publicResult = await service.getPublicById(note.getId());
    expect(publicResult.note.isPublic()).toBe(true);
    expect(publicResult.author).toEqual(author);
    expect(publicResult.links).toEqual([
      {
        raw_title: 'Receta',
        alias: null,
        target_note_id: 'note-public-2',
        target_slug: 'receta',
      },
    ]);
    expect(publicResult.backlinks).toHaveLength(1);
    expect(repository.findPublicLinksBySource).toHaveBeenCalledWith(
      note.getId(),
    );
    expect(repository.findPublicBacklinks).toHaveBeenCalledWith(note.getId());

    repository.findPublicById.mockResolvedValue(null);
    await expect(service.getPublicById('private')).rejects.toBeInstanceOf(
      NotFoundException,
    );

    // Una nota privada/inexistente no consulta enlaces ni backlinks.
    repository.findPublicLinksBySource.mockClear();
    repository.findPublicBacklinks.mockClear();
    await expect(service.getPublicById('private')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(repository.findPublicLinksBySource).not.toHaveBeenCalled();
    expect(repository.findPublicBacklinks).not.toHaveBeenCalled();
  });

  describe('uploadImage', () => {
    const makeFile = (
      overrides: Partial<Express.Multer.File> = {},
    ): Express.Multer.File =>
      ({
        fieldname: 'file',
        originalname: 'foto.png',
        mimetype: 'image/png',
        size: 1024,
        buffer: Buffer.from('raw-image'),
        ...overrides,
      }) as Express.Multer.File;

    it('resizes, stores and returns the absolute url', async () => {
      const result = await service.uploadImage('user-1', makeFile());

      expect(imageProcessor.resize).toHaveBeenCalledWith(
        { buffer: Buffer.from('raw-image'), originalname: 'note-image' },
        NOTE_IMAGE_MAX_WIDTH,
        82,
      );
      expect(fileStorage.uploadFile).toHaveBeenCalledWith({
        file: Buffer.from('resized'),
        fileName: 'note-image_1600.jpg',
        mimeType: 'image/jpeg',
        folder: 'notes/user-1',
      });
      expect(result).toEqual({
        url: 'https://cdn.test/note.jpg',
        mime_type: 'image/jpeg',
      });
    });

    it('requires a file', async () => {
      await expect(
        service.uploadImage('user-1', undefined as any),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(fileStorage.uploadFile).not.toHaveBeenCalled();
    });

    it('rejects non-image mimetypes', async () => {
      await expect(
        service.uploadImage(
          'user-1',
          makeFile({ mimetype: 'application/pdf' }),
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(imageProcessor.resize).not.toHaveBeenCalled();
      expect(fileStorage.uploadFile).not.toHaveBeenCalled();
    });

    it('rejects images above the size limit', async () => {
      await expect(
        service.uploadImage('user-1', makeFile({ size: 5 * 1024 * 1024 + 1 })),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(fileStorage.uploadFile).not.toHaveBeenCalled();
    });

    it('maps sharp failures to a clear 400', async () => {
      imageProcessor.resize.mockRejectedValue(new Error('unsupported format'));

      await expect(
        service.uploadImage('user-1', makeFile({ mimetype: 'image/gif' })),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(fileStorage.uploadFile).not.toHaveBeenCalled();
    });

    it('sanitizes the folder so the JWT subject cannot inject paths', async () => {
      await service.uploadImage('../../evil', makeFile());

      expect(fileStorage.uploadFile).toHaveBeenCalledWith(
        expect.objectContaining({ folder: 'notes/evil' }),
      );
    });
  });

  it('rewrites backlinks when a note is renamed (without touching code)', async () => {
    const note = Note.create({
      user_id: 'user-1',
      title: 'Vieja',
      content: 'Contenido',
    });
    const source = Note.create({
      user_id: 'user-1',
      title: 'Índice',
      content: '[[Vieja]] y [[Vieja|alias]] y `[[Vieja]]`',
    });

    repository.findById.mockResolvedValue(note);
    repository.update.mockImplementation(async (value: Note) => value);
    repository.findSourceNotesByTarget.mockResolvedValue([source]);

    await service.update('user-1', note.getId(), { title: 'Nueva' });

    expect(repository.findSourceNotesByTarget).toHaveBeenCalledWith(
      'user-1',
      note.getId(),
      'Vieja',
    );

    const updatedSource = repository.update.mock.calls.find(
      ([value]) => value.getId() === source.getId(),
    )?.[0];

    expect(updatedSource?.getContent()).toContain('[[Nueva]]');
    expect(updatedSource?.getContent()).toContain('[[Nueva|alias]]');
    expect(updatedSource?.getContent()).toContain('`[[Vieja]]`');
  });

  it('builds a summary without the full markdown content', () => {
    const note = Note.create({
      user_id: 'user-1',
      title: 'Receta',
      content: '# Receta\n\n- [ ] Comprar **harina**\n\n[Link](https://x.com)',
    });

    const summary = note.toSummary();

    expect(summary).not.toHaveProperty('content');
    expect(summary.excerpt).toContain('Receta');
    expect(summary.excerpt).toContain('harina');
    expect(summary.excerpt).not.toContain('**');
    expect(summary.word_count).toBeGreaterThan(0);
  });

  it('counts words ignoring markdown and code', () => {
    expect(noteWordCount('## Hola **mundo** `code`')).toBe(3);
    expect(noteWordCount('```ts\nconst x = 1;\n```')).toBe(0);
  });

  it('removes code blocks and headings from the excerpt', () => {
    const excerpt = noteExcerpt(
      '## Título\n\n```ts\nconst x = 1;\n```\n\nTexto final',
    );

    expect(excerpt).toContain('Título');
    expect(excerpt).toContain('Texto final');
    expect(excerpt).not.toContain('const');
    expect(excerpt).not.toContain('##');
  });
});
