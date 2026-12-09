import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.APP_URL ?? "http://localhost:3000";

export default defineConfig({
  testDir: "./tests/e2e",
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // On CI the list reporter prints every test's duration in the job log, and the JSON report
  // feeds the slowest-tests summary in .github/workflows/ci.yml. Both reports are uploaded on
  // every run, green ones included, so timings can be compared across runs.
  reporter: process.env.CI
    ? [["list"], ["html", { open: "never" }], ["json", { outputFile: "e2e-results.json" }]]
    : "html",
  globalSetup: "./tests/e2e/global-setup.ts",
  use: {
    baseURL,
    trace: "on-first-retry",
  },
  projects: [
    // Production-build timings under a slowed CPU and network, against an
    // already running, seeded server (see .github/workflows/perf.yml and
    // docs/performance.md). Only defined when PERF_RUN is set (pnpm
    // test:perf), so a plain `pnpm test:e2e` never starts it; the same flag
    // turns off the database reset and the managed server below.
    ...(process.env.PERF_RUN
      ? [
          {
            name: "perf",
            testDir: "./tests/perf",
            testMatch: /\.perf\.ts$/,
            retries: 0,
            use: { ...devices["Desktop Chrome"] },
          },
        ]
      : []),
    {
      // Runs once, on the freshly reset database, and creates the only account.
      // No retries: a second attempt would find the account already there.
      name: "first-run",
      testMatch: /first-run\.spec\.ts/,
      retries: 0,
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "chromium",
      // links.spec.ts (the dead-link crawl) runs here only: a dead link is the same in every engine.
      testMatch: /(shell|pipeline|job-page|documents|communications|bridge|mcp|nav|intake|home|preferences|settings-profile|axe-routes|keyboard-board|keyboard-dialogs|health|card-click|links)\.spec\.ts$/,
      dependencies: ["first-run"],
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "webkit",
      testMatch: /(shell|pipeline|job-page|documents|communications|bridge|mcp|nav|intake|home|preferences|settings-profile|axe-routes|keyboard-board|keyboard-dialogs|health|card-click)\.spec\.ts$/,
      dependencies: ["first-run"],
      // On a shared CI runner, WebKit's reloads and full-page shots around each axe scan put
      // multi-scan tests past 30 s on both attempts (nav and pipeline on 2026-12-04, at their last
      // step, not stuck). Every later project depends on this one, so one timeout here skips ~290 tests.
      timeout: 60_000,
      use: { ...devices["Desktop Safari"] },
    },
    // Firefox is supported through a smoke run of the shell and pipeline
    // specs, not the whole suite.
    {
      name: "firefox-smoke",
      testMatch: /(shell|pipeline)\.spec\.ts$/,
      dependencies: ["first-run"],
      use: { ...devices["Desktop Firefox"] },
    },
    {
      name: "phone",
      testMatch: /(shell|pipeline-phone|documents-phone|nav|intake-phone|home|preferences|settings-profile|axe-routes|keyboard-board|keyboard-dialogs|health|card-click)\.spec\.ts$/,
      dependencies: ["first-run"],
      use: {
        ...devices["iPhone 13"],
        viewport: { width: 390, height: 844 },
      },
    },
    // The fit specs set the shared account's resume and preferences, which
    // every other spec reads, so they run once all of those have finished,
    // and one engine at a time.
    {
      name: "fit-chromium",
      testMatch: /fit\.spec\.ts$/,
      // The apply projects (refresh-in-app) save the same resume the fit specs own.
      dependencies: ["chromium", "webkit", "phone", "apply-chromium", "apply-webkit", "apply-phone"],
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "fit-webkit",
      testMatch: /fit\.spec\.ts$/,
      dependencies: ["fit-chromium"],
      use: { ...devices["Desktop Safari"] },
    },
    {
      name: "fit-phone",
      testMatch: /fit\.spec\.ts$/,
      dependencies: ["fit-webkit"],
      use: {
        ...devices["iPhone 13"],
        viewport: { width: 390, height: 844 },
      },
    },
    // The prep specs push documents and write marks on the shared account, so
    // they run after the fit specs, one engine at a time. prep-voice has its
    // own projects below.
    {
      name: "prep-chromium",
      testMatch: /prep-(?!voice).*\.spec\.ts$/,
      dependencies: ["fit-phone"],
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "prep-webkit",
      testMatch: /prep-(?!voice).*\.spec\.ts$/,
      dependencies: ["prep-chromium"],
      use: { ...devices["Desktop Safari"] },
    },
    {
      name: "prep-phone",
      testMatch: /prep-(?!voice).*\.spec\.ts$/,
      dependencies: ["prep-webkit"],
      use: {
        ...devices["iPhone 13"],
        viewport: { width: 390, height: 844 },
      },
    },
    // The voice specs delete every clip on the shared account and count the
    // account's total in Settings, while prep-phone needs its prepared clips
    // to stay. Run beside it they broke each other (Settings showed 36 clips
    // for a 34-clip bank; the delete left prep-phone without its audio), so
    // they run after every other prep spec, one engine at a time.
    {
      name: "prep-voice-chromium",
      testMatch: /prep-voice\.spec\.ts$/,
      dependencies: ["prep-phone"],
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "prep-voice-webkit",
      testMatch: /prep-voice\.spec\.ts$/,
      dependencies: ["prep-voice-chromium"],
      use: { ...devices["Desktop Safari"] },
    },
    {
      name: "prep-voice-phone",
      testMatch: /prep-voice\.spec\.ts$/,
      dependencies: ["prep-voice-webkit"],
      use: {
        ...devices["iPhone 13"],
        viewport: { width: 390, height: 844 },
      },
    },
    // The reports specs change the shared account's search start date, so they
    // run after the prep specs, one engine at a time; the debrief specs move
    // marks on the prep fixture's bank, so they share the chain.
    {
      name: "debrief-chromium",
      testMatch: /(reports|debrief-[a-z-]+)\.spec\.ts$/,
      dependencies: ["prep-voice-phone"],
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "debrief-webkit",
      testMatch: /(reports|debrief-[a-z-]+)\.spec\.ts$/,
      dependencies: ["debrief-chromium"],
      use: { ...devices["Desktop Safari"] },
    },
    {
      name: "debrief-phone",
      testMatch: /(reports|debrief-[a-z-]+)\.spec\.ts$/,
      dependencies: ["debrief-webkit"],
      use: {
        ...devices["iPhone 13"],
        viewport: { width: 390, height: 844 },
      },
    },
    // The carry specs create documents and edit them on their own jobs; they
    // run after the reports specs. They are skipped until Milestone 21's
    // compare page exists (see tests/e2e/carry.spec.ts).
    {
      name: "carry-chromium",
      testMatch: /carry\.spec\.ts$/,
      dependencies: ["debrief-phone"],
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "carry-webkit",
      testMatch: /carry\.spec\.ts$/,
      dependencies: ["carry-chromium"],
      use: { ...devices["Desktop Safari"] },
    },
    {
      name: "carry-phone",
      testMatch: /carry\.spec\.ts$/,
      dependencies: ["carry-webkit"],
      use: {
        ...devices["iPhone 13"],
        viewport: { width: 390, height: 844 },
      },
    },
    // The pack specs switch the shared account's role pack and put it back, so they
    // run once the carry specs have finished, one engine at a time.
    {
      name: "packs-chromium",
      testMatch: /packs\.spec\.ts$/,
      dependencies: ["carry-phone"],
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "packs-webkit",
      testMatch: /packs\.spec\.ts$/,
      dependencies: ["packs-chromium"],
      use: { ...devices["Desktop Safari"] },
    },
    {
      name: "packs-phone",
      testMatch: /packs\.spec\.ts$/,
      dependencies: ["packs-webkit"],
      use: {
        ...devices["iPhone 13"],
        viewport: { width: 390, height: 844 },
      },
    },
    // Feed specs, one engine at a time after the pack specs. The server answers every Feed request
    // from tests/fixtures/feed/manifest.json (FEED_FETCH=fixtures), so no spec touches the network.
    {
      name: "feed-chromium",
      testMatch: /feed-.*\.spec\.ts$/,
      dependencies: ["packs-phone"],
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "feed-webkit",
      testMatch: /feed-.*\.spec\.ts$/,
      dependencies: ["feed-chromium"],
      use: { ...devices["Desktop Safari"] },
    },
    {
      name: "feed-phone",
      testMatch: /feed-.*\.spec\.ts$/,
      dependencies: ["feed-webkit"],
      use: {
        ...devices["iPhone 13"],
        viewport: { width: 390, height: 844 },
      },
    },
    // Say it out loud turns a switch on the shared account on and off, so its
    // specs run after the feed specs, one engine at a time.
    {
      name: "speak-chromium",
      testMatch: /speak\.spec\.ts$/,
      dependencies: ["feed-phone"],
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "speak-webkit",
      testMatch: /speak\.spec\.ts$/,
      dependencies: ["speak-chromium"],
      use: { ...devices["Desktop Safari"] },
    },
    {
      name: "speak-phone",
      testMatch: /speak\.spec\.ts$/,
      dependencies: ["speak-webkit"],
      use: {
        ...devices["iPhone 13"],
        viewport: { width: 390, height: 844 },
      },
    },
    // The Me specs write the shared account's Me document and resume, so they run once
    // everything else has finished, one engine at a time, and put the account's own
    // profile back when they are done.
    {
      name: "me-chromium",
      testMatch: /\/me\.spec\.ts$/,
      dependencies: ["speak-phone"],
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "me-webkit",
      testMatch: /\/me\.spec\.ts$/,
      dependencies: ["me-chromium"],
      use: { ...devices["Desktop Safari"] },
    },
    {
      name: "me-phone",
      testMatch: /\/me\.spec\.ts$/,
      dependencies: ["me-webkit"],
      use: {
        ...devices["iPhone 13"],
        viewport: { width: 390, height: 844 },
      },
    },
    // Compare and refresh specs: one project per engine, after the first-run account exists.
    // Milestone 20 owns these names too; whichever merges second keeps one copy.
    {
      name: "apply-chromium",
      testMatch: /(compare|refresh|refresh-in-app)\.spec\.ts$/,
      dependencies: ["first-run"],
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "apply-webkit",
      testMatch: /(compare|refresh|refresh-in-app)\.spec\.ts$/,
      dependencies: ["first-run"],
      use: { ...devices["Desktop Safari"] },
    },
    {
      name: "apply-phone",
      testMatch: /(compare|refresh|refresh-in-app)\.spec\.ts$/,
      dependencies: ["first-run"],
      use: {
        ...devices["iPhone 13"],
        viewport: { width: 390, height: 844 },
      },
    },
  ],
  // E2E_EXTERNAL_SERVER=1: the specs talk to a server already running at
  // APP_URL (the image workflow's container), so Playwright starts none.
  webServer: process.env.PERF_RUN || process.env.E2E_EXTERNAL_SERVER === "1" ? undefined : {
    // All browsers log in from the same address, so the suite raises the
    // sign-in limit for the server it starts. The default stays 5 per
    // minute. SETUP_TOKEN matches the constant in tests/e2e/account.ts, so
    // first-run.spec.ts can exercise both a missing and a wrong token
    // before using the right one to create the only account. AI_PROVIDER=fake
    // means every intake spec's extraction goes through the
    // deterministic fake driver: no network call, no real AI key needed to
    // run this suite at all.
    command:
      "pnpm build && PACKS_DIR=tests/fixtures/packs/e2e SETUP_TOKEN=e2e-setup-token-0123456789 AUTH_SIGNIN_MAX_PER_MINUTE=1000 AI_PROVIDER=fake FEED_FETCH=fixtures FEED_FIXTURES=tests/fixtures/feed/manifest.json TTS_PROVIDER=fake STORAGE_PROVIDER=local STORAGE_LOCAL_DIR=.data/e2e-storage pnpm start",
    url: baseURL,
    // Never reuse a server already listening on baseURL: it would be
    // whatever `pnpm dev` or a stale `pnpm start` happens to have running,
    // built without this suite's SETUP_TOKEN, AUTH_SIGNIN_MAX_PER_MINUTE and
    // AI_PROVIDER, which would then fail in confusing ways rather than at
    // startup. TTS_PROVIDER=fake gives the voice specs deterministic silent
    // clips with no network call; STORAGE_PROVIDER=local keeps them under the
    // gitignored .data/ (global-setup empties that folder), because `memory` is
    // refused by a production build.
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
