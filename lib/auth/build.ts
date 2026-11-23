import { eq } from "drizzle-orm";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { createAuthMiddleware, APIError, getIP } from "better-auth/api";
import type { Db } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
import { scoped } from "@/lib/db/scoped";
import type { EmailDriver, EmailMessage } from "@/lib/email/driver";
import { logEmail } from "@/lib/email/log";
import { linkOn } from "@/lib/email/links";
import { VERIFY_LINK_SECONDS, RESET_LINK_SECONDS } from "@/lib/email/driver";
import { countUsers } from "./users";
import { signUpAllowed } from "./signup-gate";
import { checkSetupToken } from "./setup-token";
import { DEMO_SIGNUP_HEADER, isDemoSignupKey } from "@/lib/demo/signup-key";
import { sessionPolicy, MIN_PASSWORD_LENGTH, signInRateLimitRule, signUpRateLimitRule } from "./policy";
import { checkHostedSignUp, INVITE_HEADER } from "./hosted-signup";
import { normalizeAddress } from "./address";
import { afterVerified } from "./after-verify";

// Shared by the auth config and the rate rules below, so a rule asks the
// limiter's own resolver (getIP) with the limiter's own settings.
export const advanced = {
  ipAddress: {
    // Named explicitly, so a library default that changes later cannot widen
    // what this app trusts: this is the one header operators are told to set
    // (README, "Running behind a reverse proxy"). The library trusts it only
    // when it holds exactly one valid address. A chain of proxies needs
    // `trustedProxies` added here.
    ipAddressHeaders: ["x-forwarded-for"],
  },
};

export type AuthDeps = {
  db: Db;
  appUrl: string;
  trustedOrigins: string[];
  secret: string;
  allowSignup: boolean;
  demoMode: boolean;
  setupToken: string | undefined;
  production: boolean;
  // Hosted: public sign-up, verification before sign-in, the hosted sign-up rules.
  hosted: boolean;
  inviteCode: string | null;
  // Password reset is on for hosted copies and for a self-hosted copy that has an email driver.
  passwordReset: boolean;
  email: EmailDriver | null;
  disposable?: ReadonlySet<string>;
  rateLimitEnabled: boolean;
  // Off in tests: the cookie plugin needs a Next request scope.
  nextCookies: boolean;
  now?: () => Date;
};

async function sendEmail(
  deps: AuthDeps,
  userId: string | null,
  message: EmailMessage,
): Promise<boolean> {
  if (!deps.email) {
    logEmail({ userId, template: message.template, messageId: null, outcome: "email_error" });
    return false;
  }
  const result = await deps.email.send(message);
  logEmail({
    userId,
    template: message.template,
    messageId: result.ok ? result.data.messageId : null,
    outcome: result.ok ? "sent" : result.code,
  });
  return result.ok;
}

export function buildAuth(deps: AuthDeps) {
  const now = deps.now ?? (() => new Date());
  const appLink = (path: string, query?: Record<string, string>) => linkOn(deps.appUrl, path, query);

  return betterAuth({
    database: drizzleAdapter(deps.db, { provider: "pg", schema }),
    baseURL: deps.appUrl,
    trustedOrigins: deps.trustedOrigins,
    secret: deps.secret,
    emailAndPassword: {
      enabled: true,
      minPasswordLength: MIN_PASSWORD_LENGTH,
      ...(deps.hosted ? { requireEmailVerification: true } : {}),
      ...(deps.passwordReset
        ? {
            resetPasswordTokenExpiresIn: RESET_LINK_SECONDS,
            // Every session ends when the password changes, so a stolen session
            // does not survive the reset that was meant to cure it.
            revokeSessionsOnPasswordReset: true,
            sendResetPassword: async ({ user, token }: { user: { id: string; email: string }; token: string }) => {
              // The link comes from APP_URL, not from the library's url, so the
              // page that takes the new password is this app's own /reset-password.
              // A failed send is swallowed: an error here would show that the
              // address has an account.
              await sendEmail(deps, user.id, {
                to: user.email,
                template: "reset_password",
                data: { url: appLink("/reset-password", { token }) },
              });
            },
          }
        : {}),
      ...(deps.hosted
        ? {
            // The library already answers a duplicate sign-up with a generic
            // body; this sends the owner of the address a note instead.
            onExistingUserSignUp: async ({ user }: { user: { id: string; email: string } }) => {
              await sendEmail(deps, user.id, {
                to: user.email,
                template: "signup_existing",
                data: { signInUrl: appLink("/login"), resetUrl: appLink("/reset-password") },
              });
            },
          }
        : {}),
    },
    ...(deps.hosted
      ? {
          emailVerification: {
            sendOnSignUp: true,
            expiresIn: VERIFY_LINK_SECONDS,
            autoSignInAfterVerification: true,
            sendVerificationEmail: async ({
              user,
              url,
            }: {
              user: { id: string; email: string; name: string; emailVerified: boolean };
              url: string;
            }) => {
              // The first account is verified at creation and gets no message.
              if (user.emailVerified) return;
              const sent = await sendEmail(deps, user.id, {
                to: user.email,
                template: "verify_email",
                data: { name: user.name, url },
              });
              // Thrown, so the sign-up action can say the email did not go out.
              if (!sent) throw new Error("email_send_failed");
            },
            afterEmailVerification: async (user: { id: string }) => {
              await afterVerified(deps.db, user.id, now(), { credits: deps.hosted });
            },
          },
        }
      : {}),
    session: {
      expiresIn: sessionPolicy.expiresInDays * 24 * 60 * 60,
      updateAge: sessionPolicy.refreshAfterDays * 24 * 60 * 60,
    },
    advanced,
    rateLimit: {
      // True everywhere this app runs. Next compiles NODE_ENV into a build as
      // "production", so the server the end-to-end suite starts is limited too;
      // that suite raises AUTH_SIGNIN_MAX_PER_MINUTE instead (playwright.config.ts).
      enabled: deps.rateLimitEnabled,
      storage: "database",
      window: 60,
      max: 60,
      customRules: {
        // signInRateLimitRule (lib/auth/policy.ts) explains why a request the
        // limiter cannot tie to one client gets a raised ceiling. getIP is the
        // resolver the limiter itself keys on, so the two cannot disagree: a
        // header that is present but untrusted (a chain of addresses, or not
        // an address at all) lands in the shared bucket too.
        "/sign-in/email": (request) => signInRateLimitRule(getIP(request, { advanced }) !== null),
        ...(deps.hosted
          ? {
              "/sign-up/email": (request: Request) =>
                signUpRateLimitRule(getIP(request, { advanced }) !== null),
            }
          : {}),
      },
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => {
            if (!deps.hosted) return;
            // The first account has no inbox to prove: the setup token is its
            // proof, so it is verified at creation.
            if ((await countUsers(deps.db)) === 0) {
              return { data: { ...user, emailVerified: true } };
            }
          },
          after: async (user) => {
            if (!deps.hosted) return;
            try {
              await scoped(deps.db, user.id).profile.setEmailKey(normalizeAddress(user.email));
            } catch {
              // A second account holding the same key: the race the sign-up
              // check cannot close. The new user goes and the request fails.
              await deps.db.delete(schema.user).where(eq(schema.user.id, user.id));
              throw new APIError("FORBIDDEN", { message: "This address already has an account." });
            }
            if (user.emailVerified) await afterVerified(deps.db, user.id, now(), { credits: deps.hosted });
          },
        },
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== "/sign-up/email") return;
        // A demo copy (lib/demo/create.ts) passes the closed gate and the setup
        // token check: its key exists only inside this server process, and only
        // while DEMO_MODE is on.
        if (deps.demoMode && isDemoSignupKey(ctx.headers?.get(DEMO_SIGNUP_HEADER))) return;
        const userCount = await countUsers(deps.db);
        if (!signUpAllowed(userCount, deps.allowSignup, deps.hosted)) {
          throw new APIError("FORBIDDEN", { message: "Sign-up is closed." });
        }
        // Before the first account exists, anyone who reaches this endpoint
        // could otherwise claim the instance. This runs for both the HTTP
        // endpoint (ctx.headers is the real request's headers) and a
        // server-side auth.api.signUpEmail call, which passes the same header
        // through its own `headers` option.
        if (userCount === 0) {
          const tokenCheck = checkSetupToken({
            configured: deps.setupToken,
            provided: ctx.headers?.get("x-setup-token") ?? undefined,
            production: deps.production,
          });
          if (tokenCheck !== "ok" && tokenCheck !== "not-required") {
            throw new APIError("FORBIDDEN", { message: "Setup token required." });
          }
          return;
        }
        if (!deps.hosted) return;

        const body = (ctx.body ?? {}) as { email?: unknown; name?: unknown };
        const email = typeof body.email === "string" ? body.email : "";
        const checked = await checkHostedSignUp(deps.db, {
          email,
          inviteProvided: ctx.headers?.get(INVITE_HEADER) ?? undefined,
          inviteConfigured: deps.inviteCode,
          list: deps.disposable,
        });
        if (checked.ok) return;
        if (checked.code === "address_taken") {
          // Answered like a new sign-up, so the response does not say who has an
          // account: the owner of the address gets the note, the caller gets
          // the same body a new address would get.
          await sendEmail(deps, null, {
            to: email,
            template: "signup_existing",
            data: { signInUrl: appLink("/login"), resetUrl: appLink("/reset-password") },
          });
          const stamp = now();
          return ctx.json({
            token: null,
            user: {
              id: crypto.randomUUID(),
              email: email.toLowerCase(),
              name: typeof body.name === "string" ? body.name : "",
              emailVerified: false,
              image: null,
              createdAt: stamp,
              updatedAt: stamp,
            },
          });
        }
        throw new APIError("FORBIDDEN", { message: checked.message, code: checked.code.toUpperCase() });
      }),
    },
    plugins: deps.nextCookies ? [nextCookies()] : [],
  });
}
