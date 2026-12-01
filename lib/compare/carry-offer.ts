import { buildCarryModel, canCarry, type CarryModel } from "./carry-model";
import type { Comparison } from "./load";

export type CarryOffer = {
  model: CarryModel;
  fromVersion: number;
  ontoVersion: number;
  fromHash: string;
  ontoHash: string;
};

// What the compare page hands the carry panel: the merge worked out on the
// server from the two loaded versions, plus the two content hashes the action
// checks again at save time. Null when the offer does not apply: version `a`
// holds no in-app edit, `b` is not newer and the latest, or `b` came from the
// editor itself.
export function carryOfferFor(comparison: Comparison): CarryOffer | null {
  const { a, b } = comparison;
  if (!canCarry(comparison.versions, a.version, b.version)) return null;
  return {
    model: buildCarryModel(a, b),
    fromVersion: a.version,
    ontoVersion: b.version,
    fromHash: a.contentHash,
    ontoHash: b.contentHash,
  };
}
