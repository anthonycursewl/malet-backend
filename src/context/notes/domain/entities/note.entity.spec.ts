import { Note, NotePrimitives } from './note.entity';

const base: NotePrimitives = {
  id: '3f2504e0-4f89-41d3-9a0c-0305e82c3301',
  user_id: 'user-1',
  title: 'Mi nota',
  content: '# Hola **mundo**',
  slug: 'mi-nota',
  pinned: false,
  is_public: false,
  show_author: true,
  created_at: new Date('2026-01-01T00:00:00.000Z'),
  updated_at: new Date('2026-01-02T00:00:00.000Z'),
  deleted_at: null,
};

describe('Note summaries', () => {
  it('usa excerpt y word_count persistidos sin recalcular desde content', () => {
    const note = Note.fromPrimitives({
      ...base,
      excerpt: 'Resumen guardado',
      word_count: 99,
    });

    expect(note.toSummary()).toMatchObject({
      excerpt: 'Resumen guardado',
      word_count: 99,
    });
  });

  it('calcula el resumen desde content cuando no está persistido', () => {
    const note = Note.fromPrimitives(base);

    expect(note.toSummary()).toMatchObject({
      excerpt: 'Hola mundo',
      word_count: 2,
    });
  });

  it('genera IDs UUIDv7 al crear', () => {
    const note = Note.create({ user_id: 'user-1', title: 'Nueva' });

    expect(note.getId()).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });
});
