// Whole-object storage for audio clips and recordings. The spec names the
// interface `Storage`, which shadows the DOM global of that name, so import
// it explicitly wherever it is used.
export interface Storage {
  put(key: string, bytes: Uint8Array, contentType: string): Promise<void>;
  get(key: string): Promise<Uint8Array | null>;
  delete(key: string): Promise<void>;
  // Every key that starts with `prefix`, paged to the end. The prefix must end
  // in "/" so "u/aa" can never match "u/aaaa/...".
  list(prefix: string): Promise<string[]>;
  // Removes every object under `prefix` and returns how many it removed.
  deletePrefix(prefix: string): Promise<number>;
}

// A prefix is a folder: it starts at the root, ends in "/", and cannot climb.
export function checkedPrefix(prefix: string): string {
  const parts = prefix.split("/");
  if (
    prefix.length < 2 ||
    !prefix.endsWith("/") ||
    prefix.startsWith("/") ||
    prefix.includes("\\") ||
    parts.some((part, index) => index < parts.length - 1 && (part === "" || part === "." || part === ".."))
  ) {
    throw new StorageError("invalid storage prefix");
  }
  return prefix;
}

// Thrown for any storage failure. The message names the failure kind only,
// never the key or the bytes.
export class StorageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StorageError";
  }
}
