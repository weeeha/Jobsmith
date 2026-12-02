import { test, expect, type Page } from "@playwright/test";
import { scanForViolations } from "./axe";
import { addJobAndOpen, login, setSpeak, uniqueName } from "./session";
import { stubMedia } from "./stub-media";

// Say it out loud (feature 3). The switch lives on the shared account, so
// these run one engine at a time after the other specs (playwright.config.ts),
// in order within the file: the sheet pasted by one test is practised by the next.
test.describe.configure({ mode: "serial" });

const PAGES = ["/speak", "/speak/listen", "/speak/words", "/speak/phrases", "/speak/fixes", "/speak/sentences", "/speak/long"];

// A word with no space to break on: the 375 test checks it wraps instead of widening the page.
const LONG_WORD = "interoperability".repeat(4).slice(0, 60);

let slug = "";
let word = "";
// Unbroken tokens in a word's note and in a fix's "said" line, set by the paste test.
let longNote = "";
let longSaid = "";
let fixClean = "";

/** Headless browsers cannot be heard: a played take ends on its own after a moment. */
async function stubPlayback(page: Page) {
  await page.addInitScript(() => {
    HTMLMediaElement.prototype.play = function play(this: HTMLMediaElement) {
      setTimeout(() => this.onended?.(new Event("ended")), 400);
      return Promise.resolve();
    };
  });
}

test("while off, every speak page says it is off and Library shows no card", async ({ page }) => {
  await login(page);
  await setSpeak(page, false);
  for (const path of PAGES) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "Say it out loud is off" }), path).toBeVisible();
  }
  await page.goto("/library");
  await expect(page.getByRole("heading", { name: "Library" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Say it out loud" })).toHaveCount(0);
});

test("Turn on opens Start and the Library card appears", async ({ page }) => {
  await login(page);
  await setSpeak(page, false);
  await page.goto("/speak?from=%2Flibrary");
  await page.getByRole("button", { name: "Turn on" }).click();
  await expect(page.getByRole("heading", { name: "A ten-minute routine" })).toBeVisible();
  await page.goto("/library");
  const card = page.getByRole("region", { name: "Say it out loud" });
  await expect(card).toBeVisible();
  await expect(card).toContainText(/\d+ of \d+ lines clean/);
  await card.getByRole("link", { name: "Open Say it out loud" }).click();
  await expect(page).toHaveURL(/\/speak\?from=%2Flibrary$/);
});

test("a pasted speaking sheet shows its words", async ({ page }, testInfo) => {
  const suffix = Math.random().toString(36).slice(2, 7);
  word = `cadence${suffix}`;
  longNote = `note${suffix}${"abcdefghij".repeat(6)}`;
  longSaid = `said${suffix}${"abcdefghij".repeat(6)}`;
  fixClean = `we were aligned ${suffix}`;
  await login(page);
  await setSpeak(page, true);
  await page.goto("/board");
  slug = await addJobAndOpen(page, uniqueName(testInfo, "Brightwater Labs"), "Speaking Designer");
  await page.goto(`/jobs/${slug}?tab=prep`);
  await page.getByRole("button", { name: "Paste a question bank" }).click();
  const dialog = page.getByRole("dialog", { name: "Paste markdown" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Title").fill("Speaking sheet");
  await dialog.getByRole("combobox", { name: "Kind" }).click();
  await page.getByRole("option", { name: "Speaking sheet", exact: true }).click();
  await dialog
    .getByLabel("Markdown")
    .fill(
      [
        "## Words",
        `- ${LONG_WORD} | ${LONG_WORD.toUpperCase()}`,
        `- ${word} | KAY-dence | A made-up word for this test. ${longNote}`,
        "## Phrases",
        "- Here is what I would do first.",
        "## Fixes",
        `- ${longSaid} -> ${fixClean}`,
      ].join("\n"),
    );
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();

  const row = page.getByRole("region", { name: "Say it out loud" });
  await expect(row).toContainText("Speaking sheet: 2 words, 1 phrase, 1 fix");
  await row.getByRole("link", { name: "Practise out loud" }).click();
  await expect(page).toHaveURL(/\/speak\?from=/);
  await page.getByRole("navigation", { name: "Say it out loud pages" }).getByRole("link", { name: /^Words/ }).click();
  await expect(page).toHaveURL(/\/speak\/words/);
  await expect(page.getByText(word, { exact: true })).toBeVisible();
});

test("a tick survives a reload", async ({ page }) => {
  await login(page);
  await page.goto("/speak/words");
  const tick = page.getByRole("checkbox", { name: `Clean take: ${word}` });
  await expect(tick).not.toBeChecked();
  const saved = page.waitForResponse((r) => r.request().method() === "POST" && r.url().includes("/speak"));
  await tick.check();
  await saved;
  await page.reload();
  await expect(page.getByRole("checkbox", { name: `Clean take: ${word}` })).toBeChecked();
});

test("one at a time moves with the arrow keys and keeps i in the address", async ({ page }) => {
  await login(page);
  await page.goto("/speak/words?view=one&i=1");
  await expect(page.getByText(/^1 of \d+$/)).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByText(/^2 of \d+$/)).toBeVisible();
  await expect(page).toHaveURL(/[?&]i=2(&|$)/);
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByText(/^1 of \d+$/)).toBeVisible();
  await expect(page).toHaveURL(/[?&]i=1(&|$)/);
});

test("Close returns to the job's Prep tab", async ({ page }) => {
  await login(page);
  await page.goto(`/jobs/${slug}?tab=prep`);
  await page.getByRole("region", { name: "Say it out loud" }).getByRole("link", { name: "Practise out loud" }).click();
  await page.getByRole("navigation", { name: "Say it out loud pages" }).getByRole("link", { name: /^Fixes/ }).click();
  await expect(page).toHaveURL(/\/speak\/fixes/);
  await page.getByRole("link", { name: "Close, back to the page you came from" }).click();
  await expect(page).toHaveURL(new RegExp(`/jobs/${slug}\\?tab=prep$`));
});

test("a take records and plays back", async ({ page }) => {
  await stubMedia(page);
  await stubPlayback(page);
  await login(page);
  await page.goto("/speak/words?view=one&i=1");
  const bar = page.getByRole("region", { name: "Record a take" });
  await expect(bar.getByRole("status")).toHaveText("No take yet");
  await bar.getByRole("button", { name: "Record" }).click();
  await expect(bar.getByRole("status")).toHaveText("Recording");
  await bar.getByRole("button", { name: "Stop" }).click();
  await expect(bar.getByRole("status")).toHaveText("Take ready");
  await bar.getByRole("button", { name: "Play" }).click();
  await expect(bar.getByRole("status")).toHaveText("Playing");
  await expect(bar.getByRole("status")).toHaveText("Take ready");
  await expect(bar.getByRole("button", { name: "Record again" })).toBeVisible();
});

test("ticking Clean take in one at a time keeps the take and the place", async ({ page }) => {
  await stubMedia(page);
  await login(page);
  await page.goto("/speak/words?view=one&i=1");
  const bar = page.getByRole("region", { name: "Record a take" });
  await expect(bar).toBeVisible();
  // Next is a round arrow on wide screens and a labelled button on phones.
  await page.getByRole("button", { name: /^Next( word)?$/ }).filter({ visible: true }).first().click();
  await expect(page.getByText(/^2 of \d+$/)).toBeVisible();
  await bar.getByRole("button", { name: "Record" }).click();
  await bar.getByRole("button", { name: "Stop" }).click();
  await expect(bar.getByRole("status")).toHaveText("Take ready");
  const clean = page.getByRole("button", { name: "Clean take" });
  const before = await clean.getAttribute("aria-pressed");
  const after = before === "true" ? "false" : "true";
  // Tick and untick, so the line ends as it started.
  for (const pressed of [after, before ?? "false"]) {
    const saved = page.waitForResponse((r) => r.request().method() === "POST" && r.url().includes("/speak"));
    await clean.click();
    await saved;
    await page.waitForLoadState("networkidle");
    await expect(clean).toHaveAttribute("aria-pressed", pressed);
    await expect(bar.getByRole("status")).toHaveText("Take ready");
    await expect(page.getByText(/^2 of \d+$/)).toBeVisible();
  }
});

/** The page is never wider than the screen. */
async function expectNoSidewaysScroll(page: Page, label: string) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, label).toBeLessThanOrEqual(0);
}

test("at 375 long words, notes and fixes do not scroll the page sideways", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await login(page);
  for (const path of ["/speak/words", "/speak/words?view=one&i=1"]) {
    await page.goto(path);
    await expect(page.getByText(LONG_WORD, { exact: true }).first()).toBeVisible();
    await expectNoSidewaysScroll(page, path);
  }
  await page.goto("/speak/words");
  await expect(page.getByText(longNote)).toBeVisible();
  await expectNoSidewaysScroll(page, "words list with a long note");
  await page.getByRole("link", { name: word, exact: true }).click();
  await expect(page).toHaveURL(/view=one/);
  await expect(page.getByText(longNote)).toBeVisible();
  await expectNoSidewaysScroll(page, "one word with a long note");
  await page.goto("/speak/fixes");
  await expect(page.getByText(longSaid)).toBeVisible();
  await expectNoSidewaysScroll(page, "fixes list with a long said line");
  await page.getByRole("link", { name: fixClean, exact: true }).click();
  await expect(page).toHaveURL(/view=one/);
  await expect(page.getByText(longSaid)).toBeVisible();
  await expectNoSidewaysScroll(page, "one fix");
});

test("axe zero violations on Start, the six pages, one at a time and the entry points while on", async ({ page }, testInfo) => {
  test.setTimeout(180_000);
  await login(page);
  for (const url of [...PAGES, "/speak/words?view=one&i=1", "/library", `/jobs/${slug}?tab=prep`, "/settings#speak"]) {
    await test.step(url, async () => {
      await page.goto(url);
      await scanForViolations(page, `speak ${url}`, testInfo);
    });
  }
});

test("the search popup lists Words while on", async ({ page }) => {
  await login(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Search", exact: true }).first().click();
  await page.getByRole("combobox", { name: "Search jobs, companies and pages" }).fill("Words");
  const option = page.getByRole("option", { name: /Words, Say it out loud/ });
  await expect(option).toBeVisible();
  await option.click();
  await expect(page).toHaveURL(/\/speak\/words\?from=%2Flibrary$/);
});
