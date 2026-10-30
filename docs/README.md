# Documentation index

Use the current guides for setup and architecture. Dated records document what
was tested at that time; their ports, paths and limitations are not startup defaults.

## 📚 Current guides

| Document | Purpose |
| --- | --- |
| [Project README](../README.md) | Features, limits and quick start |
| [Architecture](../ARCHITECTURE.md) | Directories, Python package/backend split and runtime flow |
| [Development](development.md) | Source/HMR launch, tests, package assets and troubleshooting |
| [AnnData-Web API](../client/src/lib/anndataWeb/README.md) | Specialized frontend data/cache API, not required for ordinary UI use |
| [Gateway note](../gateway/README.md) | Reserved multi-dataset scope; not implemented |

## 🔍 Historical validation

Records remain in `performance/` to preserve evidence; the directory includes
functional acceptance as well as performance notes.

- [AnnData-Web validation](performance/2026-10-28-anndata-web-validation.md) and [closure](performance/2026-10-29-anndata-web-closure.md)
- [Main-panel trajectory](performance/2026-10-29-main-panel-trajectory.md)
- [Method result loop](performance/2026-10-29-method-result-loop.md)
- [Benchmark loop](performance/2026-10-29-benchmark-loop.md)
- [Agent local loop](performance/2026-10-29-agent-local-loop.md)
- [Module UI refinement](performance/2026-10-29-module-ui-refinement.md)

`images/` holds documentation screenshots. `superpowers/plans/` contains internal
implementation plans when present, not the current user guide. Local baseline
notes and TODO files may be untracked and are not release documentation.
