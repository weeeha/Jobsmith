// Small helpers for the call sites that reserve before a model call and refund
// when it fails. A missing meter means freeMeter: nothing is reserved.
import type { Db } from "@/lib/db/client";
import type { MeteredTask } from "./costs";
import type { Meter, MeterError, Reservation } from "./meter";

export type ReserveOutcome =
  | { kind: "ok"; reservation: Reservation | null }
  | { kind: "refused"; code: MeterError };

export async function reserveFor(
  metering: { meter?: Meter; db?: Db } | undefined,
  input: { userId: string; task: MeteredTask; units?: number; now: Date },
): Promise<ReserveOutcome> {
  if (!metering?.meter || !metering.db) return { kind: "ok", reservation: null };
  const result = await metering.meter.reserve(metering.db, input);
  if (!result.ok) return { kind: "refused", code: result.code };
  return { kind: "ok", reservation: result.data };
}

/** Returns a reservation after a failed call. Never throws: the failure it follows is the news. */
export async function refundFor(
  metering: { meter?: Meter; db?: Db } | undefined,
  reservation: Reservation | null,
  input: { userId: string; keepCredits?: number; now: Date },
): Promise<void> {
  if (!reservation || !metering?.meter || !metering.db) return;
  try {
    await metering.meter.refund(metering.db, {
      userId: input.userId,
      ref: { reservationId: reservation.reservationId },
      keepCredits: input.keepCredits,
      now: input.now,
    });
  } catch (error) {
    console.error("[credits]", JSON.stringify({ event: "refund_failed", error: error instanceof Error ? error.constructor.name : "UnknownError" }));
  }
}
