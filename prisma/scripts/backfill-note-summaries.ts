/**
 * Backfill idempotente de `notes.excerpt` y `notes.word_count`.
 *
 * Usa exactamente las mismas funciones que la API (`note.entity.ts`) para que
 * los resúmenes históricos y los nuevos sean idénticos. Solo actualiza filas
 * cuyo extracto o conteo no coincida; se puede ejecutar varias veces.
 *
 * Uso: `npm run backfill:note-summaries`
 */
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import {
  noteExcerpt,
  noteWordCount,
} from '../../src/context/notes/domain/entities/note.entity';

async function main(): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is required');
  }

  const pool = new Pool({ connectionString });
  const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

  try {
    const notes = await prisma.notes.findMany({
      select: {
        id: true,
        content: true,
        excerpt: true,
        word_count: true,
      },
    });

    let updated = 0;
    for (const note of notes) {
      const excerpt = noteExcerpt(note.content);
      const word_count = noteWordCount(note.content);
      if (note.excerpt === excerpt && note.word_count === word_count) continue;

      await prisma.notes.update({
        where: { id: note.id },
        data: { excerpt, word_count },
      });
      updated += 1;
    }

    const stale = await prisma.notes.count({
      where: { OR: [{ excerpt: '' }, { word_count: 0 }] },
    });

    console.log(
      `[note-summaries] ${notes.length} notas revisadas, ${updated} actualizadas, ${stale} con resumen vacío`,
    );
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

main().catch((error) => {
  console.error('[note-summaries] backfill failed:', error);
  process.exitCode = 1;
});
