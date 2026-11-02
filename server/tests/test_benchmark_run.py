"""Explicit benchmark execution and result provenance."""

import pytest
from flask import current_app


def test_benchmark_writes_score_preserving_other_metrics(client_with_data, monkeypatch):
    import server.cafe_services.benchmark as module
    from server.cafe_services.anndata_web import _live

    history = current_app.data_adaptor.data.uns["cafe"]["trajectory_history_dict"]
    history["pred"] = {"metric_dict": {"existing": 0.4}}
    monkeypatch.setattr(module, "_load_effective_trajectory_history", lambda: ({}, history))
    monkeypatch.setattr(module, "_load_effective_fadata", lambda: (object(), ""))
    monkeypatch.setattr(module, "_prepare_method_dataset", lambda data: data)
    received = []
    monkeypatch.setattr(module, "_calculate", lambda *args: received.append(args) or 0.75)
    _, state = _live()
    before = state["version"]
    response = client_with_data.post(
        "/api/cafe/benchmark/run", json={"reference": "ref", "trajectory": "pred", "startCell": "c1"}
    )
    assert response.status_code == 200
    assert received[0][1:] == ("ref", "pred", "c1")
    assert history["pred"]["metric_dict"] == {"existing": 0.4, "pseudotime_correlation": 0.75}
    assert history["pred"]["benchmark_provenance"]["pseudotime_correlation"]["reference"] == "ref"
    assert state["version"] == before + 1


@pytest.mark.parametrize(
    "payload",
    [
        {},
        {"reference": "missing", "trajectory": "ref", "startCell": "c"},
        {"reference": "ref", "trajectory": "ref", "startCell": "c"},
    ],
)
def test_benchmark_invalid_selection_is_not_a_success(client_with_data, payload):
    response = client_with_data.post("/api/cafe/benchmark/run", json=payload)
    assert response.status_code == 400


def test_undefined_score_does_not_write_result(client_with_data, monkeypatch):
    import server.cafe_services.benchmark as module

    history = current_app.data_adaptor.data.uns["cafe"]["trajectory_history_dict"]
    history["pred"] = {"metric_dict": {}}
    monkeypatch.setattr(module, "_load_effective_fadata", lambda: (object(), ""))
    monkeypatch.setattr(module, "_prepare_method_dataset", lambda data: data)
    monkeypatch.setattr(module, "_calculate", lambda *args: float("nan"))
    response = client_with_data.post(
        "/api/cafe/benchmark/run", json={"reference": "ref", "trajectory": "pred", "startCell": "c"}
    )
    assert response.status_code == 422
    assert history["pred"]["metric_dict"] == {}


def test_detailed_summary_does_not_compute_benchmarks(client_with_data, monkeypatch):
    import server.cafe_util.explorer as module

    def unexpected(*args, **kwargs):
        pytest.fail("GET summary must not compute benchmarks")

    monkeypatch.setattr(module, "_ensure_explorer_benchmark_metrics", unexpected)
    response = client_with_data.get("/api/cafe/explorer/summary?includeHeavy=1")
    assert response.status_code == 200
    assert response.get_json()["benchmark"]["metricStatus"]["attempted"] is False
