# Billing notes

Facts about the Stripe integration, read from the installed SDK (`stripe` 23.2.0) and its types on 2026-11-22. No call to Stripe has been made from this repository; every claim here comes from the SDK's own type files and the recorded-shape fixtures in `tests/fixtures/stripe`.

## SDK and API version

- Package: `stripe` 23.2.0, pinned exactly in `package.json`. Imported only in `lib/billing/stripe.ts`.
- The SDK pins API version `2026-11-18.endive` (`esm/apiVersion.d.ts`). The client is built with no `apiVersion` option, so it uses that version.
- The webhook endpoint in the Stripe dashboard must use the same API version, or event payloads may differ from the fixtures. Check this when the endpoint is created.

## Where things live in this version

- Subscription period dates are on the subscription items (`items.data[n].current_period_start` and `current_period_end`), not on the subscription. `getSubscription` reads the first item. Jobsmith sells one price per subscription, so one item.
- An invoice's subscription id is under `parent.subscription_details.subscription`. Older payloads carry `subscription` at the top. The event mapping reads both.
- `cancel_at_period_end` is on the subscription.
- A deleted customer comes back from `customers.retrieve` as an object with `deleted: true`. A customer that never existed raises an error with code `resource_missing`. `customerExists` treats both as absent.

## Checkout Session parameters used

`mode: "subscription"`, `customer` (created first, with the email and `metadata.userId`), `client_reference_id` (the user id), one line item (the plan's price id, quantity 1), `success_url`, `cancel_url`, and `subscription_data.metadata.userId`. Checkout is Stripe's hosted page: Jobsmith loads no Stripe script on any page and needs no content security policy change.

## Tax

`USE_STRIPE_TAX` at the top of `lib/billing/stripe.ts` is `false`. When the owner chooses Stripe Tax it adds `automatic_tax.enabled`, `billing_address_collection: "required"` and `customer_update.address: "auto"` to the session. This is the owner's decision (spec assumption 3) and stays postponed.

## Customer Portal settings the owner must set

In the Stripe dashboard, Billing, Customer portal:

1. Payment methods: customers can update their card.
2. Invoices: customers can see invoice history.
3. Subscriptions, update: customers can switch between the two Prices, with a downgrade taking effect at the end of the period (no proration refund) and an upgrade at once.
4. Subscriptions, cancel: customers can cancel; cancel at period end.
5. Return link: the app's `/settings/plan` page.

The app grants credits for an upgrade when the webhook reports the higher plan, and for a downgrade at the next renewal invoice. If the portal were set to apply a downgrade at once, the plan would drop while credits stayed, which the app tolerates but the owner should avoid.

## Better Auth's Stripe plugin

Compared and not used. The plugin keeps its own subscription table and its own grant logic. In Jobsmith, credit grants belong to the ledger (`lib/credits/ledger.ts`, the single writer), keyed by a unique `ref` per invoice or change event, and the `subscription` row mirrors the provider's state through `lib/billing/state.ts`. Two writers of plan state would break that rule, so Jobsmith keeps its own small driver behind `BillingDriver`, which also gives the fake driver used by tests and the end-to-end suite.

## Not verified live

Nothing here has run against a real account. The live checks (`tests/live/stripe-test-mode.test.ts`, `tests/live/stripe-trigger.test.ts`) need a test-mode account, its two Prices and a webhook secret, and are listed as postponed in the decisions file.
