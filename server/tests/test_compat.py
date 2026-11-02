"""Regression tests for plugin-local CAFE compatibility patches."""

import sys
from types import SimpleNamespace

import numpy as np
import pandas as pd

from server.cafe_util.compat import (
    _patch_fate_anndata_velocity_category_compat,
    _patch_plot_trajectory_title_compat,
)


def test_velocity_patch_converts_cluster_labels():
    class FakeFateAnnData:
        def __init__(self):
            self.obs = pd.DataFrame({"clusters": ["A", "B"]})

        def add_trajectory_velocity(self, **kwargs):
            return isinstance(self.obs[kwargs["cluster"]].dtype, pd.CategoricalDtype)

    _patch_fate_anndata_velocity_category_compat(FakeFateAnnData)
    assert FakeFateAnnData().add_trajectory_velocity(cluster="clusters")


def test_plot_patch_sets_subplot_title(monkeypatch):
    titles = []
    axes = np.array([[SimpleNamespace(set_title=titles.append)]], dtype=object)
    namespace = SimpleNamespace(plot_trajectory=lambda *args, **kwargs: axes)
    monkeypatch.setitem(sys.modules, "cafe", SimpleNamespace(plot=namespace))
    _patch_plot_trajectory_title_compat()
    namespace.plot_trajectory(SimpleNamespace(), model_name="ref", color="clusters")
    assert titles == ["ref(clusters)"]
