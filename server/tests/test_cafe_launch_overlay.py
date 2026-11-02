from __future__ import annotations

import os
import sys
from pathlib import Path

import pytest


REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from cafe_cellxgene.assets import packaged_assets_root  # noqa: E402
from cafe_cellxgene.cli import (
    build_launch_env,
    build_launch_argv,
    find_project_root,
    launch,
    parse_launch_args,
)  # noqa: E402
from cafe_cellxgene.overlay import _python_env_without_paths, prepare_cached_overlay, prepare_overlay  # noqa: E402


def test_overlay_copies_and_hashes_lazy_frontend_chunks(tmp_path):
    from cafe_cellxgene.overlay import _copy_frontend_bundle, build_overlay_cache_key

    host = tmp_path / "host"
    project = tmp_path / "project"
    overlay = tmp_path / "overlay"
    write_fake_cellxgene_host(host)
    write_fake_cafe_project(project)
    bundle = project / "dist" / "cafe-plugin.js"
    chunk = project / "dist" / "663.cafe-plugin.js"
    chunk.write_text("lazy-v1")
    before = build_overlay_cache_key(host_root=host, project_root=project, bundle_path=bundle)
    _copy_frontend_bundle(project, overlay, bundle)
    assert (overlay / "server/common/web/static/663.cafe-plugin.js").read_text() == "lazy-v1"
    chunk.write_text("lazy-v2")
    assert build_overlay_cache_key(host_root=host, project_root=project, bundle_path=bundle) != before


def write_fake_cellxgene_host(root: Path) -> None:
    app_py = root / "server" / "app" / "app.py"
    app_py.parent.mkdir(parents=True)
    app_py.write_text(
        "\n".join(
            [
                "import server.common.rest as common_rest",
                "",
                "class App:",
                "    def __init__(self):",
                "        self.app.register_blueprint(resources.blueprint)",
                "",
            ]
        ),
        encoding="utf-8",
    )

    launch_py = root / "server" / "cli" / "launch.py"
    launch_py.parent.mkdir(parents=True)
    launch_py.write_text(
        "\n".join(
            [
                "def launch(server, server_config):",
                "    server.app.run(",
                "        host=server_config.app__host,",
                "        debug=server_config.app__debug,",
                "        port=server_config.app__port,",
                "        threaded=not server_config.app__debug,",
                "        use_debugger=False,",
                "        use_reloader=False,",
                "    )",
                "",
            ]
        ),
        encoding="utf-8",
    )

    client_template = root / "client" / "index_template.html"
    client_template.parent.mkdir(parents=True)
    client_template.write_text("<html><body><div id='cellxgene'></div></body></html>", encoding="utf-8")

    backend_template = root / "server" / "common" / "web" / "templates" / "index.html"
    backend_template.parent.mkdir(parents=True)
    backend_template.write_text("<html><body><div id='cellxgene'></div></body></html>", encoding="utf-8")


def write_fake_cafe_project(root: Path) -> None:
    scripts = root / "scripts"
    scripts.mkdir(parents=True)
    scripts.joinpath("inject_client.html").write_text(
        "<!-- CAFE-PLUGIN-INJECTION START -->"
        '<script src="static/cafe-plugin.js"></script>'
        "<!-- CAFE-PLUGIN-INJECTION END -->",
        encoding="utf-8",
    )

    server = root / "server"
    server.mkdir()
    server.joinpath("cafe_api.py").write_text("cafe_bp = object()\ncafe_pages_bp = object()\n", encoding="utf-8")
    util = server / "cafe_util"
    util.mkdir()
    util.joinpath("__init__.py").write_text("VALUE = 1\n", encoding="utf-8")
    services = server / "cafe_services"
    services.mkdir()
    services.joinpath("__init__.py").write_text("", encoding="utf-8")
    services.joinpath("trajectory.py").write_text("SERVICE = 1\n", encoding="utf-8")

    dist = root / "dist"
    dist.mkdir()
    dist.joinpath("cafe-plugin.js").write_text("window.CafePlugin = {};\n", encoding="utf-8")


def test_prepare_overlay_patches_only_the_overlay_copy(tmp_path: Path) -> None:
    host_root = tmp_path / "site-packages"
    project_root = tmp_path / "cafe-cellxgene"
    overlay_root = tmp_path / "overlay" / "site-packages"
    write_fake_cellxgene_host(host_root)
    write_fake_cafe_project(project_root)

    original_app = (host_root / "server" / "app" / "app.py").read_text(encoding="utf-8")

    prepared = prepare_overlay(host_root=host_root, project_root=project_root, overlay_root=overlay_root)

    assert prepared == overlay_root
    assert (host_root / "server" / "app" / "app.py").read_text(encoding="utf-8") == original_app
    overlay_app = (overlay_root / "server" / "app" / "app.py").read_text(encoding="utf-8")
    assert "from server.cafe_api import cafe_bp, cafe_pages_bp  # CAFE-CONNECTOR" in overlay_app
    assert "self.app.register_blueprint(cafe_bp)  # CAFE-CONNECTOR" in overlay_app
    assert "self.app.register_blueprint(cafe_pages_bp)  # CAFE-CONNECTOR" in overlay_app
    overlay_launch = (overlay_root / "server" / "cli" / "launch.py").read_text(encoding="utf-8")
    assert "threaded=True,  # CAFE-CONNECTOR" in overlay_launch
    assert "threaded=not server_config.app__debug" not in overlay_launch
    assert (overlay_root / "server" / "cafe_api.py").read_text(
        encoding="utf-8"
    ) == "cafe_bp = object()\ncafe_pages_bp = object()\n"
    assert (overlay_root / "server" / "cafe_util" / "__init__.py").read_text(encoding="utf-8") == "VALUE = 1\n"
    assert (overlay_root / "server" / "cafe_services" / "trajectory.py").read_text(encoding="utf-8") == "SERVICE = 1\n"
    assert (overlay_root / "server" / "common" / "web" / "static" / "cafe-plugin.js").exists()
    assert "CAFE-PLUGIN-INJECTION" in (overlay_root / "client" / "index_template.html").read_text(encoding="utf-8")


def test_prepare_overlay_fails_when_target_exists(tmp_path: Path) -> None:
    host_root = tmp_path / "site-packages"
    project_root = tmp_path / "cafe-cellxgene"
    overlay_root = tmp_path / "overlay" / "site-packages"
    write_fake_cellxgene_host(host_root)
    write_fake_cafe_project(project_root)
    overlay_root.mkdir(parents=True)

    with pytest.raises(FileExistsError):
        prepare_overlay(host_root=host_root, project_root=project_root, overlay_root=overlay_root)


def test_prepare_overlay_hardlinks_unmodified_host_files(tmp_path: Path) -> None:
    host_root = tmp_path / "site-packages"
    project_root = tmp_path / "cafe-cellxgene"
    overlay_root = tmp_path / "overlay" / "site-packages"
    write_fake_cellxgene_host(host_root)
    write_fake_cafe_project(project_root)
    host_asset = host_root / "server" / "common" / "web" / "static" / "native.js"
    host_asset.parent.mkdir(parents=True, exist_ok=True)
    host_asset.write_text("native asset\n", encoding="utf-8")

    prepare_overlay(host_root=host_root, project_root=project_root, overlay_root=overlay_root)

    overlay_asset = overlay_root / "server" / "common" / "web" / "static" / "native.js"
    assert overlay_asset.stat().st_ino == host_asset.stat().st_ino


def test_prepare_overlay_copies_only_host_runtime_dirs(tmp_path: Path) -> None:
    host_root = tmp_path / "site-packages"
    project_root = tmp_path / "cafe-cellxgene"
    overlay_root = tmp_path / "overlay" / "site-packages"
    write_fake_cellxgene_host(host_root)
    write_fake_cafe_project(project_root)
    unrelated = host_root / "numpy" / "__init__.py"
    unrelated.parent.mkdir(parents=True)
    unrelated.write_text("expensive dependency\n", encoding="utf-8")

    prepare_overlay(host_root=host_root, project_root=project_root, overlay_root=overlay_root)

    assert (overlay_root / "server" / "app" / "app.py").is_file()
    assert (overlay_root / "client" / "index_template.html").is_file()
    assert not (overlay_root / "numpy").exists()


def test_prepare_cached_overlay_reuses_matching_overlay(tmp_path: Path) -> None:
    host_root = tmp_path / "site-packages"
    project_root = tmp_path / "cafe-cellxgene"
    cache_root = tmp_path / "cache"
    write_fake_cellxgene_host(host_root)
    write_fake_cafe_project(project_root)

    first = prepare_cached_overlay(host_root=host_root, project_root=project_root, cache_root=cache_root)
    marker = first.overlay_root / "server" / "cafe-cache-marker.txt"
    marker.write_text("reused\n", encoding="utf-8")

    second = prepare_cached_overlay(host_root=host_root, project_root=project_root, cache_root=cache_root)

    assert second.overlay_root == first.overlay_root
    assert second.reused is True
    assert marker.read_text(encoding="utf-8") == "reused\n"


def test_prepare_cached_overlay_changes_when_runtime_assets_change(tmp_path: Path) -> None:
    host_root = tmp_path / "site-packages"
    project_root = tmp_path / "cafe-cellxgene"
    cache_root = tmp_path / "cache"
    write_fake_cellxgene_host(host_root)
    write_fake_cafe_project(project_root)

    first = prepare_cached_overlay(host_root=host_root, project_root=project_root, cache_root=cache_root)
    (project_root / "server" / "cafe_api.py").write_text(
        "cafe_bp = object()\ncafe_pages_bp = object()\nCHANGED = 1\n", encoding="utf-8"
    )
    second = prepare_cached_overlay(host_root=host_root, project_root=project_root, cache_root=cache_root)

    assert second.overlay_root != first.overlay_root
    assert second.reused is False
    assert "CHANGED = 1" in (second.overlay_root / "server" / "cafe_api.py").read_text(encoding="utf-8")


def test_launch_args_are_split_between_cafe_and_cellxgene() -> None:
    parsed, cellxgene_args = parse_launch_args(
        [
            "--cafe-host-root",
            "/tmp/native-cellxgene",
            "--cafe-dry-run",
            "dataset.h5ad",
            "--port",
            "5005",
        ]
    )

    assert parsed.cafe_host_root == "/tmp/native-cellxgene"
    assert parsed.cafe_dry_run is True
    assert cellxgene_args == ["dataset.h5ad", "--port", "5005"]


def test_launch_perf_option_is_consumed_by_cafe_launcher() -> None:
    parsed, cellxgene_args = parse_launch_args(["--perf", "dataset.h5ad", "-d"])

    assert parsed.cafe_perf is True
    assert cellxgene_args == ["dataset.h5ad", "-d"]


def test_launch_args_can_disable_overlay_cache() -> None:
    parsed, cellxgene_args = parse_launch_args(["--cafe-no-overlay-cache", "dataset.h5ad"])

    assert parsed.cafe_overlay_cache is False
    assert cellxgene_args == ["dataset.h5ad"]


def test_launch_dry_run_uses_cached_overlay_and_prints_timing(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
    capsys: pytest.CaptureFixture[str],
) -> None:
    host_root = tmp_path / "site-packages"
    project_root = tmp_path / "cafe-cellxgene"
    cache_root = tmp_path / "cache"
    write_fake_cellxgene_host(host_root)
    write_fake_cafe_project(project_root)
    monkeypatch.setenv("CAFE_CELLXGENE_OVERLAY_CACHE", str(cache_root))

    status = launch(
        [
            "--cafe-host-root",
            str(host_root),
            "--cafe-project-root",
            str(project_root),
            "--cafe-dry-run",
            "dataset.h5ad",
        ]
    )

    captured = capsys.readouterr()
    assert status == 0
    assert f"Overlay cache: {cache_root}" in captured.out
    assert "Overlay reused: no" in captured.out
    assert "Startup timings:" in captured.out
    assert "prepare_overlay" in captured.out
    assert "/cellxgene" in captured.out


def test_launch_args_default_cellxgene_command_next_to_cafe_python(tmp_path: Path) -> None:
    bin_dir = tmp_path / "env" / "bin"
    bin_dir.mkdir(parents=True)
    python_path = bin_dir / "python"
    cellxgene_path = bin_dir / "cellxgene"
    python_path.write_text("", encoding="utf-8")
    cellxgene_path.write_text("", encoding="utf-8")

    parsed, _ = parse_launch_args(["--cafe-python", str(python_path), "dataset.h5ad"])

    assert parsed.cafe_command == str(cellxgene_path)


def test_launch_env_puts_overlay_first_on_pythonpath(tmp_path: Path) -> None:
    env = build_launch_env(tmp_path / "overlay", base_env={"PYTHONPATH": os.pathsep.join(["/old/one", "/old/two"])})

    assert env["PYTHONPATH"].split(os.pathsep) == [str(tmp_path / "overlay"), "/old/one", "/old/two"]


def test_launch_env_enables_perf_monitor_when_requested(tmp_path: Path) -> None:
    env = build_launch_env(tmp_path / "overlay", base_env={}, enable_perf_monitor=True)

    assert env["CAFE_PERF_MONITOR"] == "1"


def test_host_resolution_env_removes_cafe_project_from_pythonpath(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    cafe_root = tmp_path / "cafe-cellxgene"
    other_path = tmp_path / "other"
    monkeypatch.setenv("PYTHONPATH", os.pathsep.join([str(cafe_root), str(other_path)]))

    env = _python_env_without_paths([cafe_root])

    assert env["PYTHONPATH"] == str(other_path)


def test_launch_argv_runs_native_cellxgene_launch_with_passthrough_args() -> None:
    argv = build_launch_argv("cellxgene", ["dataset.h5ad", "--port", "5005"])

    assert argv == ["cellxgene", "launch", "dataset.h5ad", "--port", "5005"]


def test_pyproject_exposes_cafe_cellxgene_console_script() -> None:
    pyproject = (REPO_ROOT / "pyproject.toml").read_text(encoding="utf-8")

    assert "[project.scripts]" in pyproject
    assert 'name = "cafe-cellxgene"' in pyproject
    assert 'cafe-cellxgene = "cafe_cellxgene.cli:main"' in pyproject
    assert "cellxgene" + "-cafe = " not in pyproject


def test_cli_help_and_status_use_cafe_cellxgene_name(capsys: pytest.CaptureFixture[str]) -> None:
    from cafe_cellxgene.cli import main

    assert main([]) == 0
    captured = capsys.readouterr()

    assert "usage: cafe-cellxgene <command>" in captured.out
    assert "cellxgene" + "-cafe" not in captured.out


def test_packaged_assets_include_runtime_connector_files() -> None:
    assets_root = packaged_assets_root()

    assert (assets_root / "server" / "cafe_api.py").is_file()
    assert (assets_root / "server" / "cafe_services" / "__init__.py").is_file()
    assert (assets_root / "server" / "cafe_services" / "trajectory.py").is_file()
    assert (assets_root / "server" / "cafe_util" / "__init__.py").is_file()
    assert (assets_root / "server" / "cafe_util" / "plot.py").is_file()
    assert (assets_root / "scripts" / "inject_client.html").is_file()
    assert (assets_root / "frontend" / "cafe-plugin.js").is_file()


def test_installed_cli_uses_packaged_assets_when_project_root_is_not_overridden(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.delenv("CAFE_CELLXGENE_ROOT", raising=False)

    assert find_project_root() == packaged_assets_root()


def test_pyproject_includes_package_assets_without_declaring_cellxgene_dependency() -> None:
    pyproject = (REPO_ROOT / "pyproject.toml").read_text(encoding="utf-8")

    assert "include-package-data = true" in pyproject
    assert "[tool.setuptools.package-data]" in pyproject
    assert '"cafe_cellxgene"' in pyproject
    assert '"assets/**"' in pyproject
    project_metadata = pyproject.split("[project]", 1)[1].split("[project.scripts]", 1)[0]
    assert "dependencies" not in project_metadata


def test_python_package_source_is_tracked() -> None:
    package_root = REPO_ROOT / "cafe_cellxgene"

    assert package_root.is_dir()
    assert (package_root / "__init__.py").is_file()
    assert (package_root / "cli.py").is_file()
    assert (package_root / "overlay.py").is_file()
    assert (package_root / "assets.py").is_file()


def test_gitignore_does_not_ignore_runtime_package() -> None:
    gitignore = (REPO_ROOT / ".gitignore").read_text(encoding="utf-8")

    assert "cafe_cellxgene.egg-info/" in gitignore


def test_packaged_assets_are_synced_with_source_runtime_assets() -> None:
    assets_root = packaged_assets_root()
    source_asset_pairs = [
        (REPO_ROOT / "server" / "cafe_api.py", assets_root / "server" / "cafe_api.py"),
        (REPO_ROOT / "scripts" / "inject_client.html", assets_root / "scripts" / "inject_client.html"),
    ]
    built_bundle = REPO_ROOT / "dist" / "cafe-plugin.js"
    if built_bundle.exists():
        source_asset_pairs.append((built_bundle, assets_root / "frontend" / "cafe-plugin.js"))
    source_asset_pairs.extend(
        (source_file, assets_root / "server" / "cafe_util" / source_file.name)
        for source_file in sorted((REPO_ROOT / "server" / "cafe_util").glob("*.py"))
    )
    source_asset_pairs.extend(
        (source_file, assets_root / "server" / "cafe_services" / source_file.name)
        for source_file in sorted((REPO_ROOT / "server" / "cafe_services").glob("*.py"))
    )

    for source_file, packaged_file in source_asset_pairs:
        assert packaged_file.read_bytes() == source_file.read_bytes(), packaged_file
