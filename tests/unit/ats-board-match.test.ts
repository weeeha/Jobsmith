import { describe, expect, it } from "vitest";
import { matchAtsBoardUrl } from "@/lib/intake/ats/match";

describe("matchAtsBoardUrl", () => {
  const cases: Array<[string, unknown]> = [
    ["https://boards.greenhouse.io/northwind", { kind: "greenhouse", org: "northwind", region: "us" }],
    ["https://job-boards.greenhouse.io/northwind", { kind: "greenhouse", org: "northwind", region: "us" }],
    ["https://boards.eu.greenhouse.io/northwind", { kind: "greenhouse", org: "northwind", region: "eu" }],
    ["https://job-boards.eu.greenhouse.io/northwind", { kind: "greenhouse", org: "northwind", region: "eu" }],
    ["https://boards.greenhouse.io/embed/job_board?for=northwind", { kind: "greenhouse", org: "northwind", region: "us" }],
    ["https://boards.greenhouse.io/embed/job_board/js?for=northwind", { kind: "greenhouse", org: "northwind", region: "us" }],
    ["https://jobs.lever.co/northwind", { kind: "lever", org: "northwind", region: "us" }],
    ["https://jobs.eu.lever.co/northwind", { kind: "lever", org: "northwind", region: "eu" }],
    ["https://jobs.ashbyhq.com/northwind", { kind: "ashby", org: "northwind", region: "us" }],
    ["https://boards.greenhouse.io/northwind/jobs/4000000001", { kind: "greenhouse", org: "northwind", region: "us" }],
    ["https://jobs.lever.co/northwind/0b1f2c3d-1111-4222-8333-444455556666", { kind: "lever", org: "northwind", region: "us" }],
  ];
  it.each(cases)("%s", (url, expected) => {
    expect(matchAtsBoardUrl(url)).toEqual(expected);
  });

  const rejects = [
    "https://evil.example/boards.greenhouse.io/northwind",
    "https://boards.greenhouse.io.evil.example/northwind",
    "https://example.com",
    "ftp://boards.greenhouse.io/northwind",
    "https://boards.greenhouse.io/",
    "https://boards.greenhouse.io/embed",
    "not a url",
    "https://jobs.lever.co/",
    "https://jobs.ashbyhq.com/a/b/c",
  ];
  it.each(rejects)("rejects %s", (url) => {
    expect(matchAtsBoardUrl(url)).toBeNull();
  });
});
