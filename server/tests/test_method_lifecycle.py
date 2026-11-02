"""Method result lifecycle contracts; real inference is checked separately."""

import numpy as np
import pandas as pd
from anndata import AnnData
from flask import current_app
import pytest


def test_method_copy_preserves_fate_subclass_methods(client):
    from server.cafe_util.method import _prepare_method_dataset

    class FateLike(AnnData):
        @classmethod
        def from_anndata(cls, adata):
            return cls(adata)

        def check_result_dir(self, path):
            return path

    live = AnnData(np.ones((2, 2)))
    current_app.data_adaptor.data = live
    prepared = _prepare_method_dataset(FateLike(live))
    assert isinstance(prepared, FateLike)
    assert prepared.check_result_dir("test") == "test"


def test_method_copy_restores_stable_axes_without_mutating_host(client):
    from server.cafe_util.method import _prepare_method_dataset

    live = AnnData(
        np.ones((2, 2)),
        obs=pd.DataFrame({"cell_name": ["c2", "c1"]}, index=["0", "1"]),
        var=pd.DataFrame({"gene_name": ["g2", "g1"]}, index=["0", "1"]),
    )
    current_app.data_adaptor.data = live
    current_app.data_adaptor.parameters = {"obs_names": "cell_name", "var_names": "gene_name"}
    prepared = _prepare_method_dataset(live)
    assert list(prepared.obs_names) == ["c2", "c1"]
    assert list(prepared.var_names) == ["g2", "g1"]
    assert list(live.obs_names) == ["0", "1"]


def test_submit_rejects_existing_result_without_starting_work(client_with_data, monkeypatch):
    import server.cafe_util.method as module

    monkeypatch.setattr(
        module,
        "_method_catalog",
        lambda: {"methods": [{"key": "comp1", "availableRuntimes": [{"key": "python_function"}]}]},
    )
    with pytest.raises(ValueError, match="already exists"):
        module._submit_method_job({"methodName": "comp1", "backendName": "python_function", "trajectoryId": "ref"})


def test_method_copy_restores_serialized_trajectory_wrappers(client, monkeypatch):
    import sys
    from types import SimpleNamespace

    from server.cafe_util.method import _prepare_method_dataset

    # Unit-test the restoration contract without requiring the optional CAFE runtime.
    class Wrapper:
        def __setitem__(self, key, value):
            setattr(self, key, value)

    monkeypatch.setitem(sys.modules, "cafe.data.fate_milestone_wrapper", SimpleNamespace(MilestoneWrapper=Wrapper))
    monkeypatch.setitem(sys.modules, "cafe.data.fate_waypoint_wrapper", SimpleNamespace(WaypointWrapper=Wrapper))

    class FateLike(AnnData):
        @classmethod
        def from_anndata(cls, data):
            return cls(data)

        def get_all_model_name(self, parse=False):
            return ["ref"]

        def get_trajectory_dict(self, name):
            return self.uns[name]

        def set_trajectory_dict(self, value, name):
            self.uns[name] = value

    data = FateLike(np.ones((2, 2)))
    data.uns["ref"] = {
        "milestone_wrapper": {"milestone_percentages": pd.DataFrame({"cell_id": ["0"], "percentage": [1.0]})}
    }
    current_app.data_adaptor.data = data
    prepared = _prepare_method_dataset(data)
    assert prepared.get_trajectory_dict("ref")["milestone_wrapper"].milestone_percentages["percentage"].iloc[0] == 1.0


def test_cancelled_work_is_not_allowed_to_commit(client):
    import server.cafe_util.method as module

    module._METHOD_JOBS["cancel-test"] = {"cancelRequested": True, "status": "cancel_requested"}
    try:
        assert module._check_method_cancelled("cancel-test")
        assert module._METHOD_JOBS["cancel-test"]["status"] == "cancelled"
    finally:
        del module._METHOD_JOBS["cancel-test"]
