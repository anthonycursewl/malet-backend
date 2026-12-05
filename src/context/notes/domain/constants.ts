export const DEFAULT_NOTES_TAKE = 20;
export const MAX_NOTES_TAKE = 50;

/** Máximo de ids aceptados por las operaciones masivas de la papelera. */
export const MAX_BULK_NOTE_IDS = 100;

export const MAX_NOTE_TITLE_LENGTH = 255;
export const MAX_NOTE_CONTENT_LENGTH = 100_000;
export const MAX_NOTE_SEARCH_LENGTH = 200;

/** Longitud del extracto que se muestra en la lista (sin markdown). */
export const NOTE_EXCERPT_LENGTH = 180;

/**
 * Imágenes insertadas en notas (`POST /notes/images`). Mismo límite que las
 * fotos de tienda: el cliente acota antes de subir.
 */
export const NOTE_IMAGE_MAX_BYTES = 5 * 1024 * 1024;

/** Ancho máximo del que se guarda la imagen (nunca se agranda). */
export const NOTE_IMAGE_MAX_WIDTH = 1600;

/** Calidad JPEG del pipeline compartido (`sharp`). */
export const NOTE_IMAGE_QUALITY = 82;
