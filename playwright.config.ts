import { defineConfig, devices } from "@playwright/test";

/**
 * Browser end-to-end tests (e2e/). They run against the standalone /demo and public pages, so no
 * Supabase project is needed. Uses the Microsoft Edge already installed on Windows (no browser
 * download); on CI or macOS/Linux, run `npx playwright install chromium` and set E2E_CHANNEL="".
 */
const channel = process.env.E2E_CHANNEL ?? "msedge";
const port = Number(process.env.E2E_PORT ?? 3000);

export default defineConfig({
  testDir: "./e2e",
  // Generous limits: against `next dev`, the first visit to each route compiles it.
  timeout: 120_000,
  expect: { timeout: 30_000 },
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${port}`,
    channel: channel || undefined,
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "desktop",
      use: {
        ...devices["Desktop Edge"],
        channel: channel || undefined,
        viewport: { width: 1440, height: 900 },
      },
    },
    {
      name: "mobile",
      use: {
        channel: channel || undefined,
        viewport: { width: 375, height: 812 },
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
  webServer: {
    command: `npx next dev -p ${port}`,
    url: `http://localhost:${port}`,
    reuseExistingServer: true,
    timeout: 180_000,
  },
});
