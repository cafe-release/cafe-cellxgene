// Approximate retained payload bytes, not browser heap or temporary Danfo allocations.
function byteSize(value) {
  if (value == null) return 0;
  if (ArrayBuffer.isView(value)) return value.byteLength;
  if (typeof value === "string") return value.length * 2;
  if (typeof value === "number") return 8;
  if (typeof value === "boolean") return 4;
  if (Array.isArray(value)) return value.reduce((sum, item) => sum + byteSize(item), 0);
  if (typeof value === "object")
    return Object.entries(value).reduce(
      (sum, [key, item]) => sum + key.length * 2 + byteSize(item),
      0,
    );
  return 0;
}

export function createCache({ maxBytes = 32 * 1024 * 1024 } = {}) {
  if (!Number.isFinite(maxBytes) || maxBytes < 0) throw new Error("Invalid cache maxBytes");
  const entries = new Map();
  let bytes = 0;
  const remove = (key) => {
    const entry = entries.get(key);
    if (entry) {
      bytes -= entry.bytes;
      entries.delete(key);
    }
  };
  return {
    getOrLoad(key, loader) {
      if (entries.has(key)) {
        const entry = entries.get(key);
        entries.delete(key);
        entries.set(key, entry);
        return entry.promise;
      }
      const entry = { bytes: 0, promise: null };
      entry.promise = Promise.resolve()
        .then(loader)
        .then(
          (value) => {
            if (entries.get(key) === entry) {
              entry.bytes = byteSize(value);
              bytes += entry.bytes;
              for (const [oldKey, oldEntry] of entries) {
                if (bytes <= maxBytes) break;
                if (oldEntry.settled || oldEntry === entry) remove(oldKey);
              }
              entry.settled = true;
            }
            return value;
          },
          (error) => {
            if (entries.get(key) === entry) remove(key);
            throw error;
          },
        );
      entries.set(key, entry);
      return entry.promise;
    },
    invalidate(prefix = "") {
      for (const key of entries.keys()) if (key.startsWith(prefix)) remove(key);
    },
    clear() {
      entries.clear();
      bytes = 0;
    },
  };
}
