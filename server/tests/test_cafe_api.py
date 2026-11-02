"""Integration tests for cafe API routes."""


class TestManifest:
    def test_returns_200(self, client):
        resp = client.get("/api/cafe/manifest")
        assert resp.status_code == 200

    def test_has_expected_keys(self, client):
        resp = client.get("/api/cafe/manifest")
        data = resp.get_json()
        assert "apiVersion" in data
        assert "dataset" in data
        assert "plugin" in data
        assert "capabilities" in data
        assert "modules" in data

    def test_plot_and_explorer_enabled(self, client):
        resp = client.get("/api/cafe/manifest")
        data = resp.get_json()
        modules_by_key = {m["key"]: m["enabled"] for m in data["modules"]}
        assert modules_by_key.get("plot") is True
        assert modules_by_key.get("explorer") is True

    def test_default_tab_is_plot(self, client):
        resp = client.get("/api/cafe/manifest")
        assert resp.get_json()["defaultTab"] == "plot"

    def test_marks_native_anndata_as_requiring_conversion(self, client):
        from flask import current_app

        current_app.data_adaptor.data.uns = {}
        resp = client.get("/api/cafe/manifest")
        data_model = resp.get_json()["dataModel"]
        assert data_model["kind"] == "AnnData"
        assert data_model["requiresFateConversion"] is True


class TestRequestLogging:
    def test_werkzeug_log_records_are_renamed_for_cafe(self):
        import logging
        import server.cafe_api as cafe_api

        record = logging.LogRecord(
            name="werkzeug",
            level=logging.INFO,
            pathname=__file__,
            lineno=1,
            msg="request",
            args=(),
            exc_info=None,
        )
        cafe_api._install_cafe_request_log_name()
        assert logging.getLogger("werkzeug").filters[-1].filter(record) is True
        assert record.name == "cafe-cellxgene"


class TestManifestServiceShape:
    def test_manifest_payload_builder_matches_route_shape(self, client):
        from server.cafe_services.manifest import build_manifest_payload

        payload = build_manifest_payload()

        assert payload["apiVersion"] == 1
        assert payload["plugin"]["name"] == "cafe"
        assert payload["defaultTab"] == "plot"
        assert {module["key"] for module in payload["modules"]} >= {"plot", "data", "method", "explorer", "agent"}


class TestContextEmpty:
    def test_returns_200_when_no_trajectories(self, client):
        resp = client.get("/api/cafe/context")
        assert resp.status_code == 200

    def test_returns_empty_trajectories(self, client):
        resp = client.get("/api/cafe/context")
        data = resp.get_json()
        assert data["trajectories"] == []

    def test_returns_empty_current(self, client):
        resp = client.get("/api/cafe/context")
        data = resp.get_json()
        assert data["current"]["trajectory"] == ""


class TestContextWithData:
    def test_returns_trajectories(self, client_with_data):
        resp = client_with_data.get("/api/cafe/context")
        data = resp.get_json()
        assert "ref" in data["trajectories"]

    def test_current_defaults_to_ref(self, client_with_data):
        resp = client_with_data.get("/api/cafe/context")
        data = resp.get_json()
        assert data["current"]["trajectory"] == "ref"
        assert data["current"]["layout"] == "umap"

    def test_preview_has_nodes(self, client_with_data):
        resp = client_with_data.get("/api/cafe/context")
        data = resp.get_json()
        preview = data["plot"]["preview"]
        assert len(preview["nodes"]) == 2  # M1, M2

    def test_preview_has_edges(self, client_with_data):
        resp = client_with_data.get("/api/cafe/context")
        data = resp.get_json()
        assert len(data["plot"]["preview"]["edges"]) == 1  # group M1

    def test_benchmark_rows(self, client_with_data):
        resp = client_with_data.get("/api/cafe/context")
        data = resp.get_json()
        assert len(data["plot"]["benchmarkRows"]) == 1
        assert data["plot"]["benchmarkRows"][0]["id"] == "ref"

    def test_metric_keys(self, client_with_data):
        resp = client_with_data.get("/api/cafe/context")
        data = resp.get_json()
        assert "correlation" in data["plot"]["metricKeys"]
        assert "F1_branches" in data["plot"]["metricKeys"]

    def test_host_info(self, client_with_data):
        resp = client_with_data.get("/api/cafe/context")
        data = resp.get_json()
        assert data["host"]["engine"] == "cellxgene"


class TestStaticPlot:
    def test_render_failure_returns_preview_png(self, client_with_data, monkeypatch):
        from server import cafe_api

        def fail_render(*args, **kwargs):
            raise RuntimeError("renderer unavailable")

        monkeypatch.setattr(cafe_api, "_resolve_cafe_cache_dir", lambda: None)
        monkeypatch.setattr(cafe_api, "_render_static_with_cafe", fail_render)
        response = client_with_data.get("/api/cafe/plot/static?view=trajectory")
        assert response.status_code == 200
        assert response.headers["X-CAFE-PLOT-SOURCE"] == "fallback-preview"
        assert response.data.startswith(b"\x89PNG")

    def test_no_trajectories_returns_png(self, client):
        resp = client.get("/api/cafe/plot/static?view=trajectory")
        assert resp.status_code == 200
        assert resp.headers["Content-Type"] == "image/png"

    def test_no_trajectories_sets_fallback_header(self, client):
        resp = client.get("/api/cafe/plot/static?view=trajectory")
        assert resp.headers["X-CAFE-PLOT-SOURCE"] == "fallback-no-trajectory"

    def test_invalid_view_defaults_to_trajectory(self, client):
        resp = client.get("/api/cafe/plot/static?view=invalid")
        assert resp.status_code == 200

    def test_stream_view_no_trajectories(self, client):
        resp = client.get("/api/cafe/plot/static?view=stream")
        assert resp.status_code == 200

    def test_overlay_cache_name_is_distinct_from_regular_static_plot(self):
        from server.cafe_api import _static_plot_cache_name

        regular = _static_plot_cache_name("trajectory", "scvelo", "umap", overlay=False)
        overlay = _static_plot_cache_name("trajectory", "scvelo", "umap", overlay=True)

        assert regular != overlay
        assert "overlay" in overlay


class TestTrajectorySpec:
    def test_alias_returns_context(self, client):
        resp = client.get("/api/cafe/trajectory/spec")
        assert resp.status_code == 200
        assert "trajectories" in resp.get_json()


class TestOverlaySpec:
    def test_overlay_spec_returns_empty_payload_without_trajectories(self, client):
        resp = client.get("/api/cafe/trajectory/overlay-spec")

        assert resp.status_code == 200
        data = resp.get_json()
        assert data["nodes"] == []
        assert data["diagnostics"]["ok"] is False

    def test_overlay_spec_returns_nodes_from_stored_embedding(self, client_with_data):
        import numpy as np
        from flask import current_app

        current_app.data_adaptor.data.obsm = {"X_umap": np.array([[0.0, 0.0], [100.0, 100.0]])}
        resp = client_with_data.get("/api/cafe/trajectory/overlay-spec?trajectory=ref&layout=umap")

        assert resp.status_code == 200
        data = resp.get_json()
        assert data["trajectory"] == "ref"
        assert data["layout"] == "umap"
        assert data["source"]["kind"] == "stored-trajectory-embedding"
        assert len(data["nodes"]) == 2
        assert data["coordinateSpace"] == "normalized"


class TestGatewayStatus:
    def test_returns_200(self, client):
        resp = client.get("/api/cafe/gateway/status")
        assert resp.status_code == 200
        data = resp.get_json()
        assert "enabled" in data
        assert "url" in data


class TestLightweightRouteImportBoundaries:
    def test_manifest_does_not_import_cafe(self, client, monkeypatch):
        import builtins

        original_import = builtins.__import__

        def guarded_import(name, *args, **kwargs):
            if name == "cafe" or name.startswith("cafe."):
                raise AssertionError(f"lightweight manifest imported {name}")
            return original_import(name, *args, **kwargs)

        monkeypatch.setattr(builtins, "__import__", guarded_import)

        resp = client.get("/api/cafe/manifest")

        assert resp.status_code == 200

    def test_context_does_not_import_cafe_when_stored_embedding_exists(self, client_with_data, monkeypatch):
        import builtins

        original_import = builtins.__import__

        def guarded_import(name, *args, **kwargs):
            if name == "cafe" or name.startswith("cafe."):
                raise AssertionError(f"lightweight context imported {name}")
            return original_import(name, *args, **kwargs)

        monkeypatch.setattr(builtins, "__import__", guarded_import)

        resp = client_with_data.get("/api/cafe/context")

        assert resp.status_code == 200
        data = resp.get_json()
        assert data["current"]["trajectory"] == "ref"
        assert data["plot"]["preview"]["nodes"]

    def test_context_does_not_call_cafe_plot_when_embedding_is_missing(self, client_with_data, monkeypatch):
        import builtins
        import flask

        trajectory_history = flask.current_app.data_adaptor.data.uns["cafe"]["trajectory_history_dict"]
        trajectory_history["ref"]["trajectory_embedding"] = {}
        original_import = builtins.__import__

        def guarded_import(name, *args, **kwargs):
            if name == "cafe" or name.startswith("cafe."):
                raise AssertionError(f"missing-embedding context imported {name}")
            return original_import(name, *args, **kwargs)

        monkeypatch.setattr(builtins, "__import__", guarded_import)

        resp = client_with_data.get("/api/cafe/context?trajectory=ref&layout=umap")

        assert resp.status_code == 200
        data = resp.get_json()
        assert data["plot"]["preview"]["nodes"] == []
        assert data["plot"]["overlaySpec"]["diagnostics"]["ok"] is False

    def test_data_summary_is_lightweight_by_default(self, client_with_data, monkeypatch):
        import server.cafe_util.data as data_module

        def fail_if_called(*_args, **_kwargs):
            raise AssertionError("lightweight Data summary should not build FateAnnData")

        monkeypatch.setattr(data_module, "_load_effective_fadata", fail_if_called)

        resp = client_with_data.get("/api/cafe/data/summary")

        assert resp.status_code == 200
        data = resp.get_json()
        assert "nObs" in data["dataset"]["shape"]
        assert "nVars" in data["dataset"]["shape"]

    def test_cache_endpoint_prefers_env_dir_without_fate_anndata(self, client_with_data, monkeypatch, tmp_path):
        import server.cafe_services.cache as cache_module

        cache_dir = tmp_path / "cache"
        cache_dir.mkdir()
        monkeypatch.setenv("CAFE_RESULT_DIR", str(cache_dir))

        def fail_if_called(*_args, **_kwargs):
            raise AssertionError("env cache resolution should not build FateAnnData")

        monkeypatch.setattr(cache_module, "_load_effective_fadata", fail_if_called, raising=False)

        resp = client_with_data.get("/api/cafe/data/cafe-cache")

        assert resp.status_code == 200
        assert resp.get_json()["cacheDir"] == str(cache_dir)


class TestExplorerSummary:
    def test_summary_defaults_to_lightweight(self, client_with_data, monkeypatch):
        import server.cafe_util.explorer as explorer_module

        def fail_if_called(*_args, **_kwargs):
            raise AssertionError("Explorer summary should default to lightweight mode")

        monkeypatch.setattr(explorer_module, "_ensure_explorer_benchmark_metrics", fail_if_called)
        monkeypatch.setattr(explorer_module, "_compute_selected_driver_genes", fail_if_called)
        monkeypatch.setattr(explorer_module, "_compute_selected_gene_trends", fail_if_called)

        resp = client_with_data.get("/api/cafe/explorer/summary")

        assert resp.status_code == 200
        assert resp.get_json()["detailDeferred"] is True

    def test_light_summary_skips_expensive_computation(self, client_with_data, monkeypatch):
        import server.cafe_util.explorer as explorer_module

        def fail_if_called(*_args, **_kwargs):
            raise AssertionError("expensive Explorer computation should be deferred")

        monkeypatch.setattr(explorer_module, "_ensure_explorer_benchmark_metrics", fail_if_called)
        monkeypatch.setattr(explorer_module, "_compute_selected_driver_genes", fail_if_called)
        monkeypatch.setattr(explorer_module, "_compute_selected_gene_trends", fail_if_called)
        monkeypatch.setattr(explorer_module, "_compute_grn_fallback", fail_if_called)
        monkeypatch.setattr(explorer_module, "_compute_gene_set_fallback", fail_if_called)

        resp = client_with_data.get("/api/cafe/explorer/summary?includeHeavy=0")

        assert resp.status_code == 200
        data = resp.get_json()
        assert data["detailDeferred"] is True
        assert data["benchmark"]["metricStatus"]["attempted"] is False
        assert data["benchmark"]["rows"][0]["id"] == "ref"


class TestJobEndpoints:
    def test_submit_rejects_empty_body(self, client):
        """Submit without required fields returns 400."""
        resp = client.post("/api/cafe/job/submit", json={})
        assert resp.status_code in (400, 422)

    def test_query_unknown_job(self, client):
        """Querying a non-existent job returns 404 from Flask."""
        resp = client.get("/api/cafe/job/nonexistent-job-id")
        # Returns 404 because the _query_method_job raises and is caught
        assert resp.status_code in (404, 500)
