"""Flask route layer for the CAFE plugin backend."""

import logging
import os

from flask import Blueprint, abort, current_app, jsonify, make_response, request, send_file

from server.cafe_services.cache import resolve_cafe_cache_dir, scan_cache_subdirs
from server.cafe_services.anndata_web import anndata_web_bp
from server.cafe_services.benchmark import benchmark_bp
from server.cafe_services.manifest import build_manifest_payload
from server.cafe_services.trajectory import (
    build_empty_overlay_spec,
    build_overlay_spec,
    build_preview_from_overlay_spec,
    build_host_overlay_spec,
)

from .cafe_util import (
    _build_preview,
    _build_debug_source_payload,
    _build_data_h5ad_export,
    _build_data_summary,
    _build_data_trajectory_package_export,
    _build_benchmark_rows,
    _build_explorer_summary,
    _cancel_method_job,
    _cleanup_export_dir,
    _dataset_meta,
    _trajectory_options,
    _trajectory_entry_summary,
    _draw_preview_fallback,
    _draw_text_fallback,
    _load_effective_trajectory_history,
    _method_catalog,
    _method_job_logs,
    _method_job_result,
    _query_method_job,
    _render_static_with_cafe,
    _resolve_selection,
    _submit_method_job,
)
from .cafe_util.perf import (
    finish_request_trace,
    is_perf_monitor_enabled,
    mark_request_error,
    perf_stage,
    perf_events_payload,
    perf_summary_payload,
    reset_perf_events,
    start_request_trace,
)

cafe_bp = Blueprint("cafe", __name__, url_prefix="/api/cafe")
cafe_bp.register_blueprint(anndata_web_bp)
cafe_bp.register_blueprint(benchmark_bp)
cafe_pages_bp = Blueprint("cafe_pages", __name__)


class _WerkzeugCafeLogNameFilter(logging.Filter):
    def filter(self, record):
        if record.name == "werkzeug":
            record.name = "cafe-cellxgene"
        return True


def _install_cafe_request_log_name() -> None:
    logger = logging.getLogger("werkzeug")
    if any(getattr(item, "_cafe_cellxgene_filter", False) for item in logger.filters):
        return
    filter_obj = _WerkzeugCafeLogNameFilter()
    filter_obj._cafe_cellxgene_filter = True
    logger.addFilter(filter_obj)


_install_cafe_request_log_name()


@cafe_bp.before_request
def _before_cafe_request():
    start_request_trace()


@cafe_bp.after_request
def _after_cafe_request(response):
    return finish_request_trace(response)


@cafe_bp.teardown_request
def _teardown_cafe_request(error):
    if error is not None:
        mark_request_error(error)


def _require_perf_monitor():
    if not is_perf_monitor_enabled():
        abort(404)


@cafe_pages_bp.route("/perf", methods=["GET"])
def get_perf_page():
    _require_perf_monitor()
    html = """<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <title>cafe-cellxgene performance monitor</title>
  <meta name="viewport" content="width=device-width, initial-scale=1">
</head>
<body>
  <div id="cafe-perf-root"></div>
  <script src="static/cafe-plugin.js"></script>
  <script>
    window.CafePlugin && window.CafePlugin.mountPerf && window.CafePlugin.mountPerf("cafe-perf-root");
  </script>
</body>
</html>"""
    return make_response(html, 200)


@cafe_bp.route("/debug/perf/summary", methods=["GET"])
def get_perf_summary():
    _require_perf_monitor()
    return make_response(jsonify(perf_summary_payload()), 200)


@cafe_bp.route("/debug/perf/events", methods=["GET"])
def get_perf_events():
    _require_perf_monitor()
    limit = request.args.get("limit", 200)
    return make_response(jsonify(perf_events_payload(limit=limit)), 200)


@cafe_bp.route("/debug/perf/reset", methods=["POST"])
def reset_perf_summary():
    _require_perf_monitor()
    reset_perf_events()
    return make_response(jsonify({"status": "ok"}), 200)


@cafe_bp.route("/manifest", methods=["GET"])
def get_manifest():
    """Return plugin metadata and enabled modules for frontend bootstrap."""
    return make_response(jsonify(build_manifest_payload()), 200)


@cafe_bp.route("/context", methods=["GET"])
def get_context():
    """Return normalized trajectory context used by Dynamics and Explorer UI sections."""
    with perf_stage("load_trajectory_history"):
        uns, trajectory_history = _load_effective_trajectory_history()
    with perf_stage("resolve_selection"):
        trajectory_name, layout_name, entry, trajectory_names, layout_names = _resolve_selection(
            trajectory_history,
            request.args.get("trajectory", ""),
            request.args.get("layout", ""),
        )

    if not trajectory_names:
        return make_response(
            jsonify(
                {
                    "dataset": _dataset_meta(),
                    "trajectories": [],
                    "trajectoryOptions": [],
                    "current": {"trajectory": "", "layout": ""},
                    "plot": {
                        "benchmarkRows": [],
                        "metricKeys": [],
                        "preview": {"nodes": [], "edges": [], "waypointSegments": {}},
                        "overlaySpec": build_empty_overlay_spec(
                            "No trajectory history is available in uns['cafe']['trajectory_history_dict']."
                        ),
                    },
                }
            ),
            200,
        )

    with perf_stage("build_benchmark_rows"):
        benchmark_rows, metric_keys = _build_benchmark_rows(trajectory_history)
    with perf_stage("build_overlay_preview"):
        overlay_spec = build_overlay_spec(entry, layout_name, trajectory_name)
        preview = build_preview_from_overlay_spec(overlay_spec)
    if layout_name and layout_name not in layout_names and (preview["nodes"] or preview["waypointSegments"]):
        layout_names = sorted(set(layout_names + [layout_name]))

    payload = {
        "dataset": _dataset_meta(),
        "host": {
            "engine": "cellxgene",
            "apiVersion": "v0.2",
        },
        "trajectories": trajectory_names,
        "trajectoryOptions": _trajectory_options(trajectory_history, include_catalog=False),
        "layouts": layout_names,
        "current": {
            "trajectory": trajectory_name,
            "layout": layout_name,
        },
        "currentTrajectory": _trajectory_entry_summary(trajectory_name, entry) if trajectory_name else None,
        "plot": {
            "benchmarkRows": benchmark_rows,
            "metricKeys": metric_keys,
            "preview": {
                "nodes": preview["nodes"],
                "edges": preview["edges"],
                "waypointSegments": preview["waypointSegments"],
            },
            "overlaySpec": overlay_spec,
        },
        "gateway": {
            "enabled": bool(os.environ.get("CAFE_GATEWAY_URL")),
            "url": os.environ.get("CAFE_GATEWAY_URL", ""),
        },
    }
    return make_response(jsonify(payload), 200)


@cafe_bp.route("/plot/static", methods=["GET"])
def get_static_plot():
    """Render a static PNG with cafe.plot, with img/ caching to avoid repeated rendering."""
    import os as _os

    try:
        view = str(request.args.get("view", "trajectory")).strip().lower() or "trajectory"
        if view not in {"trajectory", "graph", "stream"}:
            view = "trajectory"
        overlay = str(request.args.get("overlay", "")).strip().lower() in {"1", "true", "yes"}

        # Check static plot cache (img/ subdirectory)
        with perf_stage("static_plot.resolve_cache_dir"):
            cache_dir = _resolve_cafe_cache_dir()
        cached_png = None
        if cache_dir:
            with perf_stage("static_plot.cache_selection"):
                uns, trajectory_history = _load_effective_trajectory_history()
                t_name, l_name, _, _, _ = _resolve_selection(
                    trajectory_history,
                    request.args.get("trajectory", ""),
                    request.args.get("layout", ""),
                )
            if t_name and l_name:
                cache_path = _os.path.join(
                    cache_dir,
                    "img",
                    _static_plot_cache_name(view, t_name, l_name, overlay=overlay),
                )
                if _os.path.isfile(cache_path):
                    try:
                        with open(cache_path, "rb") as f:
                            cached_png = f.read()
                    except Exception:
                        cached_png = None

        if cached_png is not None:
            response = make_response(cached_png, 200)
            response.headers["Content-Type"] = "image/png"
            response.headers["X-CAFE-PLOT-SOURCE"] = "cache-img"
            return response

        with perf_stage("static_plot.load_trajectory_history"):
            uns, trajectory_history = _load_effective_trajectory_history()
        with perf_stage("static_plot.resolve_selection"):
            trajectory_name, layout_name, entry, trajectory_names, _ = _resolve_selection(
                trajectory_history,
                request.args.get("trajectory", ""),
                request.args.get("layout", ""),
            )

        if not trajectory_names:
            png_data = _draw_text_fallback(
                title="CAFE static plot",
                message="No trajectory history is available in uns['cafe']['trajectory_history_dict'].",
            )
            response = make_response(png_data, 200)
            response.headers["Content-Type"] = "image/png"
            response.headers["X-CAFE-PLOT-SOURCE"] = "fallback-no-trajectory"
            return response

        try:
            with perf_stage("static_plot.render_cafe"):
                png_data = _render_static_with_cafe(view, trajectory_name, layout_name, overlay=overlay)
            # Save to cache for future requests
            if cache_dir and trajectory_name and layout_name:
                try:
                    img_dir = _os.path.join(cache_dir, "img")
                    _os.makedirs(img_dir, exist_ok=True)
                    cache_path = _os.path.join(
                        img_dir,
                        _static_plot_cache_name(view, trajectory_name, layout_name, overlay=overlay),
                    )
                    with open(cache_path, "wb") as f:
                        f.write(png_data)
                except Exception:
                    pass
            response = make_response(png_data, 200)
            response.headers["Content-Type"] = "image/png"
            response.headers["X-CAFE-PLOT-SOURCE"] = "cafe.plot"
            return response
        except Exception as error:
            current_app.logger.warning(
                "Static plot render failed for view=%s trajectory=%s layout=%s: %s",
                view,
                trajectory_name,
                layout_name,
                error,
            )
            with perf_stage("static_plot.fallback_preview"):
                preview = _build_preview(entry, layout_name)
            if view in {"trajectory", "graph"}:
                png_data = _draw_preview_fallback(
                    preview,
                    title=f"{view.title()} static fallback",
                    message=f"Fallback rendered because cafe.plot failed: {error}",
                )
                source = "fallback-preview"
            else:
                png_data = _draw_text_fallback(
                    title="Stream static fallback",
                    message=("Stream static rendering failed in backend cafe.plot. " f"\nReason: {error}"),
                )
                source = "fallback-text"

            response = make_response(png_data, 200)
            response.headers["Content-Type"] = "image/png"
            response.headers["X-CAFE-PLOT-SOURCE"] = source
            return response
    except Exception as error:
        current_app.logger.warning("Static plot endpoint failed before render: %s", error)
        png_data = _draw_text_fallback(
            title="CAFE static plot fallback",
            message=f"Static plot endpoint failed before render.\nReason: {error}",
        )
        response = make_response(png_data, 200)
        response.headers["Content-Type"] = "image/png"
        response.headers["X-CAFE-PLOT-SOURCE"] = "fallback-endpoint"
        return response


def _static_plot_cache_name(view: str, trajectory_name: str, layout_name: str, overlay: bool = False) -> str:
    """Build a cache filename for static plot images."""
    mode = "overlay" if overlay else "plot"
    return f"{view}_{trajectory_name}_{layout_name}_{mode}.png"


@cafe_bp.route("/agent/query", methods=["POST"])
def agent_query():
    """Default to a local read-only answer, regardless of configured model credentials."""
    from server.cafe_services.agent import answer_agent_query

    try:
        return jsonify(answer_agent_query(request.get_json(silent=True) or {})), 200
    except ValueError as error:
        return jsonify(status="error", message=str(error)), 400


@cafe_bp.route("/trajectory/spec", methods=["GET"])
def get_trajectory_spec():
    """Backward-compatible alias for context response."""
    context_response = get_context()
    return context_response


@cafe_bp.route("/trajectory/overlay-spec", methods=["GET"])
def get_trajectory_overlay_spec():
    """Return a serializable trajectory overlay spec for the host main panel."""
    uns, trajectory_history = _load_effective_trajectory_history()
    trajectory_name, layout_name, entry, trajectory_names, _ = _resolve_selection(
        trajectory_history,
        request.args.get("trajectory", ""),
        request.args.get("layout", ""),
    )
    if not trajectory_names:
        payload = build_empty_overlay_spec(
            "No trajectory history is available in uns['cafe']['trajectory_history_dict'].",
            trajectory=trajectory_name,
            layout=layout_name,
        )
    else:
        payload = build_host_overlay_spec(entry, layout_name, trajectory_name, current_app.data_adaptor.data)
    return make_response(jsonify(payload), 200)


@cafe_bp.route("/gateway/status", methods=["GET"])
def get_gateway_status():
    """Expose gateway capability and configured control-plane URL."""
    payload = {
        "enabled": bool(os.environ.get("CAFE_GATEWAY_URL")),
        "url": os.environ.get("CAFE_GATEWAY_URL", ""),
        "message": "Gateway control-plane hook is reserved for stage 4.",
    }
    return make_response(jsonify(payload), 200)


@cafe_bp.route("/data/summary", methods=["GET"])
def get_data_summary():
    """Return normalized FateAnnData summary for the Data module."""
    detail = str(request.args.get("detail", "")).strip().lower()
    include_fate = detail in {"full", "fate"} or str(request.args.get("includeFate", "")).strip().lower() in {
        "1",
        "true",
        "yes",
    }
    with perf_stage("data_summary.build"):
        payload = _build_data_summary(include_fate=include_fate)
    return make_response(jsonify(payload), 200)


# ---- Cafe Cache helpers ----


def _resolve_cafe_cache_dir():
    """Resolve cafe cache directory: fadata.result_dir → CAFE_RESULT_DIR env → None."""
    return resolve_cafe_cache_dir()


def _scan_cache_subdirs(cache_dir):
    """Scan cafe cache directory. Returns {subdir_name: [file_names]}."""
    return scan_cache_subdirs(cache_dir)


# ---- Cafe Cache endpoints ----


@cafe_bp.route("/data/cafe-cache", methods=["GET"])
def list_cafe_cache():
    """List Cafe Cache directory contents."""
    import os as _os

    with perf_stage("cafe_cache.resolve_dir"):
        cache_dir = _resolve_cafe_cache_dir()
    if not cache_dir:
        return make_response(
            jsonify(
                {
                    "status": "ok",
                    "cacheDir": None,
                    "message": (
                        "No cafe cache directory found. Set CAFE_RESULT_DIR "
                        "or ensure fadata.result_dir is available."
                    ),
                    "subdirs": {},
                    "imported": [],
                }
            ),
            200,
        )

    try:
        from .cafe_util.adata import _load_effective_trajectory_history
    except ImportError:
        from cafe_util.adata import _load_effective_trajectory_history

    with perf_stage("cafe_cache.scan_subdirs"):
        subdirs = _scan_cache_subdirs(cache_dir)
    with perf_stage("cafe_cache.load_trajectory_history"):
        _, trajectory_history = _load_effective_trajectory_history()
    imported_names = sorted(trajectory_history.keys()) if trajectory_history else []

    # List img files with mtimes
    img_files = []
    img_dir = _os.path.join(cache_dir, "img")
    if _os.path.isdir(img_dir):
        for fname in sorted(_os.listdir(img_dir)):
            fpath = _os.path.join(img_dir, fname)
            img_files.append({"name": fname, "mtime": _os.path.getmtime(fpath)})

    # List trajectory_history pkl files
    traj_files = []
    traj_dir = _os.path.join(cache_dir, "trajectory_history")
    if _os.path.isdir(traj_dir):
        for fname in sorted(_os.listdir(traj_dir)):
            if fname.endswith(".pkl"):
                fpath = _os.path.join(traj_dir, fname)
                traj_files.append({"name": fname, "mtime": _os.path.getmtime(fpath)})

    return make_response(
        jsonify(
            {
                "status": "ok",
                "cacheDir": cache_dir,
                "subdirs": subdirs,
                "imgFiles": img_files,
                "trajFiles": traj_files,
                "imported": imported_names,
            }
        ),
        200,
    )


@cafe_bp.route("/data/import-trajectory", methods=["POST"])
def import_trajectory():
    """Import trajectory_history/*.pkl into current fadata via load_trajectory_dict."""
    import pickle as _pickle
    import os as _os

    try:
        from .cafe_util.adata import _load_effective_fadata
    except ImportError:
        from cafe_util.adata import _load_effective_fadata

    payload = request.get_json(silent=True) or {}
    pkl_name = payload.get("name", "")
    import_all = payload.get("all", False)

    if not pkl_name and not import_all:
        return make_response(jsonify({"status": "error", "message": "Provide pkl name or all=true"}), 400)

    cache_dir = _resolve_cafe_cache_dir()
    if not cache_dir:
        return make_response(jsonify({"status": "error", "message": "No cafe cache directory"}), 503)

    traj_dir = _os.path.join(cache_dir, "trajectory_history")
    if not _os.path.isdir(traj_dir):
        return make_response(jsonify({"status": "error", "message": "No trajectory_history/ in cache"}), 404)

    fadata, err = _load_effective_fadata()
    if fadata is None:
        return make_response(jsonify({"status": "error", "message": f"No FateAnnData: {err}"}), 503)

    imported = []
    pkl_files = []
    if import_all:
        pkl_files = sorted(f for f in _os.listdir(traj_dir) if f.endswith(".pkl"))
    elif pkl_name:
        path = _os.path.join(traj_dir, pkl_name)
        if _os.path.isfile(path):
            pkl_files = [pkl_name]
        else:
            return make_response(jsonify({"status": "error", "message": f"Not found: {pkl_name}"}), 404)

    for fname in pkl_files:
        try:
            with open(_os.path.join(traj_dir, fname), "rb") as f:
                trajectory_dict = _pickle.load(f)
            # load_trajectory_dict merges trajectory into fadata
            fadata.load_trajectory_dict(trajectory_dict)
            imported.append(fname)
        except Exception as exc:
            current_app.logger.warning("Failed to import trajectory %s: %s", fname, exc)

    try:
        from .cafe_util.adata import _clear_adata_runtime_caches
    except ImportError:
        from cafe_util.adata import _clear_adata_runtime_caches
    _clear_adata_runtime_caches()

    if imported:
        from server.cafe_services.anndata_web import invalidate_anndata

        invalidate_anndata()

    return make_response(
        jsonify(
            {
                "status": "ok",
                "imported": len(imported),
                "files": imported,
            }
        ),
        200,
    )


@cafe_bp.route("/debug/source", methods=["GET"])
def get_debug_source():
    """Return raw source-of-truth details for dataset and cafe trajectory state."""
    with perf_stage("debug_source.build"):
        payload = _build_debug_source_payload()
    return make_response(jsonify(payload), 200)


@cafe_bp.route("/data/export/h5ad", methods=["GET"])
def export_data_h5ad():
    """Export a snapshot h5ad including the effective cafe trajectory state."""
    try:
        export_path, download_name, mimetype, tempdir = _build_data_h5ad_export()
    except Exception as error:
        current_app.logger.warning("Failed to build CAFE h5ad export: %s", error)
        return make_response(
            jsonify({"status": "error", "message": f"Failed to export h5ad snapshot: {error}"}),
            503,
        )

    response = send_file(export_path, as_attachment=True, download_name=download_name, mimetype=mimetype)
    response.call_on_close(lambda: _cleanup_export_dir(tempdir))
    return response


@cafe_bp.route("/data/export/trajectory-package", methods=["GET"])
def export_trajectory_package():
    """Export trajectory history as a reproducible offline package."""
    try:
        export_path, download_name, mimetype, tempdir = _build_data_trajectory_package_export()
    except Exception as error:
        current_app.logger.warning("Failed to build CAFE trajectory package export: %s", error)
        return make_response(
            jsonify({"status": "error", "message": f"Failed to export trajectory package: {error}"}),
            503,
        )

    response = send_file(export_path, as_attachment=True, download_name=download_name, mimetype=mimetype)
    response.call_on_close(lambda: _cleanup_export_dir(tempdir))
    return response


@cafe_bp.route("/explorer/summary", methods=["GET"])
def get_explorer_summary():
    """Return normalized downstream analysis summary for the Explorer module."""
    genes_raw = str(request.args.get("genes", ""))
    selected_genes = [item.strip() for item in genes_raw.split(",") if item.strip()]
    include_heavy = str(request.args.get("includeHeavy", "0")).strip().lower() in {"1", "true", "yes", "heavy"}
    with perf_stage("explorer_summary.build"):
        payload = _build_explorer_summary(
            request.args.get("trajectory", ""),
            request.args.get("layout", ""),
            selected_genes=selected_genes,
            gene_query=request.args.get("geneQuery", ""),
            include_heavy=include_heavy,
        )
    return make_response(jsonify(payload), 200)


@cafe_bp.route("/method/catalog", methods=["GET"])
def get_method_catalog():
    """Return method catalog, parameter schema, and runtime choices."""
    try:
        with perf_stage("method_catalog.build"):
            payload = _method_catalog()
        return make_response(jsonify(payload), 200)
    except Exception as error:
        current_app.logger.warning("Failed to build method catalog: %s", error)
        return make_response(
            jsonify({"status": "error", "message": f"Failed to build method catalog: {error}"}),
            503,
        )


@cafe_bp.route("/job/submit", methods=["POST"])
def submit_job():
    """Submit a method orchestration job."""
    try:
        payload = request.get_json(silent=True) or {}
        job = _submit_method_job(payload)
        return make_response(jsonify(job), 202)
    except ValueError as error:
        return make_response(jsonify({"status": "error", "message": str(error)}), 400)
    except Exception as error:
        current_app.logger.warning("Failed to submit method job: %s", error)
        return make_response(jsonify({"status": "error", "message": str(error)}), 503)


@cafe_bp.route("/job/<job_id>", methods=["GET"])
def query_job(job_id: str):
    """Query method job status."""
    try:
        payload = _query_method_job(job_id)
        return make_response(jsonify(payload), 200)
    except KeyError:
        return make_response(jsonify({"status": "error", "message": f"Unknown job: {job_id}"}), 404)


@cafe_bp.route("/job/<job_id>/cancel", methods=["POST"])
def cancel_job(job_id: str):
    """Request cancellation for a method job."""
    try:
        payload = _cancel_method_job(job_id)
        return make_response(jsonify(payload), 200)
    except KeyError:
        return make_response(jsonify({"status": "error", "message": f"Unknown job: {job_id}"}), 404)


@cafe_bp.route("/job/<job_id>/result", methods=["GET"])
def get_job_result(job_id: str):
    """Fetch method job result summary."""
    try:
        payload = _method_job_result(job_id)
        return make_response(jsonify(payload), 200)
    except KeyError:
        return make_response(jsonify({"status": "error", "message": f"Unknown job: {job_id}"}), 404)


@cafe_bp.route("/job/<job_id>/logs", methods=["GET"])
def get_job_logs(job_id: str):
    """Fetch method job logs."""
    try:
        payload = _method_job_logs(job_id)
        return make_response(jsonify(payload), 200)
    except KeyError:
        return make_response(jsonify({"status": "error", "message": f"Unknown job: {job_id}"}), 404)
