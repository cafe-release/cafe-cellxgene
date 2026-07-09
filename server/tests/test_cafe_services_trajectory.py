from server.cafe_services.trajectory import (
    build_empty_overlay_spec,
    build_overlay_spec,
    build_preview_from_overlay_spec,
)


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
    assert spec["edges"] == [{"id": "M1", "source": "M1", "target": "M2", "label": "M1"}]
    assert [p["percentage"] for p in spec["waypointSegments"]["M1"]] == [0.8, 0.4]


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
