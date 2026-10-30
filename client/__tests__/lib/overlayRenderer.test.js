import { drawTrajectoryOverlay } from "../../src/lib/overlayRenderer";
import { normalizeOverlaySpec } from "../../src/lib/overlaySpec";

describe("overlay renderer", () => {
  it("isolates label font sizes from host CSS so model transforms cannot create giant glyphs", () => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "g");
    for (const pixelsPerUnit of [250, 500, 1000]) {
      drawTrajectoryOverlay(
        svg,
        {
          coordinateSpace: "normalized",
          nodes: [{ id: "Ductal", x: 0.2, y: 0.3 }],
        },
        { width: 800, height: 600, modelSpace: true, pixelsPerUnit },
      );
      const label = svg.querySelector("text");
      expect(label.style.fontSize).toBe(`${11 / pixelsPerUnit}px`);
      expect(parseFloat(label.style.fontSize) * pixelsPerUnit).toBeCloseTo(11);
      expect(label.getAttribute("transform")).toContain("scale(1,-1)");
    }
  });
  const directedSpec = {
    coordinateSpace: "normalized",
    nodes: [
      { id: "a", x: 0, y: 0 },
      { id: "b", x: 1, y: 0 },
    ],
    edges: [{ id: "ab", source: "a", target: "b", directed: true }],
    waypointSegments: {
      ab: [
        { x: 1, y: 0, percentage: 1 },
        { x: 0, y: 0, percentage: 0 },
      ],
    },
  };

  it("preserves direction without inventing it for unknown or undirected edges", () => {
    const edges = normalizeOverlaySpec({
      edges: [
        { source: "a", target: "b", directed: true },
        { source: "b", target: "c", directed: false },
        { source: "c", target: "d" },
      ],
    }).edges;
    expect(edges.map((edge) => edge.directed)).toEqual([true, false, false]);
  });

  it("draws milestone arrows outside target nodes and retains arrows when nodes are hidden", () => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    drawTrajectoryOverlay(
      svg,
      directedSpec,
      { width: 100, height: 100 },
      { trajectoryType: "milestone" },
    );
    const arrow = svg.querySelector('[data-arrow="ab"]');
    expect(arrow).not.toBeNull();
    const tip = Number(arrow.getAttribute("points").split(/[ ,]/)[0]);
    expect(tip).toBeLessThan(95);
    expect(tip).toBeGreaterThan(80);
    drawTrajectoryOverlay(
      svg,
      directedSpec,
      { width: 100, height: 100 },
      { trajectoryType: "milestone", showMilestones: false },
    );
    expect(svg.querySelectorAll("circle")).toHaveLength(0);
    expect(svg.querySelector('[data-arrow="ab"]')).not.toBeNull();
  });

  it("draws waypoint arrows from percentage 0 to 1 with zoom-independent size", () => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const arrowSize = (pixelsPerUnit) => {
      drawTrajectoryOverlay(
        svg,
        directedSpec,
        { width: 400, height: 400, modelSpace: true, pixelsPerUnit },
        { trajectoryType: "waypoint" },
      );
      expect(svg.querySelector("path").getAttribute("d")).toBe("M 0 0 L 1 0");
      const points = svg
        .querySelector('[data-arrow="ab"]')
        .getAttribute("points")
        .split(" ")
        .map((point) => point.split(",").map(Number));
      expect(points[0][0]).toBeCloseTo(0.5);
      expect(points[0][0]).toBeGreaterThan(points[1][0]);
      return (points[0][0] - points[1][0]) * pixelsPerUnit;
    };
    expect(arrowSize(100)).toBeCloseTo(arrowSize(200));
  });

  it("omits arrows for undirected and zero-length geometry in both modes", () => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    for (const trajectoryType of ["milestone", "waypoint"]) {
      drawTrajectoryOverlay(
        svg,
        { ...directedSpec, edges: [{ ...directedSpec.edges[0], directed: false }] },
        { width: 100, height: 100 },
        { trajectoryType },
      );
      expect(svg.querySelectorAll("[data-arrow]")).toHaveLength(0);
      drawTrajectoryOverlay(
        svg,
        {
          ...directedSpec,
          nodes: directedSpec.nodes.map((node) => ({ ...node, x: 0, y: 0 })),
          waypointSegments: {
            ab: [
              { x: 0, y: 0 },
              { x: 0, y: 0 },
            ],
          },
        },
        { width: 100, height: 100 },
        { trajectoryType },
      );
      expect(svg.querySelectorAll("[data-arrow]")).toHaveLength(0);
    }
  });
  it("uses an independent node visibility option in both plot modes", () => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const spec = {
      nodes: [
        { id: "a", x: 0, y: 0 },
        { id: "b", x: 1, y: 1 },
      ],
      edges: [{ source: "a", target: "b" }],
      waypointSegments: {
        p: [
          { x: 0, y: 0 },
          { x: 1, y: 1 },
        ],
      },
    };
    const frame = { width: 100, height: 100 };
    drawTrajectoryOverlay(svg, spec, frame, { trajectoryType: "milestone", showMilestones: false });
    expect(svg.querySelectorAll("circle")).toHaveLength(0);
    expect(svg.querySelectorAll("line")).toHaveLength(1);
    drawTrajectoryOverlay(svg, spec, frame, { trajectoryType: "waypoint", showMilestones: true });
    expect(svg.querySelectorAll("circle")).toHaveLength(2);
    expect(svg.querySelectorAll("path")).toHaveLength(1);
    drawTrajectoryOverlay(svg, spec, frame, { trajectoryType: "waypoint", showMilestones: false });
    expect(svg.querySelectorAll("circle")).toHaveLength(0);
    expect(svg.querySelectorAll("path")).toHaveLength(1);
  });
  it("keeps normalized geometry unchanged under the host model transform", () => {
    const root = document.createElementNS("http://www.w3.org/2000/svg", "g");
    drawTrajectoryOverlay(
      root,
      {
        coordinateSpace: "normalized",
        nodes: [{ id: "m", x: 0.2, y: 0.4 }],
        edges: [],
        waypointSegments: {},
      },
      { width: 800, height: 600, modelSpace: true, pixelsPerUnit: 400 },
    );
    expect(Number(root.querySelector("circle").getAttribute("cx"))).toBeCloseTo(0.2);
    expect(Number(root.querySelector("circle").getAttribute("cy"))).toBeCloseTo(0.4);
  });
  it("normalizes empty overlay specs", () => {
    const spec = normalizeOverlaySpec({});

    expect(spec.nodes).toEqual([]);
    expect(spec.edges).toEqual([]);
    expect(spec.waypointSegments).toEqual({});
    expect(spec.coordinateSpace).toBe("embedding");
  });

  it("draws milestone nodes and edges", () => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const signature = drawTrajectoryOverlay(
      svg,
      {
        coordinateSpace: "normalized",
        nodes: [
          { id: "M1", label: "M1", x: 0.2, y: 0.3, color: "#111111" },
          { id: "M2", label: "M2", x: 0.8, y: 0.7, color: "#222222" },
        ],
        edges: [{ id: "e1", source: "M1", target: "M2", label: "e1" }],
        waypointSegments: {},
      },
      { width: 1000, height: 500 },
      { nodeSize: 2, edgeWidth: 3 },
    );

    expect(signature).toContain('"nodes"');
    expect(svg.querySelectorAll("circle")).toHaveLength(2);
    expect(svg.querySelectorAll("line")).toHaveLength(1);
    expect(Number(svg.querySelector("circle").getAttribute("cx"))).toBeCloseTo(200);
  });

  it("draws waypoint segments", () => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    drawTrajectoryOverlay(
      svg,
      {
        coordinateSpace: "normalized",
        nodes: [],
        edges: [],
        waypointSegments: {
          branch: [
            { x: 0.1, y: 0.2, percentage: 1 },
            { x: 0.9, y: 0.8, percentage: 0 },
          ],
        },
      },
      { width: 100, height: 100 },
    );

    expect(svg.querySelectorAll("path")).toHaveLength(1);
  });

  it("clears the svg for empty specs", () => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.appendChild(document.createElementNS("http://www.w3.org/2000/svg", "circle"));

    const signature = drawTrajectoryOverlay(
      svg,
      { nodes: [], edges: [], waypointSegments: {} },
      { width: 100, height: 100 },
    );

    expect(signature).toContain('"empty":true');
    expect(svg.childNodes).toHaveLength(0);
  });
});
