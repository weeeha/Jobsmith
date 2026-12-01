import { existsSync } from "node:fs";
import { mkdtemp, rm, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { StorageError } from "@/lib/storage/driver";
import { createLocalStorage } from "@/lib/storage/local";

const dirs: string[] = [];
async function tmp(): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), "jobsmith-local-prefix-"));
  dirs.push(dir);
  return dir;
}
afterAll(async () => {
  await Promise.all(dirs.map((dir) => rm(dir, { recursive: true, force: true })));
});

const A1 = `u/${"a".repeat(16)}/tts/${"1".repeat(32)}.mp3`;
const A2 = `u/${"a".repeat(16)}/rec/${"2".repeat(32)}.webm`;
const B1 = `u/${"b".repeat(16)}/tts/${"3".repeat(32)}.mp3`;
const PREFIX_A = `u/${"a".repeat(16)}/`;

describe("local prefix operations", () => {
  it("lists nested files and removes the folder, empty directories included", async () => {
    const dir = await tmp();
    const storage = createLocalStorage(dir);
    for (const key of [A1, A2, B1]) await storage.put(key, new Uint8Array([1]), "audio/mpeg");
    expect(await storage.list(PREFIX_A)).toEqual([A2, A1]);
    expect(await storage.deletePrefix(PREFIX_A)).toBe(2);
    expect(existsSync(path.join(dir, PREFIX_A))).toBe(false);
    expect(await storage.get(B1)).not.toBeNull();
  });

  it("also removes a leftover temp file the listing shows", async () => {
    const dir = await tmp();
    const storage = createLocalStorage(dir);
    await storage.put(A1, new Uint8Array([1]), "audio/mpeg");
    await mkdir(path.join(dir, PREFIX_A, "tts"), { recursive: true });
    await writeFile(path.join(dir, PREFIX_A, "tts", "x.mp3.tmp-abc"), "partial");
    expect(await storage.list(PREFIX_A)).toHaveLength(2);
    await storage.deletePrefix(PREFIX_A);
    expect(await storage.list(PREFIX_A)).toEqual([]);
  });

  it("refuses a prefix with .. and one without a trailing slash", async () => {
    const dir = await tmp();
    const storage = createLocalStorage(dir);
    await expect(storage.list("u/../../")).rejects.toBeInstanceOf(StorageError);
    await expect(storage.deletePrefix("u/..")).rejects.toBeInstanceOf(StorageError);
    await expect(storage.deletePrefix("u/aaaaaaaaaaaaaaaa")).rejects.toBeInstanceOf(StorageError);
  });

  it("lists an unknown prefix as empty", async () => {
    expect(await createLocalStorage(await tmp()).list(PREFIX_A)).toEqual([]);
  });
});
