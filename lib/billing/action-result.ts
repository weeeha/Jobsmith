// What the billing server actions hand to the page: an address to go to, or a sentence.
export type UrlResult = { ok: true; url: string } | { ok: false; message: string };
export type PlanReading = { plan: import("./plans").PlanName; status: string };
