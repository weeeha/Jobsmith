import type { Db } from "@/lib/db/client";
import { ok, type Result } from "@/lib/result";
import type { MeteredTask } from "./costs";

export type MeterError = "suspended" | "cap_task_day" | "cap_day" | "cap_global" | "no_credits";
export type Reservation = { reservationId: string; credits: number };
export type ReserveInput = {
  userId: string;
  task: MeteredTask;
  units?: number;
  generationId?: string | null;
  now: Date;
};
export type RefundInput = {
  userId: string;
  ref: { reservationId: string } | { generationId: string };
  // Credits actually used by a partly finished run (a TTS batch); the rest returns.
  keepCredits?: number;
  now: Date;
};

// Every method takes the caller's database handle, so a reservation can run in
// the same transaction as the row it pays for.
export interface Meter {
  reserve(db: Db, input: ReserveInput): Promise<Result<Reservation, MeterError>>;
  refund(db: Db, input: RefundInput): Promise<Result<{ refunded: number }, "not_found">>;
}

// Allows everything and writes nothing: a self-hosted copy, and every copy
// until the credit tables exist.
export const freeMeter: Meter = {
  async reserve() {
    return ok({ reservationId: "free", credits: 0 });
  },
  async refund() {
    return ok({ refunded: 0 });
  },
};

// The database meter replaces this in the credits milestone.
export function getMeter(): Meter {
  return freeMeter;
}
