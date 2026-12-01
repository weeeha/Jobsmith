import fs from "node:fs";
import path from "node:path";
import { test, expect, type Page, type TestInfo } from "@playwright/test";
import { scanForViolations } from "./axe";
import { runCli } from "./cli";
import { ROUTES, missingRoutes, type Route } from "./routes";
import { addJobAndOpen, login, uniqueName } from "./session";
import { companyIdOfJob } from "./db";
import { createToken } from "./token";

// One sweep over every page in app/ (tests/e2e/routes.ts), in light and dark,
// with axe at zero violations. The list is held complete by
// tests/unit/a11y-routes.test.ts. Pages that need data get it seeded once:
// a job, the prep fixture pushed to it, and one library item.

type Ids = { slug?: string; libraryId?: string; companyId?: string };

function href(route: Route, ids: Ids): string {
  const resolved = route.path.replace("[slug]", ids.slug ?? "").replace("[id]", (route.needsCompanyDocVersions ? ids.companyId : ids.libraryId) ?? "");
  return route.query ? `${resolved}?${route.query}` : resolved;
}

/** Two versions of a cover letter (job document) and of the recon (company document), pushed through the CLI. */
async function pushTwoVersions(page: Page, slug: string, testInfo: TestInfo): Promise<string> {
  const origin = new URL(page.url()).origin;
  const token = await createToken(page, uniqueName(testInfo, "CLI two versions"), testInfo);
  const configHome = testInfo.outputPath("cli-config-versions");
  const loggedIn = await runCli(["login", "--url", origin], { configHome, input: `${token}\n` });
  expect(loggedIn.code).toBe(0);
  const recon = fs.readFileSync("tests/fixtures/packet/nwl-recon.md", "utf8");
  const rounds: [string, string][] = [
    ["cover-letter-v1.md", recon],
    ["cover-letter-v2.md", `${recon}\n## Hiring\n\nThe clinic network opened a second design team this quarter.\n`],
  ];
  for (const [n, [letter, reconBody]] of rounds.entries()) {
    const dir = testInfo.outputPath(`versions-${n + 1}`);
    fs.mkdirSync(dir, { recursive: true });
    fs.copyFileSync(path.join("tests/fixtures/compare", letter), path.join(dir, "nwl-cover-letter.md"));
    fs.writeFileSync(path.join(dir, "nwl-recon.md"), reconBody);
    const pushed = await runCli(["push", slug, "--dir", dir, "--prefix", "nwl"], { configHome });
    expect(pushed.code, pushed.stderr).toBe(0);
  }
  return companyIdOfJob(slug);
}

async function createLibraryItem(page: Page, title: string): Promise<string> {
  await page.goto("/library");
  await page.getByRole("button", { name: "New item" }).click();
  const dialog = page.getByRole("dialog", { name: "New library item" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Title").fill(title);
  await dialog.getByLabel("Body").fill("Led a design system used by four product teams.");
  await dialog.getByRole("button", { name: "Create item" }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole("link", { name: title }).click();
  await expect(page).toHaveURL(/\/library\/[0-9a-f-]{36}$/);
  return new URL(page.url()).pathname.split("/").pop() as string;
}

async function pushBank(page: Page, slug: string, testInfo: TestInfo) {
  const origin = new URL(page.url()).origin;
  const token = await createToken(page, uniqueName(testInfo, "CLI"), testInfo);
  const configHome = testInfo.outputPath("cli-config");
  const loggedIn = await runCli(["login", "--url", origin], { configHome, input: `${token}\n` });
  expect(loggedIn.code).toBe(0);
  const pushed = await runCli(["push", slug, "--dir", "tests/fixtures/prep", "--prefix", "nwt"], { configHome });
  expect(pushed.code, pushed.stderr).toBe(0);
}

test("axe zero violations on every public route in light and dark", async ({ page }, testInfo) => {
  for (const route of ROUTES.filter((r) => r.public && !r.requiresFlag)) {
    await page.goto(route.path);
    await scanForViolations(page, `route ${route.path}`, testInfo);
  }
});

test("axe zero violations on every signed-in route in light and dark", async ({ page }, testInfo) => {
  // Every signed-in route, each scanned in light and dark with a reload: the
  // route list grew with Feed, Funnel, Companies and Compare, and the WebKit
  // and phone runs passed test.slow()'s 90 s, so this one test gets 5 minutes.
  test.setTimeout(300_000);
  const skipped = missingRoutes().map((r) => r.path);
  for (const path of skipped) {
    test.info().annotations.push({ type: "skipped route", description: `${path}: page file not in this build` });
  }

  await login(page);
  const slug = await addJobAndOpen(page, uniqueName(testInfo, "Northwind Traders"), "Design Lead");
  await pushBank(page, slug, testInfo);
  const libraryId = await createLibraryItem(page, uniqueName(testInfo, "Story"));
  const companyId = await pushTwoVersions(page, slug, testInfo);

  for (const route of ROUTES.filter((r) => !r.public && !r.requiresFlag && !skipped.includes(r.path))) {
    const url = href(
      route.needsJobDocVersions ? { ...route, query: "doc=job:cover-letter" } : route.needsCompanyDocVersions ? { ...route, query: "doc=recon" } : route,
      { slug, libraryId, companyId },
    );
    await test.step(`${route.path} (${url})`, async () => {
      const response = await page.goto(url);
      expect(response?.status(), `${url} status`).toBeLessThan(400);
      await scanForViolations(page, `route ${route.path}`, testInfo);
    });
  }
});
