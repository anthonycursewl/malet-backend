import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { BulkNoteIdsDto } from './bulk-note-ids.dto';

const UUID_V4 = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
const UUID_V7 = '0190a5c8-7abc-7def-8abc-0123456789ab';

async function errorsFor(payload: unknown) {
  return validate(plainToInstance(BulkNoteIdsDto, payload));
}

describe('BulkNoteIdsDto', () => {
  it('acepta un lote de 1 elemento con UUIDv4 o UUIDv7', async () => {
    await expect(errorsFor({ ids: [UUID_V4] })).resolves.toHaveLength(0);
    await expect(errorsFor({ ids: [UUID_V7] })).resolves.toHaveLength(0);
  });

  it('acepta hasta 100 ids y permite duplicados (el servicio deduplica)', async () => {
    const ids = Array.from({ length: 100 }, () => UUID_V7);
    await expect(errorsFor({ ids })).resolves.toHaveLength(0);
  });

  it('rechaza más de 100 ids', async () => {
    const ids = Array.from({ length: 101 }, () => UUID_V7);

    const errors = await errorsFor({ ids });

    expect(errors).not.toHaveLength(0);
    expect(errors[0].constraints).toHaveProperty('arrayMaxSize');
  });

  it('rechaza listas vacías o ausentes', async () => {
    await expect(errorsFor({ ids: [] })).resolves.toHaveLength(1);
    await expect(errorsFor({})).resolves.toHaveLength(1);
  });

  it('rechaza ids que no son UUID (incluye slugs)', async () => {
    const errors = await errorsFor({ ids: [UUID_V7, 'mi-nota'] });

    expect(errors).not.toHaveLength(0);
    expect(errors[0].constraints).toHaveProperty('isUuid');
  });

  it('rechaza un body que no es un array', async () => {
    const errors = await errorsFor({ ids: UUID_V7 });

    expect(errors).not.toHaveLength(0);
    expect(errors[0].constraints).toHaveProperty('isArray');
  });
});
