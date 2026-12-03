/**
 * Backfill idempotente de `notes.slug`.
 *
 * Usa exactamente la misma utilidad que la API (`note-slug.ts`) para que los
 * slugs históricos y los nuevos compartan formato. Solo rellena filas sin
 * slug; se puede ejecutar varias veces sin efectos secundarios.
 *
 * Uso: `npm run backfill:note-slugs`
 */
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import {
  resolveUniqueSlug,
  slugifyTitle,
} from '../../src/context/notes/domain/note-slug';

async function main(): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is required');
  }

  const pool = new Pool({ connectionString });
  const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

  try {
    const notes = await prisma.notes.findMany({
      select: { id: true, title: true, slug: true },
      orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
    });

    const taken = new Set(
      notes.map((note) => note.slug).filter((slug): slug is string => !!slug),
    );

    let updated = 0;
    for (const note of notes) {
      if (note.slug) continue;

      const slug = await resolveUniqueSlug(slugifyTitle(note.title), (value) =>
        taken.has(value),
      );

      await prisma.notes.update({
        where: { id: note.id },
        data: { slug },
      });

      taken.add(slug);
      updated += 1;
    }

    const missing = await prisma.notes.count({ where: { slug: '' } });
    console.log(
      `[note-slugs] ${notes.length} notas revisadas, ${updated} actualizadas, ${missing} sin slug`,
    );
    if (missing > 0) {
      throw new Error('Some notes still have an empty slug');
    }
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

main().catch((error) => {
  console.error('[note-slugs] backfill failed:', error);
  process.exitCode = 1;
});
