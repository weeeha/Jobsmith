import { describe, expect, it } from "vitest";
import { buildDigest, type DigestItem } from "@/lib/notify/digest";

const APP = "https://app.test";
const item = (n: number, over: Partial<DigestItem> = {}): DigestItem => ({
  id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
  roleTitle: `Role ${n}`,
  companyName: "Northwind",
  location: "Berlin",
  fitScore: 82,
  ...over,
});
const many = (count: number, over: Partial<DigestItem> = {}) => Array.from({ length: count }, (_, n) => item(n + 1, over));

describe("buildDigest", () => {
  it("first line is 'Jobsmith: 4 new roles' and the subject is '4 new roles on Jobsmith'; singular for one", () => {
    const four = buildDigest(many(4), APP);
    expect(four.telegramHtml.split("\n")[0]).toBe("Jobsmith: 4 new roles");
    expect(four.text.split("\n")[0]).toBe("Jobsmith: 4 new roles");
    expect(four.subject).toBe("4 new roles on Jobsmith");
    const one = buildDigest(many(1), APP);
    expect(one.telegramHtml.split("\n")[0]).toBe("Jobsmith: 1 new role");
    expect(one.subject).toBe("1 new role on Jobsmith");
    expect(one.count).toBe(1);
  });

  it("lines read 'Role · Company · Location · 82', with the score and location only when present", () => {
    const [a, b] = [buildDigest([item(1)], APP), buildDigest([item(2, { location: null, fitScore: null })], APP)];
    expect(a.text.split("\n")[1]).toBe("Role 1 · Northwind · Berlin · 82");
    expect(a.telegramHtml.split("\n")[1]).toContain("<b>Role 1</b></a> · Northwind · Berlin · 82");
    expect(b.text.split("\n")[1]).toBe("Role 2 · Northwind");
  });

  it("each line links to <APP_URL>/feed?item=<id>", () => {
    const d = buildDigest([item(7)], `${APP}/`);
    expect(d.telegramHtml).toContain('<a href="https://app.test/feed?item=00000000-0000-4000-8000-000000000007">');
    expect(d.html).toContain("https://app.test/feed?item=00000000-0000-4000-8000-000000000007");
    expect(d.text).toContain("Open Feed: https://app.test/feed");
  });

  it("cuts the role at 80 characters", () => {
    const d = buildDigest([item(1, { roleTitle: "R".repeat(200) })], APP);
    const role = /<b>(R+…?)<\/b>/.exec(d.telegramHtml)![1]!;
    expect(role.length).toBeLessThanOrEqual(80);
  });

  it("escapes &, < and > in every value and quotes in attributes", () => {
    const d = buildDigest([item(1, { roleTitle: "<script>x</script> & Co", companyName: 'A "B" <i>', location: "<b>X</b>" })], APP);
    for (const out of [d.telegramHtml, d.html]) {
      expect(out).not.toContain("<script>");
      expect(out).toContain("&lt;script&gt;x&lt;/script&gt; &amp; Co");
      expect(out).toContain("A &quot;B&quot; &lt;i&gt;");
      expect(out).not.toContain("<b>X</b>");
    }
    expect(d.text).toContain("<script>x</script> & Co");
  });

  it("shows at most 10 lines and 'and 3 more' for 13 items", () => {
    const d = buildDigest(many(13), APP);
    const lines = d.telegramHtml.split("\n");
    expect(lines).toHaveLength(1 + 10 + 1);
    expect(lines[lines.length - 1]).toBe("and 3 more");
    expect(d.text).toContain("and 3 more");
    expect(d.count).toBe(13);
  });

  it("stays within 4,096 characters with 200-character names, dropping lines from the end and counting them in 'and N more'", () => {
    const d = buildDigest(many(10, { roleTitle: "R".repeat(200), companyName: "C".repeat(200), location: "L".repeat(200) }), APP);
    expect(d.telegramHtml.length).toBeLessThanOrEqual(4096);
    const last = d.telegramHtml.split("\n").pop()!;
    expect(last).toMatch(/^and \d+ more$/);
    const shown = d.telegramHtml.split("\n").length - 2;
    expect(shown + Number(/\d+/.exec(last)![0])).toBe(10);
  });

  it("carries only the listed fields: no posting text, fit summary or resume text", () => {
    const rich = { ...item(1), postingMd: "SECRET POSTING", fit: { summary: "SECRET SUMMARY" }, resumeMd: "SECRET RESUME" } as DigestItem;
    const d = buildDigest([rich], APP);
    for (const out of [d.text, d.html, d.telegramHtml]) expect(out).not.toMatch(/SECRET/);
  });

  it("plain text lines match the Telegram lines without tags", () => {
    const d = buildDigest(many(3), APP);
    const strip = (s: string) => {
      let prev;
      do {
        prev = s;
        s = s.replace(/<[^>]+>/g, "");
      } while (s !== prev);
      return s;
    };
    expect(d.telegramHtml.split("\n").map(strip).slice(0, 4)).toEqual(d.text.split("\n").slice(0, 4));
  });
});
