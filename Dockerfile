# syntax=docker/dockerfile:1

# Kernelia as a container (phase 9.E, off Vercel).
#
# On 2026-11-29 Vercel paused the whole `raulfdeztdos-projects` Hobby
# account at 125% of its 4 included hours of Fluid Active CPU. The quota
# belongs to the account, not the project, so kernelia and padelstats both
# answered `402 DEPLOYMENT_DISABLED` and neither comes back before
# 2026-12-28 without paying for Pro. The site now runs on Hepha (the
# operator's Raspberry Pi 4 B, 8 GB, aarch64) behind a Cloudflare Tunnel.
# Runbook: `context-docs/self-hosting.md`.
#
# Built on the operator's Apple Silicon Mac, which is arm64 like the Pi, so
# the image is native on both ends and never goes through emulation —
# building on the Pi itself takes tens of minutes. `scripts/hepha/
# kernelia-site.sh` does the build / save / load / up cycle.

FROM node:22-alpine AS base
RUN corepack enable
WORKDIR /app

# ── deps ──────────────────────────────────────────────────────────────────
# Its own stage so a source-only change reuses the installed modules.
FROM base AS deps
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

# ── build ─────────────────────────────────────────────────────────────────
FROM base AS build
# `NEXT_PUBLIC_*` is inlined into the client bundle by `next build`, so
# these two have to be known HERE and not at `docker run`. Everything else
# (DATABASE_URL, SESSION_SECRET, CRON_SECRET, Groq, Resend, broadcast) is
# read at runtime and stays out of the image.
#
ARG NEXT_PUBLIC_SITE_URL=https://kernelia.dev
ARG NEXT_PUBLIC_SUPABASE_URL=""
ENV NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL \
    NEXT_PUBLIC_SUPABASE_URL=$NEXT_PUBLIC_SUPABASE_URL \
    NEXT_TELEMETRY_DISABLED=1 \
    NODE_ENV=production
COPY --from=deps /app/node_modules ./node_modules
COPY . .

# The build wants read access to the DB, as a BuildKit secret so it never
# lands in a layer or in `docker history`.
#
# Why it is not optional in practice: `/sitemap.xml` is an ISR route, so
# `next build` PRERENDERS it, and that prerender is what gets served until
# its `revalidate` (24h) expires. Built without a DB it comes out with the
# static routes only — measured 1.705 B instead of 2,8 MB — and a day of a
# nearly empty sitemap is a day of crawlers being told the site has four
# pages. On Vercel this never came up because the build environment had
# `DATABASE_URL`.
#
# `required=false` (the default) keeps CI and anyone without the secret
# working: the variable is simply unset, `db/index.ts` keeps its client lazy
# and the build still succeeds — with that empty sitemap. Nothing else is
# prerendered against the DB (the article pages return an empty
# `generateStaticParams`), so this is the one route that cares.
RUN --mount=type=secret,id=database_url,env=DATABASE_URL pnpm build

# ── runner ────────────────────────────────────────────────────────────────
FROM node:22-alpine AS runner
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
WORKDIR /app

RUN addgroup -S -g 1001 nodejs && adduser -S -u 1001 -G nodejs nextjs

# `output: "standalone"` traces only the modules the server really imports,
# but it copies neither `public/` nor `.next/static` — on Vercel a CDN
# served those. Here `server.js` serves them once they sit in these two
# places.
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/public ./public
COPY --from=build /app/.next/static ./.next/static

# Next's incremental cache splits across two trees, and only one of them can
# be a volume (verified in Next 15.5.18, `file-system-cache.js`):
#
#   - the DATA cache (`unstable_cache` / `fetch`) → `.next/cache/fetch-cache`,
#     keyed by a hash of its arguments, so it is build-independent. That one
#     `docker-compose.yml` mounts as a named volume, which is why a redeploy
#     does not send the article pages back to Supabase.
#   - the RENDERED pages of an ISR route → `.next/server/app/**`, right next
#     to the compiled server bundles. That tree IS the build, so it cannot be
#     a volume without shadowing the code, and a new image necessarily starts
#     it empty. By design: Next keys page HTML to a build, because a new build
#     may render different HTML.
#
# So a redeploy re-renders the article pages once each, with the data cache
# already warm. `.next` is chowned whole: the server writes into both trees.
RUN mkdir -p .next/cache && chown -R nextjs:nodejs .next

USER nextjs
EXPOSE 3000
CMD ["node", "server.js"]
