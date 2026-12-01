// The storage prefix hash is Prep's own (lib/storage/keys.ts): first 16 hex of
// sha256(user id). Deletion reuses it, so the verifier lists the same prefix
// the audio writer used.
export { userHash } from "@/lib/storage/keys";
