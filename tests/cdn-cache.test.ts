import { describe, expect, it } from "vitest";
import { CDN_CACHE_HEADER, cdnCacheHeaders, cdnCacheRules, cdnCacheValue } from "@/lib/cdn-cache";
import { FEED_REFRESH_INTERVAL_MS } from "@/lib/feed-refresh";

const sources = cdnCacheRules().map((r) => r.source);
const ttlOf = (source: string) => cdnCacheRules().find((r) => r.source === source)?.ttl;

describe("cdnCacheValue", () => {
  it("serves stale while it revalidates, so no reader waits for a render", () => {
    expect(cdnCacheValue(900)).toBe("public, max-age=900, stale-while-revalidate=900");
  });
});

describe("cdnCacheRules", () => {
  it("covers every dynamic public page in both locales", () => {
    for (const path of ["/", "/about", "/stats", "/privacy"]) {
      const en = path === "/" ? "/en" : `/en${path}`;
      expect(sources).toContain(path);
      expect(sources).toContain(en);
      expect(ttlOf(path)).toBe(ttlOf(en));
    }
    // The feed takes its locale as `?lang=`, part of the edge cache key.
    expect(sources).toContain("/rss.xml");
    expect(sources).not.toContain("/en/rss.xml");
  });

  it("leaves out the sitemap, which cannot take the header from here", () => {
    // `headers()` does not reach the sitemap metadata route once it is
    // served from the prerender cache (measured on Next 15.5.18). Its edge
    // TTL is a Cloudflare cache rule instead; see `lib/cdn-cache.ts`.
    expect(sources).not.toContain("/sitemap.xml");
  });

  it("leaves out what must not be cached by URL alone", () => {
    for (const source of sources) {
      // ISR with tag purge; admin and newsletter are per-session/per-token;
      // the feed API answers the home's auto-refresh.
      expect(source).not.toMatch(/\/n\/|\/newsletter|\/admin|\/api\//);
    }
  });

  it("caches the home for longer than a reader waits for its auto-refresh", () => {
    // An open home re-checks /api/articles, so cached HTML is never the
    // freshest thing a reader sees; the TTL only has to beat the API poll.
    expect(ttlOf("/")).toBeGreaterThan(FEED_REFRESH_INTERVAL_MS / 1000);
  });

  it("gives the pages that barely change the longest TTL", () => {
    expect(ttlOf("/privacy")).toBeGreaterThan(ttlOf("/about") ?? 0);
    expect(ttlOf("/about")).toBeGreaterThan(ttlOf("/stats") ?? 0);
    expect(ttlOf("/stats")).toBeGreaterThan(ttlOf("/") ?? 0);
  });
});

describe("cdnCacheHeaders", () => {
  it("emits one CDN-only cache header per route", () => {
    const entries = cdnCacheHeaders();
    expect(entries).toHaveLength(cdnCacheRules().length);
    for (const entry of entries) {
      expect(entry.headers).toEqual([
        { key: CDN_CACHE_HEADER, value: cdnCacheValue(ttlOf(entry.source) ?? 0) },
      ]);
    }
    // Vendor-neutral on purpose (phase 9.E): Cloudflare, Fastly, Akamai
    // and Vercel all read this name, and browsers read none of it —
    // `Cache-Control` stays Next's business.
    expect(CDN_CACHE_HEADER).toBe("CDN-Cache-Control");
    expect(CDN_CACHE_HEADER).not.toMatch(/vercel|cloudflare/i);
  });
});
