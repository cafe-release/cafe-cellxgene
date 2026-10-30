# AnnData-Web minimum closure — 2026-10-29

## Completed boundary
- Stable obs/var getters, awaited lazy column reads, detached native Danfo Series/DataFrame operations.
- Local-only column/table setters with length/identity alignment; pending reads cannot overwrite setter results.
- Optional onChange and toDict expose JSON-compatible loaded dictionaries; the Cafe validation entry publishes them to Redux annData and DevTools.
- No cellxgene adapter, backend write API, new analysis task or migration of other modules.

## Verification
- Client default suite: 117 passed; 1 optional real-data test skipped.
- Backend suite: 122 passed.
- Real HTTP pancreas test: 1 passed, dataset 3696 x 27998; clusters and ref read correctly. Invalidation removes the Redux annotation; refresh clears loaded dictionaries; subsequent reads restore original H5AD values.
- Production browser smoke at temporary 5017: annotation and ref result displayed. A visible inspection button read window.__CAFE_REDUX_STORE__.getState().annData and showed clusters, first value Pre-endocrine and ref keys. No captured console warnings/errors.
- Production webpack build passed; known Danfo dynamic-require and asset-size warnings remain. Danfo remains a 5.36 MiB asynchronous vendor chunk.
- git diff --check passed. Existing unrelated working-tree changes retained. No commit made.

## Runtime activation
Existing 5006 backend still returned 404 for /api/cafe/anndata/metadata during this check; it was not modified or restarted.
Restart the usual ./scripts/dev.sh to register/copy the new plugin API before using Data -> AnnData-Web validation in the main application.
The 5016 fixture and 5017 smoke page are independent read-only verification processes, not replacement application servers.

## Inspect after the manual read
```javascript
const data = window.__CAFE_REDUX_STORE__.getState().annData;
data.obs.clusters;
data.uns.cafe.trajectory_history_dict.ref;
```
Redux contains a detached dictionary, not a live AnnData instance. Editing Redux in DevTools does not invoke setters or save to the backend.
