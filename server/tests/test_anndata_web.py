"""Contract tests for read-only AnnData-Web endpoints."""

import numpy as np
import pandas as pd
import pytest
from anndata import AnnData
from flask import current_app


@pytest.fixture
def data_client(client):
    adata = AnnData(
        X=np.array([[1.0, 2.0], [3.0, 4.0]]),
        obs=pd.DataFrame({"type": pd.Categorical(["A", "B"]), "score": [1.0, np.nan]}, index=["c2", "c1"]),
        var=pd.DataFrame({"symbol": ["G2", "G1"]}, index=["g2", "g1"]),
        obsm={"X_umap": np.array([[10.0, -20.0, 30.0], [40.0, -50.0, 60.0]])},
        uns={"cafe": {"trajectory_history_dict": {"ref": {"metric_dict": {"score": 0.9}}}}},
    )
    current_app.data_adaptor.data = adata
    return client


def meta(client):
    response = client.get("/api/cafe/anndata/metadata")
    assert response.status_code == 200
    return response.get_json()


def read(client, field, **kwargs):
    return client.post("/api/cafe/anndata/read", json={"field": field, "revision": meta(client)["revision"], **kwargs})


def test_metadata_and_annotation_identity(data_client):
    metadata = meta(data_client)
    assert metadata["obsNames"] == ["c2", "c1"]
    assert metadata["varNames"] == ["g2", "g1"]
    assert metadata["trajectories"] == ["ref"]
    result = read(data_client, "obs", key="type").get_json()
    assert result["index"] == metadata["obsNames"]
    assert result["categories"] == ["A", "B"]
    assert read(data_client, "obs", key="score").get_json()["values"] == [1.0, None]


def test_identity_uses_explicit_host_alias_not_reset_range_index(data_client):
    adata = current_app.data_adaptor.data
    original = adata.obs.index.copy()
    adata.obs = adata.obs.reset_index(names="cell_name")
    current_app.data_adaptor.get_obs_index = lambda: original
    assert meta(data_client)["obsNames"] == ["c2", "c1"]
    assert read(data_client, "obs", key="type").get_json()["index"] == ["c2", "c1"]


def test_raw_embedding_preserves_values_and_all_dimensions(data_client):
    result = read(data_client, "obsm", key="X_umap").get_json()
    assert result["coordinateSpace"] == "raw"
    assert result["shape"] == [2, 3]
    assert result["values"] == [10.0, -20.0, 30.0, 40.0, -50.0, 60.0]


def test_expression_preserves_requested_gene_order(data_client):
    result = read(data_client, "X", genes=["g1", "g2"]).get_json()
    assert result["columnIndex"] == ["g1", "g2"]
    assert result["values"] == [2.0, 1.0, 4.0, 3.0]
    assert read(data_client, "X", genes=[]).status_code == 400


def test_uns_reads_one_trajectory_without_mutating_data(data_client):
    response = read(data_client, "uns", path=["cafe", "trajectory_history_dict", "ref"])
    assert response.get_json() == {"metric_dict": {"score": 0.9}}
    assert read(data_client, "uns", path=[]).status_code == 400
    assert read(data_client, "uns", path=["missing"]).status_code == 404
    assert current_app.data_adaptor.data.uns["cafe"]["trajectory_history_dict"]["ref"]["metric_dict"]["score"] == 0.9


def test_revision_changes_on_explicit_invalidation(data_client):
    from server.cafe_services.anndata_web import invalidate_anndata

    before = meta(data_client)["revision"]
    invalidate_anndata()
    assert meta(data_client)["revision"] != before
    response = data_client.post("/api/cafe/anndata/read", json={"field": "obs", "key": "type", "revision": before})
    assert response.status_code == 409


def test_method_write_invalidates_revision(data_client):
    from server.cafe_util.method import _merge_method_trajectory_into_live_adata

    before = meta(data_client)["revision"]
    result = type(
        "Result",
        (),
        {
            "get_trajectory_dict": lambda self, name: {"metric_dict": {"score": 1.0}},
            "prior_information": {},
        },
    )()
    _merge_method_trajectory_into_live_adata("new", result)
    assert meta(data_client)["revision"] != before
    assert "new" in meta(data_client)["trajectories"]


def test_limits_and_missing_keys(data_client, monkeypatch):
    import server.cafe_services.anndata_web as service

    assert read(data_client, "obs", key="missing").status_code == 404
    assert read(data_client, "X", genes=["missing"]).status_code == 404
    monkeypatch.setattr(service, "MAX_MATRIX_VALUES", 1)
    assert read(data_client, "X", genes=["g1"]).status_code == 400
    monkeypatch.setattr(service, "MAX_RESPONSE_BYTES", 1)
    assert read(data_client, "uns", path=["cafe"]).status_code == 413
