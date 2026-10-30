# Release to PyPI

## One-time setup

The workflow `.github/workflows/publish-pypi.yml` runs on **GitHub** when a numeric
version tag such as `0.1.1` or `0.1.1rc0` is pushed (no `v` prefix). A tag pushed
only to Gitee does not trigger GitHub Actions. Check
`git remote -v` and select the actual GitHub remote before pushing a release.

Configure a PyPI Trusted Publisher (or a pending publisher for the first release):

| Field | Value |
| --- | --- |
| PyPI project name | `cafe-cellxgene` (must be available or owned by you) |
| Owner / repository | Your actual GitHub owner and repository |
| Workflow filename | `publish-pypi.yml` |
| Environment | `pypi` |

Create the GitHub repository environment `pypi`. Recommended protections include
required approval and allowing only release tags. The workflow uses OIDC and does
not require a long-lived PyPI API-token secret. Do not grant publishing rights to
a repository you do not control.

See the official [publisher setup](https://docs.pypi.org/trusted-publishers/adding-a-publisher/)
and [new-project setup](https://docs.pypi.org/trusted-publishers/creating-a-project-through-oidc/).

## Prepare and check distributions locally

Set `project.version` in `pyproject.toml` to a new, unused PyPI version. Build the
frontend first: generated bundles are not tracked by Git but must be in the wheel
and source distribution. Backend release copies must also match their sources;
the launcher tests check this.

```bash
npm --prefix client ci
npm --prefix client test -- --runInBand
npm --prefix client run build
python -m pip install build twine
PYTHONPATH=.:server python -m pytest server/tests -q
python -m build --outdir dist-pypi
python -m twine check dist-pypi/*
```

Use a fresh checkout/output directory for each release; old files in `dist-pypi/`
must not be uploaded with a different version. The workflow builds from a fresh
tag checkout and checks that the wheel includes the main bundle and lazy chunks.
Scientific host/runtime dependencies are not installed by the package itself;
the README describes the required environment.

## Publish a version tag

After committing and pushing the release changes to your GitHub remote, create
and push the matching tag. For example, when `project.version` is `0.1.0`:

```bash
git tag 0.1.0
git push <github-remote> 0.1.0
```

Replace `<github-remote>` with your configured GitHub remote name. Tagging and
pushing are deliberate release actions; merely editing the workflow does not
publish anything. The tag must match `project.version` exactly, without a `v`
prefix, including any pre-release suffix. For example, `version = "0.1.1rc0"`
requires the tag `0.1.1rc0`; a `v0.1.1rc0` tag is not a release trigger.

The build job checks the version, runs tests, builds production assets, builds
wheel/sdist and validates package metadata/resources. Only then does the separate
`pypi` job obtain publishing credentials and upload the verified artifacts.

For failures, read the failing job's logs. Fix mismatched tags, missing assets or
Trusted Publisher configuration before retrying. PyPI does not allow replacing
an already published file with different contents; use a new version for changes.
The workflow does not silently skip existing releases and does not create a
GitHub Release automatically.

Publishing follows the [PyPA GitHub Actions guide](https://packaging.python.org/en/latest/guides/publishing-package-distribution-releases-using-github-actions-ci-cd-workflows/).
