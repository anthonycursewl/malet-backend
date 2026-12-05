import { ArrayMaxSize, ArrayMinSize, IsArray, IsUUID } from 'class-validator';
import { MAX_BULK_NOTE_IDS } from '../../../domain/constants';

/**
 * Lote de ids de notas para operaciones masivas (`bulk-delete`/`bulk-restore`).
 *
 * - 1..100 elementos.
 * - UUID en cualquier versión: las notas usan UUIDv7, pero se aceptan lotes
 *   con ids antiguos (v4) para no romper clientes existentes.
 * - Se permiten duplicados: el caso de uso los deduplica.
 */
export class BulkNoteIdsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_BULK_NOTE_IDS)
  @IsUUID('all', { each: true })
  ids: string[];
}
