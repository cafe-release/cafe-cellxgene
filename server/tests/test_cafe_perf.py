"""Tests for CAFE API performance instrumentation."""


class TestCafePerfMonitor:
    def test_manifest_does_not_expose_perf_as_cafe_module_when_enabled(self, client, monkeypatch):
        monkeypatch.setenv("CAFE_PERF_MONITOR", "1")

        resp = client.get("/api/cafe/manifest")

        assert resp.status_code == 200
        modules = resp.get_json()["modules"]
        assert "perf" not in {module["key"] for module in modules}
        assert "perf" in resp.get_json()["capabilities"]

    def test_perf_page_is_served_on_same_port_when_enabled(self, client, monkeypatch):
        monkeypatch.setenv("CAFE_PERF_MONITOR", "1")

        resp = client.get("/perf")

        assert resp.status_code == 200
        html = resp.get_data(as_text=True)
        assert 'id="cafe-perf-root"' in html
        assert "CafePlugin.mountPerf" in html
        assert "static/cafe-plugin.js" in html

    def test_perf_page_is_unavailable_when_disabled(self, client, monkeypatch):
        monkeypatch.delenv("CAFE_PERF_MONITOR", raising=False)

        resp = client.get("/perf")

        assert resp.status_code == 404

    def test_perf_summary_is_unavailable_when_disabled(self, client, monkeypatch):
        monkeypatch.delenv("CAFE_PERF_MONITOR", raising=False)

        resp = client.get("/api/cafe/debug/perf/summary")

        assert resp.status_code == 404

    def test_records_cafe_api_request_when_enabled(self, client, monkeypatch):
        monkeypatch.setenv("CAFE_PERF_MONITOR", "1")
        client.post("/api/cafe/debug/perf/reset")

        resp = client.get("/api/cafe/manifest?source=test")

        assert resp.status_code == 200
        summary_resp = client.get("/api/cafe/debug/perf/summary")
        assert summary_resp.status_code == 200
        payload = summary_resp.get_json()
        manifest_stats = payload["routes"]["GET /api/cafe/manifest"]
        assert manifest_stats["count"] == 1
        assert manifest_stats["maxMs"] >= 0
        assert manifest_stats["p95Ms"] >= 0
        assert payload["totals"]["count"] == 1

    def test_events_include_status_query_and_size(self, client, monkeypatch):
        monkeypatch.setenv("CAFE_PERF_MONITOR", "1")
        client.post("/api/cafe/debug/perf/reset")

        client.get("/api/cafe/context?trajectory=ref&layout=umap")

        resp = client.get("/api/cafe/debug/perf/events")
        assert resp.status_code == 200
        payload = resp.get_json()
        event = payload["events"][-1]
        assert event["method"] == "GET"
        assert event["path"] == "/api/cafe/context"
        assert event["statusCode"] == 200
        assert event["query"]["trajectory"] == "ref"
        assert event["query"]["layout"] == "umap"
        assert event["responseBytes"] > 0
        assert event["durationMs"] >= 0
        assert event["requestId"]

    def test_reset_clears_recorded_events(self, client, monkeypatch):
        monkeypatch.setenv("CAFE_PERF_MONITOR", "1")
        client.get("/api/cafe/manifest")

        reset_resp = client.post("/api/cafe/debug/perf/reset")

        assert reset_resp.status_code == 200
        summary = client.get("/api/cafe/debug/perf/summary").get_json()
        assert summary["totals"]["count"] == 0
        assert summary["routes"] == {}

    def test_context_request_records_stage_timings(self, client_with_data, monkeypatch):
        monkeypatch.setenv("CAFE_PERF_MONITOR", "1")
        client_with_data.post("/api/cafe/debug/perf/reset")

        client_with_data.get("/api/cafe/context?trajectory=ref&layout=umap")

        events = client_with_data.get("/api/cafe/debug/perf/events").get_json()["events"]
        context_event = events[-1]
        stage_names = [stage["name"] for stage in context_event["stages"]]
        assert "load_trajectory_history" in stage_names
        assert "build_overlay_preview" in stage_names
        assert all(stage["durationMs"] >= 0 for stage in context_event["stages"])

    def test_data_summary_records_stage_timings(self, client_with_data, monkeypatch):
        monkeypatch.setenv("CAFE_PERF_MONITOR", "1")
        client_with_data.post("/api/cafe/debug/perf/reset")

        client_with_data.get("/api/cafe/data/summary")

        events = client_with_data.get("/api/cafe/debug/perf/events").get_json()["events"]
        stage_names = [stage["name"] for stage in events[-1]["stages"]]
        assert "data_summary.load_trajectory_history" in stage_names
        assert "data_summary.serialize" in stage_names

    def test_explorer_summary_records_internal_stage_timings(self, client_with_data, monkeypatch):
        monkeypatch.setenv("CAFE_PERF_MONITOR", "1")
        client_with_data.post("/api/cafe/debug/perf/reset")

        client_with_data.get("/api/cafe/explorer/summary?includeHeavy=0")

        events = client_with_data.get("/api/cafe/debug/perf/events").get_json()["events"]
        stage_names = [stage["name"] for stage in events[-1]["stages"]]
        assert "explorer.load_trajectory_history" in stage_names
        assert "explorer.build_benchmark_rows" in stage_names
        assert "explorer.search_genes" in stage_names
