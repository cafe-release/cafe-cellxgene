# Module UI refinement acceptance

Approved scope: independent milestone visibility; Plot selection/preview synchronization; AnnData-Web card last; compact method execution toolbar; one Downstream Analysis group; honest local Agent preview.

## Regression evidence

Tests first reproduced five Plot failures (selection did not refresh, hidden nodes remained visible, waypoint-only data was rejected, loading state absent). After fixes the frontend full suite passed 130 tests (one optional live test skipped).

Layout tests first reproduced the old Data order, missing execution toolbar and missing Downstream Analysis group. Their updated assertions and method lifecycle tests pass. IntegrationCards replaces the misspelled Intergration component; the GRN/Enrichment/Pathway cards remain siblings of Driver Gene under Downstream Analysis.

Agent tests first showed all three local topics returning identical answers. The UI now uses Agent · Local Preview, with Trajectory Overview, Stored Metrics and Preview Limitations only. Server responses select relevant stored facts or explicit limitations; arbitrary questions are not presented as reasoning. No external model requests were made.

## Final automated checks

- Backend: `PYTHONPATH=.:server /root/miniconda3/envs/cafe/bin/python -m pytest server/tests -q`: **141 passed**.
- Frontend: `cd client && npm test -- --runInBand`: **131 passed, 1 skipped**.
- Production webpack build succeeds. Existing Danfo static-require and bundle-size warnings remain.

## Native browser evidence

- Port 5018: changed ref to Comp1; both preview and host showed two nodes. Disabled Show milestone nodes: both had zero circles and retained one line. This was checked against actual DOM, not only mocked rendering.
- Complete updated backend preview uses port **5019** and the same original pancreas dataset. Port 5018 remains running to preserve its additional live-session trajectory; original 5005/5006 services, source dataset and host source were not modified.
- Method toolbar, Data's last validation card and all four Downstream Analysis child cards were checked in the native browser. Agent's Limitations and Stored Metrics views returned distinct local responses.
- Additional regression: current `X_pca` with host option `pca` previously displayed the first option `umap`; selection now resolves the X_ alias to the actual option.

## Boundaries

These UI changes do not add new GRN/enrichment/pathway algorithms or a reasoning agent. Method/benchmark results remain live-session only unless explicitly exported. Local preview never interprets arbitrary biological questions as if an LLM answered them.
