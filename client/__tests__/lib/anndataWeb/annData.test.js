import { AnnData } from "../../../src/lib/anndataWeb";
import { DataFrame, Series } from "danfojs";
import cafeStore from "../../../src/lib/cafeStore";

// Table operations use real Danfo; its unused browser plotting engine needs a DOM/WebGL.
jest.mock("plotly.js-dist-min", () => ({}));

function adapter() {
  return {
    getMetadata: async () => ({
      datasetId: "test",
      revision: "1",
      shape: [2, 2],
      obsNames: ["c2", "c1"],
      varNames: ["g2", "g1"],
      obs: ["type", "score"],
      var: ["symbol"],
      obsm: ["X_umap"],
      trajectories: ["ref"],
    }),
    getObs: async (key) => ({ index: ["c1", "c2"], values: key === "type" ? ["B", "A"] : [2, 1] }),
    getVar: async () => ({ index: ["g1", "g2"], values: ["G1", "G2"] }),
    getExpression: async () => ({
      rowIndex: ["c1", "c2"],
      columnIndex: ["g1", "g2"],
      shape: [2, 2],
      values: [11, 12, 21, 22],
    }),
    getEmbedding: async () => ({
      rowIndex: ["c1", "c2"],
      columnIndex: ["0", "1", "2"],
      shape: [2, 3],
      values: [10, -20, 30, 40, -50, 60],
      coordinateSpace: "raw",
    }),
    getUns: async () => ({ metric_dict: { score: 0.9 } }),
  };
}
test("loads native Danfo tables in stable axis order", async () => {
  const adata = new AnnData({ adapter: adapter() });
  await adata.initialize();
  await Promise.all([adata.loadObs("type"), adata.loadObs("score")]);
  await adata.loadVar("symbol");
  expect(adata.obs.frame).toBeInstanceOf(DataFrame);
  expect(adata.obs.index).toEqual(["c2", "c1"]);
  expect((await adata.obs["type"]).values).toEqual(["A", "B"]);
  expect(adata.obs.columns).toEqual(expect.arrayContaining(["type", "score"]));
  expect(adata.obs.loc({ rows: (await adata.obs["type"]).eq("A") }).index).toEqual(["c2"]);
  expect((await adata.var["symbol"]).values).toEqual(["G2", "G1"]);
});
test("reuses initialization and obs reads", async () => {
  const source = adapter();
  let reads = 0,
    metadata = 0;
  const get = source.getObs;
  source.getObs = (key) => {
    reads += 1;
    return get(key);
  };
  const meta = source.getMetadata;
  source.getMetadata = () => {
    metadata += 1;
    return meta();
  };
  const adata = new AnnData({ adapter: source });
  await Promise.all([adata.initialize(), adata.initialize()]);
  await Promise.all([adata.loadObs("type"), adata.loadObs("type")]);
  expect(reads).toBe(1);
  expect(metadata).toBe(1);
});
test("reorders both matrix axes and preserves requested gene order", async () => {
  const adata = new AnnData({ adapter: adapter() });
  await adata.initialize();
  const matrix = await adata.X.get({ genes: ["g2", "g1"] });
  expect(matrix.rowIndex).toEqual(["c2", "c1"]);
  expect(matrix.columnIndex).toEqual(["g2", "g1"]);
  expect(Array.from(matrix.values)).toEqual([22, 21, 12, 11]);
});
test("returns raw embeddings without normalization or dimension truncation", async () => {
  const adata = new AnnData({ adapter: adapter() });
  await adata.initialize();
  const matrix = await adata.obsm.get("X_umap");
  expect(matrix.coordinateSpace).toBe("raw");
  expect(matrix.shape).toEqual([2, 3]);
  expect(Array.from(matrix.values)).toEqual([40, -50, 60, 10, -20, 30]);
});
test("rejects unknown or duplicate cell identities rather than guessing positions", async () => {
  const source = adapter();
  source.getObs = async () => ({ index: ["c1", "c1"], values: ["A", "B"] });
  const adata = new AnnData({ adapter: source });
  await adata.initialize();
  await expect(adata.loadObs("type")).rejects.toThrow(/index/i);
});
test("invalidating annotations removes loaded columns and refetches values", async () => {
  const adata = new AnnData({ adapter: adapter() });
  await adata.initialize();
  await adata.loadObs("type");
  adata.invalidate({ field: "obs" });
  expect(adata.obs.columns).toEqual([]);
  await adata.loadObs("type");
  expect((await adata.obs["type"]).values).toEqual(["A", "B"]);
});
test("refresh prevents pending annotation reads from populating a new dataset snapshot", async () => {
  const source = adapter();
  let resolve;
  source.getObs = () =>
    new Promise((r) => {
      resolve = r;
    });
  const adata = new AnnData({ adapter: source });
  await adata.initialize();
  const pending = adata.loadObs("type");
  await Promise.resolve();
  await Promise.resolve();
  await adata.refresh();
  resolve({ index: ["c1", "c2"], values: ["old", "old"] });
  await expect(pending).rejects.toThrow(/changed/i);
  expect(adata.obs.columns).toEqual([]);
});
test("reads scoped uns paths and requires explicit expression genes", async () => {
  const adata = new AnnData({ adapter: adapter() });
  await adata.initialize();
  expect(await adata.uns.get(["cafe", "trajectory_history_dict", "ref"])).toEqual({
    metric_dict: { score: 0.9 },
  });
  await expect(adata.X.get({})).rejects.toThrow(/genes/i);
});

test("failed metadata and annotation reads are retryable", async () => {
  const source = adapter();
  const getMeta = source.getMetadata,
    getObs = source.getObs;
  let metadataCalls = 0,
    annotationCalls = 0;
  source.getMetadata = () =>
    ++metadataCalls === 1 ? Promise.reject(new Error("offline")) : getMeta();
  source.getObs = (key) =>
    ++annotationCalls === 1 ? Promise.reject(new Error("offline")) : getObs(key);
  const adata = new AnnData({ adapter: source });
  await expect(adata.initialize()).rejects.toThrow("offline");
  await adata.initialize();
  await expect(adata.loadObs("type")).rejects.toThrow("offline");
  await adata.loadObs("type");
  expect((await adata.obs["type"]).values).toEqual(["A", "B"]);
});

test("rejects display coordinates instead of exposing them as raw obsm", async () => {
  const source = adapter();
  const getEmbedding = source.getEmbedding;
  source.getEmbedding = async () => ({ ...(await getEmbedding()), coordinateSpace: "normalized" });
  const adata = new AnnData({ adapter: source });
  await adata.initialize();
  await expect(adata.obsm.get("X_umap")).rejects.toThrow(/raw/);
});

test("awaited dictionary access lazily loads columns and always returns a Promise", async () => {
  const source = adapter();
  let reads = 0;
  const get = source.getObs;
  source.getObs = (key) => {
    reads += 1;
    return get(key);
  };
  const adata = new AnnData({ adapter: source });
  await adata.initialize();
  expect(reads).toBe(0);
  const [a, b] = await Promise.all([adata.obs["type"], adata.obs["type"]]);
  expect(a).toBeInstanceOf(Series);
  expect(a.values).toEqual(["A", "B"]);
  expect(b.values).toEqual(a.values);
  expect(adata.obs["type"]).toBeInstanceOf(Promise);
  expect(reads).toBe(1);
  expect((await adata.var["symbol"]).values).toEqual(["G2", "G1"]);
  expect(await Promise.resolve(adata.obs)).toBe(adata.obs); // not a thenable
});

test("column setter changes local values without requesting or persisting a column", async () => {
  const source = adapter();
  source.getObs = () => {
    throw new Error("Must not fetch local assignments");
  };
  const adata = new AnnData({ adapter: source });
  await adata.initialize();
  adata.obs["type"] = ["local A", "local B"];
  expect((await adata.obs["type"]).values).toEqual(["local A", "local B"]);
  adata.obs["newColumn"] = new Series([20, 10], { index: ["c1", "c2"] });
  expect((await adata.obs["newColumn"]).values).toEqual([10, 20]);
  expect(() => {
    adata.obs["type"] = [1];
  }).toThrow(/length/i);
  expect(() => {
    adata.obs["type"] = Promise.resolve([1, 2]);
  }).toThrow(/array|Series/i);
});

test("table setter aligns an assigned Danfo DataFrame and preserves getter identity", async () => {
  const adata = new AnnData({ adapter: adapter() });
  await adata.initialize();
  const accessor = adata.obs;
  adata.obs = new DataFrame({ type: ["B", "A"] }, { index: ["c1", "c2"] });
  expect(adata.obs).toBe(accessor);
  expect((await adata.obs["type"]).values).toEqual(["A", "B"]);
  expect(adata.obs.frame).toBeInstanceOf(DataFrame);
  expect(adata.obs.loc({ rows: (await adata.obs["type"]).eq("A") }).index).toEqual(["c2"]);
});

test("setter prevents an old pending read from overwriting local values", async () => {
  const source = adapter();
  let resolve;
  source.getObs = () =>
    new Promise((done) => {
      resolve = done;
    });
  const adata = new AnnData({ adapter: source });
  await adata.initialize();
  const pending = adata.obs["type"];
  await Promise.resolve();
  await Promise.resolve();
  adata.obs["type"] = ["new A", "new B"];
  resolve({ index: ["c1", "c2"], values: ["old", "old"] });
  await expect(pending).rejects.toThrow(/changed/i);
  expect((await adata.obs["type"]).values).toEqual(["new A", "new B"]);
});

test("dictionary snapshots are serializable, detached and updated after invalidation", async () => {
  const snapshots = [];
  const adata = new AnnData({ adapter: adapter(), onChange: (data) => snapshots.push(data) });
  await adata.initialize();
  await adata.obs["type"];
  await adata.obsm.get("X_umap");
  await adata.X.get({ genes: ["g2", "g1"] });
  await adata.uns.get(["cafe", "trajectory_history_dict", "ref"]);
  const before = adata.toDict();
  expect(before.obs.type).toEqual(["A", "B"]);
  expect(before.obsm.X_umap.values).toEqual([40, -50, 60, 10, -20, 30]);
  expect(before.uns.cafe.trajectory_history_dict.ref.metric_dict.score).toBe(0.9);
  expect(JSON.parse(JSON.stringify(before))).toEqual(before);
  adata.obs["type"] = ["local", "local"];
  expect(before.obs.type).toEqual(["A", "B"]);
  expect(snapshots.at(-1).obs.type).toEqual(["local", "local"]);
  adata.invalidate({ field: "obs", key: "type" });
  expect(snapshots.at(-1).obs).toEqual({});
  await adata.refresh();
  expect(snapshots.at(-1).uns).toEqual({});
});

test("publishes a plain AnnData dictionary to the Cafe Redux store", async () => {
  const adata = new AnnData({
    adapter: adapter(),
    onChange: (payload) => cafeStore.dispatch({ type: "cafe/annData/set", payload }),
  });
  await adata.initialize();
  await adata.obs["type"];
  expect(cafeStore.getState().annData.obs.type).toEqual(["A", "B"]);
  const previous = cafeStore.getState().annData;
  adata.obs["type"] = ["edited", "edited"];
  expect(cafeStore.getState().annData.obs.type).toEqual(["edited", "edited"]);
  expect(previous.obs.type).toEqual(["A", "B"]);
});

test("table and series reads cannot silently mutate the stored dictionary", async () => {
  const adata = new AnnData({ adapter: adapter() });
  await adata.initialize();
  const series = await adata.obs["type"];
  series.values[0] = "outside";
  adata.obs.values[0][0] = "outside";
  expect(adata.obs.values[0][0]).toBe("A");
  expect((await adata.obs["type"]).values).toEqual(["A", "B"]);
  expect(adata.toDict().obs.type).toEqual(["A", "B"]);
});
