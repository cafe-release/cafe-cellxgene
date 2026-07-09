# cafe-cellxgene

`cafe-cellxgene` is a non-invasive CAFE trajectory visualization plugin for
CELLxGENE. It starts native `cellxgene launch` with a lightweight runtime overlay,
so users can add CAFE trajectory tools without modifying the installed CELLxGENE
source tree or pinning to one specific CELLxGENE version.

![cafe-cellxgene](docs/images/cafe-cellxgene.png)

## Features

- Plugin-style integration with native CELLxGENE.
- Pip-installable Python launcher: `cafe-cellxgene`.
- Main modules for Plot, Data, Method, Explorer, and Agent.
- Dynamic trajectory overlay controls for the CELLxGENE main panel.
- Static CAFE plot rendering and export helpers.
- Method execution jobs with progress, logs, cancel, and result retrieval.
- Data and Explorer summaries optimized with lightweight loading and runtime caches.
- Optional API performance monitor at `/perf`.

## Requirements

- Python 3.10+
- A working CELLxGENE installation in the same Python environment
- A CAFE-compatible `.h5ad` dataset
- Node.js/npm only when rebuilding the frontend bundle from source

`cafe-cellxgene` intentionally does not declare `cellxgene` as a Python
dependency. Install and manage CELLxGENE yourself, then use this package as a
launcher/plugin layer.

## Installation

From a local checkout:

```bash
pip install -e .
```

After publishing to PyPI:

```bash
pip install cafe-cellxgene
```

## Quick Start

Launch a dataset exactly like a native CELLxGENE workflow, with the CAFE plugin
injected at runtime:

```bash
cafe-cellxgene launch /path/to/dataset.h5ad
```

From this repository, without installing the console script:

```bash
./scripts/cafe-cellxgene launch /path/to/dataset.h5ad
```

Pass normal CELLxGENE options after the dataset path:

```bash
cafe-cellxgene launch /path/to/dataset.h5ad --port 5005 -d
```

## Runtime Overlay

The launcher keeps native CELLxGENE untouched:

1. Resolves the installed CELLxGENE package root.
2. Creates or reuses a cached overlay at
   `~/.cache/cafe-cellxgene/overlay/<hash>/cellxgene`.
3. Copies only the host runtime directories needed by CELLxGENE (`server/` and
   `client/`) and hard-links unchanged host files when possible.
4. Injects the CAFE backend blueprint and frontend plugin bundle into the overlay.
5. Starts native `cellxgene launch ...` with the overlay first on `PYTHONPATH`.

The overlay cache key includes the CELLxGENE root, `cafe-cellxgene` version,
frontend bundle, and backend runtime assets. Repeated launches reuse the same
overlay until one of those inputs changes.

Useful launcher options:

- `--perf`: enable the API performance monitor at `/perf`.
- `--cafe-no-overlay-cache`: use a one-run temporary overlay.
- `--cafe-keep-overlay`: keep a temporary overlay for inspection.
- `--cafe-host-root /path/to/root`: use an explicit CELLxGENE package root.
- `--cafe-python /path/to/python`: resolve CELLxGENE from a specific Python.
- `--cafe-bundle /path/to/cafe-plugin.js`: use a specific frontend bundle.
- `--cafe-dry-run`: print resolved paths, command, and startup timings.

Environment overrides:

- `CAFE_CELLXGENE_OVERLAY_CACHE`: custom overlay cache directory.
- `CAFE_CELLXGENE_PYTHON`: default Python executable for host resolution.
- `CAFE_CELLXGENE_COMMAND`: default command used to run native CELLxGENE.
- `CAFE_RESULT_DIR`: optional CAFE result/cache directory.

## Performance Monitor

Enable the monitor for one run:

```bash
cafe-cellxgene launch --perf /path/to/dataset.h5ad --port 5005
```

Then open:

```text
http://127.0.0.1:5005/perf
```

The monitor records recent `/api/cafe/*` calls, route counts, average/p95/max
latency, in-flight requests, slow samples, and stage timings for routes such as
Context, Data, Explorer, Method, Cache, and Static Plot.

## Repository Layout

```text
cafe_cellxgene/          Python package and packaged runtime assets
server/                  Flask blueprint and backend utilities
client/                  React plugin frontend
scripts/                 Launch, injection, config, and development scripts
plugin-manifest/         Plugin manifest example and schema
docs/images/             README and documentation images
gateway/                 Reserved multi-dataset gateway placeholder
```

The packaged wheel includes runtime assets under `cafe_cellxgene/assets/`. When
changing backend runtime files or the frontend bundle, keep these packaged assets
in sync before building a release.

## Development

Install frontend dependencies:

```bash
cd client
npm install
```

Build the plugin bundle:

```bash
npm run build
```

Run the full development helper from the repository root:

```bash
bash scripts/dev.sh
```

Optional local configuration can be placed in `.env`; start from:

```bash
cp .env.example .env
```

## Tests

Backend:

```bash
PYTHONPATH=server pytest server/tests
```

Frontend:

```bash
cd client
npm test -- --runInBand
```

## Build A Wheel

```bash
python -m pip wheel . --no-deps --no-build-isolation -w dist-pypi
```

The wheel exposes the `cafe-cellxgene` command and does not vendor CELLxGENE.

## Legacy Injection Mode

The preferred workflow is `cafe-cellxgene launch ...`. A legacy mode is still
available for development or controlled deployments where writing into the target
CELLxGENE package is acceptable:

```bash
bash scripts/config.sh
```

This mode copies backend/frontend connector files into the target CELLxGENE
environment and patches host templates directly.

## Architecture

See [ARCHITECTURE.md](./ARCHITECTURE.md) for the long-form architecture notes,
module boundaries, and gateway roadmap.
