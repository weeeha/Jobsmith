import { after } from "next/server";
import { auth } from "@/lib/auth";
import { getDb } from "@/lib/db/client";
import { appLink, getEmailDriver } from "@/lib/email";
import { getStorage } from "@/lib/storage";
import { confirmDelete, startDelete } from "./delete-flow";
import type { DeletionDeps } from "./ports";

// The deletion dependencies of this running copy. Billing joins when the
// billing milestone wires its driver in.
export function deletionDeps(): DeletionDeps {
  return {
    storage: getStorage(),
    billing: null,
    email: getEmailDriver(),
    now: () => new Date(),
  };
}

export async function startDeleteForUser(user: { id: string; email: string }, password: string, headers: Headers) {
  return startDelete(
    getDb(),
    { userId: user.id, email: user.email, password },
    {
      verifyPassword: async (value) => {
        try {
          await auth.api.verifyPassword({ body: { password: value }, headers });
          return true;
        } catch {
          return false;
        }
      },
      email: getEmailDriver(),
      link: (token) => appLink("/settings", { delete: token }),
      now: () => new Date(),
    },
  );
}

export async function confirmDeleteForUser(
  user: { id: string; email: string },
  input: { token?: string; typed?: string },
  headers: Headers,
) {
  const result = await confirmDelete(
    getDb(),
    { userId: user.id, address: user.email, ...input },
    { deletion: deletionDeps(), schedule: (task) => after(task) },
  );
  if (result.ok) {
    // Every session row is already gone; this clears the browser's cookie.
    try {
      await auth.api.signOut({ headers });
    } catch {
      // Nothing to sign out of.
    }
  }
  return result;
}

export async function changePasswordForUser(current: string, next: string, headers: Headers): Promise<boolean> {
  try {
    await auth.api.changePassword({
      body: { currentPassword: current, newPassword: next, revokeOtherSessions: true },
      headers,
    });
    return true;
  } catch {
    return false;
  }
}
