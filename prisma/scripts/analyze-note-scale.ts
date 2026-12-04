/**
 * Diagnóstico read-only para decidir si merece la pena la Fase 4
 * (bigint identity interno + UUID público) o particionar `notes`.
 *
 * Uso:
 *   npm run analyze:scale
 *   npm run analyze:scale -- --json
 *
 * No escribe nada. Se puede ejecutar contra producción.
 */
import 'dotenv/config';
import { Client } from 'pg';

const MB = 1024 * 1024;
const GB = 1024 * MB;
const TARGETS = [100_000, 1_000_000, 10_000_000];

/** Umbrales de decisión. Ajustables si el producto cambia. */
const THRESHOLDS = {
  evaluateNotes: 5_000_000,
  evaluateDbBytes: 100 * GB,
  evaluateWritesPerDay: 5_000_000,
  planNotes: 20_000_000,
  planDbBytes: 500 * GB,
};

const RELATED_TABLES = [
  'note_links',
  'note_views',
  'note_events',
  'note_private_shares',
];

type Json = Record<string, unknown>;

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes >= GB) return `${(bytes / GB).toFixed(2)} GB`;
  if (bytes >= MB) return `${(bytes / MB).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} kB`;
  return `${Math.round(bytes)} B`;
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat('es-ES').format(Math.round(value));
}

function settingBytes(setting: { setting: string; unit?: string }): number {
  const value = Number(setting.setting);
  switch (setting.unit) {
    case '8kB':
      return value * 8 * 1024;
    case 'kB':
      return value * 1024;
    case 'MB':
      return value * MB;
    case 'GB':
      return value * GB;
    default:
      return value;
  }
}

async function scalar<T>(client: Client, sql: string): Promise<T> {
  const result = await client.query(sql);
  const row = result.rows[0] ?? {};
  return Object.values(row)[0] as T;
}

async function main(): Promise<void> {
  const json = process.argv.includes('--json');
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL is required');

  const client = new Client({
    connectionString,
    ssl: connectionString.includes('sslmode=require')
      ? { rejectUnauthorized: false }
      : undefined,
  });
  await client.connect();

  try {
    const version = await scalar<string>(client, 'select version()');
    const dbName = await scalar<string>(client, 'select current_database()');
    const dbBytes = Number(
      await scalar<string>(
        client,
        `select pg_database_size(current_database())::text`,
      ),
    );

    const reltuples = Number(
      await scalar<string>(
        client,
        `select greatest(reltuples, 0)::bigint::text from pg_class where oid = 'notes'::regclass`,
      ),
    );

    // count(*) exacto solo mientras la tabla es manejable; después se usa la
    // estimación de `pg_class` (el analizador debe ser barato en producción).
    const notes = Number(
      reltuples > 2_000_000
        ? reltuples
        : await scalar<string>(client, 'select count(*)::text from notes'),
    );

    const noteStats = (
      await client.query(`
        select
          count(*) filter (where deleted_at is not null)::int as deleted,
          count(*) filter (where is_public)::int as public,
          coalesce(round(avg(length(content)))::int, 0) as avg_content_chars,
          coalesce(max(length(content))::int, 0) as max_content_chars
        from notes
      `)
    ).rows[0];

    const sizes = (
      await client.query(`
        select
          pg_relation_size('notes')::bigint as heap_bytes,
          pg_indexes_size('notes')::bigint as index_bytes,
          pg_total_relation_size('notes')::bigint as total_bytes
      `)
    ).rows[0];

    const indexes = (
      await client.query(`
        select
          indexrelname as name,
          pg_relation_size(indexrelid)::bigint as bytes,
          idx_scan::bigint as scans
        from pg_stat_user_indexes
        where relname = 'notes'
        order by bytes desc
      `)
    ).rows;

    const related = (
      await client.query(
        `
        select
          c.relname as name,
          coalesce(s.n_live_tup, 0)::bigint as live_tuples,
          pg_total_relation_size(c.oid)::bigint as total_bytes,
          pg_relation_size(c.oid)::bigint as heap_bytes,
          pg_indexes_size(c.oid)::bigint as index_bytes
        from pg_class c
        left join pg_stat_user_tables s on s.relid = c.oid
        where c.relname = any($1::text[])
        order by total_bytes desc
      `,
        [RELATED_TABLES],
      )
    ).rows;

    const perUser = (
      await client.query(`
        select
          coalesce(round(percentile_cont(0.5) within group (order by n))::int, 0) as p50,
          coalesce(round(percentile_cont(0.95) within group (order by n))::int, 0) as p95,
          coalesce(round(percentile_cont(0.99) within group (order by n))::int, 0) as p99,
          coalesce(max(n), 0)::int as max
        from (select user_id, count(*)::int as n from notes group by user_id) s
      `)
    ).rows[0];

    const monthly = (
      await client.query(`
        select to_char(date_trunc('month', created_at), 'YYYY-MM') as month,
               count(*)::int as notes
        from notes
        where created_at >= now() - interval '12 months'
        group by 1
        order by 1
      `)
    ).rows;

    const last30 = Number(
      await scalar<string>(
        client,
        `select count(*)::text from notes where created_at >= now() - interval '30 days'`,
      ),
    );
    const last6Months = Number(
      await scalar<string>(
        client,
        `select count(*)::text from notes where created_at >= now() - interval '6 months'`,
      ),
    );

    const dbStats = (
      await client.query(`
        select
          stats_reset,
          tup_inserted::bigint as inserted,
          tup_updated::bigint as updated,
          tup_deleted::bigint as deleted,
          blks_hit::bigint as hits,
          blks_read::bigint as reads
        from pg_stat_database
        where datname = current_database()
      `)
    ).rows[0];

    const tableStats = (
      await client.query(
        `
        select
          relname as name,
          n_live_tup::bigint as live,
          n_dead_tup::bigint as dead,
          seq_scan::bigint as seq_scans,
          idx_scan::bigint as idx_scans,
          n_tup_ins::bigint as inserts,
          n_tup_upd::bigint as updates,
          n_tup_del::bigint as deletes,
          last_autovacuum
        from pg_stat_user_tables
        where relname = any($1::text[])
        order by relname
      `,
        [['notes', ...RELATED_TABLES]],
      )
    ).rows;

    const settings = (
      await client.query(`
        select name, setting, unit
        from pg_settings
        where name in (
          'shared_buffers', 'work_mem', 'maintenance_work_mem',
          'max_connections', 'effective_cache_size'
        )
        order by name
      `)
    ).rows;

    const row = (name: string) => related.find((r: any) => r.name === name);
    const linkRows = Number(row('note_links')?.live_tuples ?? 0);
    const viewRows = Number(row('note_views')?.live_tuples ?? 0);
    const eventRows = Number(row('note_events')?.live_tuples ?? 0);
    const shareRows = Number(row('note_private_shares')?.live_tuples ?? 0);

    const safeNotes = Math.max(notes, 1);
    const heapPerNote = Number(sizes.heap_bytes) / safeNotes;
    const indexPerNote = Number(sizes.index_bytes) / safeNotes;
    const totalPerNote = Number(sizes.total_bytes) / safeNotes;

    const indexByName = new Map<string, number>(
      indexes.map((i: any) => [i.name, Number(i.bytes)]),
    );
    const searchBytes =
      (indexByName.get('notes_search_trgm_idx') ?? 0) +
      (indexByName.get('notes_search_fts_idx') ?? 0);
    const searchPerNote = searchBytes / safeNotes;

    // Estimación de ahorro al pasar UUID (16 B) → bigint (8 B).
    // Incluye heap + una entrada de índice por columna, con la proporción
    // actual de filas hijas por nota. Es una cota aproximada, no exacta.
    const ratios = {
      links: linkRows / safeNotes,
      views: viewRows / safeNotes,
      events: eventRows / safeNotes,
      shares: shareRows / safeNotes,
    };
    const bigintSavingsPerNote =
      8 + // notes.id en heap
      8 + // notes_pkey
      ratios.links * 2 * (8 + 8) + // source_note_id + target_note_id
      ratios.views * (8 + 8) +
      ratios.events * (8 + 8) +
      ratios.shares * (8 + 8);
    const savingsRatio = totalPerNote > 0 ? bigintSavingsPerNote / totalPerNote : 0;

    // `stats_reset` puede ser null en Postgres gestionado; se usa el arranque
    // del servidor como cota inferior del periodo medido.
    const statsResetAt = dbStats?.stats_reset
      ? new Date(dbStats.stats_reset)
      : new Date(
          await scalar<string>(
            client,
            'select pg_postmaster_start_time()::text',
          ),
        );
    const elapsedDays = Math.max(
      (Date.now() - statsResetAt.getTime()) / 86_400_000,
      0.01,
    );
    const writes =
      Number(dbStats?.inserted ?? 0) +
      Number(dbStats?.updated ?? 0) +
      Number(dbStats?.deleted ?? 0);
    const writesPerDay = elapsedDays ? writes / elapsedDays : null;
    const cacheHitRatio =
      Number(dbStats?.hits ?? 0) + Number(dbStats?.reads ?? 0) > 0
        ? Number(dbStats.hits) /
          (Number(dbStats.hits) + Number(dbStats.reads))
        : null;

    const project = (n: number) => ({
      notes: n,
      heap: heapPerNote * n,
      indexes: indexPerNote * n,
      total: totalPerNote * n,
      searchIndexes: searchPerNote * n,
      bigintSavings: bigintSavingsPerNote * n,
    });

    // Extrapolar con 3 notas/mes no es serio: solo se proyecta si hay un
    // ritmo orgánico mínimo. Si no, la decisión va por tamaño/escrituras.
    const recentPacePerMonth = last30 >= 30 ? last30 : last6Months / 6;
    const monthsToEvaluate =
      recentPacePerMonth >= 100
        ? Math.max(
            (THRESHOLDS.evaluateNotes - notes) / recentPacePerMonth,
            0,
          )
        : null;

    let verdict: 'NO_JUSTIFICADA' | 'EVALUAR' | 'PLANIFICAR' = 'NO_JUSTIFICADA';
    if (
      notes >= THRESHOLDS.planNotes ||
      dbBytes >= THRESHOLDS.planDbBytes
    ) {
      verdict = 'PLANIFICAR';
    } else if (
      notes >= THRESHOLDS.evaluateNotes ||
      dbBytes >= THRESHOLDS.evaluateDbBytes ||
      (writesPerDay ?? 0) >= THRESHOLDS.evaluateWritesPerDay
    ) {
      verdict = 'EVALUAR';
    }
    if (verdict === 'NO_JUSTIFICADA' && savingsRatio < 0.1) {
      verdict = 'NO_JUSTIFICADA';
    }

    const report: Json = {
      generatedAt: new Date().toISOString(),
      database: { name: dbName, bytes: dbBytes, version },
      notes: {
        total: notes,
        deleted: noteStats?.deleted ?? 0,
        public: noteStats?.public ?? 0,
        avgContentChars: noteStats?.avg_content_chars ?? 0,
        maxContentChars: noteStats?.max_content_chars ?? 0,
        perUser,
        last30Days: last30,
        monthly,
      },
      sizes: {
        heapBytes: Number(sizes.heap_bytes),
        indexBytes: Number(sizes.index_bytes),
        totalBytes: Number(sizes.total_bytes),
        heapPerNote,
        indexPerNote,
        totalPerNote,
        searchIndexBytes: searchBytes,
        searchIndexShare:
          Number(sizes.index_bytes) > 0
            ? searchBytes / Number(sizes.index_bytes)
            : 0,
        indexes,
        related,
      },
      writeProfile: {
        statsReset: dbStats?.stats_reset ?? null,
        elapsedDays,
        writes,
        writesPerDay,
        cacheHitRatio,
        tables: tableStats,
      },
      settings,
      bigint: {
        savingsPerNote: bigintSavingsPerNote,
        savingsRatio,
        childRowsPerNote: ratios,
      },
      projection: TARGETS.map(project),
      triggers: {
        recentPacePerMonth,
        monthsToEvaluateNotes: monthsToEvaluate,
        evaluateNotes: THRESHOLDS.evaluateNotes,
        evaluateDbBytes: THRESHOLDS.evaluateDbBytes,
        evaluateWritesPerDay: THRESHOLDS.evaluateWritesPerDay,
        planNotes: THRESHOLDS.planNotes,
        planDbBytes: THRESHOLDS.planDbBytes,
      },
      verdict,
    };

    if (json) {
      console.log(JSON.stringify(report, null, 2));
      return;
    }

    console.log('');
    console.log('=== MALET · ANÁLISIS DE ESCALA DE NOTAS ===');
    console.log('');
    console.log(`Postgres: ${String(version).split(',')[0]}`);
    console.log(`Base: ${dbName} · ${formatBytes(dbBytes)}`);
    console.log(
      `Notas: ${formatNumber(notes)} (${noteStats?.public ?? 0} públicas, ${
        noteStats?.deleted ?? 0
      } borradas)`,
    );
    console.log(
      `Contenido: media ${noteStats?.avg_content_chars ?? 0} caracteres · máx ${
        noteStats?.max_content_chars ?? 0
      }`,
    );
    console.log(
      `Notas por usuario: p50 ${perUser.p50} · p95 ${perUser.p95} · p99 ${perUser.p99} · máx ${perUser.max}`,
    );
    console.log(`Creadas últimos 30 días: ${formatNumber(last30)}`);

    if (monthly.length > 0) {
      console.log('');
      console.log('Altas por mes (12 meses):');
      for (const m of monthly) {
        console.log(`  ${m.month}: ${formatNumber(Number(m.notes))}`);
      }
    }

    const setting = (name: string) =>
      settings.find((s: any) => s.name === name);

    console.log('');
    console.log('Configuración relevante:');
    for (const name of [
      'shared_buffers',
      'effective_cache_size',
      'work_mem',
      'max_connections',
    ]) {
      const s = setting(name);
      if (!s) continue;
      const isMemory = name !== 'max_connections';
      console.log(
        `  ${name.padEnd(22)} ${
          isMemory ? formatBytes(settingBytes(s)) : s.setting
        }`,
      );
    }

    console.log('');
    console.log('Tamaño actual de notes:');
    console.log(`  heap:     ${formatBytes(Number(sizes.heap_bytes))}`);
    console.log(`  índices:  ${formatBytes(Number(sizes.index_bytes))}`);
    console.log(`  total:    ${formatBytes(Number(sizes.total_bytes))}`);
    console.log(`  por nota: ${formatBytes(totalPerNote)}`);
    console.log(
      `  búsqueda: ${formatBytes(searchBytes)} (${Math.round(
        (Number(sizes.index_bytes) > 0
          ? searchBytes / Number(sizes.index_bytes)
          : 0) * 100,
      )}% de los índices)`,
    );

    console.log('');
    console.log('Índices de notes:');
    for (const i of indexes) {
      console.log(
        `  ${String(i.name).padEnd(38)} ${formatBytes(Number(i.bytes)).padStart(9)}  ${formatNumber(
          Number(i.scans),
        )} scans`,
      );
    }

    console.log('');
    console.log('Proyección lineal (según el tamaño actual por nota):');
    console.log('  notas        heap       índices    total      búsqueda');
    for (const p of TARGETS.map(project)) {
      console.log(
        `  ${formatNumber(p.notes).padStart(10)}  ${formatBytes(p.heap).padStart(
          8,
        )}  ${formatBytes(p.indexes).padStart(9)}  ${formatBytes(p.total).padStart(
          9,
        )}  ${formatBytes(p.searchIndexes).padStart(9)}`,
      );
    }

    console.log('');
    console.log('Escritura (media histórica desde el reset de stats):');
    console.log(
      `  ${formatNumber(writes)} escrituras en ${
        elapsedDays ? elapsedDays.toFixed(1) : '?'
      } días · ${writesPerDay ? formatNumber(writesPerDay) : '?'}/día`,
    );
    console.log(
      `  cache hit ratio: ${
        cacheHitRatio != null ? (cacheHitRatio * 100).toFixed(2) + '%' : '?'
      }`,
    );

    console.log('');
    console.log('Impacto estimado de UUID → bigint (heap + índices):');
    console.log(
      `  ${formatBytes(bigintSavingsPerNote)}/nota · ${(
        savingsRatio * 100
      ).toFixed(1)}% del tamaño total`,
    );
    console.log(
      `  a 1M de notas: ${formatBytes(bigintSavingsPerNote * 1_000_000)} (frente a ${formatBytes(
        totalPerNote * 1_000_000,
      )} totales)`,
    );

    console.log('');
    console.log('=== VEREDICTO ===');
    if (verdict === 'NO_JUSTIFICADA') {
      console.log('Fase 4 NO justificada todavía.');
      console.log(
        'UUIDv7 + tipo uuid ya resuelven la localidad de inserción; el ahorro de bigint es pequeño frente al coste de migrar 5 FKs.',
      );
    } else if (verdict === 'EVALUAR') {
      console.log('Fase 4: EVALUAR con benchmark antes de implementar.');
      console.log(
        'Se alcanzó al menos un umbral (5M notas, 100 GB o 5M escrituras/día).',
      );
    } else {
      console.log('Fase 4: PLANIFICAR.');
      console.log(
        'Se alcanzó un umbral de planificación (20M notas o 500 GB).',
      );
    }
    if (monthsToEvaluate != null) {
      console.log(
        `  Con el ritmo actual (${formatNumber(
          recentPacePerMonth,
        )} notas/mes), el umbral de 5M se alcanzaría en ~${Math.ceil(
          monthsToEvaluate,
        )} meses.`,
      );
    } else {
      console.log(
        `  Ritmo insuficiente para extrapolar (${formatNumber(
          recentPacePerMonth,
        )} notas/mes). Decide por tamaño, escrituras y latencia, no por tiempo.`,
      );
    }
    console.log('');
    console.log('Antes de tocar IDs, si el crecimiento aprieta:');
    console.log(
      '  1. Reducir el coste de búsqueda (trigram/FTS) o moverlo a un motor dedicado.',
    );
    console.log('  2. Particionar/archivar analítica (note_views, note_events).');
    console.log('  3. Revisar índices con pg_stat_user_indexes y eliminar los no usados.');
    console.log('  4. Solo después: bigint interno + UUID público.');
    console.log('');
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
