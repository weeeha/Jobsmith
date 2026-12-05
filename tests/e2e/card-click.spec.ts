import { test, expect } from "@playwright/test";
import { expectEmptyAreaOpens } from "./row-actions";
import { addJobAndOpen, createLibraryItem, login, uniqueName } from "./session";

// Design rule (2026-12-04): every card and list row is one click target that
// opens its item, not only its title. Each check clicks a blank point of a
// row, away from any text or control, and expects the item to open.

test("a click on a card's or row's empty area opens it: Board, Table, Library", async ({ page }, testInfo) => {
  await login(page);
  const company = uniqueName(testInfo, "Clickwell");
  const role = "Card Click Designer";
  await page.goto("/board");
  const slug = await addJobAndOpen(page, company, role);
  const jobUrl = new RegExp(`/jobs/${slug}(\\?|$)`);
  const titleLink = (name: string) => page.getByRole("link", { name, exact: true }).filter({ visible: true });

  // Board: the desktop card, or the phone's list row.
  await page.goto("/board");
  const card = titleLink(`${role} at ${company}`).locator("xpath=ancestor::*[contains(concat(' ', @class, ' '), ' group/card ')][1]");
  await expectEmptyAreaOpens(page, card, jobUrl, "Board card");

  // Table: a click on any plain cell of the row.
  await page.goto("/board/table");
  await expectEmptyAreaOpens(page, page.getByRole("row").filter({ has: titleLink(`${role} at ${company}`) }), jobUrl, "Table row");

  // Library: the item's row.
  const title = uniqueName(testInfo, "Card click story");
  const id = await createLibraryItem(page, title);
  await page.goto("/library");
  await expectEmptyAreaOpens(page, page.getByRole("listitem").filter({ has: titleLink(title) }), new RegExp(`/library/${id}$`), "Library row");
});

test("the row's one link is named for the job and keeps keyboard focus", async ({ page }, testInfo) => {
  await login(page);
  const company = uniqueName(testInfo, "Focuswell");
  const role = "Focus Designer";
  await page.goto("/board");
  await addJobAndOpen(page, company, role);
  await page.goto("/board/table");
  const link = page.getByRole("link", { name: `${role} at ${company}`, exact: true });
  await expect(link).toHaveCount(1);
  await link.focus();
  await expect(link).toBeFocused();
  // The row itself is not a tab stop: only its links and actions are.
  await expect(page.getByRole("row").filter({ has: link })).not.toHaveAttribute("tabindex");
});
