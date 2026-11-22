import { env } from "@/lib/env";

// Every link in an email is built from APP_URL. A request's Host header is
// never an input, so a forged header cannot point a reset link elsewhere.
export function linkOn(base: string, path: string, query?: Record<string, string>): string {
  const url = new URL(`${base.replace(/\/+$/, "")}${path.startsWith("/") ? path : `/${path}`}`);
  for (const [key, value] of Object.entries(query ?? {})) url.searchParams.set(key, value);
  return url.toString();
}

export function appLink(path: string, query?: Record<string, string>): string {
  return linkOn(env().APP_URL, path, query);
}
