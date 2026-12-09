/**
 * Edge caching for the public pages (phases 9.D and 9.E).
 *
 * The public pages that read from the DB are rendered dynamically
 * (`force-dynamic`), so every single hit used to run the function: measured
 * on 2026-11-13, 13K invocations/month on the home, 6,8K on `/about`,
 * 6,7K on `/stats` and 2,7K on `/rss.xml`, and two consecutive requests to
 * `https://kernelia.dev/` both answered `x-vercel-cache: MISS`.
 *
 * `CDN-Cache-Control` is the vendor-neutral header for exactly this: a TTL
 * meant for the CDN and not for browsers, which ignore it and keep reading
 * plain `Cache-Control`. It overrides the `Cache-Control: private,
 * no-store` that Next puts on a dynamic page, and, unlike ISR, it writes
 * nothing to disk: a cached hit costs one edge request instead of a render.
 *
 * Phase 9.E swapped `Vercel-CDN-Cache-Control` for the standard name. The
 * site no longer runs on Vercel — the Hobby account was paused on
 * 2026-11-29 at 125% of its 4 included CPU hours — and now sits on Hepha
 * behind a Cloudflare Tunnel. Cloudflare reads `CDN-Cache-Control` ahead of
 * `Cache-Control`, so does Fastly, Akamai and Vercel itself: one header, no
 * vendor in its name, which is the whole point after being locked out by
 * one.
 *
 * Phase 9.F moved the site to AWS Amplify, whose edge reads only
 * `Cache-Control`: there this header is inert and the dynamic pages render
 * on every request (see `context-docs/amplify-hosting.md` §7). It stays for
 * the Hepha + Cloudflare fallback.
 *
 * Cloudflare needs one more thing that a header cannot express: HTML is not
 * cache-eligible by default, so a Cache Rule has to mark these paths
 * cacheable with Edge TTL set to "respect origin". Those rules, the bot
 * blocking that used to live in Vercel's Firewall, and how to verify both
 * are in `context-docs/self-hosting.md`. Without the Cache Rule the header
 * is inert and every hit renders — correct, just not cheap.
 *
 * Why not ISR on these pages: their `revalidate` writes would cost more
 * quota than the CPU they save (the sitemap alone, at ~350 write units per
 * regeneration, already blew past the limit), and on the Pi an ISR write is
 * disk I/O on a USB HDD. Why not the article pages: `/[locale]/n/[slug]` is
 * ISR with a 7-day TTL purged by tag (`revalidateArticlePage`), and a fixed
 * edge TTL on top would survive that purge and keep serving a hidden or
 * reclassified article.
 *
 * `/sitemap.xml` cannot be given a TTL from here at all, and that is a
 * limitation of Next, not a decision: `headers()` in `next.config.ts` does
 * not reach the sitemap metadata route once it is served from the prerender
 * cache. Measured on 15.5.18 against `next start`: `/privacy` (page) and
 * `/rss.xml` (route handler) both carry the header, `/sitemap.xml` answers
 * `x-nextjs-cache: HIT` with only `cache-control: public, max-age=0,
 * must-revalidate` and no `CDN-Cache-Control`. Listing it here would ship a
 * rule that provably does nothing. It gets an explicit edge TTL in
 * Cloudflare instead — a 2,8 MB file is worth the one dashboard rule — see
 * `context-docs/self-hosting.md`.
 *
 * Routes deliberately left out: `/[locale]/n/[slug]` (see above),
 * `/newsletter/*` (per-subscriber token in the URL), `/admin/*` and
 * `/api/admin/*` (session cookie), and `/api/articles` + `/api/stats`
 * (the home re-checks the feed every `FEED_REFRESH_INTERVAL_MS`, so those
 * two have to answer with the latest rows).
 */

export interface CdnCacheRule {
  /** Path pattern as `headers()` in `next.config.ts` expects it. */
  source: string;
  /** CDN TTL in seconds. */
  ttl: number;
}

/**
 * Response header that CDNs read and browsers ignore. Standard name, so it
 * works on Cloudflare (current edge), and would work on any other without
 * touching this file.
 */
export const CDN_CACHE_HEADER = "CDN-Cache-Control";

/**
 * Pages that exist in both locales (`/` is Spanish, `/en` English:
 * `localePrefix: "as-needed"`). The TTL follows how often the underlying
 * data really moves:
 *
 * - Home, 15 min. News lands when `ingest` runs on Hepha (every 3h) and
 *   `classify` publishes it, so a new article is minutes-to-hours away, not
 *   seconds. On top of that an open home re-checks `/api/articles` every
 *   5 min (`FEED_REFRESH_INTERVAL_MS`), so a reader who stays gets fresh
 *   cards even when the HTML came from the CDN. The cost of this TTL is
 *   that hiding an article in the admin can take up to 15 min to show on
 *   the home; the article page itself is purged by tag straight away.
 * - `/about`, 6h. It lists the active RSS sources, which only change when
 *   the operator adds or retires a feed — weeks apart.
 * - `/stats`, 1h. Aggregated counters (articles, sources, tokens of the
 *   last 30 days). They drift with every cron run, but nobody needs the
 *   number to the minute.
 * - `/privacy`, 24h. Static copy; it only changes with a deployment, and a
 *   deployment empties the cache anyway.
 */
const LOCALIZED_RULES: readonly CdnCacheRule[] = [
  { source: "/", ttl: 900 },
  { source: "/about", ttl: 21_600 },
  { source: "/stats", ttl: 3_600 },
  { source: "/privacy", ttl: 86_400 },
];

/**
 * Public routes without a locale segment. `/rss.xml` takes the locale as
 * `?lang=`, which is part of Cloudflare's cache key by default, so both
 * feeds cache apart.
 * Its handler already sends `Cache-Control: public, max-age=600` for
 * browsers and readers; 30 min on the CDN keeps the function out of the way
 * without making the feed noticeably staler than that.
 */
const UNLOCALIZED_RULES: readonly CdnCacheRule[] = [{ source: "/rss.xml", ttl: 1_800 }];

/**
 * Value for {@link CDN_CACHE_HEADER}: serve from cache for `ttl`, then keep
 * serving the stale copy (for at most another `ttl`) while one request
 * revalidates in the background. Readers never wait for a render.
 */
export function cdnCacheValue(ttl: number): string {
  return `public, max-age=${ttl}, stale-while-revalidate=${ttl}`;
}

/** The English twin of a Spanish path: `/` → `/en`, `/about` → `/en/about`. */
function englishSource(source: string): string {
  return source === "/" ? "/en" : `/en${source}`;
}

/** Every rule, both locales included, in the shape `headers()` returns. */
export function cdnCacheRules(): CdnCacheRule[] {
  return [
    ...LOCALIZED_RULES.flatMap(({ source, ttl }) => [
      { source, ttl },
      { source: englishSource(source), ttl },
    ]),
    ...UNLOCALIZED_RULES,
  ];
}

/** `headers()` entries for `next.config.ts`. */
export function cdnCacheHeaders(): {
  source: string;
  headers: { key: string; value: string }[];
}[] {
  return cdnCacheRules().map(({ source, ttl }) => ({
    source,
    headers: [{ key: CDN_CACHE_HEADER, value: cdnCacheValue(ttl) }],
  }));
}
