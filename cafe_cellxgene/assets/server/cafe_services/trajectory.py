from __future__ import annotations

from typing import Any, Dict, List

from server.cafe_util.common import _as_float, _as_sequence, _get_item_attr, _rows_from_maybe_table, _safe_dict


def build_host_overlay_spec(entry, layout_name, trajectory_name, adata):
    """Project stored raw trajectory coordinates with the host cell normalization."""
    import numpy as np

    def key(name):
        return str(name).removeprefix("X_").lower()

    embeddings = getattr(adata, "obsm", {})
    basis = next((name for name in embeddings if key(name) == key(layout_name)), None)
    stored = next(
        (name for name in _safe_dict(entry.get("trajectory_embedding", {})) if key(name) == key(layout_name)),
        layout_name,
    )
    if basis is None:
        return build_empty_overlay_spec("Host cell embedding is unavailable.", trajectory_name, layout_name)
    cells = np.asarray(embeddings[basis])
    if cells.ndim != 2 or cells.shape[1] < 2 or not cells.size:
        return build_empty_overlay_spec(
            "Host cell embedding must contain two dimensions.", trajectory_name, layout_name
        )
    cells = cells[:, :2]
    low, high = np.nanmin(cells, axis=0), np.nanmax(cells, axis=0)
    scale = float(np.max(high - low))
    if not np.isfinite(scale) or scale <= 0:
        return build_empty_overlay_spec("Host cell embedding has no finite extent.", trajectory_name, layout_name)
    translate = 0.5 - (high - low) / scale / 2
    spec = build_overlay_spec(entry, stored, trajectory_name)
    if not spec["diagnostics"]["ok"]:
        return spec
    for point in [*spec["nodes"], *(p for group in spec["waypointSegments"].values() for p in group)]:
        point["x"] = (point["x"] - float(low[0])) / scale + float(translate[0])
        point["y"] = (point["y"] - float(low[1])) / scale + float(translate[1])
    spec["coordinateSpace"] = "normalized"
    spec["normalization"] = {"basis": basis, "origin": low.tolist(), "scale": scale, "translation": translate.tolist()}
    return spec


def build_empty_overlay_spec(reason: str, trajectory: str = "", layout: str = "") -> Dict[str, Any]:
    return {
        "trajectory": trajectory or "",
        "layout": layout or "",
        "coordinateSpace": "embedding",
        "nodes": [],
        "edges": [],
        "waypointSegments": {},
        "style": {"nodeSize": 2.5, "edgeWidth": 1.0},
        "source": {"kind": "empty"},
        "diagnostics": {"ok": False, "reason": reason},
        "raw": {"milestonePositions": [], "wpSegments": []},
    }


def build_overlay_spec(entry: Dict[str, Any], layout_name: str, trajectory_name: str) -> Dict[str, Any]:
    trajectory_embedding = _safe_dict(_get_item_attr(entry, "trajectory_embedding", {}))
    layout_payload = _safe_dict(trajectory_embedding.get(layout_name, {}))
    milestone_rows = _rows_from_maybe_table(layout_payload.get("milestone_positions", []))
    waypoint_rows = _rows_from_maybe_table(layout_payload.get("wp_segments", []))
    if not milestone_rows and not waypoint_rows:
        return build_empty_overlay_spec(
            f"No stored trajectory embedding for layout '{layout_name}'.",
            trajectory=trajectory_name,
            layout=layout_name,
        )

    milestone_wrapper = _get_item_attr(entry, "milestone_wrapper", {})
    id_list = [str(item) for item in _as_sequence(_get_item_attr(milestone_wrapper, "id_list", []))]
    color_list = _as_sequence(_get_item_attr(milestone_wrapper, "color_list", []))
    color_by_id = {mid: color_list[index] for index, mid in enumerate(id_list) if index < len(color_list)}
    # Direction belongs to each network edge; wrapper.directed only means any edge is directed.
    network_rows = _rows_from_maybe_table(_get_item_attr(milestone_wrapper, "milestone_network", []))
    direction_by_pair = {
        (str(row.get("from", "")), str(row.get("to", ""))): str(row.get("directed", False)).lower() in {"true", "1"}
        for row in network_rows
    }

    nodes_by_id: Dict[str, Dict[str, Any]] = {}
    edges_by_id: Dict[str, Dict[str, Any]] = {}
    for row in milestone_rows:
        node_id = str(row.get("milestone_id", ""))
        if node_id and node_id not in nodes_by_id:
            nodes_by_id[node_id] = {
                "id": node_id,
                "label": node_id,
                "x": _as_float(row.get("comp_1")),
                "y": _as_float(row.get("comp_2")),
                "color": color_by_id.get(node_id, "#9aa7b0"),
            }
    for row in milestone_rows + waypoint_rows:
        group_id = str(row.get("group", ""))
        source = str(row.get("from", ""))
        target = str(row.get("to", ""))
        if group_id and source and target and group_id not in edges_by_id:
            edges_by_id[group_id] = {
                "id": group_id,
                "source": source,
                "target": target,
                "label": group_id,
                "directed": direction_by_pair.get((source, target), False),
            }

    waypoint_segments: Dict[str, List[Dict[str, Any]]] = {}
    for row in waypoint_rows:
        group_id = str(row.get("group", ""))
        if not group_id:
            continue
        waypoint_segments.setdefault(group_id, []).append(
            {
                "x": _as_float(row.get("comp_1")),
                "y": _as_float(row.get("comp_2")),
                "percentage": _as_float(row.get("percentage"), default=0.0),
            }
        )
    for points in waypoint_segments.values():
        # Cafe progressions run from percentage 0 (from) to 1 (to).
        points.sort(key=lambda point: point["percentage"])

    return {
        "trajectory": trajectory_name or "",
        "layout": layout_name or "",
        "coordinateSpace": "embedding",
        "nodes": list(nodes_by_id.values()),
        "edges": list(edges_by_id.values()),
        "waypointSegments": waypoint_segments,
        "style": {"nodeSize": 2.5, "edgeWidth": 1.0},
        "source": {"kind": "stored-trajectory-embedding"},
        "diagnostics": {"ok": True, "reason": ""},
        "raw": {"milestonePositions": milestone_rows, "wpSegments": waypoint_rows},
    }


def build_preview_from_overlay_spec(spec: Dict[str, Any]) -> Dict[str, Any]:
    raw = _safe_dict(spec.get("raw", {}))
    return {
        "nodes": spec.get("nodes", []),
        "edges": spec.get("edges", []),
        "waypointSegments": spec.get("waypointSegments", {}),
        "milestonePositions": raw.get("milestonePositions", []),
        "wpSegments": raw.get("wpSegments", []),
    }
