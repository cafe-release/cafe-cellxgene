# AnnData-Web validation — 2026-10-28

## Scope
Native Danfo 1.2.0 obs/var tables; asynchronous AnnData loading, stable axes, bounded request cache.
New read-only metadata/read API uses live AnnData only. No cellxgene adapter, no migration of Plot/Method/Explorer/Agent, no H5AD writes, no changes to runtime host source.
Data page has a collapsed, manual validation card; Danfo loads only on button click.

## Evidence
- Client: 110 passed, 1 opt-in live test skipped in default run.
- Backend: 122 passed, including raw 3D coordinate preservation, explicit index aliases, revision conflicts and lazy chunk deployment.
- Opt-in JavaScript real HTTP test: 1 passed, actual pancreas H5AD shape 3696 x 27998, annotation clusters, first cell cell_000, ref trajectory.
- Raw X_umap coordinates and reversed first-two-gene expression requests matched independent H5AD reads.
- Production browser at temporary loopback port 5016: Data card displayed cell_000 Pre-endocrine, cell_001 Ductal, cell_002 Alpha, cell_003 Ductal, cell_004 Ngn3 high EP; ref trajectory exposed X_pca/X_umap. No captured browser warnings/errors in this test.
- Production webpack build succeeded. Main 373784 bytes; Danfo vendor 5623636 bytes; integration chunk 24562 bytes (uncompressed).
- Known build warnings: Danfo prebundled dynamic require (2), asset/entry size limits (2). These were not suppressed. Tested table operations work in the production browser; this does not establish compatibility of every Danfo operation.
- Lazy chunks are included in overlay copying/cache identity, non-HMR dev static links, and packaged frontend assets.

## Reproduce
Start the opt-in fixture server from the repository root:
```bash
PYTHONPATH=. /root/miniconda3/envs/cafe/bin/python server/tests/serve_anndata_web.py --dataset /root/PyCode/scRNA/CellFateExplorer/cafe-release/notebook_dev/hzy/tmp/pancreas_fadata.h5ad
```
In another terminal:
```bash
cd client
ANNDATA_WEB_URL=http://127.0.0.1:5016/api/cafe/anndata npm test -- --runInBand __tests__/lib/anndataWeb/live.test.js
```
The /expected endpoint exists only in the opt-in test fixture, not in the production API.

## Activation
The existing 5006 backend was not replaced. Restart the usual ./scripts/dev.sh after stopping its current run to copy/register the new backend API. Then use Data -> AnnData-Web validation -> Read annotation + trajectory.
No Git commit was made. Existing unrelated changes were preserved.
