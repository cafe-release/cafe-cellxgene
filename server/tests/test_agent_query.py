"""Agent acceptance is local or mocked: never calls an external model."""

from unittest.mock import Mock
import json
import requests


def test_local_default_uses_authoritative_selection_without_network(client_with_data, monkeypatch):
    remote = Mock(side_effect=AssertionError("External network must not be called"))
    monkeypatch.setattr(requests, "post", remote)
    monkeypatch.setenv("CAFE_LLM_API_KEY", "configured-test-key")
    monkeypatch.setenv("CAFE_LLM_MODEL", "configured-test-model")
    response = client_with_data.post(
        "/api/cafe/agent/query",
        json={
            "query": "driver genes",
            "trajectory": "ref",
            "layout": "umap",
            "context": {"fake": "ignore client data"},
        },
    )
    data = response.get_json()
    assert response.status_code == 200
    assert data["mode"] == "local" and data["fallback"] is False
    assert data["context"]["selection"] == {"trajectory": "ref", "layout": "umap"}
    assert data["context"]["metrics"]["correlation"] == 0.95
    assert "not computed" in data["response"].lower()
    assert data["source"] == "live AnnData / Cafe trajectory history"
    remote.assert_not_called()


def test_model_receives_bounded_summary_only_with_explicit_mode(client_with_data, monkeypatch):
    remote = Mock(
        return_value=Mock(
            status_code=200, json=lambda: {"choices": [{"message": {"content": "Mocked interpretation"}}]}
        )
    )
    monkeypatch.setattr(requests, "post", remote)
    monkeypatch.setenv("CAFE_LLM_API_KEY", "test-key")
    monkeypatch.setenv("CAFE_LLM_MODEL", "test-model")
    response = client_with_data.post(
        "/api/cafe/agent/query", json={"query": "overview", "mode": "model", "trajectory": "ref"}
    )
    data = response.get_json()
    assert data["mode"] == "model" and data["fallback"] is False
    assert data["response"] == "Mocked interpretation"
    prompt = remote.call_args.kwargs["json"]["messages"][0]["content"]
    assert len(prompt) < 20000
    assert "obsNames" not in prompt and "test-key" not in prompt and '"X"' not in prompt
    assert "ref" in prompt


def test_model_failure_is_honest_local_fallback(client_with_data, monkeypatch):
    monkeypatch.setenv("CAFE_LLM_API_KEY", "private-test-key")
    monkeypatch.setenv("CAFE_LLM_MODEL", "test-model")
    monkeypatch.setattr(requests, "post", Mock(side_effect=RuntimeError("private-test-key response-body")))
    data = client_with_data.post(
        "/api/cafe/agent/query", json={"query": "overview", "mode": "model", "trajectory": "ref"}
    ).get_json()
    assert data["mode"] == "local" and data["fallback"] is True
    assert data["warning"]
    assert "private-test-key" not in json.dumps(data)


def test_agent_rejects_stale_selection_and_empty_query(client_with_data):
    assert (
        client_with_data.post("/api/cafe/agent/query", json={"query": "overview", "trajectory": "missing"}).status_code
        == 400
    )
    assert client_with_data.post("/api/cafe/agent/query", json={"query": ""}).status_code == 400
    assert client_with_data.post("/api/cafe/agent/query", json={"query": "overview", "mode": []}).status_code == 400
    assert client_with_data.post("/api/cafe/agent/query", json=["invalid"]).status_code == 400


def test_missing_model_config_is_local_fallback_without_transport(client_with_data, monkeypatch):
    monkeypatch.delenv("CAFE_LLM_API_KEY", raising=False)
    remote = Mock(side_effect=AssertionError("must not call"))
    monkeypatch.setattr(requests, "post", remote)
    data = client_with_data.post("/api/cafe/agent/query", json={"query": "overview", "mode": "model"}).get_json()
    assert data["mode"] == "local" and data["fallback"] is True
    remote.assert_not_called()


def test_local_preview_topics_return_relevant_sections_not_identical_answers(client_with_data, monkeypatch):
    monkeypatch.setattr(requests, "post", Mock(side_effect=AssertionError("No external model")))

    def answer(query):
        return client_with_data.post(
            "/api/cafe/agent/query", json={"query": query, "trajectory": "ref", "mode": "local"}
        ).get_json()["response"]

    overview = answer("Trajectory overview")
    metrics = answer("Stored metrics")
    limits = answer("Preview limitations")
    assert len({overview, metrics, limits}) == 3
    assert "2 milestones" in overview
    assert "correlation" in metrics and "0.95" in metrics
    assert "milestones" not in metrics
    assert "not a reasoning agent" in limits
