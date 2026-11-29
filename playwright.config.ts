import { defineConfig, devices } from "@playwright/test";

const PORT = 3000;
const baseURL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL,
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    // `start:standalone`, not `start`: since phase 9.E the production build
    // is `output: "standalone"` and `next start` prints
    // `"next start" does not work with "output: standalone"`. It happens to
    // still serve, but the e2e suite should exercise the same `server.js`
    // the container runs, including the hand-copied `public/` and
    // `.next/static` that standalone does not place itself.
    command: "pnpm build && pnpm start:standalone",
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
