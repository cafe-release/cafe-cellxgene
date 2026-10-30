# Performance troubleshooting

## Measure the correct launch mode

Use the installed launcher with production assets when measuring user-facing
startup. HMR/source development includes extra build servers and is not comparable.

```bash
cafe-cellxgene launch /path/to/dataset.h5ad --port 5006 --perf
```

Open `http://localhost:5006/` and click **Cafe Plugins**. The launcher prints its
overlay preparation stages. Open `http://localhost:5006/perf` to inspect API request
counts, latency and recorded backend stages. These timings do not measure browser
rendering, and launcher setup timings do not include all dataset loading time.

## Separate the sources of delay

| Symptom | Check |
| --- | --- |
| Slow before the main page opens | Launcher timing output, host discovery, overlay preparation and dataset loading |
| Slow when opening Cafe Plugins | Browser Network/Performance tools; manifest/context requests and frontend asset loading |
| Slow when changing trajectories or layouts | Overlay/context endpoints, dataset size and available saved projections |
| Slow static figures | First render versus repeated requests; selected plot backend and cached outputs |
| Slow Method/Benchmark jobs | Job logs and runtime availability; distinguish computation from UI startup |

## Make comparisons reproducible

Record the dataset, cell/gene counts, host/Cafe versions, launch command, hardware
and browser. Measure the first launch and repeated launches separately: overlay,
API and figure caches affect different stages. Repeat requests and report their
individual timings or summary statistics; do not compare a cold run with a warm one.

Use `--cafe-no-overlay-cache` for a one-run overlay when specifically measuring
overlay preparation without reuse. This does not clear browser, API or figure
caches. A browser reload is not a complete cold-start reset either.

Do not delete user result caches merely to improve timings. Export live session
results before restarting a server. Check that the dataset and expected trajectory
are actually loaded; an error response or empty plot is not a fast successful run.

There is no dataset-independent latency guarantee. Historical development timings
and test counts are not current performance benchmarks.
