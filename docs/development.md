# Development and launch guide

Commands below run in WSL/Linux, from the repository root, using an environment
with CELLxGENE and Cafe already installed. The package metadata does not install
the scientific/runtime dependencies for you. CI uses Node.js 20 for frontend checks.

## 🔧 Choose a launch mode

| Mode | Command | Assets used | Writes to original host? |
| --- | --- | --- | --- |
| Installed launcher | `cafe-cellxgene launch DATASET` | `cafe_cellxgene/assets/` by default | No; prepares an overlay |
| Repository launcher | `./scripts/cafe-cellxgene launch DATASET` | Root `server/`, `scripts/`, `dist/` | No; prepares an overlay |
| HMR development | `bash scripts/dev.sh` | Source backend and frontend dev servers | Yes; use a dedicated host checkout |
| Legacy direct injection | `bash scripts/config.sh` | Source files and built bundle | Yes; not the normal launch path |

The CLI does not automatically source `.env`. The shell development/config
helpers do. `--cafe-project-root` explicitly selects another asset tree;
`CAFE_CELLXGENE_ROOT` provides the same default override.

### Source launcher

Build the frontend before using the repository wrapper:

```bash
npm --prefix client ci
npm --prefix client run build
./scripts/cafe-cellxgene launch /path/to/dataset.h5ad --port 5006
```

To select the Python runtime explicitly, prefix the last command with
`CAFE_CELLXGENE_PYTHON=/path/to/env/bin/python`. The wrapper otherwise prefers
an activated Conda environment containing CELLxGENE, then its existing local fallbacks.

### Development helper

Copy `.env.example` to `.env` only if `.env` does not already exist. Configure:

| Variable | Meaning |
| --- | --- |
| `CELLXGENE_SOURCE_ROOT` | Dedicated CELLxGENE source checkout, including its Makefile |
| `CELLXGENE_CONDA_ENV` | Conda environment containing the host and scientific runtime |
| `CELLXGENE_DATASET` | Absolute path to the dataset |
| `CELLXGENE_PORT` | Backend/UI entry, default `5006` |
| `CXG_CLIENT_PORT` | Host frontend assets, default `3100` |
| `CELLXGENE_PLUGIN_DEV_PORT` | Plugin HMR assets, default `3101` |

```bash
conda activate cafe
bash scripts/dev.sh
```

Open the backend URL printed by the script, normally `http://localhost:5006/`,
not the frontend asset-server URL. The legacy application can retain
`5005/3000/3001`. Conflicting ports are reported unless force-kill is explicitly
enabled. The script uses `--verbose` by default and writes logs/PIDs to `log/`.

`CELLXGENE_PLUGIN_HMR=0` uses a built bundle instead of plugin HMR;
`CELLXGENE_BUILD_PLUGIN=1` requests a build. Starting the helper can stop the
previous processes recorded in its `log/dev.pids`; it is not a read-only check.

## ⚙️ Launcher options

Normal CELLxGENE options, such as `--port`, are passed through. Cafe-specific options:

| Option | Purpose |
| --- | --- |
| `--cafe-python PATH` | Select Python for host discovery and the default adjacent CELLxGENE executable |
| `--cafe-host-root PATH` | Select the CELLxGENE runtime root explicitly |
| `--cafe-command COMMAND` | Override the native CELLxGENE command |
| `--cafe-project-root PATH` | Select source/package asset root |
| `--cafe-bundle PATH` | Override frontend main bundle; sibling lazy chunks are also copied |
| `--cafe-no-overlay-cache` | Create a one-run temporary overlay |
| `--cafe-keep-overlay` | Retain that temporary overlay for inspection |
| `--cafe-dry-run` | Prepare/resolve the overlay and print the command/timings without starting the server |
| `--perf` | Enable API monitoring at `/perf` |

`--cafe-dry-run` can still create cache files. The default overlay cache is
`~/.cache/cafe-cellxgene/overlay/`; override it with `CAFE_CELLXGENE_OVERLAY_CACHE`.
`CAFE_CELLXGENE_PYTHON` and `CAFE_CELLXGENE_COMMAND` provide launcher defaults.
`CAFE_RESULT_DIR` optionally supplies a Cafe cache/result directory.

```bash
cafe-cellxgene launch --perf /path/to/dataset.h5ad --port 5006
```

Then open `http://localhost:5006/perf` for request counts, latency and stage timings.
Agent's UI always requests local mode; configuring model credentials alone does
not enable external model calls in the UI.
See [Performance troubleshooting](performance.md) for measurement guidance.

## 🔍 Tests

```bash
PYTHONPATH=.:server python -m pytest server/tests -q
npm --prefix client test -- --runInBand
```

The optional AnnData-Web live test needs a separately running fixture; its default
skip does not mean a normal unit-test failure. Tests are not a compatibility
guarantee for every optional method runtime or CELLxGENE version.

## 📦 Synchronize release assets

The root backend and frontend source are authoritative. `cafe_cellxgene/assets/`
contains files shipped to users. Large frontend bundles are Git-ignored;
`npm run build` automatically synchronizes all frontend chunks/licenses via its
postbuild script. Node.js/npm is needed when installing from a fresh source clone,
but not for installing a prebuilt wheel. Editable installs and wheel builds alone
do not compile JavaScript. After changing runtime code:

```bash
npm --prefix client run build
cp server/cafe_api.py cafe_cellxgene/assets/server/
cp server/cafe_util/*.py cafe_cellxgene/assets/server/cafe_util/
cp server/cafe_services/*.py cafe_cellxgene/assets/server/cafe_services/
cp scripts/inject_client.html cafe_cellxgene/assets/scripts/
PYTHONPATH=.:server python -m pytest server/tests/test_cafe_launch_overlay.py -q
python -m pip wheel . --no-deps --no-build-isolation -w dist-pypi
```

The frontend sync removes obsolete generated chunks. If backend source files were
removed or renamed, reconcile those copied assets manually. The overlay tests
check asset synchronization; `pyproject.toml`/`MANIFEST.in` define package inclusion.
For version tags, wheel/sdist checks and PyPI authentication, see [Release](releasing.md).

## 💡 Common pitfalls

- **Changes do not appear:** the installed CLI uses packaged assets, even with `pip install -e .`; synchronize them or use the repository wrapper after building. Restart to load backend changes, after exporting live results you want to keep.
- **Blank page at 3100/3101:** these are development asset servers; open the backend entry URL.
- **No trajectories:** verify the file contains Cafe trajectory results; a plain AnnData file does not create inferred trajectories automatically.
- **Method unavailable:** install its Python/R/Conda/container dependencies in the selected runtime. A catalog entry is not proof all optional dependencies are ready.
- **Host hook mismatch:** inspect `--cafe-dry-run` paths and the host version; the overlay relies on specific host hook locations.
- **Lost session results:** the original input file is not overwritten; explicitly export results before stopping the server.
