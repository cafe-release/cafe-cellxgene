# Method result loop validation

## Scope

Local Python Comp1 submission -> job status/logs -> live trajectory write-back -> forced context/cache refresh -> main-panel visualization. Existing trajectory IDs are protected against accidental overwrite; cancellation is checked before committing results.

The isolated native host runs on port 5018, using the pancreas dataset (3696 cells, 27998 genes). Ports 5005/5006 and the original host source were not changed.

## Findings and changes

- Native cellxgene uses positional axes. Prepare an isolated method copy with stable biological IDs, without mutating host row indices.
- FateAnnData.copy() can return AnnData in the installed runtime. Restore the FateAnnData subtype before inference.
- Use Cafe's waypoint projection for each available X_ embedding before result write-back.
- Generate unique default trajectory IDs and refresh the actual returned ID, rather than assuming the method name is the result ID.
- Force context refresh without changing the host layout; invalidate loaded AnnData snapshots and stale in-flight context responses.
- Render log text, avoid overlapping polling requests, and expose result retrieval errors.

## Evidence

- Backend: `PYTHONPATH=.:server /root/miniconda3/envs/cafe/bin/python -m pytest server/tests -q`: **128 passed**.
- Frontend: `cd client && npm test -- --runInBand`: **122 passed, 1 optional live test skipped**.
- Real native-host job `ba8edc69-f001-4cb1-b453-074fa2fa8c0c`: succeeded with `comp1-ba8edc69`, 2 milestones, 1 edge, 201 waypoints, X_pca/X_umap projections.
- Clicking Visualize in Plot selected the new result and enabled overlay. DOM inspection found **2 circles and 1 line** under `model-transformation-group`.

## Boundary

Result changes are live-session only; this node does not implement durable H5AD export. Real acceptance covers Comp1/Python, not every optional R/container runtime.
