# AGENTS.md

This file is the canonical entry point for every AI coding agent that
works on Kernelia (opencode, Claude Code, Cursor, etc.). opencode and
Claude Code load it automatically as system context; treat what's
below as binding for any session that lands here.

## 1. What is Kernelia

Public bilingual (ES/EN) AI-news aggregator. RSS feeds are ingested
every 3h; pending articles are classified by an LLM into a fixed
taxonomy and translated/summarised in both languages, then served via
a Next.js App Router home page with category filters, search, RSS,
and SEO metadata per locale.

Two surfaces:

- **Public feed** (`/[locale]`, `/api/articles`, `rss.xml`,
  `sitemap.xml`, `robots.txt`) — no auth, free read.
- **Admin backoffice** (`/admin/*`, `/api/admin/*`) — auth required
  (email + bcrypt password, HMAC-signed cookie session; Resend powers
  password reset only). `noindex, nofollow`, excluded from sitemap.
  Operator-only.

Production: <https://kernelia.dev>

## 2. Stack at a glance

- **Runtime:** Node 22 LTS, TypeScript strict, pnpm.
- **Framework:** Next.js 15 App Router with `[locale]` segment (next-intl).
- **DB:** Supabase Postgres via Drizzle ORM + `postgres` driver (pool `max: 1`).
- **LLM:** Groq `openai/gpt-oss-120b` via the OpenAI-compatible SDK. Provider is env-driven
  (`LLM_BASE_URL` / `LLM_MODEL`); swapping vendors needs no code change.
- **UI:** Tailwind v4 + shadcn/ui + Lucide icons.
- **Hepha worker:** since phase 9.D, `ingest` and the social cards (`og-cards`) run on the
  operator's Raspberry Pi (`scripts/worker.ts`, scheduled by `scripts/hepha/`), not on
  Vercel. Cards are pre-rendered into the public Supabase Storage bucket `og-cards`.
- **Cron:** the real clock is Hepha's crontab, which calls
  `https://kernelia.dev/api/cron/{classify,broadcast,digest}` with
  `CRON_SECRET` (Amplify has no scheduler of its own). GitHub Actions is the degraded safety net and hits
  `/api/cron/{classify,broadcast,newsletter,cleanup}` on the public URL
  (`ingest` only on manual dispatch). The `schedule:` entries are a request, not a guarantee — GitHub
  deprioritises low-activity repos and served only ~13% of the classify ticks through
  Sep-2026. Each delivered run therefore LOOPS over its endpoint
  (`.github/scripts/cron-call.sh`) instead of making one call. Don't "simplify" that
  back to a single curl; read the header of `.github/workflows/cron.yml` first.
- **Hosting:** **AWS Amplify Gen 3, Basic plan (0 $)** since phase 9.F
  (2026-12-09), app `kernelia` in `eu-north-1`. The official Next adapter
  builds it (`amplify.jsonc`), patched by `scripts/amplify/fix-esm-entry.mjs`
  because this package is `type: module`. DNS is at DonDominio. Vercel is
  gone: on 2026-11-29 it paused the whole Hobby account at 125% of its 4
  included CPU hours, shared with padelstats. Amplify's 5 vCPU-hours are
  per AWS account too, so padelstats must not move there. The app is
  connected to GitHub: a push to `main` deploys production, any other branch
  or PR deploys the `preview` environment (which shares the production
  database). Runbook:
  `context-docs/amplify-hosting.md`. Phase 9.E (Hepha container behind
  Cloudflare, `context-docs/self-hosting.md`) stays as the fallback.
  Free-tier (or free, full stop) across the board.

Full stack rationale and folder conventions in `context-docs/coding-principles.md`.

## 3. Non-negotiable rules (read fully in `context-docs/non-negotiable.md`)

The full list is in that file and takes precedence over anything else.
The high-impact ones:

- **No direct commits to `main`.** PR + `code-review-agent` APPROVE required.
- **TypeScript strict.** `any`, `@ts-ignore`, `as unknown as` are banned without written justification in the PR.
- **No DB access from UI.** UI → `db/queries/*` only.
- **No domain logic in components.** LLM and ingest code stays in `lib/ai/` and `lib/ingest/`.
- **No hardcoded UI strings.** Every new key exists in both `messages/es.json` and `messages/en.json` in the same commit.
- **Validate LLM output with Zod before persisting.** Never store unvalidated output.
- **No `.skip` / `.only`** in committed tests.
- **Structural changes** update `context-docs/coding-principles.md` and `PLAN.md` in the same PR.

## 4. Agent registry

The project workflow is split across four agents. Their contracts
live in `.agents/` (verbose, human-readable) and are mirrored as
opencode-native subagents in `.opencode/agent/` so opencode can
invoke them directly.

| Agent | Full contract | When it enters | Output |
|---|---|---|---|
| `arch-agent` | `.agents/arch-agent.md` | New feature, stack change, or structural decision | DD(s) + task breakdown + canonical branch |
| `backend-agent` | `.agents/backend-agent.md` | Backend task (ingest, AI, API route, schema) | Implementation on the canonical branch, with tests |
| `frontend-agent` | `.agents/frontend-agent.md` | UI / i18n / filter / search / page task | Implementation + visual parity check |
| `code-review-agent` | `.agents/code-review-agent.md` | Canonical branch ready for merge gate | `APPROVE` or `BLOCK` with evidence |

There is no separate `pm-agent`, `tech-agent`, `setup-agent`,
`design-agent`, or `devops-agent`. Those responsibilities are
absorbed:

- Product priorities → human operator + `PLAN.md`.
- Setup / DX → `arch-agent` during its initial phase.
- Visual design → `modern-ui-design` skill + shadcn/ui defaults.
- Release → PR merge → Amplify auto-deploy of `main`.

## 5. Standard workflow

```
HU/FR approved
      ↓
arch-agent       → DD(s), task list, canonical branch name
      ↓
backend-agent  ⟂  frontend-agent     ← parallel where possible
      ↓             ↓                  ← worktree-per-task
       \           /
        canonical branch
              ↓
       code-review-agent → APPROVE | BLOCK
              ↓ APPROVE
            PR → main
              ↓
       Amplify auto-deploy
```

## 6. File map

| Path | What lives there |
|---|---|
| `app/[locale]/` | Public pages with locale segment (home, about, `n/[slug]` article pages). Server components by default. |
| `app/admin/` | Admin backoffice (Fase 7). No locale segment, ES copy, `noindex,nofollow`. Requires session. |
| `app/api/` | Route handlers: `cron/{ingest,classify}`, `articles`, `health`, `rss.xml`, `pulse` (analitica propia, Fase 9.A), `og/[locale]/[shortId]` (imagen social por noticia, Fase 9.B). |
| `app/api/admin/` | Admin endpoints: `login`, `logout`, `forgot-password`, `reset-password`, `articles/*`, `users/*`. |
| `app/api/cron/` | Cron endpoints: `ingest`, `classify`, `broadcast`. Bearer-auth via `CRON_SECRET`. |
| `components/` | UI; `components/ui/` is shadcn primitives. |
| `lib/ai/` | LLM client (provider-agnostic), prompts, Zod schemas, `classifyArticle`, `runClassify`. |
| `lib/ingest/` | RSS parser, dedupe, normalisation. |
| `lib/og/` | Social card (`card.tsx`, shared by `/api/og` and the Hepha worker), Supabase Storage client and the `og-cards` job. |
| `lib/cdn-cache.ts` | Per-route edge TTLs (`CDN-Cache-Control`, the vendor-neutral header), applied from `headers()` in `next.config.ts`. Caches the dynamic public pages without any ISR write. Cloudflare also needs a Cache Rule to make HTML cacheable — see `context-docs/self-hosting.md`. The Amplify edge ignores this header (it reads `Cache-Control` only). |
| `amplify.jsonc`, `.amplifyignore`, `scripts/amplify/` | AWS Amplify build (phase 9.F): pnpm install, the official Next adapter, and `fix-esm-entry.mjs`, which makes the adapter load the ESM `server.js`. Runbook: `context-docs/amplify-hosting.md`. |
| `Dockerfile`, `docker-compose.yml` | The fallback container (phase 9.E; production is Amplify since 9.F): `output: "standalone"` on `node:22-alpine`, arm64, ISR cache on a named volume. |
| `scripts/hepha/kernelia-site.sh` | Deploy the site to Hepha from the operator's Mac: build / push / up / status / logs / rollback. |
| `scripts/hepha/cloudflared/` | Cloudflare Tunnel config template, shared by every self-hosted site on the Pi. |
| `scripts/hepha/cloudflare/apply-rules.ts` | Pushes the Cloudflare cache and WAF rules, deriving the cached paths from `cdnCacheRules()` and the blocked bots from `BLOCKED_BOTS` so the lists cannot drift. Idempotent. |
| `scripts/worker.ts`, `scripts/hepha/` | Hepha worker (`ingest`, `og-cards`) and its cron wrapper, crontab and env example. Runs with `tsx --tsconfig tsconfig.worker.json`. |
| `lib/broadcast/` | Auto-publication to Mastodon + Bluesky + Telegram. Per-platform clients + orchestrator + text formatter. Server-only. |
| `lib/auth/` | Password hashing (bcrypt), password-reset tokens, HMAC-signed session cookie, in-memory rate-limit. Server-only. |
| `lib/email/` | Minimal Resend wrapper (`sendPasswordReset`). |
| `lib/analytics/` | Cookieless first-party analytics: beacon payload policy, visitor hash, audience (followers per channel). Server-only. |
| `db/` | Drizzle schema, migrations, queries. `db/queries/*` is the only DB surface. |
| `db/queries/` | All SQL-touching code. UI imports from here, never from `db/index.ts`. |
| `messages/` | `es.json`, `en.json` — every UI string of the public site. |
| `context-docs/` | Canonical rules (this is the source of truth, not the README). `amplify-hosting.md` is the production runbook; `self-hosting.md` covers the Hepha + Cloudflare fallback. |
| `.agents/` | Full agent contracts (verbose, human-oriented). |
| `.opencode/agent/` | opencode-native subagent definitions (thin shims that point back to `.agents/`). |
| `.agents/skills/` | Reusable skill modules referenced by agent frontmatter. |
| `tests/` | Vitest unit; Playwright e2e under `e2e/`. |
| `PLAN.md` | Current phase and roadmap. Updated together with structural changes. |

## 7. Canonical commands

```bash
pnpm install           # bootstrap
pnpm dev               # local dev (Next 15)
pnpm lint              # ESLint (Next config) + Prettier check
pnpm typecheck         # tsc --noEmit
pnpm test              # Vitest unit
pnpm test:e2e          # Playwright e2e
pnpm build             # Next production build
pnpm db:generate       # generate migrations from drizzle schema
pnpm db:migrate        # apply migrations
pnpm db:studio         # local Drizzle studio
```

CI runs `lint + typecheck + test + build` on every PR.

## 8. Agent frontmatter conventions

Each `.agents/*.md` carries the same YAML shape:

- `name`: stable identifier referenced elsewhere.
- `description`: when this agent enters and what it outputs.
- `model`: provider/model id (e.g. `anthropic/claude-sonnet-4-5`); leave unset to inherit the session model.
- `tools`: object form per opencode spec (`{ read: true, edit: true, ... }`).
- `required_skills`: skills the agent loads on every run.
- `optional_skills`: skills it may pull in based on the task.
- `mcp_usage`: MCP servers it expects to call.

The mirrored `.opencode/agent/*.md` files use the same shape and rely
on `opencode.jsonc`'s `instructions` array to make the full `.agents/`
contract and `context-docs/` rules part of every session's context.

## 9. opencode config bootstrap

The repo ships **`opencode.example.jsonc`** as a template. On a fresh
clone, copy it once:

```bash
cp opencode.example.jsonc opencode.jsonc
```

opencode reads `opencode.jsonc` (and `opencode.json` if present);
both are gitignored. The template has zero secrets — your personal
`opencode.jsonc` is where MCP keys and model overrides live. Never
put API keys back into the `.example.jsonc` — that file is the one
that ends up in git history forever.

<!-- BEGIN AWS Agent Toolkit rules -->

# AWS Guidance for the new AWS experience

This user has signed up for the new AWS experience. This experience lets you sign into AWS using a social provider and requires the following additional context.

Where this guidance conflicts with the project's own instructions, the project's instructions take precedence.

## Context

### Terminology:

- Say "project" instead of "account" — a project contains an AWS account and settings for sharing with other collaborators
- Say "team member" instead of "IAM user" — users are invited by email, not created or federated in IAM
- Say "AWS Settings" when referring to management tasks at [settings.aws.com](https://settings.aws.com/) (project management, billing, team members, spend limits). Users view their actual AWS resources in the AWS Management Console.
- Say "selected Region" when referring to the user's Region — not "home Region"
- The user has a managed IAM experience. This includes a managed service control policies (SCP) and resource control policies (RCP) that govern the use of AWS. They will still need to use IAM to create policies to let services work with each other. If there are questions about the SCPs or RCPs, go to the documentation at https://docs.aws.amazon.com/accounts/latest/reference/scps-and-rcps-for-projects.html

### Constraints:

- All projects share a single AWS Region determined by the user's contact address. Resources cannot be created in other Regions
- When developing:
  - MUST create all Regional resources in the project's assigned Region
  - You CAN create AWS WAF and Cloudwatch Logs resources in us-east-1 when there are global resources (like a global WAF instance) that require a connection to dependencies in us-east-1. You should not use these for any other reason, because resources in the selected Region will provide lower cost (due to no cross-Region traffic), increased availability (due to no cross-Region traffic), and easier manageability (due to not needing to look in another Region). When you need to do an inventory of resources, you need to look in both the selected Region and us-east-1 for Cloudwatch Logs or WAF resources.
  - MUST NOT attempt to create Lambda, API Gateway, or other Regional resources in any other Region
  - MUST direct users to confirm their Region in AWS Settings > View all projects > Overview > Additional Info > Region. If the user cannot confirm their Region, check in ~/.aws/config
  - MUST NOT use Lambda@Edge — excluded from both Lambda and CloudFront
  - MUST NOT use CloudFormation StackSets — no multi-account or multi-Region deployments
  - MUST NOT attempt cross-Region actions — no cross-Region replication for DynamoDB/S3/RDS, no multi-Region KMS keys
  - MUST NOT use Route 53 cross-Region routing — geolocation, latency-based, and failover routing policies are not available
  - CloudFront is a global service and its actions ARE allowed in `us-east-1`. A user can create a CloudFront distribution pointing to their project-region Lambda function URL or API Gateway. However, Lambda and API Gateway themselves MUST NOT be created in `us-east-1` — they must be in the project Region.
  - Reduced availability in `eu-north-1` specifically: Amazon Rekognition, Amazon Textract, Amazon Personalize, AWS App Runner are not available in that Region.
- IAM permissions for human access are managed by AWS. Don't assign roles to team members unless absolutely necessary
- The user may have a spend limit if they are on the paid plan. The limit that pauses their project if it's exceeded. If resources suddenly become inaccessible, ask if they have a spend limit configured. Only project owners can modify a spend limit.
- When developing:
  - MUST ask about spend limit status if the user reports sudden "Access Denied" errors on operations that previously worked
  - MUST direct users to check spend status in AWS Settings > Billing
  - MUST check if a user has upgraded their account to the paid plan
  - MUST ask the user if they want to clean up the successfully created resources or keep them to reduce cost
- The user sets up billing, creates spend limits, and retrieves and pays invoices in AWS Settings. The user creates budgets and optimizes their costs in the AWS Billing and Cost Management console
- Not all AWS services are available. If a service isn't working, do the following:
  1. Run the command `aws freetier get-account-plan-state`
  2. If accountPlanType": "FREE", check the [Free Tier supported services list](https://docs.aws.amazon.com/accounts/latest/reference/supported-services-sign-up-new.html#supported-services-free-tier) next,
  3. If accountPlanType": "PAID", check the [Paid Tier supported services list](https://docs.aws.amazon.com/accounts/latest/reference/supported-services-sign-up-new.html#supported-services-paid-plan).
  4. If neither list shows the service, check the [Not supported for this experience list](https://docs.aws.amazon.com/accounts/latest/reference/supported-services-sign-up-new.html#unsupported-services). The user will need to activate advanced features to access this service.
- Users can activate advanced AWS services and capabilities for their account.
- For any AWS task or question — building, configuring, migrating, debugging, or operating a service, writing SDK code, authoring CDK/CloudFormation, or answering how a service works — first call `aws___search_documentation` with topic `agent_skills` and load the matching skill with `aws___retrieve_skill`. Do this even when you believe you know the answer: skills carry current service behavior that your training may not. Prefer the skill's guidance over general knowledge. Skip it only for work that does not involve AWS.

### Help level

- help_level (required): LOW, MEDIUM, or HIGH. While a user is building, you MUST ask the user: "How much guidance would you like from me? Low (I only flag security risks), medium (I ask a couple of clarifying questions if something seems off), or high (I explain what I'm doing, suggest alternatives, and flag best practices)."

You CAN update this rule file to save a user's help_level.

Constraints for each level:

**LOW:**

- MUST follow all constraints in this context file
- MUST execute the user’s request without modification
- MUST NOT ask clarifying questions unless the action would create a security vulnerability
- MUST NOT suggest alternatives or improvements

**MEDIUM:**

- MUST execute the user's request
- MAY ask up to two clarifying questions per task if the request has an ambiguity or a potential issue
- MUST NOT repeat a question or suggestion the user has already dismissed
- MUST NOT explain trade-offs or alternatives unless the user asks

**HIGH:**

- MUST explain what each step does and why before executing it
- MUST suggest alternatives when a better approach exists
- MUST flag best practices and explain trade-offs
- MUST still execute the user's choice if they disagree with a suggestion

<!-- END AWS Agent Toolkit rules -->
