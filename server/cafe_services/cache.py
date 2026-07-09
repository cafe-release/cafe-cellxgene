from __future__ import annotations

import os
from typing import Dict, List


def resolve_cafe_cache_dir() -> str | None:
    env_dir = os.environ.get("CAFE_RESULT_DIR", "")
    if env_dir and os.path.isdir(env_dir):
        return env_dir

    try:
        from server.cafe_util.adata import _load_effective_fadata
    except ImportError:
        from cafe_util.adata import _load_effective_fadata

    fadata, _ = _load_effective_fadata()
    if fadata is not None and hasattr(fadata, "result_dir") and os.path.isdir(fadata.result_dir):
        return fadata.result_dir
    return None


def scan_cache_subdirs(cache_dir: str) -> Dict[str, List[str]]:
    subdirs: Dict[str, List[str]] = {}
    for name in ("img", "h5ad", "log", "metric", "benchmark", "trajectory_history"):
        path = os.path.join(cache_dir, name)
        if os.path.isdir(path):
            subdirs[name] = sorted(os.listdir(path))
    return subdirs
