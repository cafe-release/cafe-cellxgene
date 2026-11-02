"""Opt-in loopback-only H5AD fixture server for the JavaScript live test.

PYTHONPATH=. python server/tests/serve_anndata_web.py --dataset /path/to/pancreas_fadata.h5ad
Then run in client/:
ANNDATA_WEB_URL=http://127.0.0.1:5016/api/cafe/anndata \\
  npm test -- --runInBand __tests__/lib/anndataWeb/live.test.js
"""

import argparse
from types import SimpleNamespace

import anndata as ad
from flask import Flask, jsonify

from server.cafe_services.anndata_web import anndata_web_bp


def create_fixture_app(dataset):
    adata = ad.read_h5ad(dataset, backed="r")
    app = Flask(__name__)
    app.data_adaptor = SimpleNamespace(data=adata)
    app.register_blueprint(anndata_web_bp, url_prefix="/api/cafe/anndata")

    @app.get("/api/cafe/anndata/expected")
    def expected():
        # Independent direct H5AD values, not responses from the API under test.
        column = next(
            (name for name in ["cell_type", "clusters", "clusters_coarse"] if name in adata.obs), adata.obs.columns[0]
        )
        basis = "X_umap" if "X_umap" in adata.obsm else next(iter(adata.obsm))
        values = adata.X[0:1, [0, 1]]
        if hasattr(values, "toarray"):
            values = values.toarray()
        annotation = adata.obs[column].iloc[0]
        if hasattr(annotation, "item"):
            annotation = annotation.item()
        return jsonify(
            shape=list(adata.shape),
            cellId=str(adata.obs_names[0]),
            annotation=annotation,
            basis=basis,
            coordinates=adata.obsm[basis][0].tolist(),
            genes=[str(adata.var_names[1]), str(adata.var_names[0])],
            expression=values[:, ::-1].ravel().tolist(),
        )

    return app


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Read-only local fixture for the pancreas live test")
    parser.add_argument("--dataset", required=True)
    parser.add_argument("--port", type=int, default=5016)
    args = parser.parse_args()
    create_fixture_app(args.dataset).run(host="127.0.0.1", port=args.port, threaded=True, use_reloader=False)
