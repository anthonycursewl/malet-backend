import {
  NOTE_SLUG_FALLBACK,
  NOTE_SLUG_MAX_LENGTH,
  isNoteSlug,
  isUuid,
  normalizeSlug,
  resolveUniqueSlug,
  slugWithSuffix,
  slugifyTitle,
} from './note-slug';

describe('note-slug', () => {
  describe('normalizeSlug', () => {
    it('lowercases and turns spaces into single hyphens', () => {
      expect(normalizeSlug('  Mi Primera  Nota  ')).toBe('mi-primera-nota');
    });

    it('removes accents and converts ñ to n', () => {
      expect(normalizeSlug('Canción de Año Nuevo')).toBe(
        'cancion-de-ano-nuevo',
      );
      expect(normalizeSlug('Ñandú')).toBe('nandu');
    });

    it('removes punctuation, emojis and symbols', () => {
      expect(normalizeSlug('¡Hola, mundo! 🚀🔥 (2026)')).toBe(
        'hola-mundo-2026',
      );
      expect(normalizeSlug('100% útil: sí/no')).toBe('100-util-si-no');
    });

    it('returns an empty string without usable characters', () => {
      expect(normalizeSlug('')).toBe('');
      expect(normalizeSlug('   ')).toBe('');
      expect(normalizeSlug('😀🎉')).toBe('');
      expect(normalizeSlug('---___!!!')).toBe('');
    });

    it('truncates to 80 characters without a trailing hyphen', () => {
      const slug = normalizeSlug('a'.repeat(70) + ' ' + 'b'.repeat(30));

      expect(slug).toHaveLength(NOTE_SLUG_MAX_LENGTH);
      expect(slug.endsWith('-')).toBe(false);
      expect(slug).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    });

    it('keeps only valid slug characters', () => {
      expect(normalizeSlug('Café & Té — 2x1')).toBe('cafe-te-2x1');
    });
  });

  describe('slugifyTitle', () => {
    it('falls back to `nota` when nothing usable remains', () => {
      expect(slugifyTitle('')).toBe(NOTE_SLUG_FALLBACK);
      expect(slugifyTitle('🎉🎉')).toBe(NOTE_SLUG_FALLBACK);
    });

    it('produces a valid slug from a normal title', () => {
      expect(isNoteSlug(slugifyTitle('Recetas rápidas de mamá'))).toBe(true);
    });
  });

  describe('collisions', () => {
    it('appends -2, -3… until a free slug is found', async () => {
      const taken = new Set(['nota', 'nota-2', 'nota-3']);

      await expect(
        resolveUniqueSlug('nota', (slug) => taken.has(slug)),
      ).resolves.toBe('nota-4');
    });

    it('returns the base slug when it is free', async () => {
      await expect(resolveUniqueSlug('libre', () => false)).resolves.toBe(
        'libre',
      );
    });

    it('does not exceed 80 characters when adding a suffix', () => {
      const slug = slugWithSuffix('x'.repeat(80), 12);

      expect(slug).toHaveLength(NOTE_SLUG_MAX_LENGTH);
      expect(slug.endsWith('-12')).toBe(true);
      expect(isNoteSlug(slug)).toBe(true);
    });

    it('keeps the suffix even if the base is empty', () => {
      expect(slugWithSuffix('🎉', 2)).toBe('nota-2');
    });
  });

  describe('isUuid', () => {
    it('detects canonical UUIDs regardless of case', () => {
      expect(isUuid('3f2504e0-4f89-41d3-9a0c-0305e82c3301')).toBe(true);
      expect(isUuid('3F2504E0-4F89-41D3-9A0C-0305E82C3301')).toBe(true);
    });

    it('rejects slugs and malformed ids', () => {
      expect(isUuid('mi-nota')).toBe(false);
      expect(isUuid('3f2504e0-4f89-41d3-9a0c')).toBe(false);
      expect(isUuid('')).toBe(false);
    });
  });

  describe('isNoteSlug', () => {
    it('accepts lowercase alphanumeric groups separated by hyphens', () => {
      expect(isNoteSlug('hola-mundo-2026')).toBe(true);
      expect(isNoteSlug('nota')).toBe(true);
    });

    it('rejects invalid formats', () => {
      expect(isNoteSlug('Hola')).toBe(false);
      expect(isNoteSlug('-hola')).toBe(false);
      expect(isNoteSlug('hola--mundo')).toBe(false);
      expect(isNoteSlug('hola_mundo')).toBe(false);
      expect(isNoteSlug('a'.repeat(81))).toBe(false);
    });
  });
});
