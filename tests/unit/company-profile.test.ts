import { describe, expect, it } from "vitest";

import type { CompanyOverview } from "@/lib/companies/overview";
import type { CompanyPageData } from "@/lib/companies/page";
import { buildCompanyProfile, companyRole, websiteHref } from "@/lib/companies/profile";
import type { ArtifactMeta } from "@/lib/db/scoped";

const day = (d: number) => new Date(Date.UTC(2026, 10, d, 12));

function overview(partial: Partial<CompanyOverview> = {}): CompanyOverview {
  return {
    id: "c1",
    name: "Acme Robotics",
    logoUrl: null,
    summary: null,
    facts: [],
    company: { id: "c1", name: "Acme Robotics" },
    jobs: [],
    research: [],
    tracking: null,
    ...partial,
  };
}

type Page = Pick<CompanyPageData, "company" | "jobs" | "people" | "documents">;
function page(partial: { company?: Partial<Page["company"]>; jobs?: Page["jobs"]; people?: Page["people"]; documents?: Page["documents"] } = {}): Page {
  return {
    company: { id: "c1", name: "Acme Robotics", domain: null, notesMd: null, ...partial.company } as Page["company"],
    jobs: partial.jobs ?? [],
    people: partial.people ?? [],
    documents: partial.documents ?? [],
  };
}

function item(partial: { id: string; roleTitle?: string; state?: "new" | "seen" | "saved" | "dismissed" | "expired"; fitScore?: number | null; firstSeenAt?: Date; goneAt?: Date | null; duplicateOfId?: string | null; location?: string | null }) {
  return {
    roleTitle: "Product Designer",
    location: null,
    firstSeenAt: day(1),
    state: "new" as const,
    goneAt: null,
    duplicateOfId: null,
    fitScore: null,
    ...partial,
  };
}

function person(id: string, name: string, roles: ("recruiter" | "hiring_manager" | "interviewer" | "referrer" | "other")[], extra: Record<string, unknown> = {}): Page["people"][number] {
  return {
    person: { id, name, title: null, linkedinUrl: null, email: null, notesMd: null, ...extra } as Page["people"][number]["person"],
    jobs: roles.map((role, index) => ({ slug: `job-${index}`, roleTitle: "Role", role })),
  };
}

function doc(key: string, kind: string, updatedAt: Date): ArtifactMeta {
  return { id: key, key, title: `Title of ${key}`, kind, stageId: null, companyId: "c1", opportunityId: null, version: 1, contentHash: "h", sourceHash: null, origin: "pushed", editedAt: null, sentAt: null, createdAt: updatedAt, updatedAt } as ArtifactMeta;
}

describe("companyRole", () => {
  it("picks the role of the person who decides over the one who helps", () => {
    expect(companyRole(["interviewer", "recruiter"])).toBe("recruiter");
    expect(companyRole(["other", "referrer", "hiring_manager"])).toBe("hiring_manager");
    expect(companyRole(["other"])).toBe("other");
  });

  it("is null for a person on no job", () => {
    expect(companyRole([])).toBeNull();
  });
});

describe("websiteHref", () => {
  it("turns a bare domain into an https link and keeps a full address", () => {
    expect(websiteHref("acme-robotics.example")).toBe("https://acme-robotics.example/");
    expect(websiteHref("  http://acme-robotics.example/about ")).toBe("http://acme-robotics.example/about");
  });

  it("is null for nothing, for text that is not an address and for other schemes", () => {
    expect(websiteHref(null)).toBeNull();
    expect(websiteHref("   ")).toBeNull();
    expect(websiteHref("not a site")).toBeNull();
    expect(websiteHref("https://")).toBeNull();
  });
});

describe("buildCompanyProfile", () => {
  it("open roles are the new and seen items still listed, without duplicates, best fit first then newest", () => {
    const profile = buildCompanyProfile(
      overview(),
      page(),
      [
        item({ id: "unscored-old", firstSeenAt: day(2) }),
        item({ id: "unscored-new", firstSeenAt: day(9), state: "seen" }),
        item({ id: "mixed", fitScore: 62 }),
        item({ id: "good", fitScore: 84, state: "seen", location: "Remote" }),
        item({ id: "weak", fitScore: 20 }),
        item({ id: "gone", goneAt: day(5) }),
        item({ id: "saved", state: "saved" }),
        item({ id: "dismissed", state: "dismissed" }),
        item({ id: "copy", duplicateOfId: "good" }),
      ],
      70,
    );
    expect(profile.openRoles.map((role) => role.id)).toEqual(["good", "mixed", "weak", "unscored-new", "unscored-old"]);
    expect(profile.openRoles[0]).toMatchObject({ isNew: false, location: "Remote", fit: { score: 84, band: "good" } });
    expect(profile.openRoles[1].fit).toEqual({ score: 62, band: "mixed" });
    expect(profile.openRoles[2].fit).toEqual({ score: 20, band: "weak" });
    expect(profile.openRoles[3]).toMatchObject({ isNew: false, fit: null });
    expect(profile.openRoles[4]).toMatchObject({ isNew: true, fit: null });
  });

  it("bands follow the user's own threshold", () => {
    const at = (threshold: number) => buildCompanyProfile(overview(), page(), [item({ id: "a", fitScore: 62 })], threshold).openRoles[0].fit?.band;
    expect(at(60)).toBe("good");
    expect(at(70)).toBe("mixed");
    expect(at(90)).toBe("weak");
  });

  it("jobs keep the page order and say whether each is closed", () => {
    const profile = buildCompanyProfile(
      overview(),
      page({
        jobs: [
          { slug: "staff", roleTitle: "Staff Product Designer", status: "active", stageLabel: "Applied", addedAt: day(1), appliedAt: day(3), lastActivityAt: day(3) },
          { slug: "old", roleTitle: "Product Designer", status: "closed", stageLabel: "Closed · Rejected", addedAt: day(1), appliedAt: null, lastActivityAt: null },
        ],
      }),
      [],
      70,
    );
    expect(profile.jobs).toEqual([
      { slug: "staff", roleTitle: "Staff Product Designer", stageLabel: "Applied", closed: false, addedAt: day(1), appliedAt: day(3) },
      { slug: "old", roleTitle: "Product Designer", stageLabel: "Closed · Rejected", closed: true, addedAt: day(1), appliedAt: null },
    ]);
  });

  it("people carry one company-level role, their note and their profile link", () => {
    const profile = buildCompanyProfile(
      overview(),
      page({
        people: [
          person("p1", "Dana Okafor", ["interviewer", "hiring_manager"], { title: "Design Lead", notesMd: "  Prefers short case studies.  ", linkedinUrl: "https://example.com/dana" }),
          person("p2", "Sam Reyes", []),
        ],
      }),
      [],
      70,
    );
    expect(profile.people).toEqual([
      { id: "p1", name: "Dana Okafor", title: "Design Lead", role: "hiring_manager", notesMd: "Prefers short case studies.", linkedinUrl: "https://example.com/dana" },
      { id: "p2", name: "Sam Reyes", title: null, role: null, notesMd: null, linkedinUrl: null },
    ]);
  });

  it("research lists the company's research documents that have a job to open them from", () => {
    const profile = buildCompanyProfile(
      overview({ research: [{ key: "research", title: "Company research", jobSlug: "staff" }] }),
      page({ documents: [doc("research", "research", day(26)), doc("orphan", "research", day(20))] }),
      [],
      70,
    );
    expect(profile.research).toEqual([{ key: "research", title: "Title of research", updatedAt: day(26), jobSlug: "staff" }]);
  });

  it("carries the website as a link, trims the notes and keeps the overview", () => {
    const o = overview({ summary: "Builds warehouse robots." });
    const profile = buildCompanyProfile(o, page({ company: { domain: "acme-robotics.example", notesMd: "  Met their design lead.\n" } }), [], 70);
    expect(profile.overview).toBe(o);
    expect(profile.websiteUrl).toBe("https://acme-robotics.example/");
    expect(profile.notesMd).toBe("Met their design lead.");
    expect(buildCompanyProfile(o, page({ company: { notesMd: "   " } }), [], 70).notesMd).toBeNull();
  });
});
