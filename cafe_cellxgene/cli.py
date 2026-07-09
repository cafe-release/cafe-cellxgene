from __future__ import annotations

import argparse
import os
import shlex
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from typing import Sequence

from .assets import packaged_assets_root
from .overlay import StartupTiming, default_overlay_cache_root, prepare_cached_overlay, prepare_overlay, resolve_host_root


def default_cellxgene_command(python_executable: str | Path) -> str:
    sibling = Path(python_executable).resolve().parent / "cellxgene"
    if sibling.is_file():
        return str(sibling)
    return "cellxgene"


def parse_launch_args(argv: Sequence[str]) -> tuple[argparse.Namespace, list[str]]:
    parser = argparse.ArgumentParser(
        prog="cafe-cellxgene launch",
        description="Launch native cellxgene with CAFE injected into a temporary overlay copy.",
    )
    parser.add_argument("--cafe-python", default=os.environ.get("CAFE_CELLXGENE_PYTHON", sys.executable))
    parser.add_argument("--cafe-command", default=os.environ.get("CAFE_CELLXGENE_COMMAND"))
    parser.add_argument("--cafe-host-root")
    parser.add_argument("--cafe-project-root")
    parser.add_argument("--cafe-overlay-dir")
    parser.add_argument("--cafe-bundle")
    parser.add_argument("--cafe-keep-overlay", action="store_true")
    parser.add_argument("--cafe-no-overlay-cache", dest="cafe_overlay_cache", action="store_false", default=True)
    parser.add_argument("--cafe-dry-run", action="store_true")
    parser.add_argument("--perf", "--cafe-perf", dest="cafe_perf", action="store_true")

    parsed, cellxgene_args = parser.parse_known_args(list(argv))
    if not parsed.cafe_command:
        parsed.cafe_command = default_cellxgene_command(parsed.cafe_python)
    if cellxgene_args and cellxgene_args[0] == "--":
        cellxgene_args = cellxgene_args[1:]
    return parsed, cellxgene_args


def build_launch_env(
    overlay_root: str | Path,
    *,
    base_env: dict[str, str] | None = None,
    remove_paths: Sequence[str | Path] = (),
    enable_perf_monitor: bool = False,
) -> dict[str, str]:
    env = dict(os.environ if base_env is None else base_env)
    overlay_text = str(Path(overlay_root).resolve())
    remove = {str(Path(path).resolve()) for path in remove_paths}
    existing = [
        str(Path(path).resolve())
        for path in env.get("PYTHONPATH", "").split(os.pathsep)
        if path and str(Path(path).resolve()) not in remove
    ]
    env["PYTHONPATH"] = os.pathsep.join([overlay_text, *existing])
    if enable_perf_monitor:
        env["CAFE_PERF_MONITOR"] = "1"
    return env


def build_launch_argv(cellxgene_command: str, cellxgene_args: Sequence[str]) -> list[str]:
    command = shlex.split(cellxgene_command)
    if not command:
        raise ValueError("cellxgene command cannot be empty")
    return [*command, "launch", *cellxgene_args]


def find_project_root(explicit: str | None = None) -> Path:
    if explicit:
        return Path(explicit).resolve()
    env_root = os.environ.get("CAFE_CELLXGENE_ROOT")
    if env_root:
        return Path(env_root).resolve()
    return packaged_assets_root()


def launch(argv: Sequence[str]) -> int:
    parsed, cellxgene_args = parse_launch_args(argv)
    timings: list[StartupTiming] = []
    started = time.perf_counter()
    project_root = find_project_root(parsed.cafe_project_root)
    host_started = time.perf_counter()
    try:
        host_root = (
            Path(parsed.cafe_host_root).resolve()
            if parsed.cafe_host_root
            else resolve_host_root(parsed.cafe_python, excluded_pythonpath=[project_root])
        )
    finally:
        timings.append(StartupTiming("host_root_discovery", time.perf_counter() - host_started))

    temp_parent: Path | None = None
    explicit_overlay = bool(parsed.cafe_overlay_dir)
    cache_result = None
    if explicit_overlay:
        overlay_root = Path(parsed.cafe_overlay_dir).resolve()
    elif parsed.cafe_overlay_cache:
        cache_result = prepare_cached_overlay(
            host_root=host_root,
            project_root=project_root,
            cache_root=default_overlay_cache_root(),
            bundle_path=parsed.cafe_bundle,
            timings=timings,
        )
        overlay_root = cache_result.overlay_root
    else:
        temp_parent = Path(tempfile.mkdtemp(prefix="cafe-cellxgene-")).resolve()
        overlay_root = temp_parent / "cellxgene"

    try:
        if cache_result is None:
            prepare_started = time.perf_counter()
            try:
                prepare_overlay(
                    host_root=host_root,
                    project_root=project_root,
                    overlay_root=overlay_root,
                    bundle_path=parsed.cafe_bundle,
                    timings=timings,
                )
            finally:
                timings.append(StartupTiming("prepare_overlay", time.perf_counter() - prepare_started))
        command = build_launch_argv(parsed.cafe_command, cellxgene_args)
        env = build_launch_env(overlay_root, remove_paths=[project_root], enable_perf_monitor=parsed.cafe_perf)
        timings.append(StartupTiming("launch_setup_total", time.perf_counter() - started))

        if parsed.cafe_dry_run:
            print(f"Host root: {host_root}")
            print(f"Overlay root: {overlay_root}")
            if cache_result is not None:
                print(f"Overlay cache: {cache_result.cache_root}")
                print(f"Overlay cache key: {cache_result.cache_key}")
                print(f"Overlay reused: {'yes' if cache_result.reused else 'no'}")
            print("Command: " + shlex.join(command))
            print("PYTHONPATH: " + env.get("PYTHONPATH", ""))
            if parsed.cafe_perf:
                print("CAFE_PERF_MONITOR: " + env.get("CAFE_PERF_MONITOR", ""))
            print(_format_startup_timings(timings))
            return 0

        if cache_result is not None:
            cache_status = "reused" if cache_result.reused else "created"
            print(f"[cafe-cellxgene] using cached cellxgene overlay ({cache_status}): {overlay_root}", file=sys.stderr)
        else:
            print(f"[cafe-cellxgene] using temporary cellxgene overlay: {overlay_root}", file=sys.stderr)
        print(_format_startup_timings(timings, prefix="[cafe-cellxgene] "), file=sys.stderr)
        return subprocess.call(command, env=env)
    finally:
        keep_overlay = parsed.cafe_keep_overlay or explicit_overlay
        if temp_parent is not None and temp_parent.exists() and not keep_overlay:
            shutil.rmtree(temp_parent)
        elif keep_overlay:
            print(f"[cafe-cellxgene] overlay kept at: {overlay_root}", file=sys.stderr)


def _format_startup_timings(timings: Sequence[StartupTiming], *, prefix: str = "") -> str:
    formatted = ", ".join(f"{timing.name}={timing.seconds:.3f}s" for timing in timings)
    return f"{prefix}Startup timings: {formatted}"


def main(argv: Sequence[str] | None = None) -> int:
    args = list(sys.argv[1:] if argv is None else argv)
    if not args or args[0] in {"-h", "--help"}:
        print("usage: cafe-cellxgene <command> [options]\n\ncommands:\n  launch    launch cellxgene with CAFE")
        return 0

    command = args.pop(0)
    if command == "launch":
        return launch(args)

    print(f"cafe-cellxgene: unknown command: {command}", file=sys.stderr)
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
