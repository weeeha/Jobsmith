import { EventEmitter } from "node:events";
import { describe, expect, it } from "vitest";
import type { Request } from "@playwright/test";
import { QUIET_MS, trackRouterRequests, type RequestEvents } from "../e2e/router-requests";

const main = {};

function fakePage() {
  const events = new EventEmitter();
  const page = { on: (name: string, fn: (r: Request) => void) => events.on(name, fn), mainFrame: () => main } as unknown as RequestEvents;
  return { page, emit: (name: string, value: unknown) => events.emit(name, value) };
}

function request(opts: { method?: string; url: string; nav?: boolean; headers?: Record<string, string> }) {
  return {
    method: () => opts.method ?? "GET",
    url: () => opts.url,
    headers: () => opts.headers ?? {},
    isNavigationRequest: () => opts.nav ?? false,
    frame: () => main,
  } as unknown as Request;
}

const nav = (url: string) => request({ url, nav: true });
const action = (url: string) => request({ method: "POST", url, headers: { "next-action": "00bell" } });
const response = (req: Request) => ({ request: () => req, frame: () => main });

describe("trackRouterRequests", () => {
  // CI, prep-library (WebKit, and once on a branch without these changes): the Create item action
  // finished, the router started its refresh a moment later, and a goto that checked in between
  // aborted that refresh, which Next answers with a full navigation ("interrupted by another
  // navigation"). Settled means quiet for a while, not empty at one instant.
  it("waits out a quiet window after the last request ends", () => {
    const { page, emit } = fakePage();
    let now = 1_000;
    const open = trackRouterRequests(page, () => now);
    const create = action("/library");
    emit("request", create);
    emit("requestfinished", create);
    now = 1_100;
    expect(open()).not.toEqual([]);
    now = 1_000 + QUIET_MS;
    expect(open()).toEqual([]);
  });

  it("is settled at once on a page that has not fetched anything", () => {
    const { page } = fakePage();
    expect(trackRouterRequests(page, () => 5_000)()).toEqual([]);
  });

  it("lists a server action until it finishes", () => {
    const { page, emit } = fakePage();
    let now = 0;
    const open = trackRouterRequests(page, () => now);
    const bell = action("/library");
    emit("request", bell);
    expect(open()).toEqual(["POST /library 00bell"]);
    emit("requestfinished", bell);
    now = QUIET_MS;
    expect(open()).toEqual([]);
  });

  it("leaves out prefetches", () => {
    const { page, emit } = fakePage();
    const open = trackRouterRequests(page);
    emit("request", request({ url: "/board?_rsc=1", headers: { rsc: "1", "next-router-prefetch": "1" } }));
    expect(open()).toEqual([]);
  });

  // CI, prep-library: the old page's bell started while the next page was already loading, the
  // new page replaced it, and the request never reported back, so the following goto waited 15 s.
  it("drops a request the old page starts while the next page loads", () => {
    const { page, emit } = fakePage();
    const open = trackRouterRequests(page);
    const next = nav("/library?kind=fact");
    emit("request", next);
    emit("request", action("/library?q=paper"));
    emit("response", response(next));
    emit("framenavigated", main);
    expect(open()).toEqual([]);
  });

  it("still waits for the new page's own requests", () => {
    const { page, emit } = fakePage();
    const open = trackRouterRequests(page);
    const next = nav("/library");
    emit("request", next);
    emit("response", response(next));
    emit("framenavigated", main);
    emit("request", action("/library"));
    expect(open()).toEqual(["POST /library 00bell"]);
  });

  it("tracks again after a navigation that fails", () => {
    const { page, emit } = fakePage();
    const open = trackRouterRequests(page);
    const next = nav("/library");
    emit("request", next);
    emit("requestfailed", next);
    emit("request", action("/library"));
    expect(open()).toEqual(["POST /library 00bell"]);
  });
});
