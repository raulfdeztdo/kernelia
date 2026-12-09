# Coding Principles — Kernelia

Refleja el proyecto real. Si una decision cambia en codigo, este documento se actualiza en el mismo PR.

## 1. Contexto del proyecto

- Modo: `greenfield`.
- Tipo: aplicacion web publica, sin auth, agregador de noticias IA con clasificacion automatica.
- Restricciones:
  - Coste objetivo: 0 EUR. Desde la Fase 9.F el sitio se sirve en AWS
    Amplify Gen 3, plan Basic (0 $), solo Kernelia: la cuota es de la cuenta
    de AWS. Supabase Free y Groq free siguen igual. Vercel queda fuera; el
    autoalojamiento en Hepha (Fase 9.E) queda como plan B.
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
- Runtime: Node 22 LTS en local y CI. En produccion (AWS Amplify, Fase
  9.F) la build y las funciones corren en Node 24, empaquetadas por
  `@aws-amplifygen3/adapter-nextjs` a partir de `output: "standalone"`. El
  plan B de Hepha usa `node:22-alpine` en un contenedor arm64
  (`Dockerfile`).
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
- **Coste de servir el sitio (Fases 9.D y 9.E):** el 29-nov-2026 Vercel
  pauso la cuenta Hobby entera al 125 % de sus 4 h de CPU activa. La cuota
  era DE LA CUENTA y la compartia padelstats, asi que los dos sitios
  devolvieron `402` y no se despausaban hasta el 28-dic sin pagar Pro. El
  operador decidio no pagarlo. Desde la Fase 9.F el sitio va en AWS
  Amplify, plan Basic (runbook en `context-docs/amplify-hosting.md`), que
  tiene el mismo modo de fallo: 5 vCPU-h de CPU activa al mes POR CUENTA,
  builds incluidas, y al agotarse se pausa hasta el mes siguiente. Medido:
  ~22 ms por render SSR y ~9 ms por paso de middleware, ~1-1,5 h al mes.
  Kernelia tiene ~5 visitas humanas al dia y casi todo su trafico es de
  bots, asi que las reglas de abajo siguen valiendo. El borde de Amplify
  solo lee `Cache-Control` (no `CDN-Cache-Control`) y solo trae las reglas
  WAF gestionadas de AWS: las reglas propias de bots de abajo son las de
  Cloudflare/Vercel y hoy no aplican.
  - Las tarjetas OG renderizadas (`/api/og`) solo existen para noticias de
    ≤ `OG_CARD_MAX_AGE_DAYS`; el resto usa `public/og/default-<locale>.png`.
  - Los bots SEO y scrapers sin retorno se listan en `lib/robots.ts`
    (`robots.txt`). Los que lo ignoran se cortan con una regla WAF de
    Cloudflare por user-agent. Esa regla **si** sale del repo: la empuja
    `scripts/hepha/cloudflare/apply-rules.ts`, que lee `BLOCKED_BOTS` de
    `lib/robots.ts` y las rutas cacheadas de `cdnCacheRules()`, de modo que
    las dos listas no pueden desincronizarse. En el plan Free de Cloudflare
    no hay regex, asi que la lista va con `contains` encadenados por `or`.
  - Paginas ISR: Next las vuelve a renderizar con el `revalidate` mas
    corto entre el segment config y cada `unstable_cache` que leen. Un
    cache de datos con TTL corto acorta la pagina entera. Las paginas
    de articulo usan `ARTICLE_PAGE_TTL_S` en todo y se purgan por tag
    (`revalidateArticlePage`). Toda mutacion de visibilidad fuera de
    `runClassify` y de las rutas admin (scripts manuales, borrados del
    cleanup) debe llamarla o aceptar hasta 7 dias de pagina desfasada.
  - El sitemap solo lista los ultimos `SITEMAP_WINDOW_DAYS` (90) dias y se
    regenera una vez al dia (`revalidate` en `app/sitemap.ts`). Pesa 2,8 MB,
    asi que regenerarlo mas a menudo o bajo demanda sale mas caro que
    servirlo con un dia de antiguedad. Su TTL de borde **no** puede salir de
    `lib/cdn-cache.ts`: `headers()` no alcanza la ruta de metadata del
    sitemap cuando se sirve desde la cache de prerender (medido en Next
    15.5.18). Va como Cache Rule propia de Cloudflare con TTL explicito de
    1 dia; ver `context-docs/self-hosting.md`.
  - Paginas publicas dinamicas: se cachean en el borde con
    `CDN-Cache-Control` (`lib/cdn-cache.ts`, aplicado desde `headers()` en
    `next.config.ts`). El nombre es el estandar, sin marca: lo leen
    Cloudflare, Fastly, Akamai y Vercel, y ninguno de los tres ultimos
    exige tocar este fichero. Manda sobre el `Cache-Control: private,
    no-store` de Next, no llega al navegador y **no escribe en ISR**: un
    `HIT` cuesta una peticion de borde en vez de un render. El TTL va por
    ruta, segun cada cuanto cambia el dato de verdad, y se justifica en
    ese fichero. No entra ahi nada que dependa de cookie o token, ni lo
    que ya es ISR con purga por tag (`/[locale]/n/[slug]`), ni
    `/api/articles` y `/api/stats`, que responden al auto-refresh del feed.
    **La cabecera sola no basta en Cloudflare:** el HTML no es cacheable
    por defecto, asi que hace falta una Cache Rule que marque esas rutas
    como elegibles con Edge TTL «respect origin». Esa regla y la de bypass
    de `/api/*`, `/admin/*` y `/newsletter/*` estan en
    `context-docs/self-hosting.md`, y su lista de rutas tiene que seguir a
    `cdnCacheRules()`.
  - Trabajo programado que no necesita el servidor web va al worker de
    Hepha (`scripts/worker.ts`, lanzado por
    `scripts/hepha/kernelia-worker.sh`, corre con
    `tsx --tsconfig tsconfig.worker.json`): hoy `ingest` y `og-cards`. El
    codigo que comparte con la app vive en `lib/`, recibe strings ya
    traducidos y no importa `next/*`, salvo `next/og`, que funciona en
    Node puro. Sigue siendo un proceso aparte del contenedor del sitio, y
    por eso usa la DB y no HTTP.
  - Las tarjetas OG de noticias de ≤ 7 dias se sirven desde el bucket
    publico `og-cards` de Supabase Storage. Solo el worker escribe en el,
    con `SUPABASE_SERVICE_ROLE`.
  - Antes de abrir una ruta publica indexable, estimar su coste: URLs ×
    peticiones al mes × (CPU por render + bytes servidos). En Amplify el
    limite son las 5 vCPU-h de CPU activa al mes de la cuenta; en el plan B
    de Hepha, 8 GB de RAM compartidos con ~20 contenedores y una subida
    domestica.
  - En Amplify la cache incremental (ISR y datos) la gestiona la
    plataforma a traves del adaptador (OpenNext), compartida entre
    instancias, y se purga por tag (`aws amplifygen3 cache purge --tag`).
    Los dos puntos siguientes describen solo el plan B de Hepha.
  - **Un solo proceso (Hepha).** La cache incremental de Next va a disco
    local y eso basta porque hay un contenedor. Si algun dia hay dos replicas hace
    falta un `cacheHandler` compartido: sin el, cada replica tendria su
    propia cache y una purga por tag solo alcanzaria a una.
  - La cache incremental son **dos arboles** (verificado en Next 15.5.18):
    los DATOS (`unstable_cache`/`fetch`) van a `.next/cache/fetch-cache`,
    con clave por hash de argumentos e independientes del build, y las
    paginas ISR **renderizadas** van a `.next/server/app/**`, al lado de
    los bundles compilados. Solo el primero puede ser un volumen; el
    segundo *es* el build. Por eso un redeploy no vuelve a la DB pero si
    vuelve a renderizar cada pagina de articulo una vez. No anadir un
    segundo volumen: taparia el codigo compilado.
  - **Las paginas de articulo en espanol no se sirven de ISR** en
    self-host: con `localePrefix: "as-needed"` el espanol vive en
    `/n/<slug>` y el middleware de next-intl lo reescribe, y la cache
    incremental no sirve rutas reescritas por middleware. `/en/n/<slug>`
    si. El arreglo es sacar el enrutado por idioma a `rewrites` de
    `next.config.ts` y quitar el middleware (tarea propia en `PLAN.md`), no
    ponerle TTL de borde fijo a esa ruta, que sobreviviria a la purga por
    tag. Detalle y medidas en `context-docs/self-hosting.md`.

## 9. CI/CD

- Comandos canonicos:
  - `pnpm install`
  - `pnpm lint`
  - `pnpm typecheck`
  - `pnpm test`
  - `pnpm build`
- CI: GitHub Actions sobre cada PR (lint + typecheck + test + build).
- Deploy: **AWS Amplify, conectado a GitHub** (Fase 9.F). Un push a `main`
  despliega `production`; cualquier otra rama y cada PR despliegan
  `preview`, que comparte la DB de produccion. La build es `amplify.jsonc`
  (adaptador oficial de Next + parche `scripts/amplify/fix-esm-entry.mjs`).
  `aws amplifygen3 deploy` sube el arbol local, para pruebas a `preview`. Variables, dominio, uso y rollback
  en `context-docs/amplify-hosting.md`. El contenedor de Hepha (Fase 9.E,
  `context-docs/self-hosting.md`) es el plan B.
- Cron: el reloj es Hepha. `~/scripts/kernelia-cron.sh` llama a
  `https://kernelia.dev/api/cron/*` con `CRON_SECRET` (classify, broadcast,
  digest), y el worker de Hepha ejecuta `ingest` y `og-cards` contra la DB.
  Amplify no tiene planificador. GitHub Actions (`cron.yml`) sigue siendo la
  red de seguridad, contra la misma URL publica. Limite de funcion: 60 s.
- Release: tag `vX.Y.Z` cuando se promueva una version notable (ver `PLAN.md`).

## 10. Regla de calidad

- Ningun agente asume estructura que este documento no defina.
- Cambios estructurales pasan por `arch-agent` y actualizan este documento en el mismo PR.
