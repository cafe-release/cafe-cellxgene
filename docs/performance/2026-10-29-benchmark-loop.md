# Explicit benchmark loop validation

## Scope and semantics

The Explorer Benchmark card now executes one bounded metric: Cafe's `calculate_pseudotime_correlation` (Spearman), with explicit reference, candidate and shared start cell. Summary GETs do not implicitly run benchmarks. Existing scores are preserved; the new metric uses the distinct key `pseudotime_correlation` and records reference/root/time provenance. Table rows expose that provenance rather than treating scores as a universal method ranking.

Writes are in-memory only, invalidate the AnnData revision and runtime caches, and refresh the table after success. Invalid selections, absent cells, computation errors and non-finite correlations do not produce a score. This is not yet the complete multi-metric benchmark framework.

## Real host acceptance

- Native isolated host on 5018, original pancreas dataset (3696 x 27998).
- UI selection: reference `ref`, candidate `comp1`, root `cell_1103`.
- POST `/api/cafe/benchmark/run` returned 200; UI refreshed automatically and displayed **0.900** for `pseudotime_correlation`. Other trajectories displayed n/a rather than fabricated scores.
- First real run exposed serialized wrapper objects after copying. A regression test reproduced the failure; the shared method dataset preparation now restores existing wrappers before core operations.

## Verification

- Backend: `PYTHONPATH=.:server /root/miniconda3/envs/cafe/bin/python -m pytest server/tests -q`: **135 passed**.
- Frontend: `cd client && npm test -- --runInBand`: **123 passed, 1 optional live test skipped**.
- Production bundle built successfully (existing Danfo static-require and bundle-size warnings remain).
- No modifications to original host source, old/new baseline services, or dataset files.
