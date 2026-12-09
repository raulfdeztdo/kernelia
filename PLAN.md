# PLAN.md — Kernelia

Estado vivo del plan de ejecucion. Se actualiza al cerrar cada fase con la fecha, el commit/PR de referencia y notas relevantes.

**Leyenda de estado:** `pending` · `in-progress` · `done` · `blocked`

---

## Resumen

Kernelia es un agregador de noticias sobre IA con clasificacion automatica via LLM. Web publica, sin auth, UI bilingue ES/EN. Stack: Next.js 15 + Supabase + Drizzle + Groq + Vercel. No es un MVP de descarte: se prueba en dev y se publica una `v0.1.0` como version inicial cuando este lista.

## Estado global

| # | Fase | Estado | Fecha cierre | Notas |
|---|------|--------|--------------|-------|
| 0 | Limpieza y rebranding del repo | **done** | 2026-05-13 | Eliminados 5 agentes y 16 skills. Docs reescritas para Kernelia. |
| 1 | Bootstrap del proyecto Next.js | **done** | 2026-05-13 | Next 15 + TS estricto + Tailwind v4 + next-intl ES/EN + Drizzle + Vitest + Playwright + CI. Build, lint, typecheck y tests verdes. |
| 2 | Modelo de datos e ingesta RSS | **done** | 2026-05-14 | Schema sources/categories/articles aplicado en Supabase. 10 fuentes seeded. Endpoint `/api/cron/ingest` con auth, 975 articulos pending tras smoke real. Dedupe verificado (segunda corrida = 0 inserts). |
| 3 | Agente IA (clasificacion + resumen) | **done** | 2026-05-14 | Cliente Cerebras (openai SDK) + Zod + prompt cerrado a 10 slugs. Endpoint `/api/cron/classify` con auth y param `limit`. Smoke real: 23/23 articulos clasificados, 0 failed, ~280ms latencia media, ~720 tokens/articulo. |
| 4 | Web: listado, filtros, busqueda, i18n | **done** | 2026-05-14 | UI bilingue real (titulos+resumenes en ES y EN almacenados por articulo). Card con filo lateral por categoria, imagen, fuente, fecha relativa. Filtros, busqueda con debounce, paginacion cursor. Cerebras free tier protegido con delay configurable. |
| 5 | Pulido, SEO, accesibilidad | **done** | 2026-05-14 | Metadata por locale (OG, canonical, hreflang+x-default). `sitemap.ts`, `robots.ts`, RSS `/rss.xml?lang=es|en`. Pagina `/about` bilingue con fuentes en vivo. `/api/health` con ping DB + counts. Cron via GitHub Actions (Vercel Hobby restringe a 1/dia). Skip-link, focus-visible global y `prefers-reduced-motion`. |
| 6 | Release v0.1.0 a produccion | **done** | 2026-05-14 | Dominio kernelia.dev con SSL, brand logo, paginacion append-style, cap por fuente=10, cola de clasificacion round-robin, cron en GHA verde, SEO consistente en produccion (canonical/og/robots/sitemap/RSS apuntan a kernelia.dev). `v0.1.0` taggeado y publicado. |
| 7 | Backoffice admin (auth + panel) | **done** | 2026-05-15 | Cinco sub-fases (7.A→7.E) entregadas en PRs separados (#19 schema+auth backend, #20 login UI, #21 dashboard+cron monitor, #22 gestion de articulos, #23 gestion de usuarios). Login `/admin` por magic-link (Resend, dominio kernelia.dev verificado, rate-limit 5/10min IP+email), cookie `__Host-` HMAC, session TTL 7d. Panel con metricas de articulos/categorias/fuentes/tokens, monitor `/admin/cron` ultimas 50 ejecuciones, gestion de articulos con guard de 5-columnas para `→ classified`, `hidden` distinto de `failed`, re-clasificar one-click, gestion de usuarios con guardrails (no self-target, never zero active admins). Audit via `console.log` estructurado. `/admin/*` excluido de sitemap/robots/middleware i18n. Posteriormente extendido en 7.F-H (PRs #24-26) con login por contrasenya+bcrypt, sidebar+health card, y 4 graficas Recharts en el dashboard. |
| 8 | Distribucion y propagacion del portal | **pending** | — | Suite completa de distribucion sin exigir presencia personal en redes. Tres sub-fases: 8.A broadcaster bot multiplataforma (Mastodon + Bluesky + Telegram, espanol, filtro `relevance_score >= 0.75`); 8.B share-buttons en cards publicas + `/about` ampliada con badges de RSS; 8.C newsletter opt-in semanal via Resend + endpoint `/api/stats` publico para transparencia. La marca habla, el operador no. |
| 9 | Visibilidad: posicionamiento, paginas propias, digest y analitica | **in-progress** | — | Tras 4 meses con 2 suscriptores en Telegram. 9.A copy + CTAs + analitica propia en `/admin/analytics`; 9.B pagina por noticia indexable y broadcasts que enlazan a Kernelia; 9.C digest de Telegram 08:00 y 17:00. |

---

## Fase 0 — Limpieza y rebranding del repo · `done`

**Objetivo:** dejar el repo alineado con Kernelia y sin ceremonia de agentes/skills sobrante.

- [x] Eliminar `pm-agent`, `setup-agent`, `tech-agent`, `design-agent`, `devops-agent`.
- [x] Eliminar skills no usadas (16 skills: hexagonal, definiciones HU/FR/DD/TD/UD, glossary-management, product-discovery, seed-data, tdd-methodology, visual-parity-validation, zustand-state, database-prisma, backend-solid, browser-insights-review, task-manager, i18n queda).
- [x] Refinar skill `i18n` para next-intl + ES/EN.
- [x] Reescribir `README.md` con stack y estructura objetivo.
- [x] Reescribir `AGENTS.md` con los 4 agentes.
- [x] Reescribir `context-docs/coding-principles.md` para Kernelia.
- [x] Recortar `context-docs/non-negotiable.md`.
- [x] Eliminar `context-docs/glossary.md`.
- [x] Crear `.env.example`.
- [x] Actualizar `.gitignore` (node_modules, .next, .vercel, .env*).

---

## Fase 1 — Bootstrap del proyecto Next.js · `done`

**Objetivo:** Next.js corriendo en local con TypeScript estricto, Tailwind, shadcn, next-intl con ES/EN y deploy inicial en Vercel conectado a Supabase.

### Completado en local (2026-05-13)

- [x] Scaffold Next 15 manual (App Router + TS + Tailwind v4 + ESLint flat + Prettier).
- [x] `tsconfig.json` con `strict`, `noUncheckedIndexedAccess`, `noImplicitOverride`, `noFallthroughCasesInSwitch`.
- [x] Prettier + plugin tailwind + ESLint flat con reglas estrictas (`no-explicit-any`, `consistent-type-imports`).
- [x] **next-intl 3.26** con segmento `[locale]`, `es` default, `en`, `localePrefix: "as-needed"`, cookie `NEXT_LOCALE`.
- [x] `messages/es.json` y `messages/en.json` con keys de `metadata`, `header`, `home`, `footer`.
- [x] `LocaleSwitcher` cliente con `useTransition` y `router.replace`.
- [x] `components.json` de **shadcn/ui** (style new-york, base neutral) + `lib/utils.cn`.
- [x] **Drizzle** + `drizzle-kit` + driver `postgres`; `db/index.ts` lazy (no rompe sin env); `db/schema.ts` placeholder; `drizzle.config.ts`.
- [x] **Vitest** + jsdom + Testing Library + smoke test (`tests/smoke.test.ts`: keys ES y EN matchean, locales correctos).
- [x] **Playwright** + smoke e2e (`tests/e2e/home.spec.ts`: ES en `/`, EN en `/en`, cambio de locale).
- [x] GitHub Actions `.github/workflows/ci.yml`: lint + typecheck + test + build + e2e.

### Verificacion local

- `pnpm lint` ✔
- `pnpm typecheck` ✔
- `pnpm test` ✔ (3 tests)
- `pnpm build` ✔ (rutas `/es`, `/en`, middleware 47 kB)
- `pnpm dev` sirve `/` con `lang="es"` -> "Últimas noticias"; `/en` con `lang="en"` -> "Latest news".

### Pendiente con accion del usuario

- [ ] Crear proyecto Supabase y rellenar `.env.local` (DATABASE_URL, DATABASE_URL_DIRECT, NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE).
- [ ] `pnpm db:push` para aplicar el schema vacio (validacion de conexion).
- [ ] Crear repo GitHub, primer push (`git init && git remote add origin ...`).
- [ ] Conectar repo a **Vercel** y verificar deploy bilingue.
- [ ] Anadir env vars al proyecto Vercel.

**Criterio de cierre:** preview de Vercel muestra home en ES y EN; CI verde en una PR de prueba.

---

## Fase 2 — Modelo de datos e ingesta RSS · `done`

**Objetivo:** schema en DB y job de ingesta que trae articulos sin clasificar.

### Completado (2026-05-14)

- [x] Schema Drizzle en `db/schema.ts`: `sources`, `categories`, `articles` (con enums `language` y `article_status`).
- [x] Migracion `drizzle/0000_tiresome_stature.sql` aplicada en Supabase via `pnpm db:migrate`.
- [x] Indices: `url_hash` unico, `published_at desc`, `status`, `category_id`.
- [x] Seed `db/seed-data.ts` con 10 categorias canonicas (llm, agents, research, products, robotics, policy, safety, multimodal, coding, other) y 10 fuentes RSS (TechCrunch, The Verge, MIT Tech Review, VentureBeat, Hugging Face, DeepMind, Ars Technica, Wired, Xataka, Genbeta).
- [x] `db/seed.ts` idempotente y autoritativo (borra fuentes que no estan en `seed-data`).
- [x] `lib/ingest/normalize.ts`: `canonicalizeUrl` (strip utm/fbclid/gclid, ordena params, normaliza host y slash), `plainTextExcerpt` (strip HTML + entities + truncado), `parseDate`.
- [x] `lib/ingest/dedupe.ts`: `urlHash = sha256(canonicalizeUrl(url))`.
- [x] `lib/ingest/rss.ts`: parser con timeout 15s, User-Agent propio, custom fields para content:encoded.
- [x] `lib/ingest/run.ts`: orquesta ingesta por fuente con captura de errores aislada.
- [x] `db/queries/{articles,sources}.ts`: insert con `onConflictDoNothing(urlHash)`.
- [x] `lib/auth/cron.ts`: validador de header `Authorization: Bearer ${CRON_SECRET}` con comparacion timing-safe.
- [x] `app/api/cron/ingest/route.ts`: GET/POST autenticado, runtime nodejs, maxDuration 60s, devuelve `IngestSummary`.
- [x] `lib/logger.ts`: JSON structured logger por scope.
- [x] Tests Vitest (`tests/ingest.test.ts`): 14 tests cubriendo canonicalizeUrl, urlHash, plainTextExcerpt, parseDate.
- [x] Scripts `db:seed`, `db:generate`, `db:migrate`, `db:push`, `db:studio` en `package.json`.
- [x] `db/inspect.ts` para verificacion manual del estado.

### Verificacion contra Supabase real

- Primer run: **967 fetched / 967 inserted** en 9.5s, 9/10 fuentes ok (Anthropic 404 -> reemplazada por VentureBeat).
- Segundo run (dedupe): **967 fetched / 0 inserted**.
- Tercer run tras swap: **974 fetched / 8 inserted**, 0 fuentes fallidas.
- Estado final DB: 10 categorias, 10 fuentes activas, 975 articulos en status `pending`.

### Verificacion local

- `pnpm lint` ✔
- `pnpm typecheck` ✔
- `pnpm test` ✔ (17 tests: 3 smoke + 14 ingest)
- `pnpm build` ✔ (rutas: `/[locale]`, `/api/cron/ingest`)

### Notas operativas

- `DATABASE_URL` usa transaction pooler (6543), `DATABASE_URL_DIRECT` usa session pooler (5432) por IPv6-only en la conexion directa de Supabase.
- `Hugging Face Blog` trae 777 articulos historicos en el primer feed (no es bug, su RSS lista todo).
- Endpoint protegido: sin header devuelve `401 unauthorized`; con `Bearer $CRON_SECRET` ejecuta y devuelve resumen JSON.

---

## Fase 3 — Agente IA (clasificacion + resumen) · `done`

**Objetivo:** procesar articulos `pending` y producir categoria + resumen validados.

### Completado (2026-05-14)

- [x] Cliente Cerebras en `lib/ai/client.ts` (SDK `openai@4.77` con `baseURL`, defaults `llama3.1-8b` y `https://api.cerebras.ai/v1`).
- [x] Schema Zod en `lib/ai/schemas.ts`: `{ category_slug, summary, language, relevance_score }` + lista cerrada de 10 slugs canonicos + JSON Schema espejo para fallback futuro.
- [x] Prompt cerrado en `lib/ai/prompts/classify-article.ts`: glosario por slug, JSON shape literal en el system prompt, reglas anti-marketing/anti-invento.
- [x] `classifyArticle()` con `response_format: { type: "json_object" }`, parse JSON + validacion Zod estricta.
- [x] Manejo de fallos: try/catch por articulo, `markArticleFailed(id, reason)` graba motivo (truncado 500 chars); el query `listPendingArticles` excluye los `failed` para no reintento automatico.
- [x] Route handler `app/api/cron/classify/route.ts` con `runtime nodejs`, `maxDuration 60`, query `?limit=N` (cap 50), header `Authorization: Bearer ${CRON_SECRET}`.
- [x] `lib/ai/run.ts`: orquesta batch con DI de cliente/fetcher/writers para tests; loguea por articulo (slug, latencia, tokens) y summary final con totales.
- [x] Tests Vitest (`tests/classify.test.ts`): 12 tests — schema (4), classifyArticle con cliente mock (4 happy/error paths), runClassify (3 escenarios: batch ok, JSON invalido, slug desconocido).

### Verificacion contra Cerebras + Supabase real

- Modelos disponibles en el tier del usuario: `llama3.1-8b`, `gpt-oss-120b`, `qwen-3-235b-a22b-instruct-2507`, `zai-glm-4.7`. El default `llama-3.3-70b` devolvia 404 — cambiado a `llama3.1-8b`.
- Smoke 1 (limit=3): 3 ok, latencia media 310ms, ~740 tokens/articulo.
- Smoke 2 (limit=20): 20 ok / 0 failed, 8.8s total, ~280ms/articulo, 14.4k tokens totales.
- Estado DB final: 23 classified, 0 failed, 952 pending.

### Verificacion local

- `pnpm lint` ✔
- `pnpm typecheck` ✔
- `pnpm test` ✔ (29 tests: 3 smoke + 14 ingest + 12 classify)
- `pnpm build` ✔ (rutas: `/[locale]`, `/api/cron/ingest`, `/api/cron/classify`)

### Notas operativas

- `CEREBRAS_MODEL` en `.env.example` ahora es `llama3.1-8b`. Para subir calidad: `gpt-oss-120b` o `qwen-3-235b-a22b-instruct-2507` (mismos endpoints).
- `response_format: json_schema` (strict) no esta soportado en este tier — usado `json_object` y dependencia en el prompt + Zod.
- Articulos `failed` NO se reintentan automaticamente. Script ad-hoc `db/reset-failed.ts` los vuelve a `pending` si fueron fallos de config.
- Smoke runner manual: `pnpm tsx db/smoke-classify.ts <limit>`.
- Fallback (Groq/Gemini) no implementado: pospuesto a si aparece rate-limit en produccion.

---

## Fase 4 — Web: listado, filtros, busqueda, i18n · `done`

**Objetivo:** UI bilingue funcional y agradable.

### Completado (2026-05-14)

- [x] Schema: columna `image_url TEXT` en `articles` (migracion `0001_normal_squadron_supreme.sql`) aplicada en Supabase.
- [x] Extraccion de imagen en RSS (`lib/ingest/rss.ts`): enclosure tipo image, `media:content`, `media:thumbnail`, `<image>`, fallback al primer `<img>` en `content:encoded`/`description`. Helper `extractFirstImage` en `lib/ingest/normalize.ts`.
- [x] Script `db/backfill-images.ts` que re-parsea los feeds y rellena `image_url` de filas existentes con NULL.
- [x] Theme propio en `app/globals.css`: dark por defecto, acentos OKLCH por categoria (10 colores), gradientes ambientales, utilidades `line-clamp-2/3` y `card-hover`.
- [x] `components/header.tsx`: sticky, logo sparkles, tagline, search box centrado, locale switcher; `components/footer.tsx` con creditos + año dinamico.
- [x] `components/search-box.tsx` (client): debounce 350ms -> `router.replace(?q=)`, sync con URL externo via `useEffect`, `useTransition`.
- [x] `components/category-filter.tsx` (client): chip "Todas" + 10 chips con conteo (facets), multi-select via `category=a,b,c`, accent backgrund por categoria activa.
- [x] `components/news-card.tsx`: aspect 16/9 con imagen lazy (referrerPolicy no-referrer) o placeholder con gradiente del acento de su categoria + icono sparkles; badge de categoria flotante; tipografia con line-clamp.
- [x] `app/[locale]/page.tsx`: RSC con `searchParams`, ejecuta `listClassifiedArticles` + `getCategoryFacets` en paralelo, paginacion cursor por `(publishedAt, id)`, estados error/empty/results.
- [x] `db/queries/articles.ts`: `listClassifiedArticles(params)` con filtros, busqueda `ILIKE` sobre title+summary, cursor keyset; `getCategoryFacets()` para conteo por slug.
- [x] `lib/categories.ts` (parse + helpers) y `lib/format.ts` (relative time bilingue con `Intl.RelativeTimeFormat`).
- [x] `messages/{es,en}.json` con keys completas: metadata, header (tagline, search, language), home (heading, subheading, allCategories, resultsCount con plural ICU, loadMore, noResults, error), card, categories (10 slugs), footer (tagline, source, rights).
- [x] `tests/e2e/home.spec.ts`: home ES, home EN, switch locale, click chip "Agentes" -> URL contiene `category=agents`, escribir en search -> URL contiene `q=`.
- [x] Rate-limit hook en `lib/ai/run.ts`: opcion `delayBetweenMs` (default 0); el cron de classify usa **3000ms** (~20 RPM) tras observar 429s a 2s en el free tier de Cerebras.
- [x] Bilingue real: nuevas columnas `title_es`, `title_en`, `summary_es`, `summary_en` (migracion `0002`). El LLM devuelve los 4 campos en cada llamada; `listClassifiedArticles(locale)` selecciona el titulo/resumen del idioma activo via `coalesce(title_<loc>, title)`. La cuasi totalidad de articulos sale en EN del feed; el agente traduce el titulo y genera el resumen fresco en cada idioma.
- [x] Diseno final de tarjeta: filo de 3px en el lateral izquierdo con color de categoria (en vez de franja superior y badge sobre la imagen). Imagen 16:9 limpia, fila inicial con dot+nombre de categoria en minimalismo, titulo, resumen, y al pie fuente + fecha relativa. Sobrio.
- [x] `relevance_score` con `z.coerce.number()` para aguantar respuestas LLM que lo devuelven como string.

### Verificacion contra Supabase real

- Backfill de imagenes: **168/975 articulos** con `image_url` poblada (Verge, MIT, Wired, Xataka, Genbeta exponen media:content/enclosure). Hugging Face Blog no aporta imagenes en RSS (777 articulos sin imagen) — el UI muestra placeholder con gradiente.
- Smoke real `classify` con `delayBetweenMs=2000`: 50 articulos clasificados sin errores ni rate-limit (tiempo ~100s).
- Dev server smoke (`curl` a `/`, `/en`, `/?category=agents`, `/?q=openai`): home renderiza heading correcto por locale, chips muestran `aria-pressed=true` al filtrar, query string se respeta.

### Verificacion local

- `pnpm lint` ✔
- `pnpm typecheck` ✔
- `pnpm test` ✔ (29 tests: 3 smoke + 14 ingest + 12 classify)
- `pnpm build` ✔ (`/[locale]` 15.4 kB, `/api/cron/{ingest,classify}` registradas)

### Notas operativas

- Las imagenes se sirven con `<img>` plano (no `next/image`) para evitar configurar 10 `remotePatterns` y consumo de optimizaciones en Vercel. `loading="lazy"` + `referrerPolicy="no-referrer"`.
- Articulos sin imagen reciben un placeholder con gradiente derivado del color de su categoria — no rompe la maqueta.
- El home solo muestra `status='classified'`. Los `pending` siguen invisibles hasta que el cron los procese.
- Cerebras free tier (`llama3.1-8b`): ~30 RPM. Con `delayBetweenMs=2000` y `limit=10` por tick, un cron cada 5min digiere ~120 articulos/hora — suficiente para ~3 ciclos completos de ingesta al dia.

---

## Fase 5 — Pulido, SEO, accesibilidad · `done`

**Objetivo:** dejar la app presentable y observable antes de produccion.

### Completado (2026-05-14)

- [x] `lib/site.ts`: resolve del origen publico (`NEXT_PUBLIC_SITE_URL` -> `VERCEL_URL` -> `localhost:3000`), `localizedUrl(locale, path)` y `localeAlternates(path)` (incluye `x-default`).
- [x] `app/[locale]/layout.tsx` -> `generateMetadata` con `metadataBase`, `title` template, `description`, OG (`type=website`, `siteName`, `locale`, `alternateLocale`), Twitter `summary_large_image`, `robots` (index/follow + googleBot), `alternates.canonical`, `alternates.languages` y `alternates.types['application/rss+xml']`.
- [x] `app/[locale]/page.tsx` y `app/[locale]/about/page.tsx` extienden la metadata con su propio canonical, OG y alternates por path.
- [x] `app/sitemap.ts`: home + `/about` por locale con `xhtml:link rel=alternate` y `x-default`.
- [x] `app/robots.ts`: allow `/`, disallow `/api/`, `sitemap` y `host`.
- [x] `app/rss.xml/route.ts` + `lib/rss.ts`: builder propio (CDATA, escape XML), endpoint con `?lang=es|en`, `Cache-Control` 10min + SWR 1h, `<atom:link rel=self>`, `<category>` por slug, `pubDate` RFC-822.
- [x] `db/queries/articles.listLatestForFeed(locale)`: select locale-aware con `coalesce(title_<loc>, title)`, ordenado por `publishedAt desc`.
- [x] `app/api/health/route.ts`: `select 1` contra Postgres + ultimo `ingested_at` + counts por status; 200/503; `Cache-Control: no-store`.
- [x] `app/[locale]/about/page.tsx`: explicacion "como funciona", listado de fuentes en vivo (`listSourcesPublic`), categorias con su acento, limites honestos. Bilingue (ES/EN).
- [x] Cron via GitHub Actions (`.github/workflows/cron.yml`): `/api/cron/ingest` cada 3h y `/api/cron/classify?limit=20` cada 30min. Cada job hace `curl` con `Authorization: Bearer ${CRON_SECRET}`. Tambien expone `workflow_dispatch` para disparos manuales. **Por que no Vercel cron**: el plan Hobby restringe schedules a 1/dia, lo que dejaba la clasificacion sin cadencia util.
- [x] `components/skip-link.tsx`: enlace "Saltar al contenido" focado, sr-only por defecto, montado en `LocaleLayout` antes del header.
- [x] Foco accesible: `:focus-visible` global con `outline` accent en `globals.css`; `focus-within` ring en `news-card`; `focus-visible` ring en footer/locale-switcher; `aria-current="page"` y `lang={l}` en `locale-switcher`.
- [x] `CategoryFilter` con `role="group"` y `aria-label` (`home.filterCategoriesAria`).
- [x] `@media (prefers-reduced-motion: reduce)` global: anula transiciones/animaciones no esenciales.
- [x] `messages/{es,en}.json` ampliados con `a11y.skipToContent`, `home.filterCategoriesAria`, `footer.about` y todo el namespace `about.*`.
- [x] Tests Vitest nuevos: `tests/site.test.ts` (9 tests sobre `getSiteUrl`/`localizedUrl`/`localeAlternates`) y `tests/rss.test.ts` (6 tests sobre el builder). Suite total: **45 tests**.

### Verificacion local

- `pnpm lint` ✔
- `pnpm typecheck` ✔
- `pnpm test` ✔ (45 tests: 3 smoke + 14 ingest + 13 classify + 9 site + 6 rss)
- `pnpm build` ✔: rutas registradas `/[locale]`, `/[locale]/about`, `/api/cron/{ingest,classify}`, `/api/health`, `/rss.xml`, `/robots.txt`, `/sitemap.xml`.
- Dev smoke (`curl`): `/robots.txt`, `/sitemap.xml`, `/rss.xml`, `/rss.xml?lang=en`, `/api/health`, `/`, `/en`, `/about`, `/en/about` -> todos `200`. Sitemap incluye `<xhtml:link rel="alternate" hreflang>` para `es`, `en`, `x-default`. RSS valida CDATA y `<atom:link rel=self>`. `/api/health` devuelve `{ status: "ok", lastIngestAt, articles: { total, classified, pending, failed } }`.

### Notas operativas

- `NEXT_PUBLIC_SITE_URL` debe poblarse en Vercel con el dominio publico (sin slash). En local cae a `localhost:3000`.
- Las URLs canonicas de la home difieren entre locales: `/` para `es`, `/en` para `en`. Cada par incluye `hreflang` reciproco + `x-default`.
- Lighthouse en preview queda como tarea de Fase 6 una vez el dominio este en Vercel (necesita HTTPS real para medir).
- El crawler ve solo los items `classified` via RSS / sitemap (la home ya filtra por status). Los `pending` siguen invisibles.
- Cron operado desde GitHub Actions: hace falta crear dos secrets en el repo (Settings -> Secrets and variables -> Actions): `KERNELIA_PROD_URL` (p.ej. `https://kernelia.dev`, sin slash) y `CRON_SECRET` (el mismo string que en Vercel).
- En repos publicos, los workflows de tipo `schedule` se desactivan automaticamente tras **60 dias sin actividad**. Cualquier push o PR resetea el contador.

**Criterio de cierre:** auditoria pasada y crons configurados en Vercel preview.

---

## Fase 6 — Release v0.1.0 a produccion · `done`

**Objetivo:** publicar version inicial estable.

### Sub-fase: ajustes post primer deploy (2026-05-14)

Tres bugs/limitaciones detectados al ver el sitio en produccion (https://kernelia.dev):

- [x] **Tailwind v4 purgaba 9 de 10 variables `--color-cat-*`**. Tailwind v4 tree-shake las variables de `@theme` cuyo uso no detecta estaticamente. Como accedemos via `categoryColorVar(slug)` que construye `var(--color-cat-${slug})` dinamicamente, el scanner no las veia y las eliminaba. Solo `--color-cat-other` sobrevivia (por el fallback literal en `news-card.tsx`). Resultado: las cards de cualquier categoria distinta de `other` no mostraban color de filo ni de badge. Fix: mover las 10 vars de `@theme` a un bloque `:root` regular, que siempre se emite.

- [x] **Una fuente (Hugging Face Blog, 777 articulos) monopolizaria el feed** una vez clasificados todos. Cap implementado en `listClassifiedArticles` via CTE con `row_number() over (partition by source_id order by published_at desc)` y `where rn <= 5`. Cada fuente aporta como mucho sus 5 articulos mas recientes al pool global. Aplicado siempre (incluso con filtros/busqueda) para mantener diversidad. Constante `PER_SOURCE_CAP = 5` documentada arriba del archivo.

- [x] **Muchos articulos sin imagen quedaban con placeholder generico** (gradiente + icono sparkles, leia "missing asset"). Sustituido por `SourceCover`: gradiente con el color de la categoria + nombre de la fuente en tipografia grande + label de categoria. Cada card sin RSS-image ahora se ve intencional, no como un fallo. La extension futura (anyadir `sources.image_url` con OG curado) queda como mejora aditiva no bloqueante.

### Sub-fase: dominio, paginacion append y branding (2026-05-14)

- [x] **Dominio `kernelia.dev`**. Registrado y apuntando a Vercel con SSL emitido. Referencias en `PLAN.md` y `README.md` actualizadas; el origin sigue resolviendose por env (`NEXT_PUBLIC_SITE_URL` -> `VERCEL_URL` -> fallback) sin hardcodearlo en codigo.
- [x] **Logo de marca**. Sustituida la estrella generica del header por el wordmark "K" provisto en `media/logo-kernelia.svg`. Mismos paths inlineados en `components/header.tsx` (con `currentColor` para que herede el acento) y en `app/icon.svg` (color teal `#2dd4bf` para que sea visible en tabs tanto claras como oscuras). `app/apple-icon.png` renderizado a 180x180 desde el SVG con fondo `#0f172a` (no del PNG suelto, que tiene padding y queda pequenyo). README usa una version base64 con el mismo color para consistencia visual en GitHub.
- [x] **Paginacion append-style**. "Cargar mas" ya no navega: nuevo endpoint `GET /api/articles` (locale + cursor + q + category + limit) que sirve JSON, mas `components/article-list.tsx` (client) que mantiene los items ya cargados y anyade 6 mas por click. SSR sigue renderizando los 18 primeros para SEO y first paint. Dedupe por `id` defensivo. Cancelacion via `requestIdRef` para que una respuesta vieja no pise una nueva si el usuario cambia de filtro mid-fetch. Sin auto-scroll: el boton es opt-in (mejor para teclado y para llegar al footer).
- [x] **`PER_SOURCE_CAP` 5 -> 10**. 5 dejaba la home demasiado dispersa cuando habia pocos articulos clasificados; 10 mantiene la diversidad sin ahogar a las fuentes activas.
- [x] **NewsCard como client component**. Necesario para que el grid append pueda re-renderizarse. `getTranslations` -> `useTranslations`. Hidratacion del `<time>` relativo: `suppressHydrationWarning` (deriva inocua de segundos entre SSR y client; alternativa "congelar el valor SSR" envejeceria mal en sesiones largas). El payload se serializa via `ArticleCardView` con `publishedAt: string` para que la misma forma sirva al SSR y al fetch JSON.

### Sub-fase: cron en produccion + cola justa (2026-05-14)

Tras mergear PR #6 a main, la cadena de fallos del cron en GHA se resolvio en cinco pasos sucesivos, todos documentados con commits y test contra el endpoint real:

1. **`No host part in the URL`** — Los secretos `KERNELIA_PROD_URL` y `CRON_SECRET` no existian. GitHub sustituye los secrets ausentes por string vacio en silencio. Fix: anyadir `: "${VAR:?msg}"` guards para fallar con mensaje accionable.
2. **Aun vacios con guards** — Los secretos estaban creados pero en el **environment** `Production`, no a nivel repo. `${{ secrets.* }}` solo lee repo/org-level por defecto. Fix: `environment: Production` declarado en cada job.
3. **`Malformed input to a URL function`** — Posible whitespace o falta de scheme en el valor pegado. Fix: trim + regex `^https?://[^/]+$` con `::error::` explicito si no encaja.
4. **`HTTP 307 Redirecting...`** — Vercel tenia `www.kernelia.dev` como canonico y `kernelia.dev` redirigia. Toda la app (canonical, OG, sitemap, README) apuntaba a apex. Fix de config: invertir en Vercel para que apex sea canonico. Estado consistente con lo que el resto del proyecto declara.
5. **`HTTP 504` timeout** — `/api/cron/classify?limit=20` no cabe en los 60s de Vercel Hobby porque el handler espera `DEFAULT_DELAY_BETWEEN_MS=3000` entre articulos (TPM cap de Cerebras free tier). 19 huecos x 3s = 57s solo de delays, antes de las llamadas LLM. Fix: bajar `limit` a 8 (~45-55s end-to-end). Throughput: 8 art/tick x 48 ticks/dia = 384/dia, drena un backlog de ~900 en ~2.5 dias.

Run manual posterior: `processed=8 classified=8 failed=0 duration=24.2s tokens=7266 HTTP 200 in 24.9s`.

- [x] Cron de clasificacion verde en `main`, schedule cada 30min activo, secretos correctos en environment `Production`.

#### Cola de clasificacion justa (post-mortem post-merge)

Tras el primer tick verde la home seguia mostrando "40 noticias y ya". No era bug visual sino el cap por fuente haciendo su trabajo: 4 fuentes con clasificadas x cap=10 = 40 cards. Diagnostico via `db/inspect-sources.ts`:

```
                            pending   classified
Hugging Face Blog              725         52      <- 42 ocultas por el cap
Google DeepMind Blog           100          0      <- nunca clasificada
Ars Technica - AI               20          0
TechCrunch AI                    0         20      <- 10 ocultas por el cap
The Verge - AI                   1         10
MIT Technology Review            0         10
Genbeta - IA                    10          0
Xataka                          10          0
Wired - AI                      10          0
VentureBeat AI                   7          0
```

`listPendingArticles` ordenaba `ORDER BY ingested_at ASC` puro (FIFO). Hugging Face Blog con 725 pendientes monopolizaba el cron: a ritmo de 8/tick x 48 ticks/dia, el resto de fuentes no se tocarian en ~2 dias. El cap por fuente del lado *display* nunca iba a llenarse mas alla de 4-5 fuentes.

- [x] **Round-robin en `listPendingArticles`**. CTE con `row_number() over (partition by source_id order by ingested_at asc, id asc)`, ordenando el outer por `rn asc, ingested_at asc`. Con limit=N, primero la mas vieja de cada una de N fuentes distintas, luego la segunda de cada una, etc. Verificado contra DB real: en los primeros 16 pendientes ahora aparecen las 8 fuentes con pending (spread 3/2/2/2/2/2/2/1 vs el viejo 16/0/0/0/0/0/0/0 dominado por Hugging Face).
  - **Dic-2026:** el orden pasa a ser el mas *reciente* primero (`order by ingested_at desc, id desc`, outer `rn asc, ingested_at desc`), manteniendo el round-robin. Tras los 10 dias de pausa de Vercel la cabeza FIFO quedo en el 30-nov y todo lo clasificado caia fuera del lookback del broadcast (5d) y del digest (24h). Ver comentario en `db/queries/articles.ts`. Migracion 0016 desactiva VentureBeat (challenge anti-bots de Vercel, 429 desde ago-2026).
- [x] Drizzle gotcha: al pedir tanto `articles.language` como `sources.language` en el inner select de un `$with(...)` CTE, Drizzle no aliasa (emite ambos como `"X"."language"`) y Postgres devuelve "column reference ambiguous". Fix: envolver en `sql<T>...as("article_language" | "source_language")` para forzar nombres distintos. Documentado con comentario en el codigo.
- [x] `db/inspect-sources.ts` y `db/inspect-pending-order.ts` como scripts de diagnostico vivos (no parte del runtime).

### Sub-fase: cierre v0.1.0 (2026-05-14)

- [x] **`NEXT_PUBLIC_SITE_URL` poblado en Vercel Production**. Detectado al smoke-testear: `robots.txt`, `sitemap.xml`, `rss.xml`, `<link rel=canonical>` y `<meta property=og:url>` servian `kernelia.vercel.app` (fallback de `VERCEL_URL`). Causa: `NEXT_PUBLIC_*` se inlinea en el bundle al hacer `next build`, asi que la env var solo aplica a deployments nuevos. Fix: setear `NEXT_PUBLIC_SITE_URL=https://kernelia.dev` y redeploy sin cache. Verificado contra los 5 producers post-redeploy.
- [x] **Cron de clasificacion validado en produccion**. Run manual sobre `main`: `processed=8 classified=8 failed=0 duration=24.6s`. Round-robin observado en la DB: el tick anadio 1 articulo a 8 fuentes distintas (Google DeepMind, Ars Technica, Genbeta, Xataka, Wired, VentureBeat estrenaron clasificacion).
- [x] **`v0.1.0` taggeado y publicado**. Release notes con narrativa de las 6 fases y stack tecnico.

### Pendiente post-release (no bloqueante)

- [ ] Reclasificar el backlog completo de ~870 articulos pending (el cron lo drena en ~2.5 dias automaticamente).
- [ ] Smoke test en produccion con datos reales durante 48h (monitorear `/api/health` y que `classified` siga creciendo).
- [ ] Verificar que el job de `ingest` cada 3h tambien corre al menos una vez (la primera ventana cae aprox a las :00 mas cercanas a un multiplo de 3h UTC).
- [ ] Anuncio publico (opcional).

**Criterio de cierre:** dominio publico sirviendo articulos clasificados al dia, en ES y EN, con SEO consistente y cron auto-sostenido. **Cumplido.**

---

## Fase 7 — Backoffice admin: auth, panel y gestion · `pending`

**Objetivo:** dar al operador humano una superficie privada (`/admin`)
para observar la web, gobernar el contenido y administrar usuarios
sin tocar la DB a mano ni pelearse con Vercel/Supabase para tareas
rutinarias.

### Excepcion a la regla "sin auth"

`context-docs/non-negotiable.md` declara hoy "Web publica, sin auth".
Esta fase introduce auth pero **solo** para la superficie `/admin/*`,
que es estrictamente interna. El feed publico, `/api/articles`,
`rss.xml`, `sitemap.xml`, `robots.txt` y todo lo SEO siguen sin auth
y siguen siendo el producto. `/admin/*` lleva `noindex, nofollow` y
queda fuera del sitemap.

Al cerrar la fase, el mismo PR debe actualizar:
- `context-docs/non-negotiable.md`: reformular el punto a "lectura
  publica + backoffice privado en `/admin`".
- `context-docs/coding-principles.md`: declarar los modulos nuevos
  (`lib/auth/`, `lib/email/`, `db/queries/users.ts`,
  `db/queries/cron-runs.ts`).
- `AGENTS.md`: anyadir nota sobre la superficie admin en el resumen.

### Decisiones de arquitectura (cerradas)

- **Auth:** **magic-link por email**. Sin contrasenyas ni hashes.
  La identidad de un user es su email; para entrar pide un link,
  lo recibe en su bandeja y al pulsarlo se crea una sesion. Esto
  elimina toda la superficie de password storage, rotacion, polizas,
  brute-force y reset flows.
- **Proveedor de email:** **Resend**. Free tier (100 emails/dia)
  cubre con margen el uso real (1-3 emails por sesion por admin).
  Requiere verificar el dominio `kernelia.dev` en Resend (registros
  DNS SPF/DKIM). Si en el futuro hace falta migrar, el helper
  `lib/email/send.ts` aisla la integracion en un punto.
- **Tokens de magic-link:** opaque, 32 bytes random base64url. TTL
  15 min. Se almacena el SHA-256 en `magic_link_tokens.token_hash`
  (no el plaintext); al pulsar el link comparamos hashes via
  `crypto.timingSafeEqual`. Single-use: marca `used_at` al primer
  consumo, rechazo si ya tiene `used_at` o si paso `expires_at`.
- **Bootstrap del admin:** env var `INITIAL_ADMIN_EMAIL`. El seed
  crea un user con ese email **solo si no existe ningun user en
  la tabla todavia** (idempotente). Sin contrasenyas por defecto,
  sin force-change.
- **Sesion:** cookie HTTP-only + signed token. Tabla `sessions`
  (id, user_id, created_at, expires_at, last_used_at) para poder
  revocar logout-side sin esperar a expiracion. La cookie lleva
  solo el `session_id` firmado con HMAC y `SESSION_SECRET`.
  TTL 7 dias; refresh `last_used_at` en cada uso.
- **Locale del admin:** sin segmento `[locale]`. `/admin` plano,
  copy en ES (lengua del operador). Si en el futuro hace falta EN,
  se anyade despues.
- **Rate-limit de magic-link:** in-memory counter por IP **y** por
  email (5 solicitudes / 10 min, lo que se cumpla primero). Bastante
  para Hobby; no necesitamos Redis.
- **Indexacion:** `app/admin/layout.tsx` emite `<meta name="robots"
  content="noindex,nofollow">` y `sitemap.ts` / `robots.ts` excluyen
  explicitamente `/admin`.
- **`user_type` enum.** Solo `admin` hoy. Declarado como enum
  Postgres extensible (`editor`, `viewer` reservados para mas
  adelante) para no migrar de string a enum despues.
- **Gestion de categorias:** **solo a nivel articulo individual**.
  El admin puede reasignar la categoria de un articulo concreto
  entre los 10 slugs vigentes (parte de 7.D). **No** se permite
  editar nombres del catalogo, crear nuevas, ni borrar. Editar el
  catalogo o crear nuevos slugs toca el prompt del LLM y queda
  fuera de scope: si llega a hacer falta se abre como fase aparte.

### Schema (Drizzle)

Tres tablas nuevas + un valor nuevo en `articleStatusEnum`:

```ts
// users — operadores del backoffice (auth por email)
export const userTypeEnum = pgEnum("user_type", ["admin"]); // extensible
export const users = pgTable("users", {
  id: uuid().primaryKey().default(sql`gen_random_uuid()`),
  // Guardar en lowercase + trim para deduplicar variantes ("Foo@x"
  // vs "foo@x"). Validado con Zod antes del insert.
  email: text().notNull().unique(),
  userType: userTypeEnum("user_type").notNull().default("admin"),
  active: boolean().notNull().default(true), // soft-disable sin borrar
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
});

// magic_link_tokens — single-use, TTL corto (15min)
export const magicLinkTokens = pgTable(
  "magic_link_tokens",
  {
    id: uuid().primaryKey().default(sql`gen_random_uuid()`),
    userId: uuid("user_id").notNull().references(() => users.id, {
      onDelete: "cascade",
    }),
    tokenHash: text("token_hash").notNull(), // sha256 del token plaintext
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
  },
  (t) => [index("magic_link_tokens_user_id_idx").on(t.userId)],
);

// sessions — vida del login una vez consumido el magic-link
export const sessions = pgTable("sessions", {
  id: uuid().primaryKey().default(sql`gen_random_uuid()`),
  userId: uuid("user_id").notNull().references(() => users.id, {
    onDelete: "cascade",
  }),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  lastUsedAt: timestamp("last_used_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// cron_runs — historial de ejecuciones para el monitor
export const cronJobEnum = pgEnum("cron_job", ["ingest", "classify"]);
export const cronStatusEnum = pgEnum("cron_run_status", ["ok", "partial", "failed"]);
export const cronRuns = pgTable("cron_runs", {
  id: uuid().primaryKey().default(sql`gen_random_uuid()`),
  job: cronJobEnum().notNull(),
  status: cronStatusEnum().notNull(),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
  finishedAt: timestamp("finished_at", { withTimezone: true }).notNull(),
  durationMs: integer("duration_ms").notNull(),
  // classify: processed/classified/failed/timedOut/budgetExhausted/tokens
  // ingest: feedsAttempted/articlesInserted/errors
  // JSONB libre para no migrar cada vez que cambie el resumen.
  summary: jsonb().notNull(),
  errorMessage: text("error_message"),
});

// articleStatusEnum — anyadir valor "hidden"
// alter type article_status add value 'hidden';
// La migracion debe correr ANTES de cualquier deploy que asuma el
// nuevo valor en aplicacion (Postgres no permite usar valores de
// enum recien anyadidos dentro de la misma transaccion).
```

### Por que `status = 'hidden'` y no una columna `active`

Reutilizar el enum `status` (anyadiendole `hidden`) en lugar de una
columna `active` separada tiene dos ventajas:

1. **Las queries publicas no cambian.** Ya filtran `status =
   'classified'`. Los articulos hidden quedan fuera del feed, RSS,
   sitemap y contadores **automaticamente**, sin tocar 5 sitios.
2. **Una sola fuente de verdad para "estado de un articulo".** Un
   articulo es exactamente uno de: pending, classified, failed,
   hidden. Sin combinaciones imposibles que validar (e.g. "failed
   pero active=true").

El precio: el admin no puede mover `pending → classified` a mano sin
mas. Solo es legal si el articulo ya tiene `category_id`, `title_es`,
`title_en`, `summary_es`, `summary_en` poblados — las mismas
columnas que el clasificador automatico exige. El guard vive en
`adminSetArticleStatus(id, newStatus)` y se valida tanto via Zod
como con un read previo a la DB:

```ts
// db/queries/admin-articles.ts
export async function adminSetArticleStatus(
  id: string,
  newStatus: ArticleStatus,
): Promise<void> {
  if (newStatus === "classified") {
    const [row] = await db
      .select({
        categoryId: articles.categoryId,
        titleEs: articles.titleEs,
        titleEn: articles.titleEn,
        summaryEs: articles.summaryEs,
        summaryEn: articles.summaryEn,
      })
      .from(articles)
      .where(eq(articles.id, id))
      .limit(1);
    if (!row) throw new Error("Article not found");
    const missing = [];
    if (!row.categoryId) missing.push("category_id");
    if (!row.titleEs)   missing.push("title_es");
    if (!row.titleEn)   missing.push("title_en");
    if (!row.summaryEs) missing.push("summary_es");
    if (!row.summaryEn) missing.push("summary_en");
    if (missing.length > 0) {
      throw new Error(
        `Cannot set status='classified': missing ${missing.join(", ")}`,
      );
    }
  }
  await db.update(articles).set({ status: newStatus }).where(eq(articles.id, id));
}
```

Las otras transiciones son libres (`classified ↔ hidden`,
`classified → pending`, `failed → pending`, etc.).

### Sub-fase 7.A · Schema + auth backend (magic-link)

- [x] Migracion Drizzle: tablas `users`, `magic_link_tokens`,
  `sessions`, `cron_runs`; nuevo valor `hidden` en
  `articleStatusEnum`. Indices: `users.email` unique ya esta por
  el `.unique()`, anyadir `sessions.user_id`,
  `cron_runs.started_at desc`, `magic_link_tokens.user_id`.
- [x] `db/seed.ts`: si no existe ningun user, insertar uno con
  `email = process.env.INITIAL_ADMIN_EMAIL`, `user_type = 'admin'`.
  Fail-fast si la env var falta. Idempotente: re-correr el seed
  no toca users existentes.
- [x] `lib/auth/tokens.ts`: `generateMagicLinkToken(userId)` ->
  devuelve `{ plaintext, hash }`. `verifyAndConsumeToken(plaintext)`
  -> devuelve `{ userId }` o lanza. `crypto.timingSafeEqual` para
  el compare.
- [x] `lib/auth/sessions.ts`: `createSession(userId)`,
  `getUserBySession(sessionId)`, `revokeSession(sessionId)`.
  TTL 7 dias; refresh `last_used_at` en cada uso.
- [x] `lib/email/send.ts`: helper minimalista alrededor de la API
  de Resend. Funcion `sendMagicLink({ to, link })`. Plantilla HTML
  + text inline en el modulo (no JSX) para no traerse @react-email.
- [x] Cookie: `__Host-kernelia-session`, `HttpOnly`, `Secure`,
  `SameSite=Lax`, `Path=/`. Valor: `session_id` firmado HMAC con
  `SESSION_SECRET`. `getSessionFromCookie(req)` helper compartido.
- [x] Rate-limit en `/api/admin/magic-link` (Map en memoria,
  5 solicitudes / 10 min por IP y por email).
- [x] Env vars nuevas: `RESEND_API_KEY`, `EMAIL_FROM`
  (e.g. `admin@kernelia.dev`), `INITIAL_ADMIN_EMAIL`,
  `SESSION_SECRET`. Documentadas en `README.md` y verificadas en
  boot con fail-fast.
- [x] Tests Vitest para tokens, sessions y rate-limit.

### Sub-fase 7.B · Login via magic-link

- [x] `app/admin/login/page.tsx`: server component con form post a
  `/api/admin/magic-link`. Un solo input (email) + boton "Enviarme
  enlace". Sin JS para el happy path; mensaje "Si ese email tiene
  acceso, recibiras un enlace en breve" (constante: no revelamos
  si el email existe en DB — evita enumeracion).
- [x] `app/api/admin/magic-link/route.ts`: POST con `email`.
  Validar via Zod, normalizar lowercase+trim. Si existe user
  activo, generar token, persistir hash, enviar email. Si no
  existe, **igualmente** devolver 200 sin pista para el cliente.
  Aplica el rate-limit antes del lookup.
- [x] `app/admin/auth/callback/route.ts`: GET con `?token=...`.
  Verifica + consume el token. Si ok, crea session, set-cookie,
  redirect a `/admin`. Si no, redirect a `/admin/login?error=expired`.
- [x] `app/admin/layout.tsx`: middleware-style — valida sesion,
  redirige a `/admin/login` si no hay. Si la hay pero el user
  esta `active=false`, revoca todas sus sessions y redirige a
  `/admin/login?error=revoked`.
- [x] `<meta name="robots" content="noindex,nofollow">` en el layout.
- [x] Excluir `/admin` de `app/sitemap.ts` y `app/robots.ts`.
- [x] Logout: `POST /api/admin/logout` que invalida la session row y
  borra cookie. Boton en el header del admin.

### Sub-fase 7.C · Panel de metricas + monitor del cron

- [x] `app/admin/page.tsx` (dashboard): cards con totales agregados
  obtenidos via nuevas queries en `db/queries/admin.ts`:
  - Articulos: total / classified / pending / failed / hidden
  - Por categoria (reusar `getCategoryFacets`, ampliar con
    breakdown por status)
  - Por fuente (count + last_ingested_at por fuente)
  - Tokens consumidos por dia (ultimos 7 dias) desde `cron_runs`
- [x] `app/admin/cron/page.tsx`: tabla con ultimas 50 ejecuciones
  de `cron_runs`, ordenadas desc. Muestra job, status, duracion,
  resumen relevante (processed/classified/failed/timedOut para
  classify, inserted/errors para ingest). Filtro por job y status.
- [x] `lib/cron-logging.ts`: helper que `runClassify` y `runIngest`
  llaman al final para persistir en `cron_runs`. Catch defensivo:
  fallo de logging no debe tumbar el cron.
- [x] Modificar `/api/cron/{classify,ingest}/route.ts` para
  escribir el resultado en `cron_runs` al terminar (success o
  caught error).
- [x] Mostrar info estatica del schedule: "ingest cada 3h en UTC
  multiplo-de-3, classify cada 30min". Hardcoded en una constante
  leida tanto por `cron.yml` como por el panel — fuente unica.

### Sub-fase 7.D · Gestion de articulos

- [x] `app/admin/articles/page.tsx`: tabla paginada (cursor) con
  filtros por status, categoria, fuente. Columnas: title, source,
  category, published_at, status. El status `hidden` se muestra
  con badge distinto a `failed` para distinguir decision humana
  vs error del LLM.
- [x] Accion "Cambiar status": dropdown con los 4 valores del
  enum. POST `/api/admin/articles/[id]/status`. Server-side usa
  `adminSetArticleStatus` que aplica el guard descrito arriba
  (cambiar a `classified` exige las 5 columnas pobladas). Si el
  guard falla, devuelve 422 con el listado de campos faltantes;
  la UI muestra el mensaje sin recargar.
- [x] Accion "Reasignar categoria": dropdown con los 10 slugs
  vigentes (mas `null` = sin categoria). Endpoint similar. **Solo**
  reasigna; no edita el catalogo de categorias. El admin no puede
  crear ni renombrar slugs (decision cerrada arriba).
- [x] Accion "Re-clasificar": atajo que mueve un articulo
  `classified` o `failed` a `pending` y limpia
  `classification_error`. Util cuando el LLM se equivoco. El
  proximo tick del cron lo recoge.
- [x] Audit-friendly: cualquier cambio de status o categoria desde
  el admin loggea via `console.log` estructurado (`{ adminEmail,
  articleId, action, before, after, ts }`). Sin tabla de audit-log
  dedicada en V1.

### Sub-fase 7.E · Gestion de usuarios

- [x] `app/admin/users/page.tsx`: lista con email, user_type,
  active, last_login_at. Boton "anyadir usuario" y acciones por
  fila: desactivar / reactivar, borrar.
- [x] Endpoint POST `/api/admin/users`: anyadir un email nuevo
  como user `admin` activo. No requiere "invitar" via email — el
  user invitado simplemente entra a `/admin/login`, pide
  magic-link, y entra.
- [x] Endpoint DELETE / PATCH `/api/admin/users/[id]`: desactivar
  / reactivar / borrar. Al desactivar, revocar todas sus sessions
  activas (`delete from sessions where user_id = ?`).
- [x] Guardrails: no permitir borrarse / desactivarse a uno mismo;
  no permitir dejar el sistema sin ningun admin activo (check
  antes de desactivar / borrar).

### Seguridad — lista de comprobacion

- [x] Cookie `__Host-` prefix, `HttpOnly`, `Secure`, `SameSite=Lax`.
- [x] HMAC sign del session id con `SESSION_SECRET` (env var
  obligatoria, fail-fast en boot si falta).
- [x] Tokens de magic-link almacenados como SHA-256, single-use,
  TTL 15min. Compare con `crypto.timingSafeEqual`.
- [x] Rate-limit en magic-link (5/10min por IP **y** por email).
- [x] Respuesta del endpoint magic-link constante: "si el email
  tiene acceso, recibiras un enlace". No revela si el email
  existe (evita enumeracion).
- [x] CSRF: usar Next server actions o form post + SameSite=Lax.
  Magic-link de por si mitiga (el token GET-able no es exploitable
  sin acceso al inbox).
- [x] Logs: nunca loguear tokens completos, secrets, ni el cookie.
  Solo `userId`, `email` y prefijo del session id si hace falta
  correlar.
- [x] Verificar el dominio `kernelia.dev` en Resend (SPF + DKIM)
  antes de enviar nada en produccion. Sin verificacion los emails
  van a spam o se rechazan.

### Open questions

- [ ] **CSP**. El admin no necesita inline scripts; conviene
  endurecer Content-Security-Policy solo para `/admin/*` antes de
  exponerlo. Tirarlo a follow-up post-cierre si retrasa.
- [ ] **2FA / TOTP**. Out of scope inicial. Mencionado para que
  conste como camino natural si se anyaden mas usuarios. Magic-link
  ya supone factor "tienes acceso al inbox".
- [ ] **Audit log**. Sin tabla dedicada en V1; `console.log`
  estructurado es suficiente para un operador unico. Si se anyaden
  mas users, abrir sub-fase para tabla `audit_events`.

### Criterio de cierre

1. Primer login en produccion: pides magic-link al email definido
   en `INITIAL_ADMIN_EMAIL`, llega a tu inbox, lo pulsas, te
   redirige a `/admin` con metricas en vista.
2. Mover un articulo a `status='hidden'` desde el admin lo oculta
   inmediatamente del feed publico, del RSS y del sitemap (sin
   tocar las queries: el filtro `status='classified'` ya hace el
   trabajo).
3. Intentar mover un articulo `pending` (sin categoria/titulos/
   resumenes en su idioma) a `classified` falla con mensaje
   accionable; mover uno que SI los tiene funciona.
4. Reasignar la categoria de un articulo desde el admin se ve
   reflejado en la home publica al refrescar.
5. Anyadir un segundo usuario admin desde `/admin/users`, hacer
   logout, pedir magic-link con el email nuevo: llega, entra,
   funciona.
6. Tabla `cron_runs` se rellena automaticamente con cada tick del
   cron en GHA; el monitor en `/admin/cron` muestra los ultimos 50.
7. `noindex,nofollow` en `/admin/*` verificado en HTML de la
   preview de Vercel.
8. `context-docs/non-negotiable.md`, `context-docs/coding-principles.md`
   y `AGENTS.md` actualizados en el mismo PR (sub-fase 7.A o donde
   toque la regla).

### Sub-fase 7.F · Refactor de auth a email + contrasenya

Decision (2026-05-16): se retira magic-link como mecanismo de login.
El usuario y el operador prefieren contrasenya clasica. Resend pasa
a usarse SOLO para enviar enlaces de password-reset.

- [x] Migracion Drizzle `0004_admin_passwords.sql`:
  - `users.password_hash text` (nullable; NULL = sin contrasenya aun).
  - `password_reset_tokens` (misma forma que magic_link_tokens).
  - `DROP TABLE magic_link_tokens CASCADE`.
- [x] `lib/auth/passwords.ts`: `hashPassword` / `verifyPassword` con
  `bcrypt-ts` (cost 12; sin deps nativas → compatible Vercel
  serverless). Politica: min 12 chars, max 256, sin reglas de
  composicion (NIST 800-63B).
- [x] `lib/auth/password-reset.ts`: tokens SHA-256 + single-use con
  `verify` (read-only) separado de `consume` (atomico). TTL 30min.
  `invalidateAllResetTokensForUser` para invalidar enlaces pendientes
  tras un reset exitoso.
- [x] `lib/email/send.ts`: `sendPasswordReset` (renombrado desde
  `sendMagicLink`). Mismo wrapper Resend, plantilla nueva.
- [x] `lib/auth/login-flow.ts`: orquestacion email+password con
  injectables. Anti-enumeracion: misma respuesta para unknown_email,
  inactive_user, wrong_password, password_hash=NULL.
- [x] `lib/auth/forgot-password-flow.ts`: misma estructura que la
  vieja magic-link-flow; rate-limit IP + email (5/10min).
- [x] Rate-limit reforzado en login: IP 10/10min; email-FAILURE-only
  5/15min (un login OK no consume budget). `peekRateLimit` nuevo.
- [x] Routes: `POST /api/admin/login`, `POST /api/admin/forgot-password`,
  `POST /api/admin/reset-password`. Cookie de sesion identica a la
  fase 7.B (`__Host-kernelia-session`, HMAC). El reset revoca TODAS
  las sesiones activas del usuario tras escribir el nuevo hash.
- [x] UI: `/admin/login` (email + password + link a forgot),
  `/admin/forgot-password` (sent banner constante), `/admin/reset-password?token=...`
  (verifica el token server-side antes de pintar el form).
- [x] Bootstrap del primer admin: seed inserta el row con
  `password_hash=NULL`; el operador entra a `/admin/login`, pulsa
  "olvidaste contrasenya", recibe enlace por Resend, pone su primera
  contrasenya. Mismo camino para usuarios anyadidos via 7.E.
- [x] Eliminadas: `lib/auth/tokens.ts`, `lib/auth/magic-link-flow.ts`,
  `app/api/admin/magic-link/`, `app/admin/auth/callback/`,
  `tests/magic-link-flow.test.ts`, `tests/auth-tokens.test.ts`.
- [x] Tests Vitest: `auth-passwords.test.ts` (policy + hash/verify
  roundtrip), `forgot-password-flow.test.ts` (port del antiguo),
  `login-flow.test.ts` (rate-limit + anti-enumeracion + no-budget-
  on-success), `auth-rate-limit.test.ts` ampliado con
  `peekRateLimit`.
- [x] `.env.example`, `non-negotiable.md`, `coding-principles.md`,
  `AGENTS.md` actualizados.

### Sub-fase 7.G · Dashboard redisenyado con sidebar + health card

- [x] Layout `/admin/*` con sidebar fija (Panel · Articulos · Usuarios
  · Cron) y header sticky con email + logout. La sidebar es un
  client component (`usePathname` para `aria-current`); el resto
  del layout sigue siendo server.
- [x] Mobile: la sidebar colapsa a un strip horizontal scroll sobre
  el contenido. Sin hamburguesa — los 4 items caben.
- [x] `lib/health.ts`: helper `probeHealth()` compartido por
  `/api/health` y el dashboard. El admin lo llama por funcion
  directa (no por fetch interno) para evitar un round-trip HTTP.
  El endpoint publico se queda fino: invoca `probeHealth` y
  traduce a 200/503.
- [x] `components/admin/health-card.tsx`: status pill (200/503),
  DB latencia con warn >=500ms, ultimo ingest relativo, counts
  por status. Server-rendered, sin auto-refresh — recargar la
  pagina re-corre el probe.
- [x] Refactor de `app/admin/(private)/page.tsx`: card de salud
  arriba, grid compacto de totales (5-up), tablas por categoria
  / fuente / tokens 7d, schedule del cron al pie. Eliminadas las
  cards-navegacion duplicadas (Usuarios/Cron) — la sidebar ya
  ocupa ese rol.
- [x] Tests: `tests/admin-sidebar.test.ts` (logica de active-link
  pura, extraida como `isNavItemActive`) + `tests/health.test.ts`
  (contrato del union `HealthResult`).

### Sub-fase 7.H · Graficas (tokens, classified, status, fuentes)

- [x] Recharts 3.8.1 instalado. Cuatro graficas, todas client islands
  (Recharts toca el DOM), envueltas en `ResponsiveContainer`:
  1. **Tokens consumidos por dia, ultimos 30d** — stacked bar
     prompt+completion. Reusa `getTokensPerDay(30)`.
  2. **Articulos clasificados por dia, ultimos 30d** — line con dos
     series: classified (solido accent) + failed (dasheado rojo).
     Nueva query `getClassifiedPerDay(30)`.
  3. **Estado de articulos** — donut: classified / pending / failed
     / hidden. Reusa `getArticleStatusCounts`. Tooltip con porcentaje;
     fallback "Sin datos" en DB vacia.
  4. **Volumen por fuente, ultimos 30d** — bar horizontal top-10.
     Nueva query `getSourceVolume({days, topN})`. Altura escala con
     numero de filas. Layout horizontal porque los nombres de fuente
     son largos.
- [x] Dashboard re-organizado:
  - Status: grid 5-up de numeros + donut al lado (2 columnas en lg).
  - Output del cron 30d: tokens (bar) + classified (line) en 2 columnas.
  - Volumen por fuente: bar arriba; tabla completa con `<details>`
    abajo como drill-down.
  - Categorias: tabla (10 slugs fijos son mas legibles tabular).
- [x] `components/admin/charts/chart-theme.ts` con paleta y estilos
  comunes para que las 4 graficas se vean coherentes.
- [x] Test `admin-metrics-shape.test.ts` pinea los campos que las
  graficas leen — cualquier rename silencia el SVG, asi que el
  shape contract es lo que mas importa.

---

## Fase 8 — Distribucion y propagacion del portal · `pending`

**Objetivo:** poner Kernelia a la vista sin obligar al operador a
mantener presencia personal en redes. La marca habla por si misma —
cuentas bot, share-buttons, newsletter — y todas las superficies de
publicacion son a nombre del producto, no del autor.

### Decisiones cerradas (2026-05-18)

- **Plataformas** del broadcaster: Mastodon (fosstodon.org) +
  Bluesky (kernelia.dev) + Telegram channel "Kernelia". Discord
  out-of-scope hasta que haya comunidad real.
- **Estrategia de publicacion**: per-articulo con filtro
  `relevance_score >= 0.75`. Volumen objetivo ~10-20/dia frente a
  ~50 sin filtro. Articulos pre-migracion 8.A (sin `relevance_score`
  poblado) quedan NULL y no se broadcastean → cero flood de backlog.
- **Idioma**: solo espanol. Una voz por plataforma, audiencia
  principal ES, simple. Si en el futuro se quiere EN se abriran
  cuentas paralelas (`@kernelia_en`).
- **Alcance Fase 8**: suite completa en 3 sub-fases (8.A
  broadcaster / 8.B share-buttons + /about / 8.C newsletter +
  /api/stats). Misma cadencia de entrega que Fase 7 — PR por
  sub-fase.

### Sub-fase 8.A · Broadcaster bot multiplataforma

- [ ] Migracion `0005_broadcast_distribution.sql`:
  - `articles.relevance_score real` (nullable). Pre-migracion = NULL.
  - `broadcast_platform` enum (`mastodon | bluesky | telegram`).
  - `article_broadcasts` (id, article_id FK CASCADE, platform,
    posted_at, external_id, created_at). Unique (article_id,
    platform) para idempotencia per-plataforma.
  - `ALTER TYPE cron_job ADD VALUE 'broadcast'`.
- [ ] Persistir `relevance_score` en `markArticleClassified` y
  propagarlo desde `runClassify` (`ClassifiedPayload` actualizado).
  Articulos clasificados a partir de aqui llevan score; los antiguos
  se quedan NULL hasta que un re-classify los toque.
- [ ] `lib/broadcast/format.ts`: format-per-platform con truncado
  duro (Mastodon 500, Bluesky 300, Telegram 4096). Incluye titulo
  ES + resumen ES + URL + `#categoria` (Mastodon/Telegram).
- [ ] Clientes HTTP por plataforma:
  - `lib/broadcast/mastodon.ts` → `POST /api/v1/statuses` con
    `Authorization: Bearer MASTODON_ACCESS_TOKEN`. Devuelve `{id}`
    para guardar como `external_id`.
  - `lib/broadcast/bluesky.ts` → `com.atproto.repo.createRecord`.
    Login con app-password, sesion en memoria por proceso.
    Construye `richtext facets` para que el link sea clickeable.
  - `lib/broadcast/telegram.ts` → `sendMessage` con `parse_mode:
    MarkdownV2`. Bot API token + `chat_id` (channel @kernelia).
- [ ] `db/queries/article-broadcasts.ts`:
  - `listPendingForBroadcast(platform, {minScore, limit})` — JOIN
    articles donde `status='classified' AND relevance_score >= ?`
    y no exista fila en `article_broadcasts` para esa platforma.
  - `recordBroadcast({articleId, platform, externalId})`.
- [ ] `lib/broadcast/run.ts`: `runBroadcast(opts)` orquestador.
  Plataformas en `Promise.all` (independientes); articulos serial
  por plataforma con `sleep(2000)` entre posts. Wall-clock budget
  52s (mismo que classify). Devuelve summary
  `{posted: { mastodon, bluesky, telegram }, failed, skipped}`.
- [ ] `app/api/cron/broadcast/route.ts` — `GET` protegido por
  `CRON_SECRET`, `maxDuration = 60`, logging a `cron_runs` (status
  ok / partial / failed via mismo helper que classify).
- [ ] `.github/workflows/cron.yml`: nuevo step "broadcast" cada
  30min en `*:15` y `*:45` (offset 15min sobre classify a `*:00` y
  `*:30` para que classify termine antes de que broadcast empiece).
- [ ] Env vars nuevas en `.env.example`, `non-negotiable.md`,
  `AGENTS.md`:
  - `MASTODON_INSTANCE_URL`, `MASTODON_ACCESS_TOKEN`
  - `BLUESKY_IDENTIFIER`, `BLUESKY_APP_PASSWORD`
  - `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`
  - `BROADCAST_ENABLED` (boolean; pausar sin redeploy)
  - `BROADCAST_MIN_RELEVANCE_SCORE` (default `0.75`)
- [ ] Tests Vitest:
  - `format.test.ts` — truncado preserva URL + handles emoji.
  - `run-broadcast.test.ts` — orchestrador con clientes mock:
    happy path, una plataforma falla (otras posean), idempotencia
    (articulo ya en `article_broadcasts` para Mastodon pero no
    Bluesky → solo Bluesky se publica).

### Sub-fase 8.B · Share-buttons + /about ampliada

- [x] `components/share-buttons.tsx` (client island) en cada
  `news-card`: copiar link al portapapeles con feedback "Copied!"
  durante 1.5s, abrir mailto con subject+body precargados, Mastodon
  share-intent (`mastodon.social/share?text=&url=`) que respeta la
  instancia del usuario. Sin botones de redes propietarias
  (Twitter/Meta) — no encaja con la postura del operador.
  - Posicionado con `relative z-10` para sentarse por encima del
    `after:absolute inset-0` del titulo (que vuelve toda la card
    clickable hacia el articulo); `e.stopPropagation()` defensivo.
- [x] `lib/broadcast-channels.ts`: resuelve los perfiles publicos de
  Mastodon / Bluesky / Telegram desde las MISMAS env vars que usa el
  bot broadcaster (`MASTODON_INSTANCE_URL`, `BLUESKY_IDENTIFIER`,
  `TELEGRAM_CHAT_ID` — privado o numerico devuelve null). Asi los
  links "Siguenos en..." nunca apuntan a un canal sin configurar.
- [x] `app/[locale]/about/page.tsx` ampliada:
  - **Hero**: logo de Kernelia (88x88, rounded) al lado del titulo
    e intro. Sirve para Open Graph mas adelante.
  - **Suscribete**: badges con RSS·ES, RSS·EN y los 3 canales del
    broadcaster (links publicos al perfil de Mastodon/Bluesky/
    Telegram, resueltos via `lib/broadcast-channels.ts`).
  - **Creditos**: bloque al pie con credit al logo + identidad +
    codigo via @raulfdeztdo, link a su GitHub. Mismo bloque
    explica que el proyecto es open-source y aceptamos PRs.
- [x] `components/footer.tsx`: logo (28x28) a la izquierda del
  tagline; lista de los canales configurados a la derecha (mismo
  helper, misma fuente de verdad).
- [x] i18n: claves nuevas en `share.*` (copy/copied/email/mastodon),
  `about.subscribe.*` (title/body), `about.credits.*` (title/body
  con `t.rich` para inyectar el link al autor). Sin emojis en
  copy — no esta en la convencion del proyecto.
- [x] Tests: `tests/broadcast-channels.test.ts` con 11 specs que
  cubren la resolucion env-driven, fallback al username por
  defecto, strip del trailing slash, y el corner del Telegram
  numerico (private channel → null para no romper t.me/).
- [ ] Listar Kernelia en awesome-lists relevantes via PR upstream.
  Doc paso a paso en `context-docs/distribution.md` (pendiente —
  posible sub-PR o cierre dentro de 8.C).

### Sub-fase 8.C · Newsletter semanal + /api/stats publico

Dividida en dos PRs:

- **8.C.1** — `/api/stats` + pagina `/stats` + doc de distribucion
  upstream. Sin dependencias externas.
- **8.C.2** — Newsletter completa (migracion + endpoints + cron
  weekly-digest + UI en /about). Bloqueada hasta tener Resend
  configurado.

#### 8.C.1 · Stats publico + doc distribution

- [x] `lib/stats.ts` — `getPublicStats()` server-shared entre
  endpoint y pagina. Una sola fan-out con `Promise.all` de 7
  agregados (clasificados total, clasificados 7d, fuentes activas,
  categorias, tokens 30d, lastIngestAt y lastClassifyAt). Lee
  `cron_runs.summary->tokens.total` para tokens, y `cron_runs`
  filtrado por job + `status='ok'` para los timestamps (asi un tick
  que no encontro nada sigue contando como "el sistema esta vivo").
- [x] `app/api/stats/route.ts` — runtime nodejs, `Cache-Control:
  public, s-maxage=3600, stale-while-revalidate=86400`, CORS abierto
  con `OPTIONS` preflight. Sin auth. Devuelve 503 si la DB cae.
- [x] `app/[locale]/stats/page.tsx` — server component bilingue.
  Stats cards con el mismo lenguaje visual del admin (border +
  surface + tabular-nums), enlace al endpoint JSON, timestamp de
  generacion. Metadata con canonical + alternates.
- [x] i18n keys nuevas: namespace `stats.*` + `footer.stats` en
  ambos locales. Enlace `Estadisticas / Stats` en el footer junto a
  `Sobre el proyecto`.
- [x] `tests/stats.test.ts` — contrato de tipos para `PublicStats`
  (top-level keys, nullables, invariante 7d <= total). Misma
  filosofia que `tests/health.test.ts` y `tests/admin-metrics-shape.test.ts`:
  shape-tests; behavioural coverage en smoke contra Supabase.
- [x] `context-docs/distribution.md` — awesome-lists tier 1/2/3,
  plantilla de entrada, reglas de PRs (uno por entrada,
  alfabetico, sin marketing-speak), seguimiento `[merged]` /
  `[declined]`.

#### 8.C.2 · Newsletter semanal Resend

- [x] Migracion `0006_newsletter.sql`: tabla `newsletter_subscribers`
  (email unique, locale, `confirm_token_hash` nullable,
  `unsubscribe_token` no-hash long-lived, `confirmed_at`,
  `unsubscribed_at`, `created_at`). `ALTER TYPE cron_job ADD VALUE
  'newsletter'`.
- [x] `db/queries/newsletter.ts`: `upsertSubscriber` con re-arm en
  conflict (fresh confirm hash, clear unsubscribed_at, mantiene
  unsubscribe_token para que digests antiguos sigan funcionando),
  `confirmByTokenHash` (single-use; el hash se borra al usarse),
  `unsubscribeByToken` (idempotente), `listActiveSubscribers`,
  `getNewsletterCounts` (admin metrics).
- [x] `lib/newsletter/tokens.ts` — 32-byte randomBytes base64url +
  sha256 (mismo patron que `password-reset.ts`). El confirm token
  se hashea; el unsubscribe token se guarda en plaintext porque se
  embebe en cada digest y no defiende nada autenticable.
- [x] `lib/newsletter/digest.ts` — top N por
  `relevance_score desc, ingestedAt desc`, ventana 7d, locale-aware
  (titulo/resumen ES/EN segun preferencia del suscriptor).
- [x] `lib/email/send.ts` extendido con `sendNewsletterConfirmation`
  (double opt-in) y `sendWeeklyDigest` (HTML + text branch, copy
  ES/EN inline, sin SDK Resend). Reusa la API key + EMAIL_FROM que
  ya existian para password-reset desde 7.F.
- [x] Endpoints: `POST /api/newsletter/subscribe` (JSON + form
  fallback, redirect locale-aware), `GET /api/newsletter/confirm`,
  `GET /api/newsletter/unsubscribe`. Rate-limit 5/IP, 3/email en
  ventana 10min via `lib/auth/rate-limit.ts`. Respuesta uniforme
  (anti-enumeracion).
- [x] Paginas `/[locale]/newsletter/confirmed` y
  `/[locale]/newsletter/unsubscribed` (server, robots `noindex`).
- [x] Cron `weekly-digest`: `app/api/cron/newsletter/route.ts` con
  `CRON_SECRET` + maxDuration 60s + wall-clock budget 52s. Loop
  serie con `sleep(600ms)` entre envios para no saturar Resend
  free-tier (2/sec). `runNewsletter` cache de digest por locale
  (1 query por locale, no por suscriptor). Logs estructurados.
- [x] `.github/workflows/cron.yml` con nuevo step `newsletter` para
  `0 10 * * 0` (domingos 10:00 UTC) + dispatch manual.
- [x] `lib/cron-schedule.ts` con la entrada `newsletter`.
- [x] Formulario `components/newsletter-form.tsx` (client island)
  dentro de la seccion "Suscribete" de `/about`. Estados loading /
  ok / invalid / rate / error con copy localizada.
- [x] Tests Vitest:
  - `tests/newsletter-tokens.test.ts` — generacion, hash deterministico,
    plaintext aleatorio.
  - `tests/newsletter-subscribe-flow.test.ts` — invalid email,
    rate-limit por IP y por email independientes, upsert-failure
    no llama al sender.
  - `tests/newsletter-run.test.ts` — happy path, skip si locale
    sin articulos, fallos parciales, budget exhaustion con fake
    timers, `newsletterStatus` mapping.

#### 8.D · Admin broadcast analytics

- [x] `db/queries/admin-broadcasts.ts`:
  - `getBroadcastsPerDay(days=30)` — count per platform per dia con
    zero-fill.
  - `getBroadcastTotals()` — 7d/30d/all-time + lastPostedAt por
    plataforma en una sola pasada.
  - `listAdminBroadcasts({ platform, limit })` — JOIN con articles
    y categories, filtrable.
- [x] `components/admin/charts/broadcasts-stacked-bar.tsx` —
  Recharts stacked bar por plataforma, 30d. Reusa el palette del
  resto del admin.
- [x] Pagina `/admin/broadcasts`: totales por plataforma + chart
  stacked + tabla 100 ultimos posts filtrables por plataforma.
- [x] Sidebar (`components/admin/sidebar.tsx`): nueva entrada
  "Broadcasts" entre Articulos y Usuarios + test actualizado.
- [x] Dashboard `/admin`: nueva seccion "Distribucion" con totales
  per-plataforma, chart 30d y mini-tiles de suscriptores
  (activos/pendientes/bajas/total). Schedule del cron incluye
  ahora `newsletter`.
- [x] `app/admin/(private)/cron/page.tsx` extendido: label,
  filter option y resumen string para el job `newsletter`.

### Criterio de cierre Fase 8

1. Un articulo nuevo `classified` con `relevance_score >= 0.75`
   aparece automaticamente en las 3 plataformas del broadcaster
   dentro de los 30min siguientes al classify, sin intervencion.
2. Si Mastodon esta caido, Bluesky y Telegram siguen publicando.
   Al volver Mastodon, el siguiente tick recoge los pendientes.
3. Las 3 cuentas del producto (`@kernelia` en cada plataforma)
   tienen al menos 5 posts publicados y se ven coherentes.
4. Cualquier card del feed publico tiene botones de compartir
   funcionales sin requerir cuentas en redes propietarias.
5. Un visitante puede suscribirse a la newsletter desde `/about`
   y recibe el digest del domingo siguiente sin pasos manuales.
6. `/api/stats` devuelve JSON consistente en <1s y es scrapeable
   por terceros (CORS abierto, sin auth).
7. PLAN.md actualizado, fila #8 marcada `done`, env vars
   documentadas en `.env.example` y configuradas en Vercel
   Production.

---

## Fase 9 — Visibilidad: posicionamiento, paginas propias, digest y analitica · `in-progress`

**Objetivo:** que Kernelia deje de ser un repetidor invisible. Diagnostico
(2026-09-25) tras 4 meses en produccion:

- ~1.190 posts por plataforma desde el 18-may y **2 suscriptores en
  Telegram** (el bot y el operador), 2 altas confirmadas en la newsletter.
- Los posts enlazan a la fuente original (`article.url`): el trafico se
  va a TechCrunch/The Verge y la marca no aporta nada visible.
- El sitemap tiene 4 URLs. Las ~3.400 noticias publicas con resumen ES/EN
  no tienen URL propia → Google no puede indexar nada de ese contenido.
- Telegram publica 14 veces al dia: goteo, no canal. La home no invita a
  unirse (Telegram solo aparece en `/about` y como icono en el header).
- Cero analitica: no sabemos si alguien visita la web ni desde donde.

### Decisiones cerradas (2026-09-25)

- **Posicionamiento:** "noticias de IA en espanol, filtradas y resumidas
  cada dia". Es lo unico que Kernelia tiene y la competencia (EN) no.
  Copy de ES lo refleja; EN mantiene un mensaje generico coherente.
- **Paginas por noticia** en `/n/<slug>-<shortId>` (ES) y
  `/en/n/<slug>-<shortId>` (EN). `shortId` = 12 hex iniciales del UUID;
  se resuelve con un *range scan* sobre la PK (`id BETWEEN
  'xxxxxxxx-xxxx-0000-…' AND 'xxxxxxxx-xxxx-ffff-…'`), sin migracion ni
  columna `slug`. 48 bits → colision despreciable a nuestra escala. El
  slug es cosmetico y por idioma; si no coincide con el canonico → 308.
- **Tarjetas de la home:** el titulo lleva a la pagina de Kernelia (no a
  la fuente). La pagina lleva el CTA "Leer en <fuente>". Compartir usa el
  permalink de Kernelia.
- **Broadcasts y newsletter** enlazan al permalink con UTM
  (`utm_source=<plataforma>&utm_medium=social|email`).
- **Telegram pasa a digest 2x/dia** (08:00 y 17:00 Europe/Madrid, ~5
  noticias cada uno). Deja de recibir posts horarios. Mastodon y Bluesky
  siguen con 1 post/hora.
- **Analitica propia en Supabase** (no Vercel Web Analytics: en Hobby no
  se puede consultar desde nuestro `/admin`, tiene 1 mes de historico y
  sin UTM ni eventos). Sin cookies, sin guardar IP ni UA: visitante =
  hash diario `sha256(salt_dia ‖ ip ‖ ua)` al estilo Plausible, con la sal
  derivada por HMAC de `SESSION_SECRET` y la fecha (rota cada dia, nunca
  se persiste). Panel en `/admin/analytics` + snapshots diarios de
  audiencia por canal (seguidores Telegram/Mastodon/Bluesky + newsletter).
- **Reparto en 3 PRs** en este orden: 9.A → 9.B → 9.C (el digest enlaza a
  las paginas de 9.B).

### Sub-fase 9.A · Posicionamiento + CTAs + analitica propia · `done` (2026-09-25)

- [x] Copy: `metadata.{title,description}`, `home.{heading,subheading}`
  en ES/EN con el posicionamiento nuevo.
- [x] CTA de Telegram en la home (desktop junto al callout de newsletter,
  movil como pill). URL resuelta con `getTelegramChannel()`.
- [x] Migracion `0014`: tabla `analytics_events` (evento `pageview |
  outbound | cta`, path, locale, article_id FK SET NULL, target,
  referrer_host, utm_*, country, device, visitor_hash) y tabla
  `audience_snapshots` (fecha, canal, seguidores; unique fecha+canal).
  RLS activado sin policies (mismo criterio que `0013`).
- [x] `lib/analytics/`: parseo de payload (Zod), filtro de bots por UA,
  hash de visitante, deteccion de dispositivo, referrer host.
- [x] `POST /api/track`: acepta `sendBeacon`, valida, rate-limit en
  memoria por IP, responde siempre 204 (sin oraculo).
- [x] `<AnalyticsBeacon />` en el layout publico: pageview por cambio de
  ruta + delegacion de clicks (`data-track="cta:*"` y enlaces externos).
- [x] `lib/analytics/audience.ts`: seguidores via APIs publicas
  (Telegram `getChatMemberCount`, Mastodon `accounts/lookup`, Bluesky
  `getProfile`) + suscriptores activos. Snapshot diario desde el cron
  `cleanup` y al abrir el panel si falta el de hoy.
- [x] Retencion: `cleanup` borra eventos con mas de 400 dias.
- [x] `/admin/analytics`: KPIs, grafica diaria, top paginas, top
  noticias, origenes, paises, dispositivos, CTAs y audiencia por canal.
- [x] `/privacy` explica la analitica (ES/EN).

Notas de cierre 9.A:
- Endpoint en `/api/pulse` (no `/api/track`): los bloqueadores genericos
  filtran rutas con "track"/"analytics"/"collect".
- La analitica solo se envia desde el build de produccion y
  `/api/pulse` descarta los previews de Vercel (`VERCEL_ENV`), porque
  dev y previews comparten la base de datos de produccion.
- Migracion `0014` aplicada en Supabase el 2026-09-25. Primer snapshot de
  audiencia ese dia: Telegram 2, Bluesky 72, newsletter 2 (Mastodon, 6
  seguidores en `mastodon.social/@kernelia`, se registra desde prod).
- Sin env vars nuevas: la sal del hash de visitante se deriva de
  `SESSION_SECRET`.

### Sub-fase 9.B · Pagina propia por noticia · `done` (2026-09-25)

- [x] `lib/permalink.ts`: `slugify`, `articlePath/Href/Url`, `parseArticleSegment`,
  `shortIdRange`, `withUtm`, `articleOgImageUrl`.
- [x] `db/queries/articles.ts`: `getPublicArticleByIdRange`,
  `listRelatedArticles`, `listArticlesForSitemap` (mismos filtros que la
  home: classified, score >= 0.5, sin `other`; SIN el tope por fuente, que
  es solo de la home).
- [x] `app/[locale]/n/[slug]/page.tsx` (ISR 24h): titulo, resumen completo,
  fuente, fecha, imagen, CTA a la fuente, compartir, nota de autoria,
  CTA Telegram + newsletter y 3 relacionadas (tarjeta compacta: imagen +
  titulo). JSON-LD `NewsArticle` con `isBasedOn`. Slug viejo → 308.
- [x] Imagen social por noticia en `/api/og/<locale>/<shortId>` (no con
  `opengraph-image.tsx`: para ES Next emitia la URL con `/es` y el
  middleware la redirigia rompiendo el parametro de cache).
- [x] Sitemap con todas las noticias publicas (6.900 URLs el 2026-09-25) y
  hreflang por noticia; revalida cada hora.
- [x] Tarjetas + `/api/articles` exponen `href` y `shareUrl`; el titulo lleva
  al permalink y compartir comparte Kernelia. Resumen de la home cortado
  a 3 lineas (el completo vive en la pagina).
- [x] Mastodon/Bluesky/Telegram y newsletter enlazan al permalink con UTM.
  Bluesky manda ademas su tarjeta (`app.bsky.embed.external`) con la
  imagen social: por API Bluesky no genera tarjetas y los posts salian
  como texto plano.
- [x] Home con auto-actualizacion cada 5 min (peticion del operador): trae
  solo lo nuevo via `/api/articles`, lo inserta en orden sin mover lo que
  se esta leyendo (anclaje de scroll manual, Safari no lo soporta) y
  muestra "N noticias nuevas" si caen por encima. No consulta con la
  pestana oculta.

Nota de cierre 9.B: las paginas son ISR (24h), pero en ES el middleware de
next-intl llega a ellas por rewrite (`/n/…` → `/es/n/…`) y esas peticiones
se renderizan bajo demanda (medido en `next start`; en EN si cachea). Por eso
`lib/article-page.ts` cachea ademas los datos con `unstable_cache` (24h la
noticia, 1h las relacionadas): 1a visita ~640ms, siguientes ~20ms, y los
rastreadores no multiplican consultas a Supabase.

Fix posterior (2026-10-15): el optimizador de imagenes de Vercel agoto el
cupo Hobby y devolvia 402 (`OPTIMIZED_IMAGE_REQUEST_PAYMENT_REQUIRED`) en
toda imagen no cacheada, que salia como icono roto. Las imagenes de noticia
pasan a `components/article-image.tsx`: `next/image` con `unoptimized`
(directas del CDN del medio) y, si la carga falla, `SourceCover` (ahora en
`components/source-cover.tsx`). Se quita `images.remotePatterns: **` de
`next.config.ts`, que ademas dejaba `/_next/image` como proxy abierto.

### Sub-fase 9.C · Digest de Telegram (08:00 y 17:00) · `done` (2026-09-25)

- [x] Migracion `0015`: `channel_digests` (platform, digest_date, slot
  `morning|afternoon`, article_ids, external_id, sent_at, cron_run_id;
  unique platform+fecha+slot, RLS) y `ALTER TYPE cron_job ADD VALUE
  'digest'`. Aplicada en Supabase el 2026-09-25.
- [x] `lib/broadcast/digest.ts`: franja vigente por hora de Madrid con
  ventana de envio (manana 08-13, tarde 17-22; fuera de ella se salta),
  claim del slot antes de enviar (se libera si no hay noticias o Telegram
  falla; nunca despues de un envio correcto), top 5 por relevancia con
  tope 2 por fuente, registro en `article_broadcasts` para no repetir.
  Enlaces al permalink con `utm_campaign=digest_<slot>` y tarjeta de la
  noticia principal via `link_preview_options`.
- [x] Broadcast horario solo a Mastodon + Bluesky (`HOURLY_PLATFORMS`); el
  detector de backlog ignora Telegram.
- [x] `/api/cron/digest` + boton en `/admin/cron` + `CRON_SCHEDULE` + job de
  respaldo en `cron.yml` (`20 6,7,15,16 * * *` UTC).
- [ ] Scheduler en Hepha: `10 * * * * kernelia-cron.sh digest` (tras el
  merge, cuando el endpoint exista en produccion).
- [x] CTA de Telegram en la home anuncia el horario del digest.

Primer digest real: tarde del 2026-09-25 (mensaje 1202 en @kernelia_news),
enviado a mano desde local a peticion del operador para revisarlo en movil.

### Sub-fase 9.D · Cuota de Vercel: OG y bots · `in-progress` (2026-10-28)

El 2026-10-28 Vercel pauso la cuenta Hobby, que comparten kernelia y
padelstats. Medido por ruta (28-sep → 28-oct), kernelia gasto 3,3 h de CPU
y 622K escrituras ISR. La ruta que mas consumia era `/api/og` (43 % de la
CPU, ~0,7 s por tarjeta). Despues venia `/[locale]/n/[slug]` (61K renders,
3,7 GB). Casi todo era trafico de bots SEO: los humanos son ~5 paginas
vistas al dia. Se contrato Pro solo un mes; el objetivo es volver a Hobby
con todo ≤ 50 % de cada limite.

- [x] K1: tarjeta OG propia solo para noticias de ≤ 7 dias
  (`OG_CARD_MAX_AGE_DAYS`, `articleShareImageUrl`). Las anteriores
  anuncian la tarjeta estatica `public/og/default-<locale>.png`, y
  `/api/og` responde 308 hacia ella sin renderizar.
- [x] K4: `robots.txt` cierra el sitio a los bots SEO y scrapers de
  `lib/robots.ts`.
- [x] K4: regla de Vercel Firewall "Block SEO and scraper bots" (deny,
  regex de user-agent con la misma lista que `lib/robots.ts`) publicada
  el 2026-10-28 en kernelia y padelstats. Comprobado en produccion:
  AhrefsBot recibe 403; Googlebot y navegadores, 200. Ampliada el
  2026-10-28 a los crawlers de IA de entrenamiento (GPTBot, CCBot,
  ClaudeBot, meta-externalagent, AionBot, Amazonbot, ElevenlabsCrawler,
  Barkrowler). Los de busqueda con IA (OAI-SearchBot, ChatGPT-User,
  PerplexityBot, Claude-SearchBot) siguen permitidos.
- [x] K2: la pagina de articulo se renderizaba **cada hora**, no cada dia.
  Next aplica el `revalidate` mas corto de todo lo que lee la pagina, y
  el `unstable_cache` de relacionados usaba 1 h. Ahora pagina, datos y
  relacionados comparten `ARTICLE_PAGE_TTL_S` (7 dias). El tag
  `article:<shortId>` purga la pagina al ocultar, cambiar la categoria o
  reclasificar desde el admin, y cuando el cron classify reescribe un
  articulo (hook `onArticleChanged`). El rewrite de `/n/…` ya se sirve
  desde la cache ISR en Vercel (`x-vercel-cache: HIT`, medido el
  2026-10-28); el problema solo existia en `next start`.
  Purga verificada en produccion el 2026-10-28 con un articulo pendiente.
  Su 404 se cacheo (`HIT`) en ES y EN. Al clasificarlo el cron, la
  siguiente peticion dio `REVALIDATED` y 308 a su slug canonico. Hubo una
  unica respuesta `STALE` con el 404 antiguo; a los pocos segundos todo
  era `HIT` con el 308.
- [x] K3: el sitemap solo anuncia los ultimos 90 dias
  (`SITEMAP_WINDOW_DAYS`). Las noticias anteriores siguen accesibles.
- [ ] Medir 7 dias con Pro y bajar a Hobby solo si todo queda ≤ 50 %.
  Programado para el 2026-11-04 (tarea local
  `kernelia-padelstats-medicion-cuota`; informe en
  `informe-cuota-2026-11-04.md`). Resultado del 4-nov y del seguimiento del
  5-nov: la CPU sigue en ~4,6 h/mes (114 %); el resto cumple. Quedan cuatro
  consumidores, que se atacan en la segunda ronda de abajo.

Segunda ronda (2026-11-05), con los recortes 1-4 del informe del 4-nov:
- [x] Firewall de padelstats, regla "Block Amazon crawlers": deny a
  `Amzn-SearchBot` y a Chrome en Linux desde el AS14618 de Amazon, el
  rastreo que empezo el 30-oct (~1 h de CPU al mes). Probado en
  produccion: esos UA reciben 403; Chrome en Linux desde otras redes, 200.
- [x] Firewall de ambos proyectos, regla "Block Meta polling on home":
  deny a `facebookexternalhit` solo en `/` y `/en` (~312 peticiones al
  dia por web, ~0,9 h/mes). Las paginas de noticia y de partido siguen
  sirviendo a Meta.
- [x] Tarjetas OG fuera de Vercel. El worker de Hepha
  (`scripts/worker.ts og-cards`, `:02`/`:32`, tras cada classify) las
  renderiza con `lib/og/card.tsx` y las sube al bucket publico `og-cards`
  de Supabase Storage. Las paginas de noticias de ≤ 7 dias apuntan alli
  (`articleShareImageUrl`) y Bluesky usa esa copia con respaldo en
  `/api/og` (`resolveOgCardUrl`). Las tarjetas se conservan 15 dias
  (`OG_CARD_KEEP_DAYS`: 7 de frescura + 7 de TTL de pagina + 1).
  `/api/og` queda para enlaces antiguos. Eran 1,2 h de CPU al mes.
- [x] `ingest` fuera de Vercel: el worker de Hepha
  (`scripts/worker.ts ingest`, cada 3 h) llama a `runIngestJob` contra la
  DB. `/api/cron/ingest` y su job de GitHub quedan solo para disparo manual.
- [ ] Instalar el worker en Hepha (`scripts/hepha/`) y medir otra semana
  antes de decidir la bajada a Hobby (renovacion ~28-nov).

Tercera ronda (2026-11-28), con el informe del 13-nov y la vuelta a Hobby ya
hecha (la cuenta gasta hoy 342K peticiones y 180K invocaciones de kernelia):
- [x] Sitemap: `revalidate` de 3600 a 86400. Medido en produccion el
  28-nov, `sitemap.xml` pesa 2,8 MB con 4.262 URLs y llegaba con
  `age: 3210`, o sea una regeneracion por hora: ~350 unidades de
  escritura ISR cada una, 216K al mes, por encima del limite de 200K de
  toda la cuenta. Con un dia quedan ~30 regeneraciones (~10K escrituras).
  Descartado regenerarlo bajo demanda (con `ingest` cada 3 h serian
  ~84K/mes) y partirlo en indice de sitemaps (mismos bytes si todas las
  partes se rehacen a la vez).
- [x] Cache de CDN en las paginas publicas dinamicas: `lib/cdn-cache.ts`
  + `headers()` en `next.config.ts` ponen `Vercel-CDN-Cache-Control` en
  `/` y `/en` (15 min), `/about` (6 h), `/stats` (1 h), `/privacy` (24 h)
  y `/rss.xml` (30 min). No escribe en ISR. Antes, dos peticiones
  seguidas a `https://kernelia.dev/` daban las dos `x-vercel-cache: MISS`:
  13K + 6,8K + 6,7K + 2,7K invocaciones al mes se renderizaban enteras.
  Fuera quedan `/[locale]/n/[slug]` (ISR con purga por tag), `/newsletter/*`,
  `/admin/*` y `/api/articles` + `/api/stats` (los pide el auto-refresh
  del feed).
- [ ] Rate limit o bloqueo de `/sitemap.xml` para los dos UA de Chrome que
  salen por nodos de Tor y lo piden cada hora. Es Firewall (panel de
  Vercel, no el repo) y lo decide el operador; con `revalidate` diario el
  dano ya esta acotado.
- [ ] Middleware de next-intl (0,44-0,54 h/mes, 15 % de la CPU de la
  cuenta). Acotar mas el `matcher` no da nada: ya excluye `api`, `admin`,
  `_next`, `_vercel` y ficheros con extension, y el resto de rutas
  necesitan resolver el locale. Ademas el middleware corre **antes** de la
  cache de CDN, asi que sigue pagandose en cada `HIT`. La unica via real
  es sacar el enrutado por idioma a `rewrites`/`redirects` de
  `next.config.ts` y quitar el middleware (lo que hizo padelstats en su
  HU-R28); es un cambio de enrutado completo y va en su propia tarea.
- [ ] Volver a medir en el panel de Usage de vercel.com. En Hobby,
  `vercel metrics` ya no funciona (pide Observability Plus) y
  `vercel api /v2/usage` no expone ni la CPU activa ni las escrituras
  ISR: esas dos solo se ven en el panel.

Cuarta ronda — **Fase 9.E: fuera de Vercel** (2026-11-29). El 29-nov Vercel
pauso la cuenta Hobby `raulfdeztdos-projects` al 125 % de sus 4 h de CPU
activa incluidas. La cuota era DE LA CUENTA y la compartia padelstats: los
dos sitios devolvian `402 DEPLOYMENT_DISABLED` y no se despausaban hasta el
28-dic-2026 salvo pagando Pro. El operador decidio no pagarlo (proyectos de
hobby, no dan dinero), asi que el sitio pasa a autoalojarse en Hepha detras
de Cloudflare Tunnel. Coste: 0 EUR. Runbook completo, reglas de Cloudflare y
verificacion en `context-docs/self-hosting.md`.

- [x] `output: "standalone"` en `next.config.ts`, `Dockerfile` multi-stage
  (`node:22-alpine`, pnpm por corepack) y `docker-compose.yml`. La imagen se
  construye en el Mac del operador, que es arm64 igual que la Pi: nativa en
  los dos extremos, sin emulacion. Construir en la Pi 4, con ~20
  contenedores ya en marcha, son decenas de minutos.
- [x] `scripts/hepha/kernelia-site.sh`: `build` / `push` (`docker save | ssh
  docker load`) / `up` / `deploy` / `status` / `logs` / `rollback`. Una
  etiqueta por commit y el tag desplegado en `~/services/kernelia/.image-tag`
  en la Pi, no dentro del compose, para que la Pi pueda volver de un reinicio
  sola y el rollback solo tenga que restaurar un fichero.
- [x] ISR en disco local, con volumen con nombre en `/app/.next/cache`: un
  redeploy no vacia la cache ni vuelve a renderizar las paginas de articulo
  (TTL de 7 dias con purga por tag). Un solo proceso, asi que la cache de
  ficheros por defecto de Next basta y no hace falta `cacheHandler`.
- [x] La cabecera de cache de borde deja de llevar marca:
  `Vercel-CDN-Cache-Control` pasa a `CDN-Cache-Control` (estandar; lo leen
  Cloudflare, Fastly, Akamai y Vercel). Mismos TTL por ruta.
- [x] Medido al pasar: `headers()` de `next.config.ts` **no** alcanza la ruta
  de metadata `/sitemap.xml` cuando se sirve desde la cache de prerender. En
  Next 15.5.18 contra `next start`, `/privacy` (pagina) y `/rss.xml` (route
  handler) si llevan la cabecera; `/sitemap.xml` responde
  `x-nextjs-cache: HIT` con solo `cache-control: public, max-age=0,
  must-revalidate`. Por eso su TTL de 1 dia va como Cache Rule propia de
  Cloudflare con «ignore origin», no en `lib/cdn-cache.ts`: ahi seria una
  regla que no hace nada. Eso, mas la regla WAF del sitemap, es lo que deja
  de servir 2,8 MB por hora a los dos rastreadores de Tor, que ahora
  saldrian de la subida domestica del operador.
- [x] `scripts/hepha/cloudflared/config.yml.example`: un solo tunel para todo
  lo autoalojado, una regla de ingress por hostname, `127.0.0.1:3003` para
  kernelia y 3004 reservado para padelstats. Sin puertos abiertos en el
  router: `cloudflared` sale hacia fuera y el contenedor escucha solo en
  loopback.
- [ ] **Accion del operador, bloqueante:** cuenta de Cloudflare (Free), zona
  `kernelia.dev` y cambio de nameservers. El dominio esta registrado en
  **DonDominio** (`Soluciones Corporativas IP, SLU`, por RDAP el 30-nov;
  caduca el 14-may-2027) y hoy resuelve por Vercel DNS
  (`ns1/ns2.vercel-dns.com`). El registro DNS de un tunel es un CNAME a
  `<uuid>.cfargotunnel.com`, que no resuelve en ningun otro sitio.
- [x] Inventariados los registros DNS que **no** se pueden perder al mover la
  zona (leidos de Vercel DNS el 30-nov, tabla completa en
  `context-docs/self-hosting.md`): son **seis y los seis son correo** — el MX
  y el SPF del buzon de DonDominio, su DKIM (`dddk._domainkey`), y los tres de
  Resend (`resend._domainkey`, y el TXT y el MX de `send`). Perder cualquiera
  rompe o el buzon del operador o el email de restablecimiento de contrasena,
  y un registro de correo que desaparece no se ve como una pagina rota. Los
  dos `ALIAS` a `cname.vercel-dns-017.com` (apex y `*`) **no** se llevan: son
  propios de Vercel y el tunel los sustituye; la zona no necesita wildcard.
  Los tres CAA (`pki.goog`, `sectigo.com`, `letsencrypt.org`) son defaults de
  Vercel y tampoco se importan; si se recrean, hay que conservar `pki.goog` y
  `letsencrypt.org` o el Universal SSL de Cloudflare no puede emitir.
- [x] Cache Rules de Cloudflare (3) y reglas WAF (3), aplicadas el 30-nov por
  API. El plan Free da 10 y 5, frente a las 3 de Vercel Hobby, asi que por
  primera vez entra tambien la regla del sitemap que quedo pendiente en la
  tercera ronda. Sin regex en Free: la lista de bots de `lib/robots.ts` va con
  `contains` encadenados. La regla de las paginas publicas usa
  `edge_ttl.mode: "bypass_by_default"`, no `respect_origin`: si alguna ruta
  deja de emitir `CDN-Cache-Control`, cae a no cachear en vez de a los
  defaults de Cloudflare.
- [x] Zona `kernelia.dev` creada (Free, `pending` hasta mover los NS), los
  seis registros de correo recreados desde lo que devolvio `dig` contra
  `ns1.vercel-dns.com`, tunel `hepha` creado como **locally-managed**
  (`config_src: "local"`, asi manda el `config.yml` del repo y no un
  formulario del panel) y `kernelia.dev` + `www` como CNAME **proxied** al
  tunel. Los tres CAA de Vercel **no** se copiaron a proposito: son defaults
  suyos, no una politica del operador, y un CAA que omita la CA que elija
  Cloudflare bloquea la emision de certificado en silencio.
- [x] Dos ajustes de zona cambiados: **Always Use HTTPS `on`** (sin el, el
  borde responderia HTTP plano en el 80) y **TLS minimo `1.2`** (estaba en
  `1.0`). `ssl` ya venia en `full`, que es lo correcto con origen por tunel.
- [x] `cloudflared` levantado en la Pi (`~/services/cloudflared`), 4
  conexiones registradas contra Madrid. Corre con el uid del operador
  (`user: "1000:1000"` en su compose) porque la imagen va como `nonroot`
  (65532) y no podia leer un `config.yml` ni unas credenciales 0600; esos dos
  ficheros tienen que seguir en 0600 porque esta Pi hospeda runners de GitHub
  Actions que ejecutan codigo de workflows.
- [x] ~~`KERNELIA_URL=http://127.0.0.1:3003` en `~/scripts/kernelia-cron.env`.~~
  **Superada por la Fase 9.F:** el sitio esta en Amplify y en 3003 no escucha
  nadie; el cron sigue contra `https://kernelia.dev`. Volver a esta tarea
  solo si se activa el plan B.
  Los crons del reloj (classify, broadcast, digest) entran por loopback: no
  salen de la Pi, no los puede frenar una regla WAF y `/api/cron/*` no
  necesita ser alcanzable desde internet. GitHub Actions sigue contra la URL
  publica como red de seguridad degradada.
- [ ] Documentar el cambio a mano en `~/Desktop/hepha` (`PLAN.md`,
  `architecture.md`, `network.md`): Hepha no esta en git.
- [ ] padelstats detras, con el mismo patron y el puerto 3004. Su repo ya
  tiene el idioma en la URL por rewrites, sin middleware, y su propio
  `src/lib/cdn-cache.ts`, asi que la parte de cache se traduce casi 1:1.
- [x] Contenedor verificado **en la Pi** contra la Supabase real (29-nov):
  arranca en 1.878 ms, `healthy`, `/api/health` a 200 con 6.019 articulos,
  `/`, `/en`, `/admin/login`, `/rss.xml` y `/rss.xml?lang=en` a 200, la
  cabecera `CDN-Cache-Control` en su sitio y ninguna en `/api/articles`, y
  `/en/n/<slug>` con `x-nextjs-cache: MISS` y luego `HIT` (ficheros
  `.html`/`.rsc`/`.meta` en disco). Tiempos reales en la Pi con la cache de
  datos caliente: home 250-350 ms, articulo ES 105-160 ms, articulo EN
  (HIT de ISR) 16 ms.
- [x] **Fallo encontrado al verificar y corregido: el build necesita la DB.**
  `/sitemap.xml` es ruta ISR, asi que `next build` la **prerenderiza**, y eso
  es lo que se sirve hasta que caduque su `revalidate` de 24 h. La primera
  imagen se construyo sin `DATABASE_URL` y el resultado, medido en la Pi, fue
  **1.705 B en vez de 2,8 MB**: las cuatro rutas estaticas y nada mas, un dia
  entero diciendole a los rastreadores que el sitio tiene cuatro paginas. En
  Vercel no pasaba porque su entorno de build si tenia la variable. Ahora
  entra como **secreto de BuildKit** (`--mount=type=secret`), que no deja
  rastro en ninguna capa ni en `docker history`, y el script la saca del
  `.env` de la Pi si el shell no la trae. Sigue siendo `required=false` para
  que CI (que no tiene DB) siga compilando.
- [ ] **Medido al verificar: las paginas de articulo en ESPANOL no se sirven
  de la cache ISR en self-host.** Con `localePrefix: "as-needed"` el espanol
  vive en `/n/<slug>` y el middleware de next-intl lo reescribe a
  `/es/n/<slug>`; la cache incremental de Next no sirve una ruta reescrita por
  middleware (ni cabecera `x-nextjs-cache` ni nada escrito en
  `.next/server/app/es/n/`). `/en/n/<slug>`, que va prefijado y no necesita
  reescritura, si cachea. No es nuevo ni lo causa el contenedor: este plan ya
  anotaba que el rewrite solo se servia de ISR **en Vercel** y que «el
  problema solo existia en `next start`»; la migracion es lo que convierte
  `next start` en produccion. Coste medido en el Mac con la cache de datos
  caliente: 26-50 ms por render en ES frente a 6-10 ms del HIT en EN (la Pi es
  varias veces mas lenta: volver a medir alli). Son minutos de CPU al mes, no
  horas, y en una Pi sin cuota se asume. **El arreglo de verdad es la tarea ya
  abierta** de sacar el enrutado por idioma a `rewrites`/`redirects` y quitar
  el middleware (lo que hizo padelstats en HU-R28): estaba archivada como
  optimizacion de CPU y ahora es tambien lo que hace cacheable la mitad
  espanola del sitio. No vale ponerle TTL de borde fijo a
  `/[locale]/n/[slug]`: sobrevivira a `revalidateArticlePage` y seguiria
  sirviendo un articulo oculto o reclasificado.
- [x] Medido tambien: el volumen de `/app/.next/cache` guarda la mitad de
  DATOS de la cache incremental (`unstable_cache`/`fetch`, con clave por hash
  de argumentos, independiente del build). Las paginas ISR renderizadas van a
  `.next/server/app/**`, dentro del build, y no pueden ser un volumen sin
  tapar el codigo compilado. O sea: un redeploy no vuelve a Supabase, pero si
  vuelve a renderizar cada pagina de articulo una vez. Es lo que Next hace a
  proposito (el HTML depende del build); no «arreglarlo» con un segundo
  volumen.
- [ ] Riesgo aceptado: la Pi es un punto unico de fallo en una conexion
  domestica, y la red de seguridad de GitHub Actions apunta a la URL publica,
  que ahora es el tunel — con la Pi caida tampoco responde. Todo el estado
  esta en Supabase; una Pi nueva necesita el `.env`, las credenciales del
  tunel y un `deploy`.
- [x] El PR #88 (tercera ronda) se mergeo en `main` el 29-nov (`7c491ae`), sin
  llegar a desplegarse: la cuenta estaba ya pausada. Su `revalidate` diario
  del sitemap sigue en pie; su cabecera `Vercel-CDN-Cache-Control` es lo que
  reescribe esta fase.

### Sub-fase 9.F · Hosting en AWS Amplify · `in-progress` (2026-12-09)

Quinta ronda. La Fase 9.E (Hepha + Cloudflare) quedo hecha en la rama
`feat/self-host-on-hepha` pero sin desplegar: `kernelia.dev` seguia en `402`
desde el 29-nov. El 30-nov AWS relanzo Amplify ("Gen 3") con un plan Basic
permanente a 0 $, y el operador prefirio no cargar mas Cloudflare. Kernelia
va sola: la cuota de Basic es de la cuenta de AWS, la misma trampa que
Vercel, y padelstats consumia mas que Kernelia. Runbook en
`context-docs/amplify-hosting.md`.

- [x] Prueba en `preview` (eu-north-1, la unica region del proyecto AWS).
  `amplify.jsonc` con pnpm 9.15.0 y `@aws-amplifygen3/adapter-nextjs` 1.1.0.
- [x] Fallo del adaptador: hace `require()` de `server.js` en Next < 16.2 y
  este paquete es `type: module` → `502` en todas las rutas. Parche en la
  build: `scripts/amplify/fix-esm-entry.mjs`.
- [x] Medido con CloudWatch (`AWS/AmplifyGen3`): ~22 ms de CPU por render
  SSR, ~9 ms por paso de middleware; con el trafico de noviembre, ~1-1,5 h
  de las 5 vCPU-h de Basic. Las paginas de noticia (ISR) se sirven de cache
  en ES y EN, y `cache purge --tag article:<id>` las regenera.
- [x] `production`: 23 variables copiadas del `.env` de Hepha, desplegado en
  `kernelia.amplify.app`; `classify?limit=2` desde Hepha, 200 en 8 s.
- [x] DNS: Vercel DNS bloquea cambios con la cuenta pausada. Zona movida a
  DonDominio (registrador): A del apex a Amplify, `www`, validacion ACM,
  los seis registros de correo; borrados el A de aparcamiento y el comodin
  de DonDominio. Sin CAA (los de Vercel no permitian a Amazon).
- [x] `kernelia.dev` y `www.kernelia.dev` activos en Amplify el 2026-12-09
  (certificado de Amazon hasta jun-2027); `www` redirige con 301 al apex.
- [x] Crons de Hepha contra `kernelia.dev` sin cambios (ya usaban la URL
  publica y el mismo `CRON_SECRET`): `classify` 200 a las 13:06 UTC. El
  `broadcast` de las 13:05 dio 404 mientras el dominio se activaba; los
  endpoints responden 401 sin token. Confirmar el de las 14:05.
- [x] App conectada a GitHub por el operador (2026-12-09): `main` despliega
  `production` con auto-promote; el resto de ramas y los PR, `preview`.
- [ ] Medir una semana en `plan/usage` y CloudWatch.
- [ ] Riesgo: el proyecto AWS esta en el plan gratuito (120 USD de creditos,
  acceso hasta el **2027-06-09**). Antes de esa fecha, pasarlo a plan de
  pago (Amplify Basic sigue a 0 $) o volver al plan B de Hepha.
- [ ] Riesgo: home, about y stats salen `private, no-store` y se renderizan
  en cada visita; el borde ignora `CDN-Cache-Control`. El arreglo es la
  tarea abierta de sacar el enrutado por idioma del middleware.

### Criterio de cierre Fase 9

1. La home comunica el posicionamiento y ofrece Telegram y newsletter
   sin salir de ella.
2. `/admin/analytics` muestra visitas reales, origen (incluidos UTM de
   los broadcasts) y evolucion de seguidores por canal.
3. Cada noticia publica tiene URL propia indexable, en el sitemap, con
   OG image propia, y los broadcasts enlazan a ella.
4. Telegram recibe exactamente 2 digests al dia y ningun post horario.
5. `coding-principles.md` y este plan reflejan la estructura nueva.

---

## Notas

- Cada fase abre una rama canonica (`feature/phase-N-...`) y se cierra con PR a `main`.
- Al cerrar una fase: actualizar tabla de estado, marcar checkboxes, anadir notas con commit/PR ref.
- Si una fase necesita dividirse, anadir subtarea en la fase correspondiente, no crear fases nuevas.
