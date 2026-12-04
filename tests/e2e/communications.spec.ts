import { test, expect, type Page } from "@playwright/test";
import { addJobAndOpen, login, uniqueName } from "./session";

// The Communications tab: the empty state, adding a message through the
// dialog, opening and closing it, editing it and deleting it.

const LONG_URL = `https://portfolio.example/${"case-study-".repeat(18)}end`;

async function openTab(page: Page) {
  await page.getByRole("tab", { name: /^Communications/ }).click();
  await page.waitForURL(/tab=communications/);
}

test("add, open, edit and delete a message", async ({ page }, testInfo) => {
  await login(page);
  await addJobAndOpen(page, uniqueName(testInfo, "Letterbox"), "Comms Designer");
  await openTab(page);
  await expect(page.getByText("No messages for this job yet.", { exact: true })).toBeVisible();
  await expect(page.getByText("To have Claude file one, open a chat connected to the Jobsmith bridge")).toBeVisible();

  await page.getByRole("button", { name: "Add message" }).click();
  const add = page.getByRole("dialog", { name: "Add message" });
  await add.getByRole("button", { name: "Save message" }).click();
  await expect(add.getByText("Write or paste the message.")).toBeVisible();

  await add.getByRole("button", { name: "Sent" }).click();
  await add.getByLabel("Person").fill("Tomas Okafor");
  await add.getByLabel("Subject").fill("Portfolio follow-up");
  await add.getByLabel("Message", { exact: true }).fill(`Thanks for the call today.\n\nThe case study is here: ${LONG_URL}`);
  await add.getByRole("button", { name: "Save message" }).click();
  await expect(add).toBeHidden();

  await expect(page.getByRole("heading", { name: "Portfolio follow-up" })).toBeVisible();
  await expect(page.getByRole("tab", { name: /^Communications/ })).toContainText("1");
  const who = page.getByRole("button", { name: "To Tomas Okafor", exact: true });
  await expect(who).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByText("Added by you on")).toHaveCount(0);

  await who.click();
  await expect(who).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByText("Added by you on")).toBeVisible();
  await page.getByRole("button", { name: "Close message" }).click();
  await expect(who).toHaveAttribute("aria-expanded", "false");
  await expect(who).toBeFocused();

  await who.click();
  await page.getByRole("button", { name: "Edit message to tomas okafor" }).click();
  const edit = page.getByRole("dialog", { name: "Edit message" });
  await expect(edit.getByLabel("Person")).toHaveValue("Tomas Okafor");
  await edit.getByLabel("Subject").fill("Portfolio links");
  await edit.getByRole("button", { name: "Save message" }).click();
  await expect(edit).toBeHidden();
  await expect(page.getByRole("heading", { name: "Portfolio links" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Portfolio follow-up" })).toHaveCount(0);

  const again = page.getByRole("button", { name: "To Tomas Okafor", exact: true });
  if ((await again.getAttribute("aria-expanded")) === "false") await again.click();
  await page.getByRole("button", { name: "Delete message to tomas okafor" }).click();
  await expect(page.getByText("No messages for this job yet.", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Add message" })).toBeFocused();
});

test("at 375 wide a message with a long unbroken address does not scroll the page sideways", async ({ page }, testInfo) => {
  await login(page);
  await addJobAndOpen(page, uniqueName(testInfo, "Narrowcast"), "Comms Designer");
  await page.setViewportSize({ width: 375, height: 812 });
  await openTab(page);
  await page.getByRole("button", { name: "Add message" }).click();
  const add = page.getByRole("dialog", { name: "Add message" });
  await add.getByLabel("Person").fill(LONG_URL.slice(0, 60));
  await add.getByLabel("Subject").fill(LONG_URL);
  await add.getByLabel("Message", { exact: true }).fill(LONG_URL);
  await add.getByRole("button", { name: "Save message" }).click();
  await expect(add).toBeHidden();
  await expect(page.getByRole("heading", { name: LONG_URL })).toBeVisible();
  const width = () => page.evaluate(() => document.documentElement.scrollWidth);
  expect(await width()).toBeLessThanOrEqual(375);
  await page.getByRole("button", { name: /^From / }).click();
  expect(await width()).toBeLessThanOrEqual(375);
});
