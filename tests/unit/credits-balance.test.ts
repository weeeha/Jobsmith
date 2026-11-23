import { describe, expect, it } from "vitest";
import { balanceTone, totalCredits, type Balance } from "@/lib/credits/balance";

const base: Balance = { allowance: 412, bonus: 0, periodAllowance: 600, periodEnd: null, plan: "standard", suspended: false };

describe("balanceTone", () => {
  it("is normal above 20 percent of the period allowance", () => {
    expect(balanceTone(base)).toBe("normal");
    expect(balanceTone({ ...base, allowance: 120 })).toBe("normal");
  });

  it("warns below 20 percent", () => {
    expect(balanceTone({ ...base, allowance: 100 })).toBe("warning");
    expect(balanceTone({ ...base, allowance: 119 })).toBe("warning");
  });

  it("warns when nothing is left, and not when only bonus is left on a plan with no allowance", () => {
    expect(balanceTone({ ...base, allowance: 0, bonus: 0, periodAllowance: 0 })).toBe("warning");
    expect(balanceTone({ ...base, allowance: 0, bonus: 25, periodAllowance: 0 })).toBe("normal");
  });
});

describe("totalCredits", () => {
  it("adds the allowance and the bonus", () => {
    expect(totalCredits({ allowance: 412, bonus: 25 })).toBe(437);
  });
});
