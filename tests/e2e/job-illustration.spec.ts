import { Pool } from "pg";
import { test, expect, type Page, type TestInfo } from "@playwright/test";
import { scanForViolations } from "./axe";
import { EMAIL, PASSWORD } from "./account";

// Runs against the e2e server, which starts with ILLUSTRATE_DRIVER=fake and
// AI_PROVIDER=fake (playwright.config.ts): a fixed scene and a fixed picture.

async function login(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(EMAIL);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL(/\/board$/);
}

async function addJobAndOpen(page: Page, testInfo: TestInfo, role = "Product Designer") {
  const company = `Robot Works ${testInfo.project.name} ${Math.random().toString(36).slice(2, 8)}`;
  await page.getByRole("button", { name: "Add job" }).click();
  const dialog = page.getByRole("dialog", { name: "Add a job" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Company").fill(company);
  await dialog.getByLabel("Role").fill(role);
  await dialog.getByRole("button", { name: "Add job" }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole("link", { name: `${role} at ${company}` }).click();
  await expect(page).toHaveURL(/\/jobs\//);
  return { company, role };
}

// The picture is drawn in the background after the job is added: the band
// shows first, then the image once a refresh finds the finished row.
async function waitForImage(page: Page) {
  const image = page.getByTestId("job-band").getByRole("img");
  await expect(async () => {
    await page.reload();
    await expect(image).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 60_000, intervals: [1_000, 2_000, 3_000] });
  return image;
}

test("a new job shows the band, then its picture, and the style control draws another style", async ({
  page,
}, testInfo) => {
  await login(page);
  // Hold the picture back: every image request answers 404 until released, so
  // the drawn band is what the page shows, whatever state the run is in.
  const imageRequests = /\/illustration\?style=/;
  await page.route(imageRequests, (route) => route.fulfill({ status: 404 }));
  await page.setViewportSize({ width: 1280, height: 800 });
  const { company, role } = await addJobAndOpen(page, testInfo);

  const band = page.getByTestId("job-band");
  await expect(band).toBeVisible();
  await expect(page.getByTestId("fallback-band")).toBeVisible();
  await expect(band.getByRole("img")).toHaveCount(0);
  await page.screenshot({ path: "test-results/screens/fallback-1280.png" });
  await page.unroute(imageRequests);
  await expect(page.getByRole("heading", { name: role })).toBeVisible();
  await expect(page.getByText(company).first()).toBeVisible();

  const image = await waitForImage(page);
  await expect(page.getByTestId("fallback-band")).toHaveCount(0);
  await expect(image).toHaveAttribute("src", /\/illustration\?style=card&v=\d+$/);
  await expect(image).toHaveAttribute("alt", /^Illustration: .+/);
  await expect(page.getByRole("button", { name: "Storybook card" })).toHaveAttribute("aria-pressed", "true");

  const comicRequest = page.waitForRequest((request) => request.url().includes("/illustration?style=comic"));
  await page.getByRole("button", { name: "Comic panel" }).click();
  await comicRequest;
  await expect(page.getByRole("button", { name: "Comic panel" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("job-band").getByRole("img")).toHaveAttribute("src", /style=comic/, {
    timeout: 60_000,
  });

  await scanForViolations(page, "illustration desktop", testInfo);
});

test("the header menu offers Redraw, New scene and Make this my default", async ({ page }, testInfo) => {
  await login(page);
  await addJobAndOpen(page, testInfo);
  await waitForImage(page);

  await page.getByRole("button", { name: "Job actions" }).click();
  await expect(page.getByRole("menuitem", { name: "Redraw" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "New scene" })).toBeVisible();
  await page.getByRole("menuitem", { name: "Make this my default" }).click();
  await expect(page.getByText("Storybook card is now your default style.")).toBeVisible();
});

test("at 375 px the title card sits below the picture, not over it", async ({ page }, testInfo) => {
  await login(page);
  await addJobAndOpen(page, testInfo);
  await page.setViewportSize({ width: 375, height: 812 });
  const image = await waitForImage(page);

  const imageBox = await page.getByTestId("job-band").boundingBox();
  const cardBox = await page.getByTestId("job-title-card").boundingBox();
  expect(imageBox).not.toBeNull();
  expect(cardBox).not.toBeNull();
  expect(cardBox!.y).toBeGreaterThanOrEqual(imageBox!.y + imageBox!.height - 1);
  // 16:9 under 640 px.
  expect(imageBox!.width / imageBox!.height).toBeCloseTo(16 / 9, 1);
  await expect(image).toBeVisible();
  // No sideways scroll.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);

  await scanForViolations(page, "illustration phone", testInfo);
});

test("at 1280 px the title card sits on the picture's bottom right at 3.2 to 1", async ({ page }, testInfo) => {
  await login(page);
  await addJobAndOpen(page, testInfo);
  await page.setViewportSize({ width: 1280, height: 800 });
  await waitForImage(page);

  const bandBox = (await page.getByTestId("job-band").boundingBox())!;
  const cardBox = (await page.getByTestId("job-title-card").boundingBox())!;
  expect(bandBox.width / bandBox.height).toBeCloseTo(3.2, 1);
  expect(cardBox.x + cardBox.width).toBeLessThanOrEqual(bandBox.x + bandBox.width);
  expect(cardBox.y + cardBox.height).toBeLessThanOrEqual(bandBox.y + bandBox.height);
  expect(cardBox.x).toBeGreaterThan(bandBox.x + bandBox.width / 2);
});

test("a 120 character role title stays clamped: stacked at 700 px, inside the band at 800 px", async ({
  page,
}, testInfo) => {
  await login(page);
  const longRole = `Principal Product Designer for ${"a very long role title ".repeat(6)}`.slice(0, 120).trim();
  expect(longRole.length).toBeGreaterThan(100);
  await addJobAndOpen(page, testInfo, longRole);
  await waitForImage(page);

  await page.setViewportSize({ width: 700, height: 900 });
  let band = (await page.getByTestId("job-band").boundingBox())!;
  let card = (await page.getByTestId("job-title-card").boundingBox())!;
  // Below md the card is stacked under the band and never covers it.
  expect(card.y).toBeGreaterThanOrEqual(band.y + band.height - 1);

  await page.setViewportSize({ width: 800, height: 900 });
  band = (await page.getByTestId("job-band").boundingBox())!;
  card = (await page.getByTestId("job-title-card").boundingBox())!;
  expect(card.x).toBeGreaterThanOrEqual(band.x);
  expect(card.y).toBeGreaterThanOrEqual(band.y);
  expect(card.x + card.width).toBeLessThanOrEqual(band.x + band.width);
  expect(card.y + card.height).toBeLessThanOrEqual(band.y + band.height);
  const heading = page.getByRole("heading", { level: 1 });
  const lineHeight = await heading.evaluate((el) => parseFloat(getComputedStyle(el).lineHeight));
  expect((await heading.boundingBox())!.height).toBeLessThanOrEqual(lineHeight * 2 + 1);
});

test("an existing job with no illustration row starts drawing when it is opened", async ({ page }, testInfo) => {
  await login(page);
  await addJobAndOpen(page, testInfo);
  await waitForImage(page);
  const slug = new URL(page.url()).pathname.split("/")[2];

  // Take the job back to how an older job looks: no row for the shown style.
  // Only the dedicated e2e database is ever touched (see the E2E notes).
  const url = process.env.DATABASE_URL ?? "";
  expect(url).toContain("jobsmith_illustrations_e2e");
  const pool = new Pool({ connectionString: url });
  try {
    const result = await pool.query(
      "delete from job_illustration where opportunity_id = (select id from opportunity where slug = $1) returning id",
      [slug],
    );
    expect(result.rowCount).toBeGreaterThan(0);
  } finally {
    await pool.end();
  }

  await page.reload();
  // The page claimed the row before rendering: the drawing is in progress.
  await expect(page.getByText("Drawing", { exact: true })).toBeVisible();
  const image = await waitForImage(page);
  await expect(image).toHaveAttribute("src", /\/illustration\?style=card&v=\d+$/);
  await expect(page.getByText("Drawing", { exact: true })).toHaveCount(0);
});
