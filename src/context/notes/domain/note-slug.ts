/**
 * Slugs human-readable para notas.
 *
 * Reglas del contrato:
 * - ASCII en minúsculas: `[a-z0-9]+(-[a-z0-9]+)*`.
 * - Máximo 80 caracteres.
 * - Fallback `nota` cuando el título no aporta ningún carácter válido.
 * - El slug es estable: solo se genera al crear (o si el cliente lo pide de
 *   forma explícita); cambiar el título no lo modifica.
 */
export const NOTE_SLUG_MAX_LENGTH = 80;
export const NOTE_SLUG_FALLBACK = 'nota';
export const NOTE_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** UUID en cualquier versión (los ids de nota son UUID v4). */
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Caracteres que NFD no descompone en ASCII. */
const EXTRA_ASCII: Record<string, string> = {
  ø: 'o',
  æ: 'ae',
  œ: 'oe',
  ß: 'ss',
  ł: 'l',
  đ: 'd',
  ð: 'd',
  þ: 'th',
};

export function isUuid(value: string): boolean {
  return UUID_PATTERN.test((value ?? '').trim());
}

/**
 * Normaliza un texto a slug: quita acentos/ñ, emojis y puntuación, convierte
 * cualquier separador en guion y recorta a 80 caracteres. Devuelve `''` si no
 * queda ningún carácter utilizable (el llamador decide el fallback).
 */
export function normalizeSlug(value?: string | null): string {
  const text = (value ?? '')
    .toLowerCase()
    .replace(/[øæœßłđðþ]/g, (char) => EXTRA_ASCII[char] ?? char)
    // NFD separa `á` en `a` + tilde; los combining marks se eliminan.
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  return text.slice(0, NOTE_SLUG_MAX_LENGTH).replace(/-+$/g, '');
}

/** Slug base a partir del título; nunca vacío. */
export function slugifyTitle(title?: string | null): string {
  return normalizeSlug(title) || NOTE_SLUG_FALLBACK;
}

/** Añade el sufijo `-2`, `-3`… sin superar el máximo. */
export function slugWithSuffix(base: string, suffix: number): string {
  const normalized = normalizeSlug(base) || NOTE_SLUG_FALLBACK;
  if (suffix <= 1) return normalized;

  const tail = `-${suffix}`;
  const head = normalized
    .slice(0, NOTE_SLUG_MAX_LENGTH - tail.length)
    .replace(/-+$/g, '');
  return `${head || NOTE_SLUG_FALLBACK}${tail}`.slice(0, NOTE_SLUG_MAX_LENGTH);
}

/**
 * Resuelve una colisión probando `base`, `base-2`, `base-3`… El callback
 * consulta la persistencia (debe incluir notas borradas: el slug es único
 * global). Es async para no acoplar el dominio a Prisma.
 */
export async function resolveUniqueSlug(
  base: string,
  isTaken: (slug: string) => boolean | Promise<boolean>,
): Promise<string> {
  const normalized = normalizeSlug(base) || NOTE_SLUG_FALLBACK;

  if (!(await isTaken(normalized))) return normalized;

  // Límite defensivo: con 80 caracteres hay espacio de sobra para miles de
  // notas con el mismo título. Evita un bucle infinito ante un bug del caller.
  for (let suffix = 2; suffix <= 10_000; suffix += 1) {
    const candidate = slugWithSuffix(normalized, suffix);
    if (!(await isTaken(candidate))) return candidate;
  }

  throw new Error('Unable to allocate a unique note slug');
}

/** `true` si el valor ya es un slug válido (lowercase, guiones, <= 80). */
export function isNoteSlug(value: string): boolean {
  const candidate = (value ?? '').trim();
  return (
    candidate.length > 0 &&
    candidate.length <= NOTE_SLUG_MAX_LENGTH &&
    NOTE_SLUG_PATTERN.test(candidate)
  );
}
