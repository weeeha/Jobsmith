import { defineConfig, devices } from "@playwright/test";

// The demo visit DONE.md describes, at phone width in both engines. It has its own
// server because DEMO_MODE turns first-run setup off, which playwright.config.ts
// tests. AI stays off, as on the live demo. Every run opens its own throwaway
// account, so the database needs migrations but no reset.
const port = process.env.DEMO_E2E_PORT ?? "3200";
const baseURL = `http://localhost:${port}`;
const phone = { width: 375, height: 812 };

export default defineConfig({
  testDir: "./tests/e2e-demo",
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "list" : "html",
  use: { baseURL, trace: "on-first-retry" },
  projects: [
    { name: "demo-chromium", use: { ...devices["Pixel 7"], viewport: phone } },
    { name: "demo-webkit", use: { ...devices["iPhone 13"], viewport: phone } },
  ],
  webServer: {
    command: `pnpm build && pnpm start`,
    env: { DEMO_MODE: "true", AI_PROVIDER: "", APP_URL: baseURL, PORT: port },
    url: `${baseURL}/login`,
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
