import fs from "node:fs";
import path from "node:path";
import { test, expect } from "@playwright/test";
import { renderDebrief } from "@/lib/debrief/render";
import { runCli } from "./cli";
import { latestDebriefIdOfJob } from "./db";
import { debriefJob, fillDoneWhenForm, localDay, openQuickForm, pushDebriefFile } from "./debrief-setup";

// Debriefs that arrive as files through the CLI, with fictional data only.

test("pushing the same debrief as a file after Apply proposes nothing", async ({ page }, testInfo) => {
  test.slow();
  const { slug, configHome } = await debriefJob(page, testInfo);
  await openQuickForm(page, slug);
  await fillDoneWhenForm(page);
  await page.getByRole("button", { name: "Apply 6 changes" }).click();
  await expect(page.getByRole("heading", { name: "Applied 6 changes" })).toBeVisible();

  const body = renderDebrief(
    {
      rating: 4,
      asked: [
        { text: "Tell me about yourself", outcome: "held" },
        { text: "Why Northwind Traders?", outcome: "missed" },
        { text: "What is your notice period?", outcome: "held" },
      ],
      followUps: [{ text: "Send the case study", dueOn: localDay(7) }],
      next: { kind: "next_round", text: "" },
      anything: null,
    },
    { stageLabel: "Recruiter screen" },
  );
  // The same answers again, now with a transcript under them.
  await pushDebriefFile(slug, configHome, testInfo, "Recruiter screen", `${body}\n## Transcript\n\nInterviewer: Tell me about yourself.\n`);

  await page.goto(`/jobs/${slug}?tab=prep`);
  const block = page.getByRole("region", { name: "Debriefs" });
  await expect(block.getByText(/to review/)).toHaveCount(0);
  await expect(block.getByText(/^Applied/)).toBeVisible();
});

test("a pushed debrief with no matching stage asks 'Which interview was this?'", async ({ page }, testInfo) => {
  const { slug, configHome } = await debriefJob(page, testInfo);
  const dir = testInfo.outputPath("debrief-no-stage");
  fs.mkdirSync(dir, { recursive: true });
  const fixture = fs.readFileSync("tests/fixtures/packet/nwl-debrief-round2.md", "utf8");
  // A stage this job does not have, so the push stores the debrief without one.
  fs.writeFileSync(path.join(dir, "nwt-debrief-round2.md"), fixture.replace(/^stage: .*$/m, "stage: Panel chat"));
  const pushed = await runCli(["push", slug, "--dir", dir, "--prefix", "nwt"], { configHome });
  expect(pushed.code, pushed.stderr).toBe(0);

  await page.goto(`/jobs/${slug}/debrief/${await latestDebriefIdOfJob(slug)}`);
  const picker = page.getByRole("region", { name: "Which interview was this?" });
  await expect(picker).toBeVisible();
  await picker.getByLabel("Interview").selectOption({ label: "Recruiter screen" });
  await picker.getByRole("button", { name: "Pick the interview" }).click();
  await expect(picker).toBeHidden();
});
