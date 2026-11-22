import fs from "node:fs";
import path from "node:path";
import { test, expect, type Page, type TestInfo } from "@playwright/test";
import { scanForViolations } from "./axe";
import { login, uniqueName, addJobAndOpen } from "./session";
import { runCli } from "./cli";
import { createToken } from "./token";

// Everything here starts on the compare page, which Milestone 21 adds and
// this branch does not have, so the specs are gated. Set
// CARRY_E2E_COMPARE=1 once Milestone 21 is merged and the panel is wired
// into the compare page (Task 30). The fixtures and steps below are the
// contract for that run; the selectors for the compare page itself are the
// part most likely to need a touch-up on first contact.
const compareMerged = process.env.CARRY_E2E_COMPARE === "1";
test.skip(!compareMerged, "waits for Milestone 21 (the compare page)");

const FIXTURES = path.join(process.cwd(), "tests/fixtures/compare");
const FIRST_BULLET_V1 = "Led the redesign of the dock scheduling tool used by six warehouses.";

type Pushed = { slug: string; key: string; title: string; configHome: string; origin: string; token: string };

async function setUp(page: Page, testInfo: TestInfo): Promise<Pushed> {
  await login(page);
  const company = uniqueName(testInfo, "Northwind Traders");
  const slug = await addJobAndOpen(page, company, "Design Lead");
  const origin = new URL(page.url()).origin;
  const token = await createToken(page, uniqueName(testInfo, "CLI"), testInfo);
  const configHome = testInfo.outputPath("cli-config");
  const login_ = await runCli(["login", "--url", origin], { configHome, input: `${token}\n` });
  expect(login_.code).toBe(0);
  return { slug, key: "cv", title: "CV for Northwind Traders", configHome, origin, token };
}

// Pushes one fixture as the document `nwl-cv.md` so every push is a new
// version of the same document.
async function pushFixture(ctx: Pushed, fixture: string, testInfo: TestInfo, n: number) {
  const dir = testInfo.outputPath(`push-${n}`);
  fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync(path.join(FIXTURES, fixture), path.join(dir, "nwl-cv.md"));
  const result = await runCli(["push", ctx.slug, "--dir", dir, "--prefix", "nwl"], { configHome: ctx.configHome });
  expect(result.code).toBe(0);
}

async function editFirstBullet(page: Page, ctx: Pushed, text: string) {
  await page.goto(`/jobs/${ctx.slug}?tab=documents&doc=job:${ctx.key}`);
  await page.getByRole("button", { name: `Edit ${ctx.title}` }).click();
  const area = page.getByLabel("Markdown");
  const current = await area.inputValue();
  await area.fill(current.replace(FIRST_BULLET_V1, text));
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText(`Saved ${ctx.title}.`)).toBeAttached();
}

function comparePath(ctx: Pushed) {
  return `/jobs/${ctx.slug}/compare?doc=job:${ctx.key}&a=1&b=2#carry`;
}

test("push, edit a bullet, push a change to another bullet, carry edits forward with no question", async ({ page }, testInfo) => {
  test.slow();
  const ctx = await setUp(page, testInfo);
  await pushFixture(ctx, "cv-v1.md", testInfo, 1);
  await editFirstBullet(page, ctx, "Led the redesign of the dock scheduling tool used by six warehouses, from research to launch.");
  await pushFixture(ctx, "cv-v2.md", testInfo, 2);

  await page.goto(comparePath(ctx));
  const panel = page.getByRole("region", { name: "Carry your edits forward" });
  await expect(panel.getByText("1 of your edits applies cleanly. Nothing needs a choice.")).toBeVisible();
  await panel.getByRole("button", { name: "Save to version 2" }).click();
  await expect(page.getByText("Saved your edits to version 2.")).toBeAttached();

  await page.waitForURL(/tab=documents/);
  await expect(page.getByText("from research to launch.")).toBeVisible();
  await expect(page.getByText("and the mobile app team.")).toBeVisible();
});

test("both sides changed one bullet: one conflict, 'Keep my edit' saves my text", async ({ page }, testInfo) => {
  test.slow();
  const ctx = await setUp(page, testInfo);
  await pushFixture(ctx, "cv-v1.md", testInfo, 1);
  await editFirstBullet(page, ctx, "Led the redesign of the dock scheduling tool used by six warehouses, from research to launch.");
  await pushFixture(ctx, "cv-v2-same-bullet.md", testInfo, 2);

  await page.goto(comparePath(ctx));
  const panel = page.getByRole("region", { name: "Carry your edits forward" });
  await expect(panel.getByText("0 of your edits apply cleanly. 1 needs a choice.")).toBeVisible();
  await panel.getByRole("radio", { name: "Keep my edit" }).check();
  await panel.getByRole("button", { name: "Save to version 2" }).click();
  await page.waitForURL(/tab=documents/);
  await expect(page.getByText("from research to launch.")).toBeVisible();
  await expect(page.getByText("trained the floor staff")).toHaveCount(0);
});

test("the conflict path by keyboard only: Tab to the conflict radios, choose, Save", async ({ page }, testInfo) => {
  test.slow();
  const ctx = await setUp(page, testInfo);
  await pushFixture(ctx, "cv-v1.md", testInfo, 1);
  await editFirstBullet(page, ctx, "Led the redesign of the dock scheduling tool used by six warehouses, from research to launch.");
  await pushFixture(ctx, "cv-v2-same-bullet.md", testInfo, 2);

  await page.goto(comparePath(ctx));
  const panel = page.getByRole("region", { name: "Carry your edits forward" });
  await panel.getByRole("radio", { name: "Keep my edit" }).focus();
  await page.keyboard.press("Space");
  await expect(panel.getByRole("radio", { name: "Keep my edit" })).toBeChecked();
  await panel.getByRole("button", { name: "Save to version 2" }).focus();
  await page.keyboard.press("Enter");
  await page.waitForURL(/tab=documents/);
});

test("axe in light and dark on the panel with a conflict open", async ({ page }, testInfo) => {
  test.slow();
  const ctx = await setUp(page, testInfo);
  await pushFixture(ctx, "cv-v1.md", testInfo, 1);
  await editFirstBullet(page, ctx, "Led the redesign of the dock scheduling tool used by six warehouses, from research to launch.");
  await pushFixture(ctx, "cv-v2-same-bullet.md", testInfo, 2);

  await page.goto(comparePath(ctx));
  await expect(page.getByRole("region", { name: "Carry your edits forward" })).toBeVisible();
  await scanForViolations(page, "carry panel with a conflict", testInfo);
});
