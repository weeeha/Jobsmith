import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped } from "@/lib/db/scoped";
import { seedOpportunity, stageIdsByKind } from "../helpers/opportunity-fixture";
import { addPersonToOpportunity, updateLinkedPerson, unlinkPerson, addPersonToCompany, updateCompanyPerson, removeCompanyPerson } from "@/lib/people";
import { expectOk, expectFail } from "../helpers/result";

describe("addPersonToOpportunity", () => {
  it("creates a person under the opportunity's company and links it", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "owner@example.com");
      const s = scoped(db, user.id);
      const { id } = await seedOpportunity(s);
      const opportunity = await s.opportunity.getById(id);

      const result = expectOk(
        await addPersonToOpportunity(s, id, { name: "Priya Raman", role: "recruiter", email: "priya@example.com" }),
      );

      const person = await s.person.getById(result.personId);
      expect(person?.companyId).toBe(opportunity!.companyId);
      const links = await s.opportunityPerson.listForOpportunity(id);
      expect(links).toHaveLength(1);
      expect(links[0].linkId).toBe(result.linkId);
      expect(links[0].role).toBe("recruiter");
    } finally {
      await close();
    }
  });

  it("accepts a stageId that belongs to this opportunity and rejects one that does not", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "owner2@example.com");
      const s = scoped(db, user.id);
      const first = await seedOpportunity(s, { roleTitle: "Product Designer" });
      const second = await seedOpportunity(s, { roleTitle: "Staff Designer" });
      const firstStages = await stageIdsByKind(s, first.id);
      const secondStages = await stageIdsByKind(s, second.id);

      const result = expectOk(
        await addPersonToOpportunity(s, first.id, {
          name: "Priya Raman",
          role: "interviewer",
          stageId: firstStages.recruiter_screen,
        }),
      );
      const links = await s.opportunityPerson.listForOpportunity(first.id);
      expect(links.find((l) => l.linkId === result.linkId)?.stageId).toBe(firstStages.recruiter_screen);

      expectFail(
        await addPersonToOpportunity(s, first.id, {
          name: "Someone Else",
          role: "interviewer",
          stageId: secondStages.recruiter_screen,
        }),
        "invalid",
      );
    } finally {
      await close();
    }
  });

  it("rejects invalid input and a wrong-tenant opportunity", async () => {
    const { db, close } = await makeTestDb();
    try {
      const alice = await createTestUser(db, "alice@example.com");
      const bob = await createTestUser(db, "bob@example.com");
      const a = scoped(db, alice.id);
      const b = scoped(db, bob.id);
      const { id } = await seedOpportunity(a);
      expectFail(await addPersonToOpportunity(a, id, { name: "  ", role: "recruiter" }), "invalid");
      expectFail(await addPersonToOpportunity(b, id, { name: "Someone", role: "recruiter" }), "not_found");
    } finally {
      await close();
    }
  });
});

describe("updateLinkedPerson and unlinkPerson", () => {
  it("updates the person and the link's role and stage", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "owner3@example.com");
      const s = scoped(db, user.id);
      const { id } = await seedOpportunity(s);
      const created = expectOk(await addPersonToOpportunity(s, id, { name: "Priya Raman", role: "recruiter" }));

      expectOk(
        await updateLinkedPerson(s, id, created.linkId, {
          name: "Priya Raman-Singh",
          role: "hiring_manager",
        }),
      );

      const person = await s.person.getById(created.personId);
      expect(person?.name).toBe("Priya Raman-Singh");
      const links = await s.opportunityPerson.listForOpportunity(id);
      expect(links.find((l) => l.linkId === created.linkId)?.role).toBe("hiring_manager");
    } finally {
      await close();
    }
  });

  it("rejects an unknown link, invalid input, and unlinks a real one", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "owner4@example.com");
      const s = scoped(db, user.id);
      const { id } = await seedOpportunity(s);
      const created = expectOk(await addPersonToOpportunity(s, id, { name: "Priya Raman", role: "recruiter" }));

      expectFail(
        await updateLinkedPerson(s, id, "00000000-0000-0000-0000-000000000000", { name: "X", role: "recruiter" }),
        "not_found",
      );
      expectFail(await updateLinkedPerson(s, id, created.linkId, { name: "  ", role: "recruiter" }), "invalid");

      expectOk(await unlinkPerson(s, id, created.linkId));
      expect(await s.opportunityPerson.listForOpportunity(id)).toEqual([]);
      expectFail(await unlinkPerson(s, id, created.linkId), "not_found");
    } finally {
      await close();
    }
  });

  // The person dialog has no separate "clear" control either, same as Edit
  // details/Edit company - a blank optional field is
  // sent as `null` and clears the column. name and role stay required.
  it("stores null for title and email when sent as null, clearing them, but still rejects a blank name", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "clearer3@example.com");
      const s = scoped(db, user.id);
      const { id } = await seedOpportunity(s);
      const created = expectOk(
        await addPersonToOpportunity(s, id, {
          name: "Priya Raman",
          role: "recruiter",
          title: "Recruiter Lead",
          email: "priya@example.com",
        }),
      );

      expectOk(
        await updateLinkedPerson(s, id, created.linkId, {
          name: "Priya Raman",
          role: "recruiter",
          title: null,
          email: null,
        }),
      );

      const person = await s.person.getById(created.personId);
      expect(person?.title).toBeNull();
      expect(person?.email).toBeNull();

      expectFail(await updateLinkedPerson(s, id, created.linkId, { name: "", role: "recruiter" }), "invalid");
    } finally {
      await close();
    }
  });

  it("returns not_found for user B on user A's link", async () => {
    const { db, close } = await makeTestDb();
    try {
      const alice = await createTestUser(db, "alice2@example.com");
      const bob = await createTestUser(db, "bob2@example.com");
      const a = scoped(db, alice.id);
      const b = scoped(db, bob.id);
      const { id } = await seedOpportunity(a);
      const created = expectOk(await addPersonToOpportunity(a, id, { name: "Priya Raman", role: "recruiter" }));
      expectFail(await updateLinkedPerson(b, id, created.linkId, { name: "X", role: "recruiter" }), "not_found");
      expectFail(await unlinkPerson(b, id, created.linkId), "not_found");
    } finally {
      await close();
    }
  });
});

describe("people at company level", () => {
  async function setup() {
    const { db, close } = await makeTestDb();
    const s = scoped(db, (await createTestUser(db, `cpeople-${crypto.randomUUID()}@example.com`)).id);
    const { id: opportunityId } = await seedOpportunity(s);
    const companyId = (await s.opportunity.getById(opportunityId))!.companyId;
    return { db, close, s, opportunityId, companyId };
  }

  it("addPersonToCompany creates a person with no job link", async () => {
    const { s, close, companyId } = await setup();
    try {
      const { personId } = expectOk(await addPersonToCompany(s, companyId, { name: "Priya Raman", title: "Recruiter" }));
      expect(await s.person.getById(personId)).toMatchObject({ companyId, name: "Priya Raman", title: "Recruiter" });
      expect(await s.opportunityPerson.countForPerson(personId)).toBe(0);
    } finally {
      await close();
    }
  });

  it("updateCompanyPerson changes name, title, links and notes of any person at the company, linked or not, and leaves their job links untouched", async () => {
    const { s, close, companyId, opportunityId } = await setup();
    try {
      const linked = expectOk(await addPersonToOpportunity(s, opportunityId, { name: "Sam Lee", role: "interviewer" }));
      const person = (await s.opportunityPerson.listForOpportunity(opportunityId)).find((l) => l.person.name === "Sam Lee")!.person;
      expectOk(
        await updateCompanyPerson(s, companyId, person.id, {
          name: "Sam K. Lee",
          title: "Design lead",
          linkedinUrl: "https://www.linkedin.com/in/sam-lee",
          email: "sam@acme.example",
          notesMd: "Friendly.",
        }),
      );
      expect(await s.person.getById(person.id)).toMatchObject({ name: "Sam K. Lee", title: "Design lead", email: "sam@acme.example", notesMd: "Friendly." });
      const links = await s.opportunityPerson.listForOpportunity(opportunityId);
      expect(links.find((l) => l.person.id === person.id)?.role).toBe("interviewer");
      expect(linked).toBeTruthy();
    } finally {
      await close();
    }
  });

  it("removeCompanyPerson deletes an unlinked person; a person linked to a job returns linked 'Unlink this person from the job on its People tab first.' and deletes nothing", async () => {
    const { s, close, companyId, opportunityId } = await setup();
    try {
      const { personId } = expectOk(await addPersonToCompany(s, companyId, { name: "Jordan Park" }));
      expectOk(await removeCompanyPerson(s, companyId, personId));
      expect(await s.person.getById(personId)).toBeNull();
      expectOk(await addPersonToOpportunity(s, opportunityId, { name: "Sam Lee", role: "other" }));
      const sam = (await s.opportunityPerson.listForOpportunity(opportunityId)).find((l) => l.person.name === "Sam Lee")!.person;
      expect(await removeCompanyPerson(s, companyId, sam.id)).toEqual({
        ok: false,
        code: "linked",
        message: "Unlink this person from the job on its People tab first.",
      });
      expect(await s.person.getById(sam.id)).not.toBeNull();
    } finally {
      await close();
    }
  });

  it("a person of another company or another user is not_found", async () => {
    const { db, s, close, companyId } = await setup();
    try {
      const other = await s.company.insert({ name: "Contoso", nameKey: "contoso" });
      const { personId } = expectOk(await addPersonToCompany(s, other.id, { name: "Jordan Park" }));
      expectFail(await updateCompanyPerson(s, companyId, personId, { name: "X" }), "not_found");
      expectFail(await removeCompanyPerson(s, companyId, personId), "not_found");
      const b = scoped(db, (await createTestUser(db, "cpeople-b@example.com")).id);
      expectFail(await addPersonToCompany(b, companyId, { name: "Intruder" }), "not_found");
      expectFail(await updateCompanyPerson(b, other.id, personId, { name: "X" }), "not_found");
      expectFail(await removeCompanyPerson(b, other.id, personId), "not_found");
    } finally {
      await close();
    }
  });

  it("an invalid email or LinkedIn link returns invalid with the schema's message", async () => {
    const { s, close, companyId } = await setup();
    try {
      expect(await addPersonToCompany(s, companyId, { name: "Priya", email: "not-an-email" })).toEqual({
        ok: false,
        code: "invalid",
        message: "Enter a real email address.",
      });
      expect(await addPersonToCompany(s, companyId, { name: "Priya", linkedinUrl: "linkedin" })).toMatchObject({
        code: "invalid",
        message: "Enter a link that starts with http or https.",
      });
    } finally {
      await close();
    }
  });
});
