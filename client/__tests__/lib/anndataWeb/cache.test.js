import { createCache } from "../../../src/lib/anndataWeb/cache";

test("coalesces pending and fulfilled requests", async () => {
  const cache = createCache();
  let calls = 0;
  const load = () => {
    calls += 1;
    return Promise.resolve([1]);
  };
  const [a, b] = await Promise.all([
    cache.getOrLoad("obs:a", load),
    cache.getOrLoad("obs:a", load),
  ]);
  expect(a).toBe(b);
  await cache.getOrLoad("obs:a", load);
  expect(calls).toBe(1);
});
test("failed requests can be retried", async () => {
  const cache = createCache();
  await expect(cache.getOrLoad("a", () => Promise.reject(new Error("offline")))).rejects.toThrow(
    "offline",
  );
  await expect(cache.getOrLoad("a", () => 42)).resolves.toBe(42);
});
test("invalidated pending reads cannot refill or remove newer cache entries", async () => {
  const cache = createCache();
  let resolve;
  const old = cache.getOrLoad(
    "obs:a",
    () =>
      new Promise((r) => {
        resolve = r;
      }),
  );
  await Promise.resolve();
  cache.invalidate("obs:");
  await cache.getOrLoad("obs:a", () => "new");
  resolve("old");
  await old;
  await expect(cache.getOrLoad("obs:a", () => "wrong")).resolves.toBe("new");
});
test("evicts least recently used values under the byte budget", async () => {
  const cache = createCache({ maxBytes: 8 });
  await cache.getOrLoad("a", () => new Float32Array(2));
  await cache.getOrLoad("b", () => new Float32Array(2));
  let reloaded = false;
  await cache.getOrLoad("a", () => {
    reloaded = true;
    return new Float32Array(2);
  });
  expect(reloaded).toBe(true);
});
