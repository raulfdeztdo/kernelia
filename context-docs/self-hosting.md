# Self-hosting Kernelia on Hepha (phase 9.E)

> **Status (2026-12-09): fallback, not production.** Since phase 9.F the
> site is served by AWS Amplify (`amplify-hosting.md`), and the DNS of
> `kernelia.dev` moved to DonDominio, not to Cloudflare. Everything below
> still builds and runs; use it if Amplify has to be abandoned.

Canonical runbook for the move off Vercel. It covers the container, the
Cloudflare edge that replaces Vercel's CDN and Firewall, the crons, and how
to verify and roll back. Read it before touching `Dockerfile`,
`docker-compose.yml`, `lib/cdn-cache.ts` or anything under `scripts/hepha/`.

Related: `scripts/hepha/kernelia-site.sh` (deploy),
`scripts/hepha/cloudflared/config.yml.example` (tunnel),
`scripts/hepha/kernelia-site.env.example` (runtime env).

---

## 1. Why

On **2026-11-29** Vercel paused the Hobby account `raulfdeztdos-projects`
at **125% of its 4 included hours of Fluid Active CPU**. The quota belongs
to the *account*, not the project, and the account also hosts padelstats, so
both sites answered `402 DEPLOYMENT_DISABLED`. Nothing unpauses before
**2026-12-28** without paying for Pro, and the operator decided not to: these
are hobby projects that earn nothing.

Kernelia gets roughly **5 human visits a day**. Practically all of that CPU
was bots and crawlers. Three earlier rounds of cuts were not enough:

| Round | What moved | Where it is now |
|---|---|---|
| 1 | `robots.txt` deny-list, article pages to 7-day ISR with tag purge, sitemap window to 90 days | `lib/robots.ts`, `app/[locale]/n/[slug]/page.tsx`, `lib/sitemap.ts` |
| 2 | OG social cards and the RSS `ingest` | Hepha worker, `scripts/worker.ts` |
| 3 | Sitemap `revalidate` 1h → 24h, edge TTL per public route | `app/sitemap.ts`, `lib/cdn-cache.ts` |

Round 4 is this document: the site itself.

**What did not move.** Supabase (Postgres and the public `og-cards` bucket)
stays on its free tier, untouched. The Hepha worker (`ingest` every 3h,
`og-cards` every 30 min) keeps running exactly as before.

---

## 2. Topology

```
reader ──HTTPS──> Cloudflare edge ──QUIC (outbound)──> cloudflared (Hepha)
                   │  cache rules                         │
                   │  WAF custom rules                    └─> 127.0.0.1:3003
                   └─ DNS for kernelia.dev                      kernelia container
                                                                     │
Hepha cron ──HTTP 127.0.0.1:3003/api/cron/*───────────────────────────┘
                                                                     │
                                                          Supabase (Postgres + Storage)
```

Three properties worth stating, because they are the reason for several
otherwise odd choices:

- **No inbound port on the router.** `cloudflared` dials *out*. The
  container binds `127.0.0.1:3003`, not `0.0.0.0`, so nothing on the LAN
  reaches it either. The Movistar router needs no port forwarding and the Pi
  has no public inbound surface.
- **The Pi is the origin, so transfer is the operator's own uplink.** On
  Vercel, bandwidth was someone else's problem up to a quota. Here a 2,8 MB
  sitemap fetched hourly is domestic upstream. That is why the edge cache
  and the bot rules matter *more* now, not less.
- **One process, one container.** Next's default on-disk incremental cache
  is therefore sufficient; no custom `cacheHandler` is needed. That stops
  being true the moment a second replica exists: each would keep its own
  cache and a tag purge would reach only one.

### Ports on Hepha

The Pi already runs ~20 containers. Taken: 80 (volta-caddy), 3000 (gitea),
3001 (uptime-kuma), 3002 (grafana), 3100 (meus-cartos, loopback), 8080-8084,
9090, 9100, 9443, 445, 53, 222, 22000.

| Service | Port | Binding |
|---|---|---|
| kernelia | 3003 | `127.0.0.1` only |
| padelstats (reserved) | 3004 | `127.0.0.1` only |
| cloudflared metrics | 20241 | `127.0.0.1` only |

---

## 3. One-time setup on the Pi

Hepha is **not in git**. Every change below has to be written by hand into
`~/Desktop/hepha` (`PLAN.md`, `.agents/context-docs/architecture.md`,
`network.md`) on the operator's Mac, per Hepha's own `AGENTS.md`.

### 3.1 Runtime env

```bash
ssh raulfdeztdo@hepha.local 'mkdir -p ~/services/kernelia'
scp scripts/hepha/kernelia-site.env.example raulfdeztdo@hepha.local:services/kernelia/.env
ssh raulfdeztdo@hepha.local 'chmod 600 ~/services/kernelia/.env'
```

Then fill it in on the Pi from Vercel's production environment variables.
**`SESSION_SECRET` must be the value Vercel had**, or every existing admin
session is invalidated. `NEXT_PUBLIC_SITE_URL` and
`NEXT_PUBLIC_SUPABASE_URL` are *not* in that file: `next build` inlines
them, so they are build args of the image (see the `Dockerfile`).

### 3.2 cloudflared

As a container, in `~/services/cloudflared/`, from
`scripts/hepha/cloudflared/` in the repo (`config.yml.example` carries the
full setup commands and `docker-compose.yml` the service).

**Not** `apt install cloudflared`: Cloudflare's repository has no `trixie`
suite and Hepha runs Trixie (checked 2026-11-29 —
`pkg.cloudflare.com/cloudflared/dists/trixie/Release` answers 404,
`bookworm` 200). A container also matches the `~/services/<name>/`
convention the rest of this Pi uses, and watchtower already updates images
here. `network_mode: host` is what lets it reach `127.0.0.1:3003`; it opens
no port of its own.

```bash
mkdir -p ~/services/cloudflared
docker run --rm -it -v ~/services/cloudflared:/home/nonroot/.cloudflared \
  cloudflare/cloudflared:latest tunnel login
docker run --rm -it -v ~/services/cloudflared:/home/nonroot/.cloudflared \
  cloudflare/cloudflared:latest tunnel create hepha
docker run --rm -it -v ~/services/cloudflared:/home/nonroot/.cloudflared \
  cloudflare/cloudflared:latest tunnel route dns hepha kernelia.dev
cd ~/services/cloudflared && docker compose up -d
```

`tunnel login` and `route dns` need the zone to already be on Cloudflare —
see §4. The first one opens a browser, so it is the operator's to run.

### 3.3 Monitoring

Add an Uptime Kuma monitor for `https://kernelia.dev/api/health` (HTTP,
expect 200) alongside the existing push monitors for the crons. The
container's own healthcheck already restarts nothing — `restart:
unless-stopped` covers a crash, the healthcheck only reports — so Kuma is
what tells the operator the site is down.

---

## 4. Cloudflare

`kernelia.dev` currently resolves through **Vercel DNS**
(`ns1/ns2.vercel-dns.com`); the domain itself is registered at **DonDominio**
(`Soluciones Corporativas IP, SLU`, per RDAP, 2026-11-30), expiry
2027-05-14. A tunnel's DNS record is a CNAME to
`<TUNNEL_UUID>.cfargotunnel.com`, which resolves nowhere but Cloudflare, so
the zone's nameservers have to move. There is no way around that for Tunnel.

**Order matters.** Add the zone to Cloudflare and let it import the existing
records *before* changing nameservers at DonDominio. Cloudflare's scan is
best-effort, so check it by hand against the list below.

### 4.0 The records that must survive, read from Vercel DNS on 2026-11-30

Six of them, and **all six are email**. Losing any one silently breaks either
the operator's own mailbox or the password-reset flow, and a mail record that
disappears does not show up as a broken page.

| Name | Type | Value | What it is |
|---|---|---|---|
| `@` | MX | `10 mx01.dondominio.com.` | The mailbox for `@kernelia.dev` |
| `@` | TXT | `v=spf1 include:spf.dondominio.com` | SPF for that mailbox |
| `dddk._domainkey` | TXT | `v=DKIM1; k=rsa; p=MIGf…` | DKIM for that mailbox |
| `resend._domainkey` | TXT | `p=MIGf…` | **Resend DKIM** — password-reset email |
| `send` | TXT | `v=spf1 include:amazonses.com ~all` | SPF for Resend's sending subdomain |
| `send` | MX | `10 feedback-smtp.eu-west-1.amazonses.com.` | Resend bounce handling |

The full values are in Vercel's zone until the project is deleted; re-read
them with `vercel dns ls kernelia.dev`, which works even with the account
paused.

**What must NOT be carried over:** the two `ALIAS` records (`*` and the apex,
both to `cname.vercel-dns-017.com`). They are Vercel-proprietary, they will
not import, and the tunnel replaces them. The zone needs no wildcard: the
tunnel answers `kernelia.dev` and `www.kernelia.dev` and nothing else.

**CAA:** the zone carries three Vercel-managed CAA records (`pki.goog`,
`sectigo.com`, `letsencrypt.org`). They were **not** copied, on purpose: they
are Vercel defaults added for Vercel's own certificate issuance, not a policy
the operator chose, and a CAA set that happens to omit whichever CA
Cloudflare picks silently blocks issuance for the whole zone. No CAA is the
pre-existing-everywhere default and costs nothing here. If you do want them
back, keep `pki.goog` and `letsencrypt.org` — those are the CAs Cloudflare's
Universal SSL issues from.

### 4.0.1 What was actually done, 2026-11-30

Everything below is already in place; the IDs live in Hepha's
`architecture.md`, not in this public repo.

- Zone `kernelia.dev` created on the Free plan, **status `pending`** until
  the nameservers move.
- The six mail records above re-created from the values `dig` returned from
  `ns1.vercel-dns.com`, not from Cloudflare's scan — the scan had nothing to
  work from, since the zone was created through the API.
- Tunnel `hepha` created as a **locally-managed** tunnel (`config_src:
  "local"`), so `config.yml` in the repo stays the source of truth rather
  than a dashboard form.
- `kernelia.dev` and `www.kernelia.dev` as **proxied** CNAMEs to
  `<TUNNEL_UUID>.cfargotunnel.com`.
- The 2 + 1 cache rules and the 3 WAF rules below.
- Two zone settings changed from their defaults: **Always Use HTTPS `on`**
  (without it the edge would answer plain HTTP on port 80) and **minimum TLS
  `1.2`** (it was `1.0`). `ssl` was already `full`, which is right for a
  tunnel origin — the Cloudflare-to-`cloudflared` hop is encrypted by
  Cloudflare regardless.

**Still outstanding, and only the operator can do it:** change the
nameservers at DonDominio to the two Cloudflare assigned. Until then the zone
stays `pending`, Cloudflare's nameservers do not answer for it, and nothing
can be tested past the edge.

Free plan allowances, for sizing: **10 cache rules**, **5 WAF custom rules**,
and **no regex** in WAF expressions on Free. Three and three are in use. Vercel Hobby gave 3 firewall
rules total, so this is more room, not less — but the regex that the Vercel
rule used has to be rewritten as `or`-chained `contains` clauses.

### 4.1 Cache rules

**Do not type these into the dashboard.** `scripts/hepha/cloudflare/apply-rules.ts`
pushes both phases, and it derives the cached paths from `cdnCacheRules()`
and the blocked user agents from `BLOCKED_BOTS`, so the two lists
`coding-principles.md` says to keep in sync cannot drift:

```bash
CLOUDFLARE_API_TOKEN=… CLOUDFLARE_ZONE_ID=… \
  pnpm exec tsx --tsconfig tsconfig.worker.json \
  scripts/hepha/cloudflare/apply-rules.ts
```

`--dry-run` prints the JSON without sending it. The rulesets API replaces a
whole phase entrypoint, so the script is idempotent — and a rule someone adds
by hand in the dashboard is overwritten on the next run. That is deliberate:
the repo is the source of truth. What follows is what it produces, for
reading and for the rare case of doing it by hand.

Three cache rules, in this order. Order is load-bearing: the first match
wins.

**Rule 1 — "Never cache private or live routes" (bypass).**

```
starts_with(http.request.uri.path, "/api/")
or starts_with(http.request.uri.path, "/admin/")
or starts_with(http.request.uri.path, "/newsletter")
or starts_with(http.request.uri.path, "/en/newsletter")
```

Action: *Cache eligibility → Bypass cache*.

`/api/*` and `/admin/*` are session- or secret-bearing; `/newsletter/*`
carries a per-subscriber token in the URL. `/api/articles` and `/api/stats`
are not secret but must answer with the latest rows, because an open home
re-polls them every `FEED_REFRESH_INTERVAL_MS`.

**Rule 2 — "Cache the public pages, origin decides the TTL".**

```
http.request.uri.path in {"/" "/en" "/about" "/en/about" "/stats"
  "/en/stats" "/privacy" "/en/privacy" "/rss.xml"}
```

Action: *Cache eligibility → Eligible for cache*, **Edge TTL → Use
cache-control header if present, bypass cache if not** (`edge_ttl.mode:
"bypass_by_default"` over the API — deliberately not `respect_origin`: if a
route ever stops emitting `CDN-Cache-Control`, this falls back to not caching
rather than to Cloudflare's own defaults).

This is the half that a header cannot express: Cloudflare does not consider
HTML cacheable by default. The TTLs themselves stay **in code**, in
`lib/cdn-cache.ts`, which emits `CDN-Cache-Control` per route (15 min home,
6h `/about`, 1h `/stats`, 24h `/privacy`, 30 min `/rss.xml`). Cloudflare
reads that header ahead of `Cache-Control`, so changing a TTL is a deploy,
not a dashboard visit. Keep the path list here in sync with
`cdnCacheRules()`; `tests/cdn-cache.test.ts` guards the code side.

**Rule 3 — "Cache the sitemap for a day" (the one TTL that must live here).**

```
http.request.uri.path eq "/sitemap.xml"
```

Action: *Cache eligibility → Eligible for cache*, **Edge TTL → Ignore
cache-control header and use this TTL: 1 day**.

Why this one is not in `lib/cdn-cache.ts` like the rest: `headers()` in
`next.config.ts` does not reach the sitemap metadata route once it is served
from the prerender cache. Measured on Next 15.5.18 against `next start`:
`/privacy` (a page) and `/rss.xml` (a route handler) both carry
`CDN-Cache-Control`; `/sitemap.xml` answers `x-nextjs-cache: HIT` with only
`cache-control: public, max-age=0, must-revalidate`. So the header is not an
option there and "ignore origin" is the honest setting.

1 day matches `revalidate` in `app/sitemap.ts`. Worst case the edge holds a
copy up to two days old — cached just before the origin regenerated — which
is fine for a file whose URLs are all linked from the home and the RSS feed.
What it buys is that a 2,8 MB file stops being served off a domestic uplink.

**Deliberately not cached:** `/[locale]/n/[slug]`. Those are ISR with a
7-day TTL purged by tag (`revalidateArticlePage`), and a fixed edge TTL on
top would outlive the purge and keep serving a hidden or reclassified
article. They are cheap on the Pi: a cache hit off local disk.

### 4.2 WAF custom rules

Mirrors of what `lib/robots.ts` asks politely and the Vercel Firewall used
to enforce. Three rules, two slots left spare.

**Rule 1 — "Block SEO and scraper bots".** Action: *Block*. No regex on
Free, so the UA list is `or`-chained. Generated from `BLOCKED_BOTS`, not
typed:

```
http.user_agent contains "AhrefsBot" or http.user_agent contains "SemrushBot"
or http.user_agent contains "serpstatbot" or http.user_agent contains "MJ12bot"
or http.user_agent contains "DotBot" or http.user_agent contains "PetalBot"
or http.user_agent contains "Bytespider" or http.user_agent contains "Reflectionbot"
or http.user_agent contains "KeenableBot" or http.user_agent contains "LivelapBot"
or http.user_agent contains "ExaSearchBot" or http.user_agent contains "meta-externalagent"
or http.user_agent contains "AionBot" or http.user_agent contains "Amazonbot"
or http.user_agent contains "ElevenlabsCrawler" or http.user_agent contains "Barkrowler"
or http.user_agent contains "GPTBot" or http.user_agent contains "CCBot"
or http.user_agent contains "ClaudeBot"
```

Same list as `BLOCKED_BOTS` in `lib/robots.ts`, and it must stay the same
list — one file asks, one rule enforces. AI *search* agents
(`OAI-SearchBot`, `ChatGPT-User`, `PerplexityBot`, `Claude-SearchBot`) are
**not** here on purpose: they cite and link, so they send readers.

> Cloudflare also offers a free managed "block AI bots" toggle. It is not
> used here because its scope is Cloudflare's to change and it does not draw
> the training-vs-search line this project draws. One list, in the repo.

**Rule 2 — "Block Meta polling on the home".** Action: *Block*.

```
http.user_agent contains "facebookexternalhit"
and http.request.uri.path in {"/" "/en"}
```

**Rule 3 — "Only search engines may fetch the sitemap".** Action: *Block*.

```
http.request.uri.path eq "/sitemap.xml"
and not (http.user_agent contains "Googlebot" or http.user_agent contains "bingbot"
  or http.user_agent contains "Applebot" or http.user_agent contains "DuckDuckBot"
  or http.user_agent contains "YandexBot" or http.user_agent contains "SeznamBot"
  or http.user_agent contains "Qwantbot" or http.user_agent contains "OAI-SearchBot"
  or http.user_agent contains "ChatGPT-User" or http.user_agent contains "PerplexityBot"
  or http.user_agent contains "Claude-SearchBot" or http.user_agent contains "Twitterbot"
  or http.user_agent contains "LinkedInBot" or http.user_agent contains "TelegramBot")
```

A human never requests `/sitemap.xml`, so a browser UA on that path is
always a lie. This is what finally stops the two Chrome user agents that
came out of Tor exit nodes and fetched 2,8 MB every hour through Nov-2026 —
IP-based rate limiting never worked on them because exit nodes rotate.
`Googlebot-News`, `Googlebot-Image` and friends all contain `Googlebot`, so
they pass.

**Side effect to remember:** after this rule, `curl https://kernelia.dev/sitemap.xml`
from home returns 403. Use `curl -A Googlebot` to check it.

---

## 5. Crons

The five cron endpoints keep their existing two-tier arrangement. What
changes is only the URL the Pi uses.

| Job | Clock | Target |
|---|---|---|
| `classify` (`*/30`), `broadcast` (`:05`), `digest` (`:10`) | Hepha crontab → `~/scripts/kernelia-cron.sh` | `http://127.0.0.1:3003` |
| `ingest` (every 3h), `og-cards` (every 30 min) | Hepha crontab → `scripts/hepha/kernelia-worker.sh` | straight to the DB, no HTTP |
| `newsletter`, `cleanup`, plus degraded copies of the rest | GitHub Actions `.github/workflows/cron.yml` | `https://kernelia.dev` |

**Change to make on the Pi**, one line in `~/scripts/kernelia-cron.env`:

```
KERNELIA_URL=http://127.0.0.1:3003
```

Why loopback rather than the public hostname:

- It does not leave the Pi, so a cron tick cannot be refused by a WAF rule,
  delayed by the tunnel, or counted against anything.
- `/api/cron/*` then never needs to be reachable from the internet at all.
- `revalidateTag` inside a handler purges the same process that serves
  readers, which is exactly what is wanted with one container.

`CRON_SECRET` stays required even on loopback — anything else on the Pi could
otherwise trigger a classify run.

**GitHub Actions stays on the public URL** and stays the safety net. Do not
"simplify" it: read the header of `.github/workflows/cron.yml` first. GitHub
deprioritises `schedule:` on low-activity repos (classify went from 47
served ticks/day to 6 on 2026-09-01) and that is why each delivered run
loops over its endpoint instead of calling once.

One thing that is now *looser* than before and deliberately left alone: the
handlers budget ~52s because Vercel killed a function at 60s. There is no
such cap here. Raising it is a separate change with its own measurement, not
a free win — `kernelia-cron.sh` still passes `--max-time 90`.

---

## 6. Deploy cycle

Run from the repo on the Mac. Apple Silicon is arm64 like the Pi, so the
image is native on both and never goes through emulation; `docker build` on
a Pi 4 already running 20 containers takes tens of minutes.

```bash
scripts/hepha/kernelia-site.sh deploy
```

That is `build` (image, tagged with the short commit SHA), `push` (`docker
save | ssh docker load`) and `up` (`docker compose up -d` on the Pi), then a
status report. Individual steps, `status`, `logs` and `rollback` are
documented in the script's own header.

The image tag is written to `~/services/kernelia/.image-tag` on the Pi, not
baked into `docker-compose.yml`, so the Pi can come back from a reboot with
`docker compose up -d` on its own, and `rollback` only has to restore one
file.

---

## 7. Verification

After a deploy, before telling anyone it works:

```bash
# Origin, from the Pi — bypasses Cloudflare entirely.
ssh raulfdeztdo@hepha.local 'curl -sS -o /dev/null -w "%{http_code}\n" http://127.0.0.1:3003/'
ssh raulfdeztdo@hepha.local 'curl -sS http://127.0.0.1:3003/api/health'
```

```bash
# Through Cloudflare. Twice: the second should say HIT.
curl -sS -D- -o /dev/null https://kernelia.dev/ | grep -iE 'cf-cache-status|cdn-cache-control|cache-control'
```

Checklist:

- [ ] `/` and `/en` render, and the second request reports `cf-cache-status: HIT`.
- [ ] An article page `/n/<slug>` renders, and `/en/n/<slug>` too.
- [ ] `cf-cache-status` is **not** HIT on `/api/articles`, `/admin/login` or
      `/newsletter/preferences`.
- [ ] `/admin/login` signs in with an existing account — proves
      `SESSION_SECRET` carried over.
- [ ] `/rss.xml` and `/rss.xml?lang=en` differ.
- [ ] `/sitemap.xml` weighs **megabytes, not kilobytes** — if it is ~1,7 KB the
      image was built without `DATABASE_URL` and will serve that for 24h (§8.2).
- [ ] `curl -A Googlebot https://kernelia.dev/sitemap.xml` is 200, and the
      second such request reports `cf-cache-status: HIT`; the same without
      `-A` is 403.
- [ ] `curl -A AhrefsBot https://kernelia.dev/` is 403.
- [ ] A `classify` tick lands: `tail ~/scripts/kernelia-cron.log` shows
      `HTTP 200`.
- [ ] The data cache survives a redeploy: `kernelia-site.sh status` reports
      a non-empty `/app/.next/cache` after `deploy` ran a second time. The
      rendered pages do not survive — see §8.2.
- [ ] `/en/n/<slug>` reports `x-nextjs-cache: MISS` then `HIT` on the second
      request (measured straight at the origin, not through Cloudflare).
- [ ] Hiding an article in the admin takes it off the article page at once
      (tag purge) and off the home within 15 min (edge TTL).

## 8. Two things that got worse, measured

Both were found while verifying the container on 2026-11-29 against the real
Supabase, and neither blocks the move. They are written down because they are
easy to misremember as "ISR works, same as before".

### 8.1 The Spanish article pages are not served from the ISR cache

With `localePrefix: "as-needed"`, Spanish lives at `/n/<slug>` and next-intl's
**middleware rewrites** it to `/es/n/<slug>`. Next's incremental cache does not
serve a middleware-rewritten path: the response carries no `x-nextjs-cache`
header at all and nothing is written under `.next/server/app/es/n/`. The
English twin, `/en/n/<slug>`, is prefixed, needs no rewrite, and caches
normally — `MISS` then `HIT`, with `.html`/`.rsc`/`.meta` on disk.

This is not new and not caused by the container: `PLAN.md` already recorded
that the rewrite only served from ISR *on Vercel*, whose edge resolved it
before Next saw it, and that "el problema solo existia en `next start`". The
migration is what makes `next start` the production path.

What it costs, measured **on the Pi itself** with the data cache warm: a
Spanish article page renders in **105–160 ms**, the English ISR hit in
**16 ms**, the home in **250–350 ms**. At a few thousand crawler hits a day
that is minutes of CPU, not hours — on a dedicated Pi with no quota,
affordable. It was expensive on Vercel because CPU was the bill.

The real fix is already in `PLAN.md` as its own task: move locale routing to
`rewrites`/`redirects` in `next.config.ts` and delete the middleware, which
padelstats did in its HU-R28. That was filed as a CPU optimisation; it is now
also what makes the Spanish half of the site cacheable. **Do not** reach for
a fixed edge TTL on `/[locale]/n/[slug]` instead: it would outlive
`revalidateArticlePage` and keep serving a hidden or reclassified article.

### 8.2 The build needs the DB, or the sitemap ships nearly empty

`/sitemap.xml` is an ISR route, so `next build` **prerenders** it, and that
prerender is what gets served until its 24h `revalidate` expires. The first
container built here had no `DATABASE_URL`, and the result was measured on
the Pi: **1.705 B instead of 2,8 MB** — the four static routes and nothing
else, served that way for a day. On Vercel this never came up, because its
build environment had the variable.

So `DATABASE_URL` goes into the build as a **BuildKit secret**
(`--mount=type=secret,id=database_url,env=DATABASE_URL`), never a build arg:
a secret leaves no trace in a layer or in `docker history`.
`scripts/hepha/kernelia-site.sh build` reads it from the Pi's own `.env` if
the shell does not already export it, and warns loudly if it ends up with
nothing. It stays `required=false`, so CI and anyone without the secret still
build — with the empty sitemap, which is correct for CI and wrong for
production.

Check it after every deploy: `curl -sS -o /dev/null -w '%{size_download}\n'
http://127.0.0.1:3003/sitemap.xml` should be megabytes, not kilobytes.

### 8.3 A redeploy empties the rendered-page cache

Next splits its incremental cache in two (verified in 15.5.18,
`file-system-cache.js`): the data cache (`unstable_cache` / `fetch`) goes to
`.next/cache/fetch-cache` and is keyed by a hash of its arguments, so it is
build-independent; the rendered pages of an ISR route go to
`.next/server/app/**`, beside the compiled server bundles.

Only the first can be a volume. The second *is* the build — mounting over it
would shadow the code — and Next keys page HTML to a build on purpose,
because a new build may render different HTML. So the named volume keeps the
expensive half (no Supabase round trip after a deploy) and every article page
re-renders once. Deploys here are manual and rare, so this is a non-event; it
is worth knowing before someone "fixes" it with a second volume.

## 9. If Hepha goes down

The Pi is a single point of failure on a domestic connection, which Vercel
was not. What that costs, honestly:

- **The site is down.** Cloudflare serves cached copies of the public pages
  for as long as their `stale-while-revalidate` window lasts, then errors.
  There is no second origin.
- **The pipeline degrades but survives.** `classify`, `broadcast` and
  `digest` are also requested by GitHub Actions against the public URL — but
  that URL now points at the tunnel, so with the Pi down they fail too. The
  safety net only covers *the Pi's cron* failing, not *the Pi* failing.
- **Nothing is lost.** All state is in Supabase. A rebuilt Pi needs
  `~/services/kernelia/.env`, a `cloudflared` credentials file and one
  `kernelia-site.sh deploy`.

Accepted deliberately: the alternative was €20/month for Pro on projects
that earn nothing.
