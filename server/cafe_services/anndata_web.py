"""Read-only AnnData-Web protocol. Reads live data, never reloads or writes H5AD."""

import json
import math
import uuid
from collections.abc import Mapping

import numpy as np
import pandas as pd
from flask import Blueprint, current_app, jsonify, request

anndata_web_bp = Blueprint("anndata_web", __name__, url_prefix="/anndata")
MAX_MATRIX_VALUES = 2_000_000
MAX_RESPONSE_BYTES = 16 * 1024 * 1024


def _live():
    adata = current_app.data_adaptor.data
    state = current_app.extensions.get("anndata_web")
    if state is None or state["adata"] is not adata:
        state = {"adata": adata, "datasetId": uuid.uuid4().hex, "version": 0}
        current_app.extensions["anndata_web"] = state
    return adata, state


def invalidate_anndata():
    """Call after a successful in-memory write, not for a frontend selection."""
    _, state = _live()
    state["version"] += 1


def _revision(state):
    return state["datasetId"] + ":" + str(state["version"])


def _axis_names(adata, axis):
    adaptor = current_app.data_adaptor
    getter = getattr(adaptor, "get_" + axis + "_index", None)
    if callable(getter):
        names = getter()
    else:
        alias = getattr(adaptor, "parameters", {}).get(axis + "_names")
        frame = getattr(adata, axis)
        names = frame[alias] if alias in frame.columns else frame.index
    names = [str(item) for item in names]
    if len(names) != adata.shape[0 if axis == "obs" else 1] or len(set(names)) != len(names):
        raise ValueError("Axis identities must be unique and match dataset dimensions")
    return names


def _history(adata):
    cafe = adata.uns.get("cafe", adata.uns.get("cfe", {}))
    return cafe.get("trajectory_history_dict", {}) if isinstance(cafe, Mapping) else {}


def _json_value(value):
    """Preserve tables explicitly; unsupported Python objects are not stringified."""
    if value is None or value is pd.NA or value is pd.NaT:
        return None
    if isinstance(value, (str, bool, int)):
        return value
    if isinstance(value, (float, np.floating)):
        return float(value) if math.isfinite(value) else None
    if isinstance(value, np.generic):
        return _json_value(value.item())
    if isinstance(value, pd.DataFrame):
        return {
            "__type": "dataframe",
            "index": _json_value(value.index.tolist()),
            "columns": _json_value(value.columns.tolist()),
            "data": _json_value(value.values.tolist()),
        }
    if isinstance(value, pd.Series):
        return {"__type": "series", "index": _json_value(value.index.tolist()), "values": _json_value(value.tolist())}
    if isinstance(value, (pd.Timestamp, pd.Timedelta)):
        return str(value)
    if isinstance(value, np.ndarray):
        return _json_value(value.tolist())
    if isinstance(value, Mapping):
        return {str(key): _json_value(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [_json_value(item) for item in value]
    raise ValueError("Unsupported AnnData value type: " + type(value).__name__)


def _metadata():
    adata, state = _live()
    return {
        "datasetId": state["datasetId"],
        "revision": _revision(state),
        "shape": list(adata.shape),
        "obsNames": _axis_names(adata, "obs"),
        "varNames": _axis_names(adata, "var"),
        "obs": list(adata.obs.columns),
        "var": list(adata.var.columns),
        "obsm": list(adata.obsm.keys()),
        "uns": list(adata.uns.keys()),
        "trajectories": list(_history(adata).keys()),
        "annotationTypes": {
            axis: {
                str(key): {
                    "dtype": str(frame[key].dtype),
                    "categories": (
                        _json_value(frame[key].cat.categories.tolist())
                        if isinstance(frame[key].dtype, pd.CategoricalDtype)
                        else None
                    ),
                }
                for key in frame.columns
            }
            for axis, frame in [("obs", adata.obs), ("var", adata.var)]
        },
    }


def _matrix(adata, values, column_names, coordinate_space=None):
    if len(values.shape) != 2 or values.shape[0] != adata.n_obs:
        raise ValueError("Expected a two-dimensional matrix aligned with obs")
    if values.shape[0] * values.shape[1] > MAX_MATRIX_VALUES:
        raise ValueError("Matrix request is too large; request fewer genes")
    if hasattr(values, "toarray"):
        values = values.toarray()
    values = np.asarray(values)
    if values.dtype.kind not in "biuf":
        raise ValueError("Only real numeric matrices are supported")
    result = {
        "rowIndex": _axis_names(adata, "obs"),
        "columnIndex": column_names,
        "shape": list(values.shape),
        "values": _json_value(values.ravel(order="C")),
        "dtype": str(values.dtype),
    }
    if coordinate_space:
        result["coordinateSpace"] = coordinate_space
    return result


def _read(payload):
    adata, _ = _live()
    field = payload.get("field")
    key = payload.get("key")
    if field in ("obs", "var"):
        frame = getattr(adata, field)
        if not isinstance(key, str):
            raise ValueError("Specify an annotation key")
        series = frame[key]
        return {
            "index": _axis_names(adata, field),
            "values": _json_value(series.tolist()),
            "dtype": str(series.dtype),
            "categories": (
                _json_value(series.cat.categories.tolist()) if isinstance(series.dtype, pd.CategoricalDtype) else None
            ),
        }
    if field == "obsm":
        if not isinstance(key, str):
            raise ValueError("Specify an obsm key")
        values = adata.obsm[key]
        columns = [str(i) for i in range(values.shape[1])] if len(values.shape) == 2 else []
        return _matrix(adata, values, columns, "raw")
    if field == "X":
        genes = payload.get("genes")
        if (
            not isinstance(genes, list)
            or not genes
            or not all(isinstance(g, str) for g in genes)
            or len(set(genes)) != len(genes)
        ):
            raise ValueError("Specify a non-empty list of unique genes")
        if adata.n_obs * len(genes) > MAX_MATRIX_VALUES:
            raise ValueError("Matrix request is too large; request fewer genes")
        positions = {name: i for i, name in enumerate(_axis_names(adata, "var"))}
        selected = [positions[gene] for gene in genes]
        # Sort disk-backed reads, then restore the user's requested order.
        order = np.argsort(selected)
        sorted_positions = [selected[i] for i in order]
        values = adata.X[:, sorted_positions]
        values = values[:, np.argsort(order)]
        return _matrix(adata, values, genes)
    if field == "uns":
        path = payload.get("path")
        if not isinstance(path, list) or not path or not all(isinstance(p, str) and p for p in path):
            raise ValueError("Specify a non-empty uns path")
        value = adata.uns
        for part in path:
            if not isinstance(value, Mapping):
                raise KeyError(part)
            value = value[part]
        if len(path) == 3 and path[0] in ("cafe", "cfe") and path[1] == "trajectory_history_dict":
            from server.cafe_util.adata import _serialize_trajectory_dict_for_uns

            value = _serialize_trajectory_dict_for_uns(value)
        return _json_value(value)
    raise ValueError("Unknown AnnData field")


@anndata_web_bp.route("/metadata", methods=["GET"])
def metadata():
    try:
        response = jsonify(_metadata())
        response.headers["Cache-Control"] = "no-store"
        return response
    except ValueError as error:
        return jsonify(error=str(error)), 400


@anndata_web_bp.route("/read", methods=["POST"])
def read():
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return jsonify(error="Expected a JSON object"), 400
    try:
        _, state = _live()
        revision = _revision(state)
        if payload.get("revision") != revision:
            return jsonify(error="Dataset changed; call adata.refresh()"), 409
        result = _read(payload)
        if revision != _revision(_live()[1]):
            return jsonify(error="Dataset changed during read; call adata.refresh()"), 409
        encoded = json.dumps(result, allow_nan=False)
        if len(encoded.encode("utf-8")) > MAX_RESPONSE_BYTES:
            return jsonify(error="Response too large; request a smaller uns path or fewer genes"), 413
        response = jsonify(result)
        response.headers["Cache-Control"] = "no-store"
        return response
    except KeyError as error:
        return jsonify(error="Unknown AnnData key: " + str(error)), 404
    except (ValueError, TypeError) as error:
        return jsonify(error=str(error)), 400
