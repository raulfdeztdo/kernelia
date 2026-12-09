# Hosting Kernelia on AWS Amplify (phase 9.F)

Canonical runbook for the public site since **2026-12-09**. It covers the
Amplify app, its environments and variables, the build, the domain, the
crons, how to measure usage and how to roll back. Read it before touching
`amplify.jsonc`, `scripts/amplify/` or the DNS of `kernelia.dev`.

Phase 9.E (self-hosting on Hepha behind Cloudflare, `self-hosting.md`) is
kept as the **fallback**: its `Dockerfile` and `scripts/hepha/` still build
and run the same app, but nothing serves from them today.

---

## 1. Why Amplify

Vercel paused the Hobby account on 2026-11-29 (see `self-hosting.md` §1).
The operator did not want to pay Pro nor put more load on Cloudflare, and
AWS relaunched Amplify ("Gen 3") on 2026-11-30 with a permanent **Basic
plan at 0 $**. Kernelia moves there **alone**: padelstats does not, because
the Basic allowances belong to the AWS account, the same trap Vercel was.

| Basic allowance (per month, per account) | Kernelia, measured |
|---|---|
| 5 vCPU-hours of **active CPU**, builds included | ~22 ms per SSR render, ~9 ms per middleware run, ~1 min per build: ~1-1.5 h/month at November's traffic |
| 1 M CDN requests | ~230 K/month on Vercel |
| 100 GB transfer | ~2 GB/month |

Waiting on Groq does not count: CPU time is metered, not wall time. When an
allowance runs out the resource **pauses until next month** (no bill), so
the same failure mode as Vercel exists, with roughly 3x the margin. Watch
`plan/usage` (§6).

**Account caveat.** The AWS project ("new AWS experience", social sign-in)
is on the AWS free plan: 120 USD of credits and access **until
2027-06-09**. Amplify Basic spends no credits, but to keep the site after
that date the project has to be upgraded to the paid plan (needs a card;
Amplify Basic stays 0 $). CloudWatch Logs are billed apart and are cents at
this volume.

## 2. Topology

```
reader ──HTTPS──> Amplify edge (CloudFront, managed WAF rules)
                     │  static assets, cached ISR pages
                     ├─> middleware function (next-intl)    ≤ 10 s
                     └─> server function (Next standalone)  ≤ 60 s
                                    │
Hepha cron ──HTTPS kernelia.dev/api/cron/*──┘
                                    │
                         Supabase (Postgres + og-cards bucket)
```

- App `kernelia`, region **eu-north-1** (Stockholm). The AWS project only
  allows its own region.
- Environments: `production` (`kernelia.dev`, `www.kernelia.dev`,
  `kernelia.amplify.app`) and `preview`.
- Function timeout **60 s** (middleware 10 s), same as Vercel Hobby: keep
  `classify?limit=8` as it is.
- No cron inside Amplify: the clock stays on Hepha (§5).

## 3. Build

`amplify.jsonc` holds the build. Install runs pnpm pinned through `npx`
(the build image is Node 24 and is not documented to ship corepack); the
build is the official adapter, `@aws-amplifygen3/adapter-nextjs`, which on
Next < 16.2 runs `next build` in standalone mode and repackages it with
OpenNext into `.amplify/`.

**Adapter bug, patched in the build.** Adapter 1.1.0 hardcodes
`moduleSystem: "cjs"` in the compute entrypoint, so it `require()`s
`server.js`. This package is `"type": "module"`, Next emits `server.js` as
ESM, and every cold start died with `require() of ES Module ... not
supported` (HTTP 502 on every route). `scripts/amplify/fix-esm-entry.mjs`
runs after the adapter and switches the entrypoint to `import()`. It exits 1
if the adapter output changes shape, so an upgrade cannot silently skip it.
Drop the script when the adapter fixes this or when Next goes to ≥ 16.2
(native adapter path).

`.amplifyignore` keeps the operator's untracked notes out of the upload;
`.gitignore`d files (`.env*`) are never uploaded.

## 4. Variables

Set with `aws amplifygen3 var set <KEY> [value] [--secret] -e <env>`,
never in `amplify.jsonc`; they take effect on the next deploy. Every
`NEXT_PUBLIC_*` is inlined at build, so it needs a redeploy too.

- `production`: copied from the Hepha `.env` (itself filled from Vercel's
  production env), secrets as `--secret`. Left out on purpose:
  `DATABASE_URL_DIRECT` (scripts only), `SUPABASE_SERVICE_ROLE` and
  `NEXT_PUBLIC_SUPABASE_ANON_KEY` (unused by the app).
- `GH_DISPATCH_TOKEN` (secret) was missing from the Hepha `.env` and Vercel
  keeps it as a *sensitive* value that cannot be read back, so it did not
  make the move. Without it the "Lanzar manualmente" buttons in
  `/admin/cron` fail. It is a GitHub token allowed to run `cron.yml`: a
  fine-grained token on `raulfdeztdo/kernelia` with **Actions: read and
  write**, or a classic one with the `workflow` scope. Set it with
  `aws amplifygen3 var set GH_DISPATCH_TOKEN --secret -e production`
  (hidden prompt) and redeploy.
- `preview`: shares the production database, so it carries only
  `DATABASE_URL`, `NEXT_PUBLIC_*`, its own `SESSION_SECRET` and
  `VERCEL_ENV=preview`, which makes `/api/pulse` drop preview visits. No
  `CRON_SECRET`: crons answer 401 there.

## 5. Domain, DNS and crons

DNS moved from Vercel DNS (blocked while the account is paused) to
**DonDominio**, the registrar (`ns1/ns2.dondominio.com`). The zone holds:

| Type | Name | Value | Purpose |
|---|---|---|---|
| A | `@` | `3.173.11.66` | site (Amplify) |
| CNAME | `www` | `kernelia.amplify.app` | site; Amplify redirects it to the apex |
| CNAME | `_a48b7c845e162418917deb71302c5471` | `_981111ae…acm-validations.aws` | ACM certificate, apex |
| CNAME | `_a7c4fe3c63ab5859d277df325714a12f.www` | `_b7b63bec…acm-validations.aws` | ACM certificate, www |
| TXT | `_amplify-challenge`, `_amplify-challenge.www` | `amplify-domain-verification=…` | domain ownership |
| MX, TXT | `@`, `dddk._domainkey` | DonDominio | operator's mailbox |
| TXT, MX | `resend._domainkey`, `send` | Resend / SES | password-reset email |

The exact values live in `aws amplifygen3 domain get <domain>`. Rules:

- **One A record at the apex.** DonDominio ships a parking A
  (`31.214.179.6`) and a wildcard `*` CNAME to its hosting; both were
  removed. A second A record sends half the visits to the parking page.
- **No CAA records.** Vercel's defaults allowed only Let's Encrypt, Google
  and Sectigo; Amazon could not issue the certificate under them.

Crons need no change: `~/scripts/kernelia-cron.sh` on Hepha already calls
`https://kernelia.dev/api/cron/*`, and its `CRON_SECRET` is the one set in
Amplify. GitHub Actions keeps hitting the public URL as the safety net.
Ingest and og-cards stay on the Hepha worker.

## 6. Operating

```bash
aws amplifygen3 deploy                    # preview (default)
aws amplifygen3 deploy -e production      # EMERGENCY ONLY, operator's yes: ships the local tree, unreviewed
aws amplifygen3 logs get -e production --since 1h
aws amplifygen3 cache purge --tag article:<shortId> -e production
aws amplifygen3 domain list
```

- The app is connected to `github.com/raulfdeztdo/kernelia`: a push to
  `main` builds and auto-promotes `production`; any other branch and every
  PR build `preview`. `aws amplifygen3 deploy` uploads the local working
  tree and is for trying things on `preview`; production comes from `main`.
- The app-level build command (`app edit --build-command`) carries the same
  patch as `amplify.jsonc`, so a build of a tree without `scripts/amplify/`
  fails instead of shipping a 502.
- The repository is public and `preview` holds the production
  `DATABASE_URL`: never enable fork-PR deploys
  (`--deploy-on-fork-pull-request`) nor run `deployment authorize` on a
  fork's commit without reading its diff first.
- Usage: `https://console.aws.amazon.com/amplifygen3/plan/usage`. Per-route
  detail: CloudWatch namespace `AWS/AmplifyGen3`, `ComputeCpuTime` and
  `ComputeInvocations` by `ComputeType` (`SSR`, `Middleware`).
- Rollback: `aws amplifygen3 rollback --env production` (operator's yes). A full fallback is phase 9.E: deploy the container to Hepha and
  point the apex A record at the tunnel (needs the Cloudflare zone, see
  `self-hosting.md`).

## 7. Known gaps

- `/`, `/en`, `/about`, `/stats` are dynamic and Next sends them
  `private, no-store`, so the edge never caches them and every visit
  renders (~22 ms). `CDN-Cache-Control` from `lib/cdn-cache.ts` is ignored
  by the Amplify edge, which reads only `Cache-Control`. Affordable at the
  measured cost; the fix is the open task of moving locale routing out of
  middleware so those pages can be static or ISR.
- Article pages are ISR and are served from Amplify's cache in **both**
  locales, including the Spanish `/n/<slug>` that next-intl rewrites (the
  page that did not cache on `next start`, see `PLAN.md` 9.E).
  `cache purge --tag` was verified; `revalidateArticlePage` from the admin
  goes through the same handler but was not exercised against production.
