from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
from dataclasses import dataclass
from pathlib import Path
from typing import MutableSequence, Sequence

from . import __version__


IMPORT_SENTINEL = "from server.cafe_api import cafe_bp, cafe_pages_bp  # CAFE-CONNECTOR"
REGISTER_SENTINEL = "        self.app.register_blueprint(cafe_bp)  # CAFE-CONNECTOR"
REGISTER_PAGES_SENTINEL = "        self.app.register_blueprint(cafe_pages_bp)  # CAFE-CONNECTOR"
INJECTION_BLOCK_PATTERN = re.compile(
    r"<!-- CAFE-PLUGIN-INJECTION START -->.*?<!-- CAFE-PLUGIN-INJECTION END -->",
    re.DOTALL,
)
OVERLAY_CACHE_VERSION = 1


@dataclass(frozen=True)
class OverlayCacheResult:
    overlay_root: Path
    reused: bool
    cache_key: str
    cache_root: Path


@dataclass(frozen=True)
class StartupTiming:
    name: str
    seconds: float


class _Timer:
    def __init__(self, timings: MutableSequence[StartupTiming] | None, name: str) -> None:
        self._timings = timings
        self._name = name
        self._start = 0.0

    def __enter__(self) -> None:
        self._start = time.perf_counter()

    def __exit__(self, _exc_type: object, _exc: object, _traceback: object) -> None:
        if self._timings is not None:
            self._timings.append(StartupTiming(self._name, time.perf_counter() - self._start))


def resolve_host_root(
    python_executable: str | Path = sys.executable,
    *,
    excluded_pythonpath: Sequence[str | Path] = (),
) -> Path:
    """Resolve the installed cellxgene host root without writing to it."""

    script = "\n".join(
        [
            "import importlib.util",
            "import pathlib",
            "import sys",
            'spec = importlib.util.find_spec("server.app.app")',
            "if spec is None or spec.origin is None:",
            '    print("Unable to resolve module: server.app.app", file=sys.stderr)',
            "    raise SystemExit(2)",
            "app_py = pathlib.Path(spec.origin).resolve()",
            "print(app_py.parents[2])",
        ]
    )
    env = _python_env_without_paths(excluded_pythonpath)
    result = subprocess.run(
        [str(python_executable), "-c", script],
        check=False,
        capture_output=True,
        text=True,
        cwd=tempfile.gettempdir(),
        env=env,
    )
    if result.returncode != 0:
        message = (result.stderr or result.stdout or "").strip()
        raise RuntimeError(f"Could not resolve cellxgene host root with {python_executable}: {message}")
    return Path(result.stdout.strip()).resolve()


def _python_env_without_paths(excluded_paths: Sequence[str | Path]) -> dict[str, str]:
    env = os.environ.copy()
    excluded = {str(Path(path).resolve()) for path in excluded_paths}
    if not excluded:
        return env

    kept = [
        path
        for path in env.get("PYTHONPATH", "").split(os.pathsep)
        if path and str(Path(path).resolve()) not in excluded
    ]
    if kept:
        env["PYTHONPATH"] = os.pathsep.join(kept)
    else:
        env.pop("PYTHONPATH", None)
    return env


def prepare_overlay(
    *,
    host_root: str | Path,
    project_root: str | Path,
    overlay_root: str | Path,
    bundle_path: str | Path | None = None,
    timings: MutableSequence[StartupTiming] | None = None,
) -> Path:
    """Create a patched copy of a cellxgene install tree for one CAFE launch."""

    host_root = Path(host_root).resolve()
    project_root = Path(project_root).resolve()
    overlay_root = Path(overlay_root).resolve()

    with _Timer(timings, "validate"):
        _validate_host_root(host_root)
        _validate_project_root(project_root)
    if overlay_root.exists():
        raise FileExistsError(f"Overlay target already exists: {overlay_root}")

    with _Timer(timings, "copytree"):
        _copy_host_runtime(host_root, overlay_root)

    with _Timer(timings, "inject_backend_assets"):
        _copy_backend_connector(project_root, overlay_root)
    with _Timer(timings, "inject_frontend_bundle"):
        _copy_frontend_bundle(project_root, overlay_root, bundle_path)
    with _Timer(timings, "patch_backend"):
        _inject_backend(overlay_root)
        _patch_host_server_threading(overlay_root)
    with _Timer(timings, "patch_frontend"):
        _inject_client(overlay_root, (project_root / "scripts" / "inject_client.html").read_text(encoding="utf-8"))
    return overlay_root


def default_overlay_cache_root() -> Path:
    env_root = os.environ.get("CAFE_CELLXGENE_OVERLAY_CACHE")
    if env_root:
        return Path(env_root).expanduser().resolve()
    return Path.home() / ".cache" / "cafe-cellxgene" / "overlay"


def prepare_cached_overlay(
    *,
    host_root: str | Path,
    project_root: str | Path,
    cache_root: str | Path | None = None,
    bundle_path: str | Path | None = None,
    timings: MutableSequence[StartupTiming] | None = None,
) -> OverlayCacheResult:
    host_root = Path(host_root).resolve()
    project_root = Path(project_root).resolve()
    cache_root_path = Path(cache_root).expanduser().resolve() if cache_root else default_overlay_cache_root()
    bundle_source = Path(bundle_path).resolve() if bundle_path else _default_bundle_path(project_root)

    with _Timer(timings, "overlay_cache_key"):
        cache_key = build_overlay_cache_key(host_root=host_root, project_root=project_root, bundle_path=bundle_source)

    cache_dir = cache_root_path / cache_key
    overlay_root = cache_dir / "cellxgene"
    manifest_path = cache_dir / "manifest.json"
    expected_manifest = {
        "cache_version": OVERLAY_CACHE_VERSION,
        "cache_key": cache_key,
        "host_root": str(host_root),
        "project_root": str(project_root),
        "bundle_path": str(bundle_source),
        "cafe_cellxgene_version": __version__,
    }

    with _Timer(timings, "overlay_cache_lookup"):
        if overlay_root.exists() and _read_json(manifest_path) == expected_manifest:
            return OverlayCacheResult(
                overlay_root=overlay_root,
                reused=True,
                cache_key=cache_key,
                cache_root=cache_root_path,
            )

    cache_root_path.mkdir(parents=True, exist_ok=True)
    build_dir = Path(tempfile.mkdtemp(prefix=f"{cache_key}.", dir=str(cache_root_path)))
    try:
        build_overlay_root = build_dir / "cellxgene"
        with _Timer(timings, "prepare_overlay"):
            prepare_overlay(
                host_root=host_root,
                project_root=project_root,
                overlay_root=build_overlay_root,
                bundle_path=bundle_source,
                timings=timings,
            )
        _write_json(build_dir / "manifest.json", expected_manifest)
        if cache_dir.exists():
            shutil.rmtree(cache_dir)
        build_dir.replace(cache_dir)
    except Exception:
        shutil.rmtree(build_dir, ignore_errors=True)
        raise

    return OverlayCacheResult(
        overlay_root=overlay_root,
        reused=False,
        cache_key=cache_key,
        cache_root=cache_root_path,
    )


def build_overlay_cache_key(*, host_root: Path, project_root: Path, bundle_path: Path) -> str:
    hasher = hashlib.sha256()
    _hash_text(hasher, f"cache-version:{OVERLAY_CACHE_VERSION}\n")
    _hash_text(hasher, f"cafe-cellxgene:{__version__}\n")
    _hash_path_identity(hasher, "host-root", host_root)
    _hash_host_markers(hasher, host_root)
    _hash_project_assets(hasher, project_root, bundle_path)
    return hasher.hexdigest()[:24]


def _hash_host_markers(hasher: "hashlib._Hash", host_root: Path) -> None:
    marker_paths = [
        host_root / "server" / "app" / "app.py",
        host_root / "server" / "cli" / "launch.py",
        host_root / "client" / "index_template.html",
        host_root / "server" / "common" / "web" / "templates" / "index.html",
    ]
    for path in marker_paths:
        if path.exists():
            _hash_file(hasher, host_root, path)


def _hash_project_assets(hasher: "hashlib._Hash", project_root: Path, bundle_path: Path) -> None:
    asset_paths = [
        project_root / "server" / "cafe_api.py",
        project_root / "scripts" / "inject_client.html",
        bundle_path,
        *sorted(bundle_path.parent.glob("*.cafe-plugin.js")),
        *sorted((project_root / "server" / "cafe_util").glob("*.py")),
        *sorted((project_root / "server" / "cafe_services").glob("*.py")),
    ]
    for path in asset_paths:
        _hash_file(hasher, project_root, path)


def _hash_file(hasher: "hashlib._Hash", root: Path, path: Path) -> None:
    relative = path.resolve().relative_to(root) if path.resolve().is_relative_to(root) else path.resolve()
    _hash_text(hasher, f"file:{relative}\n")
    hasher.update(path.read_bytes())
    _hash_text(hasher, "\n")


def _hash_path_identity(hasher: "hashlib._Hash", label: str, path: Path) -> None:
    stat = path.stat()
    _hash_text(hasher, f"{label}:{path}:{stat.st_mtime_ns}:{stat.st_size}\n")


def _hash_text(hasher: "hashlib._Hash", text: str) -> None:
    hasher.update(text.encode("utf-8"))


def _read_json(path: Path) -> dict[str, object] | None:
    if not path.exists():
        return None
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None


def _write_json(path: Path, data: dict[str, object]) -> None:
    path.write_text(json.dumps(data, indent=2, sort_keys=True) + "\n", encoding="utf-8")


def _validate_host_root(host_root: Path) -> None:
    if not (host_root / "server" / "app" / "app.py").is_file():
        raise FileNotFoundError(f"Cannot find cellxgene app.py under host root: {host_root}")


def _validate_project_root(project_root: Path) -> None:
    required = [
        project_root / "server" / "cafe_api.py",
        project_root / "server" / "cafe_services",
        project_root / "server" / "cafe_util",
        project_root / "scripts" / "inject_client.html",
    ]
    missing = [str(path) for path in required if not path.exists()]
    if missing:
        raise FileNotFoundError("Cannot find required cafe-cellxgene assets: " + ", ".join(missing))


def _copytree_ignore(_directory: str, names: list[str]) -> set[str]:
    ignored = {"__pycache__", ".pytest_cache", ".mypy_cache", ".ruff_cache", ".git", "node_modules"}
    return {name for name in names if name in ignored or name.endswith((".pyc", ".pyo"))}


def _copy_host_runtime(host_root: Path, overlay_root: Path) -> None:
    overlay_root.mkdir(parents=True)
    for directory_name in ("server", "client"):
        source = host_root / directory_name
        if not source.exists():
            continue
        shutil.copytree(
            source,
            overlay_root / directory_name,
            ignore=_copytree_ignore,
            copy_function=_copy_or_link_file,
        )


def _copy_or_link_file(source: str, target: str) -> str:
    try:
        os.link(source, target)
        shutil.copystat(source, target, follow_symlinks=False)
        return target
    except OSError:
        return shutil.copy2(source, target)


def _ensure_private_file(path: Path) -> None:
    if not path.exists() or path.is_symlink():
        return
    if path.stat().st_nlink <= 1:
        return
    content = path.read_bytes()
    mode = path.stat().st_mode
    path.unlink()
    path.write_bytes(content)
    os.chmod(path, mode)


def _copy_backend_connector(project_root: Path, overlay_root: Path) -> None:
    server_dir = overlay_root / "server"
    cafe_api_target = server_dir / "cafe_api.py"
    if cafe_api_target.exists():
        cafe_api_target.unlink()
    shutil.copy2(project_root / "server" / "cafe_api.py", cafe_api_target)

    target_util = server_dir / "cafe_util"
    if target_util.exists():
        shutil.rmtree(target_util)
    shutil.copytree(project_root / "server" / "cafe_util", target_util, ignore=_copytree_ignore)

    target_services = server_dir / "cafe_services"
    if target_services.exists():
        shutil.rmtree(target_services)
    shutil.copytree(project_root / "server" / "cafe_services", target_services, ignore=_copytree_ignore)


def _copy_frontend_bundle(project_root: Path, overlay_root: Path, bundle_path: str | Path | None) -> None:
    source = Path(bundle_path).resolve() if bundle_path else _default_bundle_path(project_root)
    if not source.is_file():
        raise FileNotFoundError(
            f"Cannot find CAFE frontend bundle: {source}. Run `npm --prefix client run build` "
            "or pass `--cafe-bundle /path/to/cafe-plugin.js`."
        )

    static_dir = overlay_root / "server" / "common" / "web" / "static"
    static_dir.mkdir(parents=True, exist_ok=True)
    target = static_dir / "cafe-plugin.js"
    if target.exists():
        target.unlink()
    shutil.copy2(source, target)
    for chunk in source.parent.glob("*.cafe-plugin.js"):
        chunk_target = static_dir / chunk.name
        if chunk_target.exists() or chunk_target.is_symlink():
            chunk_target.unlink()
        shutil.copy2(chunk, chunk_target)


def _default_bundle_path(project_root: Path) -> Path:
    source_tree_bundle = project_root / "dist" / "cafe-plugin.js"
    if source_tree_bundle.is_file():
        return source_tree_bundle
    return project_root / "frontend" / "cafe-plugin.js"


def _inject_backend(overlay_root: Path) -> None:
    target_file = overlay_root / "server" / "app" / "app.py"
    _ensure_private_file(target_file)
    content = target_file.read_text(encoding="utf-8")

    if IMPORT_SENTINEL in content and REGISTER_SENTINEL in content and REGISTER_PAGES_SENTINEL in content:
        return

    if IMPORT_SENTINEL not in content:
        anchor = "import server.common.rest as common_rest\n"
        if anchor not in content:
            raise RuntimeError(f"Cannot find backend import anchor in {target_file}")
        content = content.replace(anchor, f"{anchor}{IMPORT_SENTINEL}\n", 1)

    if REGISTER_SENTINEL not in content:
        anchor = "        self.app.register_blueprint(resources.blueprint)\n"
        if anchor not in content:
            raise RuntimeError(f"Cannot find backend blueprint anchor in {target_file}")
        content = content.replace(anchor, f"{anchor}{REGISTER_SENTINEL}\n", 1)

    if REGISTER_PAGES_SENTINEL not in content:
        content = content.replace(REGISTER_SENTINEL + "\n", f"{REGISTER_SENTINEL}\n{REGISTER_PAGES_SENTINEL}\n", 1)

    target_file.write_text(content, encoding="utf-8")


def _patch_host_server_threading(overlay_root: Path) -> None:
    target_file = overlay_root / "server" / "cli" / "launch.py"
    if not target_file.exists():
        return
    _ensure_private_file(target_file)
    content = target_file.read_text(encoding="utf-8")
    if "threaded=True,  # CAFE-CONNECTOR" in content:
        return
    original = "threaded=not server_config.app__debug,"
    if original not in content:
        return
    target_file.write_text(content.replace(original, "threaded=True,  # CAFE-CONNECTOR", 1), encoding="utf-8")


def _inject_client(overlay_root: Path, injection_html: str) -> None:
    targets = [
        overlay_root / "client" / "index_template.html",
        overlay_root / "server" / "common" / "web" / "templates" / "index.html",
    ]
    for target_file in targets:
        if not target_file.exists():
            continue
        _ensure_private_file(target_file)
        content = target_file.read_text(encoding="utf-8")
        if "CAFE-PLUGIN-INJECTION" in content:
            updated = INJECTION_BLOCK_PATTERN.sub(lambda _match: injection_html.strip(), content, count=1)
        else:
            if "</body>" not in content:
                raise RuntimeError(f"Cannot find </body> in {target_file}")
            updated = content.replace("</body>", f"{injection_html}\n</body>", 1)
        if updated != content:
            target_file.write_text(updated, encoding="utf-8")
