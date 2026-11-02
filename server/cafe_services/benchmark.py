"""Explicit, bounded benchmark execution against the live dataset."""

import math
from datetime import datetime, timezone

from flask import Blueprint, current_app, jsonify, request

from server.cafe_util.adata import (
    _load_effective_fadata,
    _load_effective_trajectory_history,
    _clear_adata_runtime_caches,
)
from server.cafe_util.method import _prepare_method_dataset
from server.cafe_util.explorer import _merge_metric_dict_into_live_adata
from .anndata_web import invalidate_anndata

benchmark_bp = Blueprint("benchmark", __name__, url_prefix="/benchmark")
METRIC = "pseudotime_correlation"


def _calculate(fadata, reference, trajectory, start_cell):
    """Use Cafe's metric with one shared root; never infer direction separately."""
    from cafe.metric import calculate_pseudotime_correlation

    if start_cell not in fadata.obs_names:
        raise ValueError("Start cell is not present in the dataset.")
    return calculate_pseudotime_correlation(fadata, start_cell=start_cell, ref_model=reference, pred_model=trajectory)


@benchmark_bp.route("/run", methods=["POST"])
def run_benchmark():
    payload = request.get_json(silent=True) or {}
    reference = str(payload.get("reference", "")).strip()
    trajectory = str(payload.get("trajectory", "")).strip()
    start_cell = str(payload.get("startCell", "")).strip()
    _, history = _load_effective_trajectory_history()
    if reference not in history or trajectory not in history or reference == trajectory or not start_cell:
        return (
            jsonify(
                status="error", message="Select different existing reference/candidate trajectories and a start cell."
            ),
            400,
        )
    try:
        fadata, error = _load_effective_fadata()
        if fadata is None:
            raise ValueError(error or "Cafe runtime is unavailable.")
        score = float(_calculate(_prepare_method_dataset(fadata), reference, trajectory, start_cell))
        if not math.isfinite(score):
            raise ValueError("Pseudotime correlation is undefined (for example, constant pseudotime).")
    except Exception as error:
        return jsonify(status="error", message=str(error)), 422

    metrics = dict(history[trajectory].get("metric_dict", {}))
    metrics[METRIC] = score
    _merge_metric_dict_into_live_adata(history, trajectory, metrics)
    live_entry = current_app.data_adaptor.data.uns["cafe"]["trajectory_history_dict"][trajectory]
    provenance = {
        "reference": reference,
        "startCell": start_cell,
        "method": "Spearman",
        "computedAt": datetime.now(timezone.utc).isoformat(),
    }
    live_entry.setdefault("benchmark_provenance", {})[METRIC] = provenance
    invalidate_anndata()
    _clear_adata_runtime_caches()
    return jsonify(status="ok", metric=METRIC, score=score, trajectory=trajectory, **provenance)
