# Agent local-context loop validation

## Scope and privacy

User approval limits acceptance to local data and mocked model transport. No dataset summary was sent to an external model during validation.

- Default API mode and all UI requests use `mode: local`, even when model environment variables are present.
- Context is assembled by the server from current trajectory/layout and stored results, not a client-supplied manifest.
- Response reports actual mode, data source, selection, stored structural counts and available metrics/provenance. Local answers are explicitly read-only summaries, not biological inference or executed gene analysis.
- Optional API model mode requires explicit `mode: model`; transport only receives a bounded summary, not X, full obs/var tables or filesystem paths. This branch was tested only with requests.post mocks.
- Missing configuration / provider failure returns a clearly labelled local fallback. Provider error bodies and credentials are not echoed to logs or the browser.
- Frontend uses the central API client, passes current selected IDs, exposes request errors and aborts requests on unmount.

## Real native-host acceptance

Isolated port 5018, original pancreas data:

- `ref / X_umap`: 3696 cells, 27998 genes, **8 milestones / 7 edges / 212 waypoints**.
- Changed Plot selection to `comp1`, reopened Agent: **2 milestones / 1 edge / 201 waypoints**, correctly linked to the new selected trajectory.
- Driver Gene Analysis explicitly reports that no driver-gene ranking or causal mechanism is inferred by this summary.
- Reran Benchmark in the final build: table showed 0.900 plus `ref / cell_1103`; Agent then read the same stored score **0.9004840190969559** and its Spearman/reference/root provenance without a stale cache.

## Verification

- Backend full suite: **140 passed**.
- Frontend full suite: **125 passed, 1 optional live test skipped**.
- Mock coverage: configured credentials still do not trigger local-mode network calls; explicit-model success; model failure; missing model configuration; invalid request and stale selection.
- UI coverage: selected IDs and local mode; provenance; visible errors; abort on unmount.
- Production bundle built successfully; existing Danfo/bundle-size warnings remain.

## Boundary

This node does not implement autonomous tool execution, multistep planning, durable conversations or real-model acceptance. UI remains local-only; enabling external model use and testing it requires a separate user decision.
