import type { CarryError, CarryInput, CarryOutcome } from "@/lib/artifacts/carry";

export type { CarryInput };

export type CarryActionResult =
  | { ok: true; status: CarryOutcome["status"]; version: number; href: string }
  | { ok: false; code: CarryError; message: string };
