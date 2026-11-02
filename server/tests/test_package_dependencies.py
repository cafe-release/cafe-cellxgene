"""Required dependencies for installing and launching the packaged viewer."""

from pathlib import Path

from packaging.requirements import Requirement

try:
    import tomllib
except ModuleNotFoundError:
    import tomli as tomllib


def test_viewer_dependencies_are_installed_by_default():
    project = tomllib.loads((Path(__file__).resolve().parents[2] / "pyproject.toml").read_text())
    requirements = {
        requirement.name: requirement
        for requirement in map(Requirement, project["project"].get("dependencies", []))
        if requirement.marker is None
    }
    assert {"cellxgene", "matplotlib"} <= requirements.keys()
    host_versions = requirements["cellxgene"].specifier
    assert "1.3.0" in host_versions
    assert "1.2.0" not in host_versions
    assert "1.4.0" not in host_versions
