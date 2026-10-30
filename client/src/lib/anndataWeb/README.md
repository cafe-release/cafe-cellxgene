# AnnData-Web: lazy reads, local setters and inspectable dictionaries

AnnData handles loading, stable axes and request caching. obs/var are lazy accessors returning native Danfo 1.2.0 Series; frame returns a native DataFrame copy. No cellxgene adapter or backend write API is implemented.

```javascript
import { AnnData } from "./index";
import { createCafeAdapter } from "./adapters/cafe";

const adata = new AnnData({ adapter: createCafeAdapter() });
await adata.initialize(); // metadata and stable axes, not X or the entire uns
const clusters = await adata.obs["clusters"]; // first read loads; later reads reuse data
clusters.values;
adata.obs.loc({ rows: clusters.eq("Beta") }); // loaded columns only
adata.obs.frame.head(5); // a detached native Danfo DataFrame

const symbols = await adata.var["gene_symbol"]; // use keys declared in schema.var
const expression = await adata.X.get({ genes: ["SOX2"] });
const embedding = await adata.obsm.get("X_umap");
const trajectory = await adata.uns.get(["cafe", "trajectory_history_dict", "ref"]);
```

## Contracts
- await adata.obs[key] and await adata.var[key] always return a Promise resolving to a detached native Danfo Series, even on cache hits. There is no implicit network wait in JavaScript.
- obs/var are stable getter-backed Proxy accessors, not DataFrame instances themselves. frame provides the native DataFrame copy. loadObs/loadVar remain optional batch prefetch helpers.
- columns lists loaded/local columns; keys() lists available remote and local columns. index always exposes the stable full axis; shape is [axis length, loaded column count].
- Table methods operate synchronously on copies of loaded columns only; they do not implicitly load all annotations. A saved Series/DataFrame is a snapshot, not a live view.
- Reserved names such as index, columns, frame, column and then are not dictionary reads. Use await adata.obs.column(name) for colliding column names or explicit missing-column errors.
- Column setters accept a full-length array/TypedArray or an indexed Danfo Series; Series are aligned by identity. Whole-table setters accept a full-axis Danfo DataFrame. Invalid length/IDs reject before changing data.
- Setters are local only: adata.obs["clusters"] = values or adata.obs = frame. They update snapshots, invalidate pending field reads, and never write the backend/H5AD. refresh() discards local edits.
- Matrices return rowIndex, columnIndex, shape, and a row-major Float64Array. Missing numeric values become NaN. X requests require unique, explicit gene IDs.
- obsm always means raw stored coordinates, preserving all dimensions. No normalization, layout aliasing or viewport transformation.
- uns paths must be non-empty. Tagged dataframe/series objects inside uns are serialized tables, not automatically materialized Danfo instances.
- invalidate({field: "obs", key: "clusters"}) drops that loaded column and invalidates the field's requests. invalidate() drops all loaded payloads but retains metadata. refresh() also reacquires metadata and axes.
- Backend revision conflicts return HTTP 409; call refresh() explicitly, then retry. No silent cross-version mixing.
- The approximate byte budget (default 32 MiB) applies to request-cache payloads, not loaded tables, published dictionaries, Redux history, transient copies or total JS heap. Loaded data remains until invalidation/refresh.
- Invalidation makes old pending requests ineligible to populate a new snapshot; it does not cancel HTTP transport.
- One read is capped at 2 million matrix values / 16 MiB JSON response. This is not a sparse/full-matrix computation engine.

## Backend
GET /api/cafe/anndata/metadata
POST /api/cafe/anndata/read with {field, revision, key | genes | path}.

Only the live AnnData is read. Stable axis IDs come from the adaptor's declared index when available, otherwise AnnData indices. Unsupported Python values are rejected, not silently stringified.
Backend writers call invalidate_anndata() after successfully updating live data. External in-place writes must also call it; automatic mutation detection is not implemented.

## Manual validation
Data → AnnData-Web validation → Read annotation + trajectory.
The example dynamically imports Danfo only on click, reads one annotation and one trajectory, and shows the first five cells plus trajectory keys/layouts/metrics. Other modules remain unchanged.

The optional live.test.js uses the loopback-only fixture in server/tests/serve_anndata_web.py; see docs/performance/2026-10-28-anndata-web-validation.md for commands and measured bundle sizes.

## Redux and console inspection
AnnData has no Redux dependency. Its optional onChange(snapshot) callback receives detached JSON-compatible dictionaries after initialize, load, assignment, invalidation and refresh. toDict() produces the same snapshot explicitly. TypedArrays become ordinary arrays; non-finite numeric values become null.

The Data validation example already connects onChange to the Cafe store. After clicking its read button, inspect Redux DevTools (store name cafe-cellxgene) -> annData, or use:

```javascript
const data = window.__CAFE_REDUX_STORE__.getState().annData;
data.obs.clusters;
data.uns.cafe.trajectory_history_dict.ref;
```

Snapshot shape:
```text
annData
  datasetId, revision, shape, obsNames, varNames, schema
  obs: { loadedColumn: [...] }
  var: { loadedColumn: [...] }
  X: { serializedGeneQuery: { rowIndex, columnIndex, shape, values, dtype } }
  obsm: { basis: { rowIndex, columnIndex, shape, values, coordinateSpace } }
  uns: { requested nested paths }
```

Redux contains only loaded dictionaries, never AnnData/Danfo instances, proxies, Promises or transport/cache objects. It is a one-way inspection mirror, not an editable source of backend truth; editing it in DevTools does not call setters or update the server. Without a Data validation read, annData is null.
