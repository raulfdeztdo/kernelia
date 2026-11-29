/**
 * Push Kernelia's Cloudflare cache and WAF rules, derived from the code
 * rather than typed into a dashboard (phase 9.E).
 *
 *   CLOUDFLARE_API_TOKEN=… CLOUDFLARE_ZONE_ID=… \
 *     pnpm exec tsx --tsconfig tsconfig.worker.json \
 *     scripts/hepha/cloudflare/apply-rules.ts [--dry-run]
 *
 * WHY THIS EXISTS
 * ---------------
 * Two lists have to agree with the code or they rot:
 *
 *   - the cached paths, which must match `cdnCacheRules()` in
 *     `lib/cdn-cache.ts`, because the TTLs themselves ride on the
 *     `CDN-Cache-Control` header that file emits and Cloudflare only
 *     honours it on paths a cache rule marks eligible;
 *   - the blocked user agents, which must match `BLOCKED_BOTS` in
 *     `lib/robots.ts` — one file asks politely in `robots.txt`, the WAF
 *     rule enforces it on the ones that ignore it.
 *
 * `context-docs/coding-principles.md` says to keep both in sync. Importing
 * them is how that stops depending on someone remembering.
 *
 * The rulesets API replaces a whole phase entrypoint, so this is
 * idempotent: running it twice leaves the same three rules, and a rule
 * added by hand in the dashboard is overwritten. That is deliberate — the
 * repo is the source of truth.
 *
 * Needs a token with Zone·Cache Rules·Edit, Zone·WAF·Edit, and
 * Account·Account Rulesets·Edit + Account·Account Filter Lists·Edit (cache
 * rules check the account-level ones too). Runbook:
 * `context-docs/self-hosting.md`.
 */
import { cdnCacheRules } from "../../../lib/cdn-cache";
import { BLOCKED_BOTS } from "../../../lib/robots";

const API = "https://api.cloudflare.com/client/v4";
const DRY_RUN = process.argv.includes("--dry-run");

/**
 * Search engines allowed to fetch the 2,8 MB sitemap. A human never
 * requests `/sitemap.xml`, so a browser user agent on that path is always a
 * lie — which is what finally stops the two Chrome UAs that came out of Tor
 * exit nodes and fetched it hourly through Nov-2026, where IP rate limiting
 * never could because exit nodes rotate. `Googlebot-News`, `-Image` and the
 * rest all contain `Googlebot`, so they pass.
 */
const SITEMAP_ALLOWED = [
  "Googlebot",
  "bingbot",
  "Applebot",
  "DuckDuckBot",
  "YandexBot",
  "SeznamBot",
  "Qwantbot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "PerplexityBot",
  "Claude-SearchBot",
  "Twitterbot",
  "LinkedInBot",
  "TelegramBot",
] as const;

/**
 * The Free plan has no regex in WAF expressions (Business and up do), so a
 * user-agent list is an `or` chain of `contains`.
 */
function userAgentMatches(names: readonly string[]): string {
  return names.map((n) => `http.user_agent contains "${n}"`).join(" or ");
}

/** `{"a" "b"}` — the literal set syntax Cloudflare expressions use. */
function pathSet(paths: readonly string[]): string {
  return `{${paths.map((p) => `"${p}"`).join(" ")}}`;
}

interface Rule {
  description: string;
  expression: string;
  action: string;
  action_parameters?: Record<string, unknown>;
}

function cacheRules(): Rule[] {
  // Straight from `lib/cdn-cache.ts`, so adding a route there is enough.
  const cached = cdnCacheRules().map((r) => r.source);
  return [
    {
      // First match wins, so the bypass has to come first.
      description: "Never cache private or live routes",
      expression: ['"/api"', '"/admin"', '"/newsletter"', '"/en/newsletter"']
        .map((p) => `starts_with(http.request.uri.path, ${p})`)
        .join(" or "),
      action: "set_cache_settings",
      action_parameters: { cache: false },
    },
    {
      description: "Cache the public pages, origin decides the TTL",
      expression: `http.request.uri.path in ${pathSet(cached)}`,
      action: "set_cache_settings",
      action_parameters: {
        cache: true,
        // `bypass_by_default`, not `respect_origin`: if a route ever stops
        // emitting `CDN-Cache-Control`, fall back to not caching rather than
        // to Cloudflare's own default TTLs.
        edge_ttl: { mode: "bypass_by_default" },
      },
    },
    {
      // `headers()` in `next.config.ts` cannot reach the sitemap metadata
      // route once it is served from the prerender cache, so this is the one
      // TTL that has to live at the edge. 1 day matches `app/sitemap.ts`.
      description: "Cache the sitemap for a day (headers() cannot reach it)",
      expression: 'http.request.uri.path eq "/sitemap.xml"',
      action: "set_cache_settings",
      action_parameters: {
        cache: true,
        edge_ttl: { mode: "override_origin", default: 86_400 },
      },
    },
  ];
}

function wafRules(): Rule[] {
  return [
    {
      description: "Block SEO and scraper bots",
      expression: userAgentMatches(BLOCKED_BOTS),
      action: "block",
    },
    {
      description: "Block Meta polling on the home",
      expression: `http.user_agent contains "facebookexternalhit" and http.request.uri.path in ${pathSet(["/", "/en"])}`,
      action: "block",
    },
    {
      description: "Only search engines may fetch the sitemap",
      expression: `http.request.uri.path eq "/sitemap.xml" and not (${userAgentMatches(SITEMAP_ALLOWED)})`,
      action: "block",
    },
  ];
}

async function putPhase(phase: string, rules: Rule[], token: string, zone: string): Promise<void> {
  if (DRY_RUN) {
    // eslint-disable-next-line no-console
    console.log(`\n[dry-run] ${phase}\n${JSON.stringify(rules, null, 2)}`);
    return;
  }
  const res = await fetch(`${API}/zones/${zone}/rulesets/phases/${phase}/entrypoint`, {
    method: "PUT",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ rules }),
  });
  const body: unknown = await res.json();
  const parsed = body as { success?: boolean; errors?: unknown; result?: { rules?: Rule[] } };
  if (!parsed.success) {
    throw new Error(`${phase} failed: ${JSON.stringify(parsed.errors)}`);
  }
  // eslint-disable-next-line no-console
  console.log(`\n${phase}`);
  for (const rule of parsed.result?.rules ?? []) {
    // eslint-disable-next-line no-console
    console.log(`  ok  ${rule.description}`);
  }
}

async function main(): Promise<void> {
  const token = process.env.CLOUDFLARE_API_TOKEN;
  const zone = process.env.CLOUDFLARE_ZONE_ID;
  if (!DRY_RUN && (!token || !zone)) {
    throw new Error("CLOUDFLARE_API_TOKEN and CLOUDFLARE_ZONE_ID are required (or pass --dry-run)");
  }
  await putPhase("http_request_cache_settings", cacheRules(), token ?? "", zone ?? "");
  await putPhase("http_request_firewall_custom", wafRules(), token ?? "", zone ?? "");
}

main().catch((err: unknown) => {
  // eslint-disable-next-line no-console
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
