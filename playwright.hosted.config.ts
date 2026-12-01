import { defineConfig, devices } from "@playwright/test";

// The hosted end-to-end suite: its own server, its own database, HOSTED=true.
// playwright.config.ts and the Core and Prep suites stay as they are and run
// with HOSTED unset. Port and database name can be overridden so two suites
// never share one (HOSTED_E2E_PORT, HOSTED_E2E_DATABASE).
const port = process.env.HOSTED_E2E_PORT ?? "3100";
const database = process.env.HOSTED_E2E_DATABASE ?? "jobsmith_hosted";
const baseURL = `http://localhost:${port}`;

const base = process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/jobsmith";
const databaseUrl = (() => {
  const url = new URL(base);
  url.pathname = `/${database}`;
  return url.toString();
})();

// Read by global-setup and by the specs.
process.env.HOSTED_E2E_DATABASE_URL = databaseUrl;
process.env.HOSTED_E2E_BASE_URL = baseURL;

// Built at run time, so no key-like literal sits in the repo.
const cronSecret = "c".repeat(40);

const serverEnv = {
  HOSTED: "true",
  JOBSMITH_ALLOW_FAKE_DRIVERS: "true",
  DATABASE_URL: databaseUrl,
  APP_URL: baseURL,
  BETTER_AUTH_SECRET: "e2e-hosted-secret-value-32-characters-long",
  EMAIL_PROVIDER: "fake",
  EMAIL_FROM: "owner@northwind.example",
  EMAIL_FAKE_DIR: ".jobsmith/e2e-outbox",
  AI_PROVIDER: "fake",
  BILLING_PROVIDER: "fake",
  BILLING_FAKE_DIR: ".jobsmith/e2e-billing",
  STORAGE_PROVIDER: "local",
  STORAGE_LOCAL_DIR: ".data/e2e-hosted-storage",
  ADMIN_EMAILS: "e2e-owner@example.com",
  CRON_SECRET: cronSecret,
  SIGNUP_INVITE_CODE: "e2e-invite-code-0123456789",
  LEGAL_OPERATOR: "Northwind Traders Ltd",
  LEGAL_CONTACT_EMAIL: "privacy@northwind.example",
  LEGAL_HOSTING: "Vercel and Neon",
  SETUP_TOKEN: "e2e-setup-token-0123456789",
  AUTH_SIGNIN_MAX_PER_MINUTE: "1000",
  PORT: port,
};

const envPrefix = Object.entries(serverEnv)
  .map(([key, value]) => `${key}='${value}'`)
  .join(" ");

export default defineConfig({
  testDir: "./tests/e2e-hosted",
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: "html",
  globalSetup: "./tests/e2e-hosted/global-setup.ts",
  use: { baseURL, trace: "on-first-retry" },
  projects: [
    // Creates the owner through /setup. No retries: a second attempt would
    // find the account already there.
    {
      name: "hosted-first-run",
      testMatch: /first-run\.spec\.ts/,
      retries: 0,
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "hosted-chromium",
      testMatch: /(signup|legal|cookies|onboarding|generation|credits|admin|billing)\.spec\.ts$/,
      dependencies: ["hosted-first-run"],
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "hosted-webkit",
      testMatch: /(signup|legal|cookies|onboarding|generation|credits|billing)\.spec\.ts$/,
      dependencies: ["hosted-chromium"],
      use: { ...devices["Desktop Safari"] },
    },
    {
      name: "hosted-phone",
      testMatch: /(signup|legal|cookies|onboarding-phone|generation-phone|credits-phone|billing-phone)\.spec\.ts$/,
      dependencies: ["hosted-webkit"],
      use: { ...devices["iPhone 13"], viewport: { width: 390, height: 844 } },
    },
  ],
  webServer: {
    command: `${envPrefix} pnpm build && ${envPrefix} pnpm start`,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 240_000,
  },
});
