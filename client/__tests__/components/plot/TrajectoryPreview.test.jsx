import "@testing-library/jest-dom";
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";

import TrajectoryPreview from "../../../src/components/plot/DynamicPanel/TrajectoryPreview";
import { drawTrajectoryOverlay } from "../../../src/lib/overlayRenderer";

function renderWithState(overrides = {}) {
  const state = {
    trajectory: {
      trajectoryType: "milestone",
      nodeSize: 2.5,
      edgeWidth: 1,
      preview: {
        nodes: [
          { id: "M1", label: "M1", x: 0.2, y: 0.3 },
          { id: "M2", label: "M2", x: 0.8, y: 0.7 },
        ],
        edges: [{ id: "M1-M2", source: "M1", target: "M2" }],
        waypointSegments: {},
      },
      ...overrides.trajectory,
    },
  };
  const store = {
    getState: () => state,
    subscribe: () => () => {},
    dispatch: jest.fn(),
  };

  return render(
    <Provider store={store}>
      <TrajectoryPreview />
    </Provider>,
  );
}

describe("TrajectoryPreview", () => {
  it.each(["milestone", "waypoint"])(
    "assigns distinct colors to all milestones in %s mode without changing colors on reorder",
    (trajectoryType) => {
      const ids = [
        "Ductal",
        "Ngn3 low EP",
        "Ngn3 high EP",
        "Pre-endocrine",
        "Alpha",
        "Beta",
        "Delta",
        "Epsilon",
        "extra1",
        "extra2",
        "extra3",
        "extra4",
      ];
      const preview = {
        coordinateSpace: "normalized",
        nodes: ids.map((id, i) => ({ id, x: i / ids.length, y: 0 })),
        edges: [],
        waypointSegments: {},
      };
      const style = { trajectoryType, showMilestoneColor: true };
      const view = renderWithState({ trajectory: { ...style, preview } });
      const colors = [...view.container.querySelectorAll("circle")].map((circle) =>
        circle.getAttribute("fill"),
      );
      expect(new Set(colors).size).toBe(ids.length);
      const host = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      drawTrajectoryOverlay(
        host,
        { ...preview, nodes: [...preview.nodes].reverse() },
        { width: 340, height: 280 },
        style,
      );
      expect(
        [...host.querySelectorAll("circle")].map((circle) => circle.getAttribute("fill")),
      ).toEqual([...colors].reverse());
    },
  );
  it.each(["milestone", "waypoint"])(
    "shares solid colors, text visibility, edge colors and arrow sizes with the %s host overlay",
    (trajectoryType) => {
      const preview = {
        coordinateSpace: "normalized",
        nodes: [
          { id: "a", x: 0, y: 0, color: "#ffffff" },
          { id: "b", x: 1, y: 0, color: "none" },
        ],
        edges: [{ id: "ab", source: "a", target: "b", directed: true }],
        waypointSegments: {
          ab: [
            { x: 0, y: 0, percentage: 0 },
            { x: 1, y: 0, percentage: 1 },
          ],
        },
      };
      const style = {
        trajectoryType,
        showMilestoneText: false,
        showMilestoneColor: true,
        edgeColor: "#d0342c",
        arrowSize: 16,
      };
      const view = renderWithState({ trajectory: { ...style, preview } });
      const host = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      drawTrajectoryOverlay(host, preview, { width: 340, height: 280 }, style);
      const colors = [...view.container.querySelectorAll("circle")].map((circle) =>
        circle.getAttribute("fill"),
      );
      expect(colors).toEqual(
        [...host.querySelectorAll("circle")].map((circle) => circle.getAttribute("fill")),
      );
      expect(new Set(colors).size).toBe(2);
      expect(colors).not.toContain("#ffffff");
      expect(colors).not.toContain("none");
      // The host has a global `circle { fill: none; stroke: black }` rule.
      for (const circle of [
        ...view.container.querySelectorAll("circle"),
        ...host.querySelectorAll("circle"),
      ]) {
        expect(circle.style.fill).toBe(circle.getAttribute("fill"));
        expect(circle.style.stroke).toBe(circle.getAttribute("fill"));
      }
      expect(view.container.querySelectorAll("text")).toHaveLength(0);
      expect(host.querySelectorAll("text")).toHaveLength(0);
      expect(view.container.querySelector("marker")).toHaveAttribute("markerWidth", "16");
      expect(view.container.querySelector("marker path")).toHaveAttribute("fill", "#d0342c");
      expect(
        view.container.querySelector(trajectoryType === "milestone" ? "line" : "path[fill='none']"),
      ).toHaveAttribute("stroke", "#d0342c");
      expect(host.querySelector("polygon")).toHaveAttribute("fill", "#d0342c");
      view.unmount();
      const plain = renderWithState({
        trajectory: {
          ...style,
          preview,
          arrowSize: 0,
          showMilestoneColor: false,
          showMilestoneText: true,
        },
      });
      expect(plain.container.querySelectorAll("[marker-end]")).toHaveLength(0);
      expect(plain.container.querySelectorAll("text")).toHaveLength(2);
      expect(plain.container.querySelector("circle")).toHaveAttribute("fill", "#2f4d6f");
      drawTrajectoryOverlay(
        host,
        preview,
        { width: 340, height: 280 },
        { ...style, arrowSize: 0, showMilestoneColor: false, showMilestoneText: true },
      );
      expect(host.querySelectorAll("[data-arrow]")).toHaveLength(0);
      expect(host.querySelectorAll("text")).toHaveLength(2);
      expect(host.querySelector("circle")).toHaveAttribute("fill", "#2f4d6f");
      const reordered = { ...preview, nodes: [...preview.nodes].reverse() };
      drawTrajectoryOverlay(host, reordered, { width: 340, height: 280 }, style);
      expect(
        [...host.querySelectorAll("circle")].map((circle) => circle.getAttribute("fill")),
      ).toEqual([...colors].reverse());
    },
  );
  it("adds forward milestone arrows outside visible target nodes and uses unique marker IDs", () => {
    const preview = {
      nodes: [
        { id: "a", x: 0, y: 0 },
        { id: "b", x: 1, y: 0 },
      ],
      edges: [{ id: "ab", source: "a", target: "b", directed: true }],
    };
    const first = renderWithState({ trajectory: { preview } });
    const line = first.container.querySelector("line");
    expect(line.getAttribute("marker-end")).toMatch(/^url\(#.+\)$/);
    expect(Number(line.getAttribute("x2"))).toBeLessThan(
      Number(first.container.querySelectorAll("circle")[1].getAttribute("cx")),
    );
    const second = renderWithState({ trajectory: { preview } });
    expect(first.container.querySelector("marker").id).not.toBe(
      second.container.querySelector("marker").id,
    );
  });

  it("does not invent direction for undirected or unknown milestone edges", () => {
    const { container } = renderWithState();
    expect(container.querySelector("line")).not.toHaveAttribute("marker-end");
  });

  it("draws a forward mid-curve arrow without requiring visible milestone nodes", () => {
    const { container } = renderWithState({
      trajectory: {
        trajectoryType: "waypoint",
        showMilestones: false,
        preview: {
          nodes: [],
          edges: [{ id: "ab", source: "a", target: "b", directed: true }],
          waypointSegments: {
            ab: [
              { x: 1, y: 0, percentage: 1 },
              { x: 0, y: 0, percentage: 0 },
            ],
          },
        },
      },
    });
    const arrow = container.querySelector("path[data-arrow='ab']");
    expect(arrow).toHaveAttribute("marker-end");
    const coords = arrow
      .getAttribute("d")
      .match(/-?\d+(?:\.\d+)?/g)
      .map(Number);
    expect(coords[2]).toBeGreaterThan(coords[0]);
    expect(coords[2]).toBeCloseTo(170, 0);
  });

  it("omits waypoint arrows for undirected and zero-length geometry", () => {
    const { container } = renderWithState({
      trajectory: {
        trajectoryType: "waypoint",
        preview: {
          nodes: [],
          edges: [
            { id: "zero", directed: true },
            { id: "plain", directed: false },
          ],
          waypointSegments: {
            zero: [
              { x: 0, y: 0 },
              { x: 0, y: 0 },
            ],
            plain: [
              { x: 0, y: 0 },
              { x: 1, y: 1 },
            ],
          },
        },
      },
    });
    expect(container.querySelectorAll("[marker-end]")).toHaveLength(0);
  });
  it("hides milestone nodes and labels without hiding edges", () => {
    const { container } = renderWithState({ trajectory: { showMilestones: false } });
    expect(container.querySelectorAll("circle")).toHaveLength(0);
    expect(container.querySelectorAll("text")).toHaveLength(0);
    expect(container.querySelectorAll("line")).toHaveLength(1);
  });

  it("renders waypoint-only data without requiring milestone nodes", () => {
    const { container } = renderWithState({
      trajectory: {
        trajectoryType: "waypoint",
        preview: {
          nodes: [],
          waypointSegments: {
            branch: [
              { x: 0, y: 0 },
              { x: 2, y: 1 },
            ],
          },
        },
      },
    });
    expect(container.querySelector("svg")).toBeInTheDocument();
    expect(container.querySelector("path[fill='none']")).toBeInTheDocument();
  });

  it("shows loading rather than a stale preview", () => {
    const { container } = renderWithState({ trajectory: { previewStatus: "loading" } });
    expect(screen.getByRole("status")).toHaveTextContent("Loading trajectory preview");
    expect(container.querySelector("svg")).not.toBeInTheDocument();
  });
  it("collapses and expands the preview body from the heading button", () => {
    const { container } = renderWithState();
    const toggle = screen.getByRole("button", { name: /Trajectory Preview/ });

    expect(container.querySelector("svg")).toBeInTheDocument();
    fireEvent.click(toggle);
    expect(container.querySelector("svg")).not.toBeInTheDocument();
    fireEvent.click(toggle);
    expect(container.querySelector("svg")).toBeInTheDocument();
  });
});
