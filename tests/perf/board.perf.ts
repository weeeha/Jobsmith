import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { test, expect } from "@playwright/test";
import { evaluate, loadBudgets } from "./budget";
import { armMoveProbe, documentResponse, observeLcp, readLcp, readMoveProbe, throttle, trackScriptBytes } from "./measure";
import { renderSummary } from "./summary";

// The board on a production build with the account perf-seed made: one
// warm-up run that is not counted, then nine runs of the cold load and nine
// keyboard moves under the perf project's CPU and network limits, judged by
// median against tests/perf/budgets.json. Five runs left the median of the
// keyboard move between 93 and 140 ms on the same code on CI runners.
// The seed gives Saved nine cards, one per counted move, so the warm-up moves
// a Recruiter screen card to Applied instead.
const RUNS = 9;
const EMAIL = process.env.PERF_EMAIL ?? "perf@example.com";
const PASSWORD = process.env.PERF_PASSWORD ?? "perf-account-password-0123";

test("the board stays inside its budgets", async ({ browser, baseURL }) => {
  test.setTimeout(300_000);
  const runs: Record<string, Record<string, number[]>> = {
    "board-cold-load": { "js-transferred": [], lcp: [], "document-response": [] },
    "board-keyboard-move": { column: [], "server-confirm": [] },
  };

  // Sign in once, without throttling, and reuse the cookies in every run.
  const loginContext = await browser.newContext({ baseURL });
  const loginPage = await loginContext.newPage();
  await loginPage.goto("/login");
  await loginPage.getByLabel("Email").fill(EMAIL);
  await loginPage.getByLabel("Password").fill(PASSWORD);
  await loginPage.getByRole("button", { name: "Log in" }).click();
  await expect(loginPage).toHaveURL(/\/board$/);
  const storageState = await loginContext.storageState();
  await loginContext.close();

  for (let i = -1; i < RUNS; i += 1) {
    const warmUp = i < 0;
    // A new context per run: nothing cached from the run before.
    const context = await browser.newContext({ baseURL, storageState });
    const page = await context.newPage();
    const cdp = await throttle(page);
    const scriptBytes = trackScriptBytes(cdp);
    await observeLcp(page);
    await page.goto("/board", { waitUntil: "load" });
    await page.waitForLoadState("networkidle");
    // LCP is final once the page has settled and been interacted with or hidden; a short wait is enough here.
    await page.waitForTimeout(500);
    const lcp = await readLcp(page);
    const documentMs = await documentResponse(page);
    if (!warmUp) {
      runs["board-cold-load"]["js-transferred"].push(scriptBytes());
      runs["board-cold-load"].lcp.push(lcp);
      runs["board-cold-load"]["document-response"].push(documentMs);
    }

    // The keyboard move, on the page that just loaded: the first Saved card to Applied with the 2 key.
    const from = warmUp ? "recruiter_screen" : "saved";
    const card = page.locator(`[data-column-kind="${from}"] a[href^="/jobs/"]`).first();
    await expect(card).toBeVisible();
    const slug = ((await card.getAttribute("href")) ?? "").replace("/jobs/", "");
    await armMoveProbe(page, slug, "applied");
    await card.focus();
    await page.keyboard.press("2");
    const move = await readMoveProbe(page);
    if (!warmUp) {
      runs["board-keyboard-move"].column.push(move.column);
      runs["board-keyboard-move"]["server-confirm"].push(move.serverConfirm);
    }
    await context.close();
  }

  const results = evaluate(loadBudgets(), runs);
  const summary = `### Perf (Chromium, CPU x4, 10 Mbps, 40 ms, median of ${RUNS})\n\n${renderSummary(results)}`;
  console.log(summary);
  mkdirSync("test-results", { recursive: true });
  writeFileSync("test-results/perf-summary.md", summary);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${summary}\n`);

  const failed = results.filter((r) => r.status === "fail");
  expect(failed, `over budget: ${failed.map((f) => `${f.surface}/${f.metric}`).join(", ")}`).toEqual([]);
});
