from __future__ import annotations

from typing import Any, Dict

from server.cafe_util import _data_model_meta, _dataset_meta
from server.cafe_util.perf import is_perf_monitor_enabled


def build_manifest_payload() -> Dict[str, Any]:
    capabilities = ["plot", "data", "method", "explorer", "agent"]
    modules = [
        {"key": "plot", "enabled": True},
        {"key": "data", "enabled": True},
        {"key": "method", "enabled": True},
        {"key": "explorer", "enabled": True},
        {"key": "agent", "enabled": True},
    ]
    if is_perf_monitor_enabled():
        capabilities.append("perf")

    return {
        "apiVersion": 1,
        "dataset": _dataset_meta(),
        "dataModel": _data_model_meta(),
        "plugin": {"name": "cafe", "version": "0.0.1"},
        "capabilities": capabilities,
        "defaultTab": "plot",
        "modules": modules,
    }
