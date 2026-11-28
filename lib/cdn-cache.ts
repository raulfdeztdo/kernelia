/**
 * Vercel CDN caching for the public pages (Phase 9.D, third round).
 *
 * The public pages that read from the DB are rendered dynamically
 * (`force-dynamic`), so every single hit used to run the function: measured
 * on 2026-11-13, 13K invocations/month on the home, 6,8K on `/about`,
 * 6,7K on `/stats` and 2,7K on `/rss.xml`, and two consecutive requests to
 * `https://kernelia.dev/` both answered `x-vercel-cache: MISS`.
 *
 * `Vercel-CDN-Cache-Control` tells Vercel's CDN to keep the response for a
 * while and overrides the `Cache-Control: private, no-store` that Next puts
 * on a dynamic page. It never reaches browsers and, unlike ISR, it writes
 * nothing: a cached hit costs one CDN request instead of a render, and the
 * ISR write quota (200K/month on Hobby, shared with padelstats) is untouched.
 * Each region caches on its own, and every deployment starts with an empty
 * cache.
 *
 * Why not ISR on these pages: their `revalidate` writes would cost more
 * quota than the CPU they save (the sitemap alone, at ~350 write units per
 * regeneration, already blew past the limit). Why not the article pages:
 * `/[locale]/n/[slug]` is ISR with a 7-day TTL purged by tag
 * (`revalidateArticlePage`), and a fixed CDN TTL on top would survive that
 * purge and keep serving a hidden or reclassified article.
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

/** Response header that only Vercel's CDN reads. */
export const CDN_CACHE_HEADER = "Vercel-CDN-Cache-Control";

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
 * `?lang=`, which is part of the CDN cache key, so both feeds cache apart.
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
