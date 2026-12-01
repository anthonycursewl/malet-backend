# Analítica de notas públicas

## Ingesta (sin JWT)

| Método | Ruta | Límite |
| --- | --- | --- |
| `POST` | `/public/notes/:id/views` | 10 req/min + 60 req/h por IP |
| `PATCH` | `/public/notes/:id/views/:viewId` | 30 req/min + 200 req/h por IP |
| `POST` | `/public/notes/:id/views/:viewId/events` | 60 req/min + 300 req/h por IP |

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
- País/región/ciudad/ASN/ISP: primero se usan los headers del CDN
  (`cf-ipcountry`, `cf-region`, `cf-ipcity`, `x-vercel-*`). Cloudflare **no**
  entrega ISP ni ASN por defecto; para completar esos campos, el worker de
  reputación consulta IPinfo y actualiza la vista sin bloquear la ingesta.
  Requiere `IPINFO_TOKEN` (plan gratuito suficiente para empezar).
- `referrer`, `language` y `screen`, acotados por longitud.

En `note_events` se guarda el tipo de interacción, un `target` y un `label`
opcionales. El backend **no** recoge consentimiento; si el producto lo
necesita, el frontend debe condicionar la llamada a estos endpoints.

## Claves de inteligencia

| Variable | Dónde se obtiene | Uso |
| --- | --- | --- |
| `IPINFO_TOKEN` | `ipinfo.io/signup` → dashboard | País, región, ciudad, ASN e ISP |
| `ABUSEIPDB_API_KEY` | `abuseipdb.com/register` → API | Score de abuso y Tor |
| `TURNSTILE_SECRET_KEY` | Cloudflare Dashboard → Turnstile | Challenge server-side |
| `VITE_TURNSTILE_SITE_KEY` | Cloudflare Dashboard → Turnstile | Challenge en el navegador |
| `GOOGLE_SAFE_BROWSING_API_KEY` | Google Cloud Console → Safe Browsing API | Revisar URLs al publicar |
| `REDIS_URL` | Upstash/Railway/ElastiCache | Rate limit compartido multi-instancia |

Sin `IPINFO_TOKEN` los campos ASN/ISP seguirán vacíos; Cloudflare no los
proporciona por defecto. En local (`localhost`/IP privada) no hay geolocalización
posible: prueba desde una IP pública o en el entorno desplegado.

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
