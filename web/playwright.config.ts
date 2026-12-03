import { defineConfig, devices } from "@playwright/test";

// End-to-end tests run against the production build (`next start`), at the two widths the spec names:
// 390px (a phone) and 1366px (a laptop). Each test gets a fresh browser context, so a fresh localStorage.
const PORT = Number(process.env.E2E_PORT ?? 3100);
const BASE = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "./e2e",
  timeout: 120_000, // the full run is asserted to take under 120 s itself; this is the outer fence
  expect: { timeout: 15_000 },
  fullyParallel: false,
  // one at a time: the demo clock follows animation frames, and a busy machine drops frames
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: BASE,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "phone-390", use: { ...devices["Desktop Chrome"], viewport: { width: 390, height: 844 }, hasTouch: true } },
    { name: "laptop-1366", use: { ...devices["Desktop Chrome"], viewport: { width: 1366, height: 768 } } },
  ],
  webServer: {
    command: `npm run build && npx next start -p ${PORT}`,
    url: BASE,
    reuseExistingServer: !process.env.CI,
    timeout: 300_000,
  },
});
