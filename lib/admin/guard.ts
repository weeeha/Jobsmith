export type AdminCandidate = { id: string; email: string; emailVerified: boolean };

/**
 * The owner test, in one place: a verified address that is on the ADMIN_EMAILS
 * list (compared lower-cased). Pages, actions and every lib/admin function use it,
 * so a route is never the only check. No imports, so it runs anywhere.
 */
export function isAdminUser(user: AdminCandidate | null, adminEmails: readonly string[]): boolean {
  if (!user || !user.emailVerified) return false;
  return adminEmails.includes(user.email.trim().toLowerCase());
}
