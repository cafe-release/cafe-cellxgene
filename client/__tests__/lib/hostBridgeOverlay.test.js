describe("host bridge overlay wiring", () => {
  beforeEach(() => {
    jest.resetModules();
    document.body.innerHTML = "";
  });

  it("fetches overlay spec and draws into host overlay root", async () => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("width", "100");
    svg.setAttribute("height", "80");
    window.CafeHostBridge = {
      getState: () => ({
        layoutChoice: { current: "umap" },
        trajectoryChoice: { current: "ref" },
        trajectory: { showTrajectory: true, nodeSize: 2.5, edgeWidth: 1 },
      }),
      getOverlayRoot: () => svg,
      clearOverlay: jest.fn(),
    };

    jest.doMock("../../src/lib/api", () => ({
      fetchOverlaySpec: jest.fn().mockResolvedValue({
        coordinateSpace: "normalized",
        nodes: [{ id: "M1", x: 0.5, y: 0.5 }],
        edges: [],
        waypointSegments: {},
      }),
    }));

    const { refreshHostOverlay } = require("../../src/lib/hostBridge");
    const store = require("../../src/lib/cafeStore").default;
    store.dispatch({ type: "cafe/trajectory/name/set", trajectoryName: "ref", available: ["ref"] });
    store.dispatch({ type: "cafe/trajectory/show", showTrajectory: true });
    await refreshHostOverlay();

    expect(svg.querySelectorAll("circle")).toHaveLength(1);
  });
});
