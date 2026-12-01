# Launch checklist

Everything the owner does before opening a hosted copy to the public. Each item names who does it and what proves it done. Nothing here blocks a merge; all of it blocks a launch. Plan names, prices, credits and caps in this repository are placeholders until the owner confirms them.

## Zero data retention confirmed for both models

- Who: the owner.
- Set `AI_PROVIDER=gateway`. The reading model is `AI_MODEL`; the writing model is `AI_MODEL_WRITE`.
- Run one real call per model through the gateway with the zero data retention option (the gateway driver sends it on every call) and read the provider's confirmation that nothing is kept. If the gateway refuses the option for a model, do not launch with that model.
- Proof: a written confirmation for each of the two model ids, saved with the launch notes.

## Legal text reviewed

- Who: the owner or a lawyer.
- Read `/privacy` and `/terms` as a visitor would see them. Both start as drafts.
- Set `TERMS_VERSION` in `lib/legal/version.ts` to the real effective date, and set `LEGAL_OPERATOR`, `LEGAL_CONTACT_EMAIL` and `LEGAL_HOSTING`.
- Proof: neither page shows "[not set by the operator]" or the draft line, and a strict boot starts.

## Live Stripe keys

- Who: the owner.
- Create the live Products and monthly Prices, then set `STRIPE_SECRET_KEY` (live), `STRIPE_WEBHOOK_SECRET` (live), `STRIPE_PRICE_STANDARD` and `STRIPE_PRICE_PLUS`, with `BILLING_PROVIDER=stripe`.
- Point a webhook endpoint at `https://<your domain>/api/billing/webhook` for `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid` and `invoice.payment_failed`, on the same API version the SDK pins (see `docs/billing-notes.md`).
- Configure the Customer Portal exactly as `docs/billing-notes.md` says.
- Make the tax decision (Stripe Tax or a merchant of record) and set `USE_STRIPE_TAX` in `lib/billing/stripe.ts` to match.
- Proof: a test-mode run first (README, "Stripe test mode"), then one real purchase refunded in the dashboard, with a `billing_event` row for each event type.

## Global cap set

- Who: the owner.
- Choose `CREDITS_GLOBAL_DAILY_CAP` from what the provider budget allows per day (credits are about one US cent of cost each).
- Proof: at 80 percent of the cap a mail reaches every address in `ADMIN_EMAILS` (set the cap to a tiny number on a preview and spend past it).

## Email domain

- Who: the owner.
- Verify the sending domain at Resend (or run an SMTP server), set `EMAIL_PROVIDER` and `EMAIL_FROM`, and turn open and click tracking off for the domain in the provider's dashboard (the app sends plain links and cannot switch tracking off per message).
- Proof: a real sign-up on a preview reaches an inbox with a plain, untracked link.

## Storage

- Who: the owner.
- Create a private Blob store (or a private S3 bucket) and set `STORAGE_PROVIDER` to `vercel_blob` or `s3` with its token or keys.
- Proof: a voice clip plays on a preview and its address is not readable without the app.

## Cron

- Who: the owner.
- Set `CRON_SECRET` (32 or more characters). `vercel.ts` runs the tick once a day (09:00 UTC), the most Vercel Hobby allows; trial, grace and lapse changes wait for the next visit or that daily run. On a plan that allows it, set the schedule back to `*/15 * * * *`.
- Proof: `GET /api/jobs/tick` with the bearer secret answers 200 with a count per step, and without it answers 401.

## Admin and invite

- Who: the owner.
- Set `ADMIN_EMAILS` to the owner's verified address, and `SIGNUP_INVITE_CODE` to the one shared code for the first people in (leave it unset for open sign-up).
- Proof: `/admin` opens for that address and answers 404 for any other.

## No fake drivers in production

- Who: the owner.
- `JOBSMITH_ALLOW_FAKE_DRIVERS` must be unset in production. A production boot with a fake email or billing driver refuses to start.
- Proof: a strict boot passes with the real providers set, and fails with the fake ones.

## Placeholders reviewed

- Who: the owner.
- Confirm or change every number in `lib/billing/plans.ts` (names, prices, credits, daily caps, storage) and `lib/credits/costs.ts` (task prices and caps). The terms and the pricing page read them from there.
- Proof: the owner signs off the two files in a pull request.

## Refund process

- Who: the owner.
- Refunds are made in the Stripe dashboard. Credits are comped in `/admin` on the account's page (1 to 1,000 into the bonus balance, with a reason).
- Proof: one refund and one comp done on a test account, and the account's ledger shows the comp.

## Secret scan

- Who: the owner.
- The CI `gitleaks` job must be green on `main`, and no key sits in the repository or its history.
- Proof: the job's last run on `main`.
