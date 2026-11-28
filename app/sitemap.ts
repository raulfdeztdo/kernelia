import type { MetadataRoute } from "next";
import { listArticlesForSitemap, type SitemapArticle } from "@/db/queries/articles";
import { routing } from "@/i18n/routing";
import { createLogger } from "@/lib/logger";
import { articleEntries, sitemapSince } from "@/lib/sitemap";
import { localeAlternates, localizedUrl } from "@/lib/site";

/**
 * Regenerated at most once a day.
 *
 * Phase 9.D, third round: at `revalidate = 3600` this was the single
 * biggest line in the Vercel bill. The file is 2,8 MB over 4.262 URLs
 * (90 days of news × 2 locales, each with its hreflang map), which is
 * ~350 ISR write units per regeneration, and two Chrome user-agents
 * coming out of Tor exit nodes asked for it every hour: ~650
 * regenerations a month, 216K writes, past the 200K the whole Hobby
 * account gets (measured 2026-11-13).
 *
 * A day brings that to ~30 regenerations (~10K writes). On-demand
 * revalidation on insert would be worse, not better: `ingest` runs every
 * 3h, so it would pay those ~350 units 8 times a day (~84K/month) for a
 * file crawlers read a couple of times a day. Splitting it into a sitemap
 * index wouldn't help either while every shard is rebuilt at once — the
 * bytes, and so the write units, are the same — so it stays one file
 * until the 90-day window itself outgrows the 50K-URL / 50 MB limits.
 *
 * Crawlers see a sitemap at most a day old; the articles in it are linked
 * from the home and the RSS feed, which are fresher.
 */
export const revalidate = 86_400;

const log = createLogger("sitemap");

/** Public, static-ish routes per locale. */
const STATIC_PATHS = ["/", "/about"] as const;

function staticEntries(now: Date): MetadataRoute.Sitemap {
  return STATIC_PATHS.flatMap((path) => {
    const languages = localeAlternates(path);
    return routing.locales.map((locale) => ({
      url: localizedUrl(locale, path),
      lastModified: now,
      changeFrequency: path === "/" ? ("hourly" as const) : ("monthly" as const),
      priority: path === "/" ? 1 : 0.6,
      alternates: { languages },
    }));
  });
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  let articles: SitemapArticle[] = [];
  try {
    articles = await listArticlesForSitemap(sitemapSince(now));
  } catch (err) {
    // No DB at build time (CI) or a transient outage: still serve the
    // static routes rather than a 500 that search engines would cache.
    log.warn("articles_query_failed", { reason: err instanceof Error ? err.message : String(err) });
  }
  return [...staticEntries(now), ...articleEntries(articles)];
}
