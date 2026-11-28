# Coding Principles — Kernelia

Refleja el proyecto real. Si una decision cambia en codigo, este documento se actualiza en el mismo PR.

## 1. Contexto del proyecto

- Modo: `greenfield`.
- Tipo: aplicacion web publica, sin auth, agregador de noticias IA con clasificacion automatica.
- Restricciones:
  - Coste objetivo: free tier (Vercel Hobby, Supabase Free, Groq free).
  - Bilingue ES/EN desde el dia 1.
  - SEO-friendly (RSC + metadata por locale).

## 2. Topologia del repositorio

- Monorepo simple (single Next.js app). Sin workspaces.
- Raiz unica.
- Convencion de rutas:
  - `app/` — App Router (paginas, layouts, route handlers).
  - `app/[locale]/` — paginas publicas con segmento de locale.
    Cada noticia publica tiene pagina propia en `app/[locale]/n/[slug]`
    (Fase 9.B): `<slug>-<shortId>`, con `shortId` = 12 hex del UUID
    resuelto por rango sobre la PK. Toda URL de noticia se construye con
    `lib/permalink.ts`; nunca a mano.
  - `app/admin/` — backoffice privado (sin segmento locale, copy en ES).
    `noindex,nofollow` y fuera del sitemap. Toda la rama requiere sesion
    valida; las unicas excepciones son `/admin/login`,
    `/admin/forgot-password` y `/admin/reset-password`.
  - `app/api/` — route handlers (cron, health, admin).
  - `app/api/admin/` — endpoints internos del backoffice (`login`,
    `logout`, `forgot-password`, `reset-password`, gestion de articulos
    y usuarios).
  - `lib/` — utilidades compartidas (clients, helpers).
  - `lib/ai/` — cliente LLM (agnostico de proveedor) + prompts + schemas Zod.
  - `lib/ingest/` — RSS parser, dedupe, normalizacion.
  - `lib/auth/` — hash de contrasenya (bcrypt), tokens de password-reset,
    sesiones HMAC, rate-limit, helpers de cookie. **Server-only**; nunca
    importar desde componentes cliente.
  - `lib/broadcast/` — distribucion automatica a Mastodon + Bluesky +
    Telegram. Per-plataforma: cliente HTTP + format. Orquestador
    common (`run.ts`) que llama a `db/queries/article-broadcasts.ts`
    para idempotencia. **Server-only**. Desde la Fase 9.C `run.ts` publica
    cada hora solo a Mastodon + Bluesky; Telegram recibe un digest a las
    08:00 y a las 17:00 (`digest.ts`), con la franja reservada en
    `channel_digests` (at-most-once aunque varios schedulers coincidan).
  - `lib/email/` — wrapper minimo sobre Resend (`sendPasswordReset`).
  - `lib/permalink.ts` — URLs de noticia (path, href con locale, URL
    absoluta, UTM, imagen social). Unica fuente de verdad del formato.
  - `lib/analytics/` — analitica propia sin cookies (Fase 9.A): parseo
    del payload del beacon, filtro de bots, hash diario de visitante y
    lectura de seguidores por canal. **Server-only**. El unico cliente es
    `components/analytics-beacon.tsx`, que solo hace `sendBeacon` a
    `/api/track`. Nunca se persisten IP ni User-Agent.
  - `db/` — schema Drizzle, migraciones, queries.
  - `db/queries/` — unico punto de acceso a la DB. Incluye
    `users.ts`, `cron-runs.ts` y (en sub-fases siguientes)
    `admin-articles.ts`.
  - `components/` — UI (server y client components).
  - `components/ui/` — primitivos shadcn/ui.
  - `messages/` — `es.json`, `en.json` para next-intl.
  - `tests/` — Vitest unit, Playwright e2e.

## 3. Stack principal

- Lenguaje: **TypeScript** estricto (`"strict": true`, `noUncheckedIndexedAccess: true`).
- Runtime: Node 22 LTS (Vercel default).
- Framework: **Next.js 15** App Router.
- Package manager: **pnpm**.
- Build: Next.js builtin. Lint: ESLint (config Next) + Prettier.
- UI: **Tailwind v4** + **shadcn/ui**.
- i18n: **next-intl**.
- ORM: **Drizzle** + `drizzle-kit` para migraciones.
- DB: **Supabase Postgres** (connection pool por `postgres` driver).
- LLM: **Groq** (`openai/gpt-oss-120b`) via SDK OpenAI-compatible (`openai` npm con `baseURL`).
  El proveedor se configura por entorno (`LLM_BASE_URL` / `LLM_MODEL`): cambiarlo no requiere tocar codigo.
- Validacion: **Zod**.
- Ingesta: `rss-parser`, `cheerio` (parseo de HTML cuando haga falta enriquecer).
- Tests: **Vitest** (unit), **Playwright** (e2e).

## 4. Arquitectura de software

- Patron: **Next.js feature-folders** + capa fina de servicios.
- Limites:
  - **UI** (componentes y paginas) no accede directo a la DB; pasa por `db/queries/*`.
  - **API routes / server actions** orquestan, no contienen logica de negocio compleja.
  - **`lib/ai`**, **`lib/ingest`** y **`db/queries`** son los modulos de dominio.
- Sin DI explicita ni hexagonal: solo modulos con bordes claros.
- Errores: tipos discriminados (`Result<T, E>`) en logica de ingesta y agente IA; `throw` en handlers HTTP solo en errores no recuperables.

## 5. Datos e integraciones

- DB: Postgres en Supabase. Drizzle schema en `db/schema.ts`.
- Migraciones: `drizzle-kit generate` -> `drizzle-kit migrate`. Commit de migraciones SQL al repo.
- Seeds: `db/seed.ts` con fuentes RSS iniciales y categorias canonicas.
- Integraciones externas:
  - Feeds RSS de medios IA (lista en `db/seed.ts`).
  - API del LLM (clasificacion + resumen).
- Dedupe: hash SHA-256 de `url` canonica + `published_at` truncado a hora.

## 6. Testing

- Vitest para unit (logica de ingesta, parsing, schema Zod, helpers).
- Playwright para e2e (carga de home en `/es` y `/en`, filtro por categoria, busqueda).
- TDD donde aporte (parsing y agente IA). Para UI estatica no se exige RED-GREEN previo.
- Cobertura no medida por umbral; se exige test sobre cualquier helper con logica no trivial.
- Comandos canonicos: `pnpm test`, `pnpm test:e2e`.

## 7. Frontend

- Routing: App Router con segmento `[locale]`.
- Estado: Server Components por defecto. Estado de cliente solo cuando aporta (filtros, input de busqueda con debounce).
- Sin libreria de estado global hasta que se demuestre necesario.
- i18n: ver skill `i18n`.
- Estilos: Tailwind utility-first. Variantes con `cva` cuando se repita un patron.
- Componentes: server por defecto; `"use client"` solo cuando hace falta interactividad.

## 8. Backend

- Capas: `route handler -> service (lib/*) -> queries (db/queries/*)`.
- Politica de errores: log estructurado (`pino` o `console.error` con prefijo) en server; nunca exponer stack al cliente.
- Contratos: schemas Zod compartidos entre route handlers y consumidores.
- Seguridad:
  - Cron protegido por `CRON_SECRET` en header (`Authorization: Bearer ...`).
  - Service role key de Supabase **solo** en server (`process.env.SUPABASE_SERVICE_ROLE`).
  - Anon key para lectura publica desde el cliente si se requiere.
  - **Admin (Fase 7):** auth solo en `/admin/*`. Cookie `__Host-kernelia-session`
    firmada con HMAC (`SESSION_SECRET`, >= 32 chars). Login por email +
    contrasenya: hash bcrypt (cost 12) en `users.password_hash`. Resend
    se usa solo para enviar enlaces de password-reset (TTL 30min, SHA-256
    + single-use atomico). Rate-limit in-memory por IP y por email (5/10min
    en forgot-password; 10/10min IP y 5/15min fallo-por-email en login).
    Las respuestas constantes — tanto el endpoint de forgot-password como
    el de login no revelan si el email existe (anti-enumeracion).
- Rate limit en endpoints de busqueda si llegan a publico (no urgente).
- **Coste en Vercel Hobby (Fase 9.D):** la cuota (CPU activa, escrituras
  ISR, transferencia) es de la cuenta y la comparte padelstats; si se
  agota, Vercel pausa los dos proyectos. Casi todo el trafico es de bots.
  - Las tarjetas OG renderizadas (`/api/og`) solo existen para noticias de
    ≤ `OG_CARD_MAX_AGE_DAYS`; el resto usa `public/og/default-<locale>.png`.
  - Los bots SEO y scrapers sin retorno se listan en `lib/robots.ts`
    (`robots.txt`). Los que lo ignoran se cortan con una regla de Vercel
    Firewall por user-agent, que se gestiona en el panel y no esta en el
    repo. Mantener ambas listas sincronizadas.
  - Paginas ISR: Next las vuelve a renderizar con el `revalidate` mas
    corto entre el segment config y cada `unstable_cache` que leen. Un
    cache de datos con TTL corto acorta la pagina entera. Las paginas
    de articulo usan `ARTICLE_PAGE_TTL_S` en todo y se purgan por tag
    (`revalidateArticlePage`). Toda mutacion de visibilidad fuera de
    `runClassify` y de las rutas admin (scripts manuales, borrados del
    cleanup) debe llamarla o aceptar hasta 7 dias de pagina desfasada.
  - El sitemap solo lista los ultimos `SITEMAP_WINDOW_DAYS` (90) dias y se
    regenera una vez al dia (`revalidate` en `app/sitemap.ts`). Pesa 2,8 MB,
    asi que cada regeneracion cuesta ~350 unidades de escritura ISR: subir
    esa frecuencia o regenerarlo bajo demanda sale mas caro que servirlo
    con un dia de antiguedad.
  - Paginas publicas dinamicas: se cachean en la CDN de Vercel con
    `Vercel-CDN-Cache-Control` (`lib/cdn-cache.ts`, aplicado desde
    `headers()` en `next.config.ts`). La cabecera manda sobre el
    `Cache-Control: private, no-store` de Next, no llega al navegador y
    **no escribe en ISR**: un `HIT` cuesta una peticion de CDN en vez de
    un render, y cada despliegue empieza con la cache vacia. El TTL va
    por ruta, segun cada cuanto cambia el dato de verdad, y se justifica
    en ese fichero. No entra ahi nada que dependa de cookie o token, ni
    lo que ya es ISR con purga por tag (`/[locale]/n/[slug]`), ni
    `/api/articles` y `/api/stats`, que responden al auto-refresh del feed.
    El middleware de next-intl corre antes de la CDN, asi que su CPU se
    paga igual en cada `HIT`.
  - Trabajo programado que no necesita Vercel va al worker de Hepha
    (`scripts/worker.ts`, lanzado por `scripts/hepha/kernelia-worker.sh`,
    corre con `tsx --tsconfig tsconfig.worker.json`): hoy `ingest` y
    `og-cards`. El codigo que comparte con Vercel vive en `lib/`, recibe
    strings ya traducidos y no importa `next/*`, salvo `next/og`, que
    funciona en Node puro.
  - Las tarjetas OG de noticias de ≤ 7 dias se sirven desde el bucket
    publico `og-cards` de Supabase Storage. Solo el worker escribe en el,
    con `SUPABASE_SERVICE_ROLE`.
  - Antes de abrir una ruta publica indexable, estimar su coste:
    URLs × renders al mes × CPU por render, y escrituras ISR ≈ KB por
    render / 8.

## 9. CI/CD

- Comandos canonicos:
  - `pnpm install`
  - `pnpm lint`
  - `pnpm typecheck`
  - `pnpm test`
  - `pnpm build`
- CI: GitHub Actions sobre cada PR (lint + typecheck + test + build).
- Deploy: Vercel auto-deploy de `main`. Previews por PR.
- Cron: el reloj es Hepha. `~/scripts/kernelia-cron.sh` llama a `/api/cron/*` con `CRON_SECRET` (classify, broadcast, digest), y el worker de Hepha ejecuta `ingest` y `og-cards` sin pasar por Vercel. GitHub Actions (`cron.yml`) es la red de seguridad.
- Release: tag `vX.Y.Z` cuando se promueva una version notable (ver `PLAN.md`).

## 10. Regla de calidad

- Ningun agente asume estructura que este documento no defina.
- Cambios estructurales pasan por `arch-agent` y actualizan este documento en el mismo PR.
