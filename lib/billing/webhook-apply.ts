import { recordOnly } from "./webhook";

// The transitions the webhook applies. Task 54 replaces this with the
// subscription state machine.
export const applyBillingEvent = recordOnly;
