import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { cdnCacheHeaders } from "./lib/cdn-cache";

const withNextIntl = createNextIntlPlugin("./i18n/request.ts");

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Phase 9.E: the app is self-hosted on Hepha, so the build has to trace
  // its own server. `standalone` emits `.next/standalone/server.js` plus
  // only the `node_modules` the server actually imports, which is what the
  // `runner` stage of the `Dockerfile` copies. It does NOT copy `public/`
  // or `.next/static`; the Dockerfile does that by hand.
  output: "standalone",
  // Phase 9.D/9.E: the public dynamic pages are cached at the edge, which
  // costs no ISR writes. TTL per route and the reasoning in
  // `lib/cdn-cache.ts`.
  async headers() {
    return cdnCacheHeaders();
  },
  // Promoted out of `experimental` in Next 15.5.
  typedRoutes: true,
  // No `images.remotePatterns` on purpose. Article images are rendered
  // `unoptimized` straight from the publisher's CDN (see
  // `components/article-image.tsx`): the optimiser ran out of Hobby quota
  // and every uncached image turned into a 402. Allowing `**` here would
  // also leave `/_next/image` as an open proxy anyone could use to burn
  // that quota. Only local assets (`/kernelia-logo.jpg`) go through it now.
};

export default withNextIntl(nextConfig);
