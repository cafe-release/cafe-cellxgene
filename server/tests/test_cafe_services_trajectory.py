from server.cafe_services.trajectory import (
    build_empty_overlay_spec,
    build_overlay_spec,
    build_preview_from_overlay_spec,
)


def test_host_overlay_uses_cell_embedding_bounds_and_layout_aliases():
    import numpy as np
    from types import SimpleNamespace
    from server.cafe_services.trajectory import build_host_overlay_spec

    entry = {
        "trajectory_embedding": {
            "X_umap": {
                "milestone_positions": [{"milestone_id": "M1", "comp_1": 20.0, "comp_2": 15.0}],
                "wp_segments": [],
            }
        }
    }
    adata = SimpleNamespace(obsm={"X_umap": np.array([[0.0, 0.0], [100.0, 50.0]])})
    spec = build_host_overlay_spec(entry, "umap", "ref", adata)
    assert spec["coordinateSpace"] == "normalized"
    assert spec["nodes"][0]["x"] == 0.2
    assert spec["nodes"][0]["y"] == 0.4  # same isotropic centering as host cells
    assert spec["normalization"]["basis"] == "X_umap"


def test_host_overlay_does_not_guess_when_cell_layout_is_missing():
    from types import SimpleNamespace
    from server.cafe_services.trajectory import build_host_overlay_spec

    spec = build_host_overlay_spec({}, "umap", "ref", SimpleNamespace(obsm={}))
    assert not spec["diagnostics"]["ok"]
    assert spec["nodes"] == []


def test_empty_overlay_spec_is_drawable():
    spec = build_empty_overlay_spec("no trajectory", trajectory="ref", layout="umap")

    assert spec["trajectory"] == "ref"
    assert spec["layout"] == "umap"
    assert spec["coordinateSpace"] == "embedding"
    assert spec["nodes"] == []
    assert spec["edges"] == []
    assert spec["waypointSegments"] == {}
    assert spec["diagnostics"]["reason"] == "no trajectory"


def test_overlay_spec_from_stored_embedding_rows():
    entry = {
        "trajectory_embedding": {
            "umap": {
                "milestone_positions": [
                    {"milestone_id": "M1", "comp_1": 1.0, "comp_2": 2.0, "group": "M1", "from": "M1", "to": "M2"},
                    {"milestone_id": "M2", "comp_1": 3.0, "comp_2": 4.0, "group": "M1", "from": "M1", "to": "M2"},
                ],
                "wp_segments": [
                    {"group": "M1", "comp_1": 1.2, "comp_2": 2.2, "percentage": 0.4},
                    {"group": "M1", "comp_1": 2.2, "comp_2": 3.2, "percentage": 0.8},
                ],
            }
        },
        "milestone_wrapper": {"id_list": ["M1", "M2"], "color_list": ["#111111", "#222222"]},
    }

    spec = build_overlay_spec(entry, "umap", "ref")

    assert spec["trajectory"] == "ref"
    assert spec["layout"] == "umap"
    assert spec["coordinateSpace"] == "embedding"
    assert spec["source"]["kind"] == "stored-trajectory-embedding"
    assert spec["nodes"] == [
        {"id": "M1", "label": "M1", "x": 1.0, "y": 2.0, "color": "#111111"},
        {"id": "M2", "label": "M2", "x": 3.0, "y": 4.0, "color": "#222222"},
    ]
    assert spec["edges"] == [{"id": "M1", "source": "M1", "target": "M2", "label": "M1", "directed": False}]
    assert [p["percentage"] for p in spec["waypointSegments"]["M1"]] == [0.4, 0.8]


def test_preview_from_overlay_spec_preserves_existing_shape():
    spec = {
        "nodes": [{"id": "M1", "label": "M1", "x": 1.0, "y": 2.0, "color": "#111111"}],
        "edges": [{"id": "edge", "source": "M1", "target": "M2", "label": "edge"}],
        "waypointSegments": {"edge": [{"x": 1.0, "y": 2.0, "percentage": 1.0}]},
        "raw": {"milestonePositions": [{"milestone_id": "M1"}], "wpSegments": [{"group": "edge"}]},
    }

    preview = build_preview_from_overlay_spec(spec)

    assert preview["nodes"] == spec["nodes"]
    assert preview["edges"] == spec["edges"]
    assert preview["waypointSegments"] == spec["waypointSegments"]
    assert preview["milestonePositions"] == [{"milestone_id": "M1"}]
    assert preview["wpSegments"] == [{"group": "edge"}]


def test_preview_preserves_per_edge_direction_and_forward_waypoint_order():
    entry = {
        "milestone_wrapper": {
            "directed": True,
            "milestone_network": [
                {"from": "a", "to": "b", "directed": True},
                {"from": "b", "to": "c", "directed": False},
            ],
        },
        "trajectory_embedding": {
            "umap": {
                "milestone_positions": [
                    {"milestone_id": "a", "group": "ab", "from": "a", "to": "b", "comp_1": 0, "comp_2": 0},
                    {"milestone_id": "b", "group": "bc", "from": "b", "to": "c", "comp_1": 1, "comp_2": 0},
                ],
                "wp_segments": [
                    {"group": "ab", "from": "a", "to": "b", "percentage": 1, "comp_1": 1, "comp_2": 0},
                    {"group": "ab", "from": "a", "to": "b", "percentage": 0, "comp_1": 0, "comp_2": 0},
                ],
            }
        },
    }
    preview = build_preview_from_overlay_spec(build_overlay_spec(entry, "umap", "ref"))
    assert [edge["directed"] for edge in preview["edges"]] == [True, False]
    assert [point["percentage"] for point in preview["waypointSegments"]["ab"]] == [0, 1]


def test_waypoint_only_geometry_can_carry_direction_without_milestone_positions():
    entry = {
        "milestone_wrapper": {"milestone_network": [{"from": "a", "to": "b", "directed": True}]},
        "trajectory_embedding": {
            "umap": {
                "wp_segments": [
                    {"group": "ab", "from": "a", "to": "b", "percentage": 0, "comp_1": 0, "comp_2": 0},
                    {"group": "ab", "from": "a", "to": "b", "percentage": 1, "comp_1": 1, "comp_2": 0},
                ]
            }
        },
    }
    spec = build_overlay_spec(entry, "umap", "ref")
    assert spec["nodes"] == []
    assert spec["edges"][0]["directed"] is True
