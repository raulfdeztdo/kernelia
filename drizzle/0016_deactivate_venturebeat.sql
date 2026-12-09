-- VentureBeat AI sits behind Vercel's bot challenge since late Aug 2026:
-- every feed fetch gets HTTP 429 with `x-vercel-mitigated: challenge`, so
-- each ingest run reported it as a failed source. Data-only: the row and
-- its articles stay; flip `active` back to true if the feed reopens.
UPDATE "sources" SET "active" = false WHERE "rss_url" = 'https://venturebeat.com/category/ai/feed/';
