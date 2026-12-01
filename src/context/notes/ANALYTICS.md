# Analítica de notas públicas

## Ingesta (sin JWT)

| Método | Ruta | Límite |
| --- | --- | --- |
| `POST` | `/public/notes/:id/views` | 60 req/min por IP |
| `PATCH` | `/public/notes/:id/views/:viewId` | 120 req/min por IP |
| `POST` | `/public/notes/:id/views/:viewId/events` | 120 req/min por IP |

- Solo notas `is_public = true` y `deleted_at IS NULL`; el resto responde `404`.
- Una vista debe pertenecer a la nota indicada (`view_id` + `note_id`).
- `events` acepta como máximo 50 elementos por petición y los tipos
  `click | copy | link | share | scroll`.

## Lectura (JWT)

`GET /notes/:id/analytics?from=&to=` — solo el dueño; `404` para el resto.
Por defecto devuelve los últimos 30 días y rechaza rangos de más de 365 días.
`from`/`to` aceptan ISO 8601 completo o `YYYY-MM-DD` (día UTC completo).
`byDay` agrupa por fecha UTC (`YYYY-MM-DD`) y los desgloses (`devices`,
`browsers`, `os`, `countries`, `isps`, `referrers`, `topEvents`) se limitan a
los 10 valores más frecuentes. `recent` devuelve como máximo 50 vistas.

## Datos guardados y privacidad

En `note_views` se guardan:

- IP del cliente (`x-forwarded-for`, `cf-connecting-ip` o `req.ip`).
- `User-Agent` completo y derivados calculados en el servidor con
  `ua-parser-js`: `device_type` (mobile/tablet/desktop/bot), navegador,
  versión y SO. El cliente **no** puede imponer su `device_type`.
- País/región/ciudad/ASN/ISP **solo** si el CDN/proxy los envía en headers
  (`cf-ipcountry`, `cf-asn`, `cf-region`, `cf-ipcity`, `cf-isp`,
  `x-vercel-ip-country`, `x-vercel-ip-country-region`, `x-vercel-ip-city`,
  `x-vercel-ip-asn`). No se consultan APIs externas; si no hay header, queda
  `null`.
- `referrer`, `language` y `screen`, acotados por longitud.

En `note_events` se guarda el tipo de interacción, un `target` y un `label`
opcionales. El backend **no** recoge consentimiento; si el producto lo
necesita, el frontend debe condicionar la llamada a estos endpoints.

## Retención

`NOTE_ANALYTICS_RETENTION_DAYS` (por defecto `90`) define cuántos días se
conservan las vistas. Un cron diario a las 03:15 borra las vistas anteriores
a ese corte por lotes; sus eventos se eliminan por `ON DELETE CASCADE`.

`NOTE_ANALYTICS_IP_RETENTION_DAYS` (por defecto `30`) controla cuándo se
elimina la IP cruda de una vista. Pasado ese plazo se conserva solo la huella
pseudonimizada (`ip_hash`), suficiente para deduplicación y anti-abuso.

Si alguna variable no es un número válido o es menor que 1, esa limpieza se
omite y se registra un aviso.

## Aplicar las migraciones

```bash
npx prisma migrate deploy   # producción/CI con las migraciones ya versionadas
# o, en desarrollo:
npx prisma migrate dev
```

Las migraciones son:

- `prisma/migrations/20261130100000_note_show_author`
- `prisma/migrations/20261130110000_note_analytics`

No se ejecutaron contra ninguna base real durante el desarrollo.
