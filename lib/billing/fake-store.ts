import fs from "node:fs";
import path from "node:path";
import type { ProviderSubscription } from "./driver";

// What the fake provider remembers: customers, their subscriptions, and the
// checkout sessions it handed out. State has to survive separate route bundles
// (the Checkout page, the webhook route), so the end-to-end suite uses the
// file-backed store; unit tests use the memory one.
export type FakeState = {
  customers: Record<string, { email: string; userId: string; deleted: boolean }>;
  subscriptions: Record<string, ProviderSubscription>;
  sessions: Record<string, { userId: string; email: string; plan: "standard" | "plus"; customerId: string; successUrl: string; cancelUrl: string }>;
};

export interface FakeBillingStore {
  read(): FakeState;
  write(state: FakeState): void;
}

const emptyState = (): FakeState => ({ customers: {}, subscriptions: {}, sessions: {} });

export function createMemoryBillingStore(): FakeBillingStore {
  let state = emptyState();
  return {
    read: () => structuredClone(state),
    write: (next) => {
      state = structuredClone(next);
    },
  };
}

// Dates travel as ISO strings on disk and come back as Dates.
function revive(raw: FakeState): FakeState {
  for (const sub of Object.values(raw.subscriptions)) {
    sub.currentPeriodStart = new Date(sub.currentPeriodStart);
    sub.currentPeriodEnd = new Date(sub.currentPeriodEnd);
  }
  return raw;
}

export function createFileBillingStore(dir: string): FakeBillingStore {
  const file = path.join(dir, "state.json");
  return {
    read() {
      try {
        return revive(JSON.parse(fs.readFileSync(file, "utf8")) as FakeState);
      } catch {
        return emptyState();
      }
    },
    write(state) {
      fs.mkdirSync(dir, { recursive: true });
      const tmp = `${file}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(state));
      fs.renameSync(tmp, file);
    },
  };
}
