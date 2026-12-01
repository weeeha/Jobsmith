import fs from "node:fs";
import path from "node:path";
import { test, expect, type Page, type TestInfo } from "@playwright/test";
import { scanForViolations } from "./axe";
import { scanOpenOverlay } from "./scan-open";
import { login, uniqueName, addJobAndOpen } from "./session";
import { runCli } from "./cli";
import { createToken } from "./token";

// Every spec starts with a pushed research document, version 1. Every value
// is fictional (tests/fixtures/research).

const FIXTURES = path.join(process.cwd(), "tests/fixtures/research");
const KEY = "research-refresh";

type Ctx = { slug: string; configHome: string; token: string; origin: string };

async function setUp(page: Page, testInfo: TestInfo): Promise<Ctx> {
  await login(page);
  const company = uniqueName(testInfo, "Northwind Traders");
  const slug = await addJobAndOpen(page, company, "Design Lead");
  const origin = new URL(page.url()).origin;
  const token = await createToken(page, uniqueName(testInfo, "CLI"), testInfo);
  const configHome = testInfo.outputPath("cli-config");
  expect((await runCli(["login", "--url", origin], { configHome, input: `${token}\n` })).code).toBe(0);
  const ctx = { slug, configHome, token, origin };
  await push(ctx, "nw-research-v1.md", testInfo, 1);
  return ctx;
}

async function push(ctx: Ctx, fixture: string, testInfo: TestInfo, n: number) {
  const dir = testInfo.outputPath(`push-${n}`);
  fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync(path.join(FIXTURES, fixture), path.join(dir, `nwl-${KEY}.md`));
  const result = await runCli(["push", ctx.slug, "--dir", dir, "--prefix", "nwl"], { configHome: ctx.configHome });
  expect(result.code).toBe(0);
}

const researchUrl = (ctx: Ctx) => `/jobs/${ctx.slug}?tab=research&doc=job:${KEY}`;

async function openDialog(page: Page) {
  await page.getByRole("button", { name: /^Refresh / }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: "Request a refresh" })).toBeVisible();
  return dialog;
}

async function requestInApp(page: Page, ctx: Ctx, note: string) {
  await page.goto(researchUrl(ctx));
  const dialog = await openDialog(page);
  await dialog.getByLabel("Note (optional)").fill(note);
  await dialog.getByRole("button", { name: "Request a refresh" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(/^Refresh requested\s+\S/)).toBeVisible();
}

test("a refresh requested in the app shows in the context document fetched through the bridge and in 'jobsmith pull --requested'", async ({ page }, testInfo) => {
  test.slow();
  const ctx = await setUp(page, testInfo);
  await requestInApp(page, ctx, "Check the funding news");

  const response = await page.request.get(`/api/bridge/opportunities/${ctx.slug}/context`, {
    headers: { authorization: `Bearer ${ctx.token}` },
  });
  expect(response.status()).toBe(200);
  const context = await response.text();
  expect(context).toContain("## Refresh requests");
  expect(context).toMatch(new RegExp(`\\| ${KEY} \\| research \\| job \\| 1 \\|.*\\| Check the funding news \\|`));

  const outDir = testInfo.outputPath("pull-out");
  const pulled = await runCli(["pull", ctx.slug, "--out", outDir, "--requested"], { configHome: ctx.configHome });
  expect(pulled.code).toBe(0);
  expect(pulled.stdout).toContain(`Wrote ${path.join(outDir, `${ctx.slug}-${KEY}.md`)}.`);
  expect(fs.readFileSync(path.join(outDir, `${ctx.slug}-${KEY}.md`), "utf8")).toContain("Northwind sells a procurement platform");
});

test("pushing a complete new version clears the request: 'Refresh requested' is gone and pull --requested finds nothing", async ({ page }, testInfo) => {
  test.slow();
  const ctx = await setUp(page, testInfo);
  await requestInApp(page, ctx, "");
  await push(ctx, "nw-research-v2.md", testInfo, 2);

  await page.goto(researchUrl(ctx));
  await expect(page.getByText("What changed in version 2")).toBeVisible();
  await expect(page.getByText(/^Refresh requested\s+\S/)).toHaveCount(0);

  const pulled = await runCli(["pull", ctx.slug, "--out", testInfo.outputPath("pull-out"), "--requested"], { configHome: ctx.configHome });
  expect(pulled.code).toBe(0);
  expect(pulled.stdout).toContain("No refresh requests.");
});

// A research document has no editor in the app (the Documents tab lists the
// other kinds), so the in-place edit is covered by Task 32's integration test.
// What a browser can show is the other way a document stays on its version: a
// push of the same text reports it unchanged and writes nothing.
test("an unchanged push leaves the version and the request open", async ({ page }, testInfo) => {
  test.slow();
  const ctx = await setUp(page, testInfo);
  await requestInApp(page, ctx, "");

  const dir = testInfo.outputPath("push-same");
  fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync(path.join(FIXTURES, "nw-research-v1.md"), path.join(dir, `nwl-${KEY}.md`));
  const again = await runCli(["push", ctx.slug, "--dir", dir, "--prefix", "nwl"], { configHome: ctx.configHome });
  expect(again.stdout).toContain("0 created, 0 versioned, 0 updated, 1 unchanged.");

  await page.goto(researchUrl(ctx));
  await expect(page.getByText(/^Refresh requested\s+\S/)).toBeVisible();
  const outDir = testInfo.outputPath("pull-out");
  const pulled = await runCli(["pull", ctx.slug, "--out", outDir, "--requested"], { configHome: ctx.configHome });
  expect(pulled.stdout).toContain(`Wrote ${path.join(outDir, `${ctx.slug}-${KEY}.md`)}.`);
});

test("the Research tab panel lists a new section, a changed number and a newly named person for v1 to v2; the compare page lists the same above the diff", async ({ page }, testInfo) => {
  test.slow();
  const ctx = await setUp(page, testInfo);
  await push(ctx, "nw-research-v2.md", testInfo, 2);

  await page.goto(researchUrl(ctx));
  const panel = page.locator("details", { hasText: "What changed in version 2" });
  await expect(panel).toBeVisible();
  for (const text of ["New section: Funding.", "Now mentions Dana Reyes."]) {
    await expect(panel.getByText(text)).toBeVisible();
  }
  await expect(panel.getByText(/1,450/)).toBeVisible();
  const listed = await panel.getByRole("listitem").allTextContents();
  await scanForViolations(page, "research tab what changed panel", testInfo);

  await panel.getByRole("link", { name: "See what changed" }).click();
  await expect(page).toHaveURL(/\/compare\?/);
  const compared = page.getByRole("region", { name: "What changed" });
  await expect(compared.getByRole("listitem")).toHaveText(listed);
});

test("Copy refresh prompt: Chromium reads the clipboard and finds the document text; WebKit checks the 'Copied' announcement", async ({ page, context, browserName }, testInfo) => {
  test.slow();
  if (browserName === "chromium") await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const ctx = await setUp(page, testInfo);
  await page.goto(researchUrl(ctx));
  const dialog = await openDialog(page);
  await dialog.getByRole("button", { name: "Copy refresh prompt" }).click();
  if (browserName === "chromium") {
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain("Northwind sells a procurement platform");
  }
  await expect(page.getByText("Copied.", { exact: true })).toBeAttached();
});

test("axe in light and dark on the refresh dialog", async ({ page }, testInfo) => {
  test.slow();
  const ctx = await setUp(page, testInfo);
  await page.goto(researchUrl(ctx));
  await scanOpenOverlay(page, "refresh dialog", testInfo, async () => {
    if (await page.getByRole("dialog").count()) {
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toBeHidden();
    }
    await openDialog(page);
  });
});
