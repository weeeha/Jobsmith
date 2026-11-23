import robotsParser from "robots-parser";
import type { GuardedFetch } from "@/lib/intake/fetch-guard";
import { FEED_USER_AGENT, TIMING } from "./values";

export const ROBOTS_TOKEN = "Jobsmith";
export const ROBOTS_MAX_BYTES = 500 * 1024;

export type RobotsOutcome =
  | { kind: "allowed" | "disallowed"; checkedAt: Date; requests: number }
  | { kind: "retry"; requests: number };

export type RobotsDeps = {
  fetch: GuardedFetch;
  now: Date;
  previous: { checkedAt: Date | null; allowed: boolean | null };
  signal?: AbortSignal;
};

// RFC 9309: a 4xx answer (or a body that is not a robots file) allows everything;
// a 5xx, a timeout or any other failure means "unreachable", and the scan is
// skipped and tried again at the next one. A 429 is read as unreachable too, not
// as a 4xx: the site is asking to be left alone for now.
export async function checkRobots(url: string, deps: RobotsDeps): Promise<RobotsOutcome> {
  const { checkedAt, allowed } = deps.previous;
  if (checkedAt !== null && allowed !== null && deps.now.getTime() - checkedAt.getTime() < TIMING.robotsRecheckMs) {
    return { kind: allowed ? "allowed" : "disallowed", checkedAt, requests: 0 };
  }
  if (!URL.canParse(url)) return { kind: "retry", requests: 0 };
  const robotsUrl = new URL("/robots.txt", url).toString();
  const response = await deps.fetch(robotsUrl, {
    accept: "text",
    maxBytes: ROBOTS_MAX_BYTES,
    headers: { "user-agent": FEED_USER_AGENT },
    signal: deps.signal,
  });
  if (!response.ok) {
    const fourXx = response.code === "not_found" || (response.code === "http_error" && (response.status ?? 0) >= 400 && (response.status ?? 0) < 500);
    // Served as something other than text (an app shell answering every path): there are no rules.
    if (fourXx || response.code === "unsupported_type") return { kind: "allowed", checkedAt: deps.now, requests: 1 };
    return { kind: "retry", requests: 1 };
  }
  const robots = robotsParser(robotsUrl, response.data.body);
  const verdict = robots.isAllowed(url, ROBOTS_TOKEN);
  // undefined: the URL is not on the robots file's own origin; treated as allowed.
  return { kind: verdict === false ? "disallowed" : "allowed", checkedAt: deps.now, requests: 1 };
}
