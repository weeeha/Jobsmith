# Hosted auth notes

What the installed `better-auth` (1.7.5) supports, read from the package and not assumed. The hosted wiring lives in `lib/auth/build.ts`.

## Options used

| Need | Option | Notes |
|---|---|---|
| No sign-in before verification | `emailAndPassword.requireEmailVerification: true` | Also makes `/sign-up/email` answer a duplicate address with a generic body and no session. A sign-in by an unverified user fails with 403 `EMAIL_NOT_VERIFIED`. |
| Send the verification mail | `emailVerification.sendVerificationEmail({ user, url, token }, request)` | `url` is `<baseURL>/verify-email?token=...&callbackURL=...`, so it starts with `APP_URL` (the `baseURL` we pass). It runs through `runInBackgroundOrAwait`; with no background handler set it is awaited, so a throw reaches the caller. |
| Send it at sign-up | `emailVerification.sendOnSignUp: true` | Falls back to `requireEmailVerification` when unset. |
| Link lifetime 24 hours | `emailVerification.expiresIn: 86400` | The default is 3600. |
| Sign in after the link | `emailVerification.autoSignInAfterVerification: true` | Creates a session and sets the cookie in `/verify-email`. |
| Run code when verified | `emailVerification.afterEmailVerification(user, request)` | There is a real hook, so no `databaseHooks.user.update.after` fallback is needed. `beforeEmailVerification` also exists. |
| Reset mail | `emailAndPassword.sendResetPassword({ user, url, token }, request)` | The library's `url` is `<baseURL>/reset-password/<token>?callbackURL=...`. We ignore it and mail `APP_URL/reset-password?token=<token>` instead. |
| Reset lifetime 60 minutes | `emailAndPassword.resetPasswordTokenExpiresIn: 3600` | Seconds. |
| Every session ends on reset | `emailAndPassword.revokeSessionsOnPasswordReset: true` | Calls `deleteUserSessions` after the password changes. |
| Note to the owner of a taken address | `emailAndPassword.onExistingUserSignUp({ user }, request)` | Only reached for an address without a profile key; the sign-up hook handles the rest. |
| Rate rule for sign-up | `rateLimit.customRules["/sign-up/email"]` | Same shape as the sign-in rule. |
| Create-time hooks | `databaseHooks.user.create.before` and `.after` | `before` marks the first account verified; `after` writes `profile.email_key`. The Drizzle adapter's `transaction` option is off by default, so the user row is committed before `after` runs. |
| Short-circuit a sign-up | `hooks.before` returning `ctx.json(...)` | `runBeforeHooks` returns the hook's response as the endpoint's response. Used to answer a taken address like a new one. |

## API calls used later

- `auth.api.signUpEmail`, `signInEmail`, `verifyEmail({ query: { token } })`, `sendVerificationEmail({ body: { email } })`, `requestPasswordReset({ body: { email, redirectTo } })`, `resetPassword({ body: { newPassword, token } })`.
- `auth.api.verifyPassword({ body: { password }, headers })` (POST `/verify-password`) checks the signed-in user's password, for the delete flow.
- `auth.api.changePassword` takes `revokeOtherSessions`; check its schema before use.

## Not used

- `sendOnSignIn`: a resend goes through our own rate-limited action instead.
- `deleteUser` (user deletion in Better Auth): account deletion is `lib/account/delete.ts`, the only code that deletes a user.
