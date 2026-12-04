import { uuidv7 } from './uuid-v7';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

describe('uuidv7', () => {
  it('genera un UUID con formato y versión 7', () => {
    const id = uuidv7();

    expect(id).toMatch(UUID_PATTERN);
    expect(id[14]).toBe('7');
    expect(['8', '9', 'a', 'b']).toContain(id[19]);
  });

  it('codifica el timestamp en los primeros 48 bits', () => {
    const now = 1_767_225_600_000; // 2026-01-01T00:00:00Z
    const id = uuidv7(now);
    const timestamp = parseInt(id.slice(0, 8) + id.slice(9, 13), 16);

    expect(timestamp).toBe(now);
  });

  it('ordena lexicográficamente por tiempo', () => {
    const earlier = uuidv7(1_700_000_000_000);
    const later = uuidv7(1_700_000_000_001);

    expect(earlier < later).toBe(true);
  });

  it('no repite IDs en una ráfaga', () => {
    const ids = new Set(
      Array.from({ length: 5_000 }, () => uuidv7(1_700_000_000_000)),
    );

    expect(ids.size).toBe(5_000);
  });

  it('rechaza timestamps fuera de rango', () => {
    expect(() => uuidv7(-1)).toThrow('timestamp out of range');
    expect(() => uuidv7(2 ** 48)).toThrow('timestamp out of range');
  });
});
