import { test, expect } from "@playwright/test";
import { addJobAndOpen, login, uniqueName } from "./session";

// Keyboard-only board: a digit moves the focused card, c opens Close, and the
// card's Move to menu works with Enter and the arrow keys. The phone layout
// is a list with a Move to sheet, covered by pipeline-phone.spec.ts, so the
// digit keys are not exercised there.

test("digits move the focused card to the column of that digit, c opens Close, Move to works with Enter and arrows, and focus lands on the moved card", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name === "phone", "the phone board is a list; its keys are not the desktop ones");
  await login(page);

  const company = uniqueName(testInfo, "Harbour Freight");
  const role = "Product Designer";
  const cardName = `${role} at ${company}`;
  await page.getByRole("button", { name: "Add job" }).click();
  const addDialog = page.getByRole("dialog", { name: "Add a job" });
  await addDialog.getByLabel("Company").fill(company);
  await addDialog.getByLabel("Role").fill(role);
  await addDialog.getByRole("button", { name: "Add job" }).click();
  await expect(addDialog).toBeHidden();

  const card = page.getByRole("link", { name: cardName });
  await card.focus();

  await test.step("a digit moves it to that column and focus follows", async () => {
    await page.keyboard.press("2");
    await expect(page.getByText(`Moved ${cardName} to Applied.`)).toBeAttached();
    await expect(card).toBeFocused();
    await expect(page.getByRole("region", { name: /^Applied,/ }).getByRole("link", { name: cardName })).toBeVisible();

    await page.keyboard.press("4");
    await expect(page.getByText(`Moved ${cardName} to Hiring manager.`)).toBeAttached();
    await expect(card).toBeFocused();
    await expect(page.getByRole("region", { name: /^Hiring manager,/ }).getByRole("link", { name: cardName })).toBeVisible();
  });

  await test.step("Move to opens with Enter, arrows choose, Enter confirms, and focus lands on the card", async () => {
    const trigger = page.getByRole("button", { name: `Move ${cardName}` });
    await trigger.focus();
    await page.keyboard.press("Enter");
    const menu = page.getByRole("menu");
    await expect(menu).toBeVisible();

    // Arrow down until "Offer", the seventh column, is the highlighted item.
    // WebKit moves focus a moment after the key press, so each press waits for
    // the highlighted item to change before reading it.
    const highlighted = () =>
      page.evaluate(() => {
        const item = document.querySelector('[role="menuitem"][data-highlighted]') ?? document.activeElement;
        return item?.textContent?.trim() ?? "";
      });
    let reached = false;
    let previous = await highlighted();
    for (let i = 0; i < 12 && !reached; i += 1) {
      await page.keyboard.press("ArrowDown");
      await expect.poll(highlighted, { timeout: 2000 }).not.toBe(previous).catch(() => undefined);
      previous = await highlighted();
      reached = previous === "Offer";
    }
    expect(reached, "ArrowDown never reached Offer").toBe(true);
    await page.keyboard.press("Enter");

    await expect(menu).toBeHidden();
    await expect(page.getByText(`Moved ${cardName} to Offer.`)).toBeAttached();
    await expect(card).toBeFocused();
    await expect(page.getByRole("region", { name: /^Offer,/ }).getByRole("link", { name: cardName })).toBeVisible();
  });

  await test.step("c opens Close, Escape closes it and focus returns to the card", async () => {
    await page.keyboard.press("c");
    const closeDialog = page.getByRole("dialog", { name: "Close this job" });
    await expect(closeDialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(closeDialog).toBeHidden();
    await expect(card).toBeFocused();
  });
});

test("the board can be reached and a job opened with the keyboard alone", async ({ page }, testInfo) => {
  await login(page);
  const company = uniqueName(testInfo, "Quayside Labs");
  const slug = await addJobAndOpen(page, company, "Design Lead");
  await page.goto("/board");
  const card = page.getByRole("link", { name: `Design Lead at ${company}` });
  await card.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/jobs/${slug}$`));
});
