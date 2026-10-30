import React from "react";
import { render, waitFor } from "@testing-library/react";
import { CafeAppProvider } from "../../src/lib/appProvider";
import { fetchContext } from "../../src/lib/api";

jest.mock("../../src/lib/api", () => ({
  fetchManifest: jest.fn(async () => ({ modules: [] })),
  fetchContext: jest.fn(async (params) => ({
    current: { trajectory: "ref", layout: params?.layout || "X_pca" },
    trajectories: ["ref"],
    layouts: ["X_umap", "X_pca"],
    plot: { preview: { nodes: [], edges: [], waypointSegments: {} } },
  })),
  fetchOverlaySpec: jest.fn(),
  clearCafeApiCache: jest.fn(),
}));

test("bootstrap context uses the real host layout instead of a different default", async () => {
  window.CafeHostBridge = {
    getState: () => ({
      layoutChoice: { current: "umap", available: ["umap", "pca"] },
      host: { currentLayout: "umap" },
    }),
    subscribe: () => () => {},
  };
  render(
    <CafeAppProvider>
      <span>ready</span>
    </CafeAppProvider>,
  );
  await waitFor(() =>
    expect(fetchContext).toHaveBeenCalledWith(expect.objectContaining({ layout: "umap" })),
  );
});

test("forced result refresh retains the actual host layout", async () => {
  let refresh;
  function Probe() {
    refresh = React.useContext(require("../../src/lib/appProvider").AppContext).reloadContext;
    return <span>probe</span>;
  }
  window.CafeHostBridge = {
    getState: () => ({ layoutChoice: { current: "umap" }, host: { currentLayout: "umap" } }),
    subscribe: () => () => {},
  };
  render(
    <CafeAppProvider>
      <Probe />
    </CafeAppProvider>,
  );
  await waitFor(() => expect(refresh).toBeDefined());
  const { act } = require("@testing-library/react");
  await act(async () => {
    await refresh({ trajectory: "comp1-new" }, { force: true });
  });
  expect(fetchContext).toHaveBeenLastCalledWith({ trajectory: "comp1-new", layout: "umap" });
});

test("store-only trajectory and layout changes refresh preview, ignoring stale responses", async () => {
  const { act } = require("@testing-library/react");
  const store = require("../../src/lib/cafeStore").default;
  const { setCafeTrajectoryName, setCellxgeneLayoutChoice } = require("../../src/reducers/actions");
  const response = (t, l) => ({
    current: { trajectory: t, layout: l },
    trajectories: ["ref", "comp1", "palantir"],
    layouts: ["umap", "pca"],
    plot: { preview: { nodes: [{ id: t }], edges: [] } },
  });
  let finishOld;
  fetchContext.mockImplementation(async ({ trajectory, layout }) => {
    if (trajectory === "comp1")
      return new Promise((resolve) => {
        finishOld = () => resolve(response("comp1", layout));
      });
    return response(trajectory || "ref", layout || "umap");
  });
  window.CafeHostBridge = { getState: () => ({}), subscribe: () => () => {} };
  render(
    <CafeAppProvider>
      <span>ready</span>
    </CafeAppProvider>,
  );
  await waitFor(() => expect(store.getState().trajectory.preview?.nodes[0]?.id).toBe("ref"));
  act(() => store.dispatch(setCafeTrajectoryName("comp1")));
  await waitFor(() => expect(finishOld).toBeDefined());
  expect(store.getState().trajectory.previewStatus).toBe("loading");
  act(() => store.dispatch(setCafeTrajectoryName("palantir")));
  await waitFor(() => expect(store.getState().trajectory.preview?.nodes[0]?.id).toBe("palantir"));
  await act(async () => finishOld());
  expect(store.getState().trajectory.trajectoryName).toBe("palantir");
  act(() => store.dispatch(setCellxgeneLayoutChoice("pca")));
  await waitFor(() =>
    expect(fetchContext).toHaveBeenLastCalledWith({ trajectory: "palantir", layout: "pca" }),
  );
});
