import { checkedPrefix, type Storage } from "./driver";

export function createMemoryStorage(objects: Map<string, Uint8Array> = new Map()): Storage {
  return {
    async put(key, bytes) {
      objects.set(key, bytes.slice());
    },
    async get(key) {
      return objects.get(key)?.slice() ?? null;
    },
    async delete(key) {
      objects.delete(key);
    },
    async list(prefix) {
      const folder = checkedPrefix(prefix);
      return [...objects.keys()].filter((key) => key.startsWith(folder)).sort();
    },
    async deletePrefix(prefix) {
      const folder = checkedPrefix(prefix);
      let removed = 0;
      for (const key of [...objects.keys()]) {
        if (key.startsWith(folder) && objects.delete(key)) removed += 1;
      }
      return removed;
    },
  };
}
