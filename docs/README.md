# Documentation

| Guide | Purpose |
| --- | --- |
| [Quick start](../README.md) | Features, requirements, CLI and FateAnnData launch |
| [Architecture](../ARCHITECTURE.md) | Source directories, installed package and runtime overlay |
| [Development](development.md) | Source/HMR launch, tests, build assets and troubleshooting |
| [Performance](performance.md) | Measure startup and API latency; distinguish cold and warm runs |
| [Release](releasing.md) | Build distributions and publish tagged versions to PyPI |
| [AnnData-Web API](../client/src/lib/anndataWeb/README.md) | Frontend data loading/cache API for developers |

The CLI uses a runtime overlay rather than modifying the installed CELLxGENE
source. HMR development modifies the configured host checkout; use a dedicated
development checkout. Consult the development guide before choosing a launch mode.

`images/` contains user-facing screenshots. Dated acceptance logs and agent plans
under `performance/` and `superpowers/` are local-only, Git-ignored development
records, not release documentation. Current guides do not depend on those files.
