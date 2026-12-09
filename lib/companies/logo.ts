// A company's logo: an image the user uploads, stored through the storage
// driver as an asset of kind "logo" and linked from company.logo_asset_id.
// Nothing is ever fetched from the company's site or a logo service; without
// an upload the company's initials show instead.
import { createHash } from "node:crypto";
import type { Scoped } from "@/lib/db/scoped";
import type { Storage } from "@/lib/storage/driver";
import { newLogoKey } from "@/lib/storage/keys";
import { fail, ok, type Result } from "@/lib/result";

export const LOGO_MAX_BYTES = 1024 * 1024;

export type LogoType = "image/png" | "image/jpeg" | "image/webp";
const EXTENSIONS: Record<LogoType, "png" | "jpg" | "webp"> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

/**
 * The image type read from the file's first bytes, never from its name or the
 * browser's claim. SVG and every other type are refused: an SVG can carry
 * script, and these files are served back from the app's own origin.
 */
export function sniffLogoType(bytes: Uint8Array): LogoType | null {
  const at = (i: number) => bytes[i];
  if (bytes.length >= 8 && at(0) === 0x89 && at(1) === 0x50 && at(2) === 0x4e && at(3) === 0x47 && at(4) === 0x0d && at(5) === 0x0a && at(6) === 0x1a && at(7) === 0x0a) {
    return "image/png";
  }
  if (bytes.length >= 3 && at(0) === 0xff && at(1) === 0xd8 && at(2) === 0xff) return "image/jpeg";
  if (
    bytes.length >= 12 &&
    String.fromCharCode(at(0), at(1), at(2), at(3)) === "RIFF" &&
    String.fromCharCode(at(8), at(9), at(10), at(11)) === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

export const LOGO_TYPE_MESSAGE = "Use a PNG, JPG or WebP image.";
export const LOGO_SIZE_MESSAGE = "Use an image of 1 MB or less.";

type Deps = { storage: Storage };

async function removeObject(storage: Storage, key: string): Promise<void> {
  // A leftover object is harmless (it sits under the user's prefix, which
  // account deletion removes); a failed delete must not undo the save.
  await storage.delete(key).catch(() => {});
}

/** Stores an uploaded logo for a company and replaces any earlier one. */
export async function setCompanyLogo(
  s: Scoped,
  deps: Deps,
  input: { companyId: string; bytes: Uint8Array },
): Promise<Result<{ assetId: string }, "not_found" | "invalid" | "too_large">> {
  if (input.bytes.length === 0) return fail("invalid", "The image is empty.");
  if (input.bytes.length > LOGO_MAX_BYTES) return fail("too_large", LOGO_SIZE_MESSAGE);
  const type = sniffLogoType(input.bytes);
  if (type === null) return fail("invalid", LOGO_TYPE_MESSAGE);

  const company = await s.company.getById(input.companyId);
  if (!company) return fail("not_found", "This company no longer exists.");

  const key = newLogoKey(s.userId, EXTENSIONS[type]);
  await deps.storage.put(key, input.bytes, type);

  let replaced: string | null = null;
  try {
    const assetId = await s.transaction(async (tx) => {
      const row = await tx.company.lockById(input.companyId);
      if (!row) return null;
      const asset = await tx.asset.insert({
        kind: "logo",
        storageKey: key,
        contentType: type,
        bytes: input.bytes.length,
        sha256: createHash("sha256").update(input.bytes).digest("hex"),
        durationMs: null,
        opportunityId: null,
      });
      await tx.company.update(row.id, { logoAssetId: asset.id });
      if (row.logoAssetId) {
        const old = await tx.asset.delete(row.logoAssetId);
        replaced = old?.storageKey ?? null;
      }
      return asset.id;
    });
    if (assetId === null) {
      await removeObject(deps.storage, key);
      return fail("not_found", "This company no longer exists.");
    }
    if (replaced) await removeObject(deps.storage, replaced);
    return ok({ assetId });
  } catch (error) {
    await removeObject(deps.storage, key);
    throw error;
  }
}

/** Removes a company's logo; its initials show again. */
export async function removeCompanyLogo(s: Scoped, deps: Deps, companyId: string): Promise<Result<null, "not_found">> {
  const removed = await s.transaction(async (tx) => {
    const row = await tx.company.lockById(companyId);
    if (!row) return { found: false as const, key: null };
    if (!row.logoAssetId) return { found: true as const, key: null };
    await tx.company.update(row.id, { logoAssetId: null });
    const old = await tx.asset.delete(row.logoAssetId);
    return { found: true as const, key: old?.storageKey ?? null };
  });
  if (!removed.found) return fail("not_found", "This company no longer exists.");
  if (removed.key) await removeObject(deps.storage, removed.key);
  return ok(null);
}

export { logoUrl } from "./logo-url";
