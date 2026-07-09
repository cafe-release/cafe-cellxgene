import { drawTrajectoryOverlay } from "../../src/lib/overlayRenderer";
import { normalizeOverlaySpec } from "../../src/lib/overlaySpec";

describe("overlay renderer", () => {
  it("normalizes empty overlay specs", () => {
    const spec = normalizeOverlaySpec({});

    expect(spec.nodes).toEqual([]);
    expect(spec.edges).toEqual([]);
    expect(spec.waypointSegments).toEqual({});
    expect(spec.coordinateSpace).toBe("embedding");
  });

  it("draws milestone nodes and edges", () => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const signature = drawTrajectoryOverlay(svg, {
      coordinateSpace: "normalized",
      nodes: [
        { id: "M1", label: "M1", x: 0.2, y: 0.3, color: "#111111" },
        { id: "M2", label: "M2", x: 0.8, y: 0.7, color: "#222222" },
      ],
      edges: [{ id: "e1", source: "M1", target: "M2", label: "e1" }],
      waypointSegments: {},
    }, { width: 1000, height: 500 }, { nodeSize: 2, edgeWidth: 3 });

    expect(signature).toContain('"nodes"');
    expect(svg.querySelectorAll("circle")).toHaveLength(2);
    expect(svg.querySelectorAll("line")).toHaveLength(1);
    expect(Number(svg.querySelector("circle").getAttribute("cx"))).toBeCloseTo(200);
  });

  it("draws waypoint segments", () => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    drawTrajectoryOverlay(svg, {
      coordinateSpace: "normalized",
      nodes: [],
      edges: [],
      waypointSegments: {
        branch: [
          { x: 0.1, y: 0.2, percentage: 1 },
          { x: 0.9, y: 0.8, percentage: 0 },
        ],
      },
    }, { width: 100, height: 100 });

    expect(svg.querySelectorAll("path")).toHaveLength(1);
  });

  it("clears the svg for empty specs", () => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.appendChild(document.createElementNS("http://www.w3.org/2000/svg", "circle"));

    const signature = drawTrajectoryOverlay(svg, { nodes: [], edges: [], waypointSegments: {} }, { width: 100, height: 100 });

    expect(signature).toContain('"empty":true');
    expect(svg.childNodes).toHaveLength(0);
  });
});
