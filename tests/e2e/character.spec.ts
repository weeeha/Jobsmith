import { randomBytes } from "node:crypto";
import path from "node:path";
import sharp from "sharp";
import { test, expect } from "@playwright/test";
import { scanForViolations } from "./axe";
import { login } from "./session";

// Runs against the e2e server (ILLUSTRATE_DRIVER=fake): a fixed picture for
// every sheet. face.png is a drawn test face, not a photo of a real person.
const FACE = path.join(process.cwd(), "tests/fixtures/illustrate/face.png");

test("upload a photo, see four sheets, press Use these, and the photo is gone", async ({ page }, testInfo) => {
  await login(page);
  await page.goto("/settings");
  await page.getByRole("link", { name: "Make my character" }).click();
  await expect(page).toHaveURL(/\/settings\/character$/);
  await expect(page.getByRole("heading", { level: 1, name: "Your character" })).toBeVisible();
  await expect(page.getByText("The photo goes to the image service only to make the drawings")).toBeVisible();

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.locator('input[type="file"]').setInputFiles(FACE);
  await expect(page.getByRole("img", { name: /cropped to a square/ })).toBeVisible();
  await page.getByRole("button", { name: "Draw my character" }).click();

  // Four sheets drawn in the background; the page refreshes until they are done.
  const sheets = page.getByTestId("character-sheets");
  await expect(sheets.getByRole("img")).toHaveCount(4, { timeout: 90_000 });
  await expect(page.getByTestId("character-photo")).toBeVisible();
  await expect(page.getByRole("button", { name: "Use these" })).toBeEnabled();
  await expect(page.getByRole("button", { name: /^Redo/ })).toHaveCount(4);
  await page.screenshot({ path: "test-results/screens/task-9-desktop.png", fullPage: true });

  await page.setViewportSize({ width: 375, height: 812 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await page.screenshot({ path: "test-results/screens/task-9-phone.png", fullPage: true });
  await page.setViewportSize({ width: 1280, height: 800 });
  await scanForViolations(page, "character desktop", testInfo);

  await page.getByRole("button", { name: "Use these" }).click();
  await expect(page.getByTestId("character-photo-gone")).toBeVisible();
  await expect(page.getByTestId("character-photo")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Use these" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Redo/ })).toHaveCount(0);
  // The photo is gone for good: its route answers 404.
  const photo = await page.request.get("/settings/character/image?photo=1");
  expect(photo.status()).toBe(404);
  // The sheets stay.
  await page.reload();
  await expect(sheets.getByRole("img")).toHaveCount(4);

  // Leave the shared account as it was found.
  await page.getByRole("button", { name: "Remove my character" }).click();
  await expect(page.getByRole("button", { name: "Upload photo" })).toBeVisible();
});

test("a photo over 4 MB is refused in the browser before it is sent", async ({ page }) => {
  await login(page);
  await page.goto("/settings/character");
  await page.locator('input[type="file"]').setInputFiles({
    name: "big.png",
    mimeType: "image/png",
    buffer: Buffer.alloc(4 * 1024 * 1024 + 1),
  });
  await expect(page.locator("p[role=alert]")).toHaveText("That photo is over 4 MB. Pick a smaller one.");
  await page.locator('input[type="file"]').setInputFiles({
    name: "notes.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("hello"),
  });
  await expect(page.locator("p[role=alert]")).toHaveText("Upload a PNG or JPEG photo.");
});

test("a 3 MB photo goes through the real page and reaches the server action", async ({ page }) => {
  await login(page);
  await page.goto("/settings/character");
  // Noise does not compress: about 3 MB as a PNG, over the old 2 MB limit.
  const noise = await sharp(randomBytes(1000 * 1000 * 3), { raw: { width: 1000, height: 1000, channels: 3 } })
    .png({ compressionLevel: 1 })
    .toBuffer();
  expect(noise.length).toBeGreaterThan(2.5 * 1024 * 1024);
  await page.locator('input[type="file"]').setInputFiles({ name: "noise.png", mimeType: "image/png", buffer: noise });
  await expect(page.getByRole("img", { name: /cropped to a square/ })).toBeVisible();

  // The server action's POST, whatever the browser does with its body.
  const posted = page.waitForResponse((r) => r.request().method() === "POST" && "next-action" in r.request().headers());
  await page.getByRole("button", { name: "Draw my character" }).click();
  const response = await posted;
  // Chromium reports no body for a file-backed form, so read the length it sent.
  const headers = await response.request().allHeaders();
  const requestBodySize = Number(headers["content-length"]);
  expect(requestBodySize).toBeGreaterThan(2 * 1024 * 1024);
  expect(requestBodySize).toBeLessThan(4 * 1024 * 1024);
  expect(response.status()).toBe(200);

  // The action ran: four sheets are drawn and no error is shown.
  await expect(page.getByTestId("character-sheets").getByRole("img")).toHaveCount(4, { timeout: 90_000 });
  await expect(page.locator("p[role=alert]")).toHaveCount(0);

  await page.getByRole("button", { name: "Remove my character" }).click();
  await expect(page.getByRole("button", { name: "Upload photo" })).toBeVisible();
});
