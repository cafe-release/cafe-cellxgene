/** Optional real HTTP validation. Start a read-only backend, then set ANNDATA_WEB_URL. */
import http from "http";
import { createCafeAdapter } from "../../../src/lib/anndataWeb/adapters/cafe";
import { loadValidation } from "../../../src/components/data/loadAnnDataValidation";
import cafeStore from "../../../src/lib/cafeStore";
jest.mock("plotly.js-dist-min", () => ({}));

const liveTest = process.env.ANNDATA_WEB_URL ? test : test.skip;
liveTest(
  "reads a real H5AD annotation, trajectory and unmodified raw coordinates over HTTP",
  async () => {
    const base = process.env.ANNDATA_WEB_URL;
    const request = (path, options = {}) =>
      new Promise((resolve, reject) => {
        const req = http.request(
          base + path,
          {
            method: options.method || "GET",
            headers: options.headers,
            agent: false,
            timeout: 30000,
          },
          (response) => {
            let body = "";
            response.on("data", (chunk) => {
              body += chunk;
            });
            response.on("end", () => {
              const value = JSON.parse(body);
              if (response.statusCode >= 400) reject(new Error(value.error));
              else resolve(value);
            });
          },
        );
        req.on("error", reject);
        req.on("timeout", () => req.destroy(new Error("HTTP timeout")));
        if (options.body) req.write(options.body);
        req.end();
      });
    const result = await loadValidation({ adapter: createCafeAdapter({ request }) });
    const { adata, column, trajectoryName, trajectory } = result;
    const expected = await request("/expected");
    expect(adata.shape).toEqual(expected.shape);
    expect(adata.obs.index[0]).toBe(expected.cellId);
    expect((await adata.obs[column]).values[0]).toBe(expected.annotation);
    expect(trajectoryName).toBe("ref");
    expect(Object.keys(trajectory)).toContain("trajectory_embedding");
    expect(cafeStore.getState().annData.obs[column][0]).toBe(expected.annotation);
    expect(cafeStore.getState().annData.uns.cafe.trajectory_history_dict.ref).toEqual(trajectory);
    const embedding = await adata.obsm.get(expected.basis);
    expect(embedding.shape[1]).toBe(expected.coordinates.length);
    expect(Array.from(embedding.values.slice(0, embedding.shape[1]))).toEqual(expected.coordinates);
    const expression = await adata.X.get({ genes: expected.genes });
    expect(Array.from(expression.values.slice(0, 2))).toEqual(expected.expression);
    adata.invalidate({ field: "obs", key: column });
    expect(cafeStore.getState().annData.obs[column]).toBeUndefined();
    expect((await adata.obs[column]).values[0]).toBe(expected.annotation);
    await adata.refresh();
    expect(cafeStore.getState().annData.obs).toEqual({});
    expect(cafeStore.getState().annData.uns).toEqual({});
    expect((await adata.obs[column]).values[0]).toBe(expected.annotation);
    await adata.uns.get(["cafe", "trajectory_history_dict", "ref"]);
    console.log(
      JSON.stringify({
        shape: adata.shape,
        column,
        firstCell: adata.obs.index[0],
        trajectory: trajectoryName,
        trajectoryKeys: Object.keys(trajectory),
        rawBasis: expected.basis,
        dimensions: embedding.shape[1],
      }),
    );
  },
  60000,
);
