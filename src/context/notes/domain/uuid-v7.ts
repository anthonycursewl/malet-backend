import { randomBytes } from 'crypto';

const MAX_TIMESTAMP = 0xffffffffffffn;

/**
 * UUIDv7 (RFC 9562): 48 bits de timestamp Unix en ms + versión 7 + 74 bits
 * aleatorios. Al ser ordenable por tiempo, las inserciones caen al final del
 * B-tree en lugar de saltar por todo el índice como UUIDv4.
 *
 * Se genera en la app (no se depende de `uuid`, que es ESM y rompe Jest) y la
 * base también tiene `uuidv7()` como default de seguridad.
 */
export function uuidv7(now: number = Date.now()): string {
  const timestamp = BigInt(Math.floor(now));
  if (timestamp < 0n || timestamp > MAX_TIMESTAMP) {
    throw new Error('uuidv7: timestamp out of range');
  }

  const bytes = randomBytes(16);

  bytes[0] = Number((timestamp >> 40n) & 0xffn);
  bytes[1] = Number((timestamp >> 32n) & 0xffn);
  bytes[2] = Number((timestamp >> 24n) & 0xffn);
  bytes[3] = Number((timestamp >> 16n) & 0xffn);
  bytes[4] = Number((timestamp >> 8n) & 0xffn);
  bytes[5] = Number(timestamp & 0xffn);

  // Versión 7 en los 4 bits altos del byte 6.
  bytes[6] = (bytes[6] & 0x0f) | 0x70;
  // Variante RFC 4122/9562 (`10xx`) en el byte 8.
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  const hex = bytes.toString('hex');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join('-');
}
