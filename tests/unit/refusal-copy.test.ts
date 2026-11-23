import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CAP_GLOBAL_MESSAGE, refusalMessage, type RefusalCode } from "@/lib/credits/refusal";
import { START_MESSAGES } from "@/lib/generate/messages";
import { QUOTA_MESSAGE } from "@/lib/quota/messages";

const CODES: RefusalCode[] = ["suspended", "cap_task_day", "cap_day", "cap_global", "no_credits", "quota_storage"];

describe("refusalMessage", () => {
  it("says the global pause character for character", () => {
    expect(refusalMessage("cap_global")).toBe("Writing is paused for everyone until 00:00 UTC");
    expect(CAP_GLOBAL_MESSAGE).toBe(refusalMessage("cap_global"));
    expect(START_MESSAGES.cap_global).toBe(CAP_GLOBAL_MESSAGE);
  });

  it("names today for the task cap and the plan's limit for the day cap", () => {
    expect(refusalMessage("cap_task_day")).toContain("today");
    expect(refusalMessage("cap_day", { dailyCap: 40 })).toContain("40 credits");
    expect(refusalMessage("cap_day")).toContain("today");
  });

  it("points a suspended account to the contact address when it has one", () => {
    expect(refusalMessage("suspended", { contactEmail: "help@northwind.example" })).toContain("help@northwind.example");
    expect(refusalMessage("suspended")).toContain("support");
  });

  it("uses the quota sentence for a full account", () => {
    expect(refusalMessage("quota_storage")).toBe(QUOTA_MESSAGE);
  });

  it("holds no exclamation mark and no em dash in any message", () => {
    for (const code of CODES) {
      expect(refusalMessage(code, { contactEmail: "a@b.example", dailyCap: 40 })).not.toMatch(/[!—]/);
    }
  });
});

// Principle 13: everything without a model works at zero credits. The board, the
// job page, paste, manual add, export and delete never read the meter or the
// balance; only the Write dialogs, the fit card, add job's extraction, the
// resume reader and the audio panel do.
describe("what works at zero credits", () => {
  const root = path.resolve(__dirname, "../..");
  const read = (p: string) => fs.readFileSync(path.join(root, p), "utf8");

  it("the board and the job page components never import the meter", () => {
    for (const dir of ["components/board", "components/job"]) {
      for (const file of fs.readdirSync(path.join(root, dir))) {
        if (!file.endsWith(".tsx")) continue;
        const source = read(`${dir}/${file}`);
        expect(source, `${dir}/${file}`).not.toMatch(/credits\/meter|credits\/balance|credits\/ledger/);
      }
    }
  });

  it("paste, document edit, export and delete never reserve credits", () => {
    for (const file of ["lib/artifacts/paste.ts", "lib/artifacts/edit.ts", "lib/export/collect.ts", "lib/account/delete.ts"]) {
      expect(read(file), file).not.toMatch(/\.reserve\(|getMeter|dbMeter/);
    }
  });
});
