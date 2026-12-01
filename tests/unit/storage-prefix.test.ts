import { describe, expect, it } from "vitest";
import { StorageError, checkedPrefix, type Storage } from "@/lib/storage/driver";
import { createMemoryStorage } from "@/lib/storage/memory";
import { createS3Storage, type S3Like } from "@/lib/storage/s3";
import { createVercelBlobStorage, type BlobLike } from "@/lib/storage/vercel-blob";
import type { StorageConfig } from "@/lib/storage/config";

const A1 = `u/${"a".repeat(16)}/tts/${"1".repeat(32)}.mp3`;
const A2 = `u/${"a".repeat(16)}/rec/${"2".repeat(32)}.webm`;
const B1 = `u/${"b".repeat(16)}/tts/${"3".repeat(32)}.mp3`;
const PREFIX_A = `u/${"a".repeat(16)}/`;

const S3_CONFIG: Extract<StorageConfig, { provider: "s3" }> = {
  provider: "s3",
  endpoint: null,
  region: "us-east-1",
  bucket: "jobsmith-test",
  accessKeyId: "AKID",
  secretAccessKey: "SECRET",
  forcePathStyle: true,
};

// An in-memory S3 that pages listings three keys at a time and records batches.
function fakeS3(objects: Map<string, Uint8Array>): { client: S3Like; deleteBatches: number[]; pages: number[] } {
  const deleteBatches: number[] = [];
  const pages: number[] = [];
  const client: S3Like = {
    async send(command) {
      const name = (command as object).constructor.name;
      const input = (command as { input: Record<string, unknown> }).input;
      if (name === "PutObjectCommand") {
        objects.set(String(input.Key), input.Body as Uint8Array);
        return {};
      }
      if (name === "ListObjectsV2Command") {
        const all = [...objects.keys()].filter((key) => key.startsWith(String(input.Prefix))).sort();
        const start = input.ContinuationToken ? Number(input.ContinuationToken) : 0;
        const slice = all.slice(start, start + 3);
        pages.push(slice.length);
        const more = start + 3 < all.length;
        return { Contents: slice.map((Key) => ({ Key })), IsTruncated: more, NextContinuationToken: more ? String(start + 3) : undefined };
      }
      if (name === "DeleteObjectsCommand") {
        const keys = (input.Delete as { Objects: { Key: string }[] }).Objects.map((o) => o.Key);
        deleteBatches.push(keys.length);
        for (const key of keys) objects.delete(key);
        return {};
      }
      throw new Error(`unexpected ${name}`);
    },
  };
  return { client, deleteBatches, pages };
}

function fakeBlob(store: Map<string, Uint8Array>): { client: BlobLike; cursors: (string | undefined)[] } {
  const cursors: (string | undefined)[] = [];
  const client: BlobLike = {
    async put(pathname, body) {
      store.set(pathname, body);
      return {};
    },
    async get() {
      return null;
    },
    async del(pathname) {
      store.delete(pathname);
    },
    async list(options) {
      const all = [...store.keys()].filter((key) => key.startsWith(String(options.prefix))).sort();
      const start = options.cursor ? Number(options.cursor) : 0;
      cursors.push(options.cursor as string | undefined);
      const more = start + 2 < all.length;
      return {
        blobs: all.slice(start, start + 2).map((pathname) => ({ pathname })),
        cursor: more ? String(start + 2) : undefined,
        hasMore: more,
      };
    },
    async delMany(pathnames) {
      for (const pathname of pathnames) store.delete(pathname);
    },
  };
  return { client, cursors };
}

const drivers: [string, () => Storage][] = [
  ["memory", () => createMemoryStorage()],
  ["s3", () => createS3Storage(S3_CONFIG, fakeS3(new Map()).client)],
  ["vercel_blob", () => createVercelBlobStorage("tok", fakeBlob(new Map()).client)],
];

describe.each(drivers)("prefix operations: %s", (_name, make) => {
  async function seeded(): Promise<Storage> {
    const storage = make();
    for (const key of [A1, A2, B1]) await storage.put(key, new Uint8Array([1]), "audio/mpeg");
    return storage;
  }

  it("lists one user's keys and nobody else's", async () => {
    const storage = await seeded();
    expect(await storage.list(PREFIX_A)).toEqual([A1, A2].sort());
    expect(await storage.list(`u/${"c".repeat(16)}/`)).toEqual([]);
  });

  it("deletes a prefix, counts it and leaves other users alone", async () => {
    const storage = await seeded();
    expect(await storage.deletePrefix(PREFIX_A)).toBe(2);
    expect(await storage.list(PREFIX_A)).toEqual([]);
    expect(await storage.list(`u/${"b".repeat(16)}/`)).toEqual([B1]);
    expect(await storage.deletePrefix(PREFIX_A)).toBe(0);
  });

  it("refuses a prefix without a trailing slash and one that climbs", async () => {
    const storage = await seeded();
    await expect(storage.deletePrefix("u/aaaa")).rejects.toBeInstanceOf(StorageError);
    await expect(storage.list("u/aaaa")).rejects.toBeInstanceOf(StorageError);
    await expect(storage.deletePrefix("u/../")).rejects.toBeInstanceOf(StorageError);
    // The partial name did not delete anything.
    expect(await storage.list(PREFIX_A)).toHaveLength(2);
  });
});

describe("s3 paging and batches", () => {
  it("follows continuation tokens and deletes in batches of at most 1000", async () => {
    const objects = new Map<string, Uint8Array>();
    const { client, deleteBatches, pages } = fakeS3(objects);
    const storage = createS3Storage(S3_CONFIG, client);
    for (let n = 0; n < 7; n += 1) {
      await storage.put(`u/${"a".repeat(16)}/tts/${String(n).repeat(32)}.mp3`, new Uint8Array([1]), "audio/mpeg");
    }
    expect(await storage.list(PREFIX_A)).toHaveLength(7);
    expect(pages).toEqual([3, 3, 1]);
    expect(await storage.deletePrefix(PREFIX_A)).toBe(7);
    expect(deleteBatches).toEqual([7]);
    expect(objects.size).toBe(0);
  });

  it("splits a large prefix into batches of 1000", async () => {
    const objects = new Map<string, Uint8Array>();
    for (let n = 0; n < 2500; n += 1) objects.set(`${PREFIX_A}tts/${String(n).padStart(32, "0")}.mp3`, new Uint8Array([1]));
    const { client, deleteBatches } = fakeS3(objects);
    expect(await createS3Storage(S3_CONFIG, client).deletePrefix(PREFIX_A)).toBe(2500);
    expect(deleteBatches).toEqual([1000, 1000, 500]);
  });
});

describe("vercel blob paging", () => {
  it("follows the cursor until there is no more", async () => {
    const store = new Map<string, Uint8Array>();
    const { client, cursors } = fakeBlob(store);
    const storage = createVercelBlobStorage("tok", client);
    for (let n = 0; n < 5; n += 1) await storage.put(`${PREFIX_A}tts/${String(n).repeat(32)}.mp3`, new Uint8Array([1]), "audio/mpeg");
    expect(await storage.list(PREFIX_A)).toHaveLength(5);
    expect(cursors).toEqual([undefined, "2", "4"]);
  });
});

describe("checkedPrefix", () => {
  it("accepts a folder and refuses everything else", () => {
    expect(checkedPrefix(PREFIX_A)).toBe(PREFIX_A);
    for (const bad of ["", "/", "u/aaaa", "/u/x/", "u//x/", "u/./x/", "u/../x/", "u\\x/"]) {
      expect(() => checkedPrefix(bad), bad).toThrow(StorageError);
    }
  });
});
