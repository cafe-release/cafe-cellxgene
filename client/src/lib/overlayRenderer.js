import { normalizeOverlaySpec } from "./overlaySpec";
import { getTrajectoryStyle, getMilestoneColors } from "./trajectoryStyle";

function clear(svg) {
  while (svg.firstChild) svg.removeChild(svg.firstChild);
}

function scaleFor(spec, frame) {
  if (frame.modelSpace) return { sx: (x) => x, sy: (y) => y };
  const width = Number(frame.width || 0);
  const height = Number(frame.height || 0);
  const points = [...spec.nodes, ...Object.values(spec.waypointSegments).flatMap((items) => items)];

  if (spec.coordinateSpace === "normalized") {
    return {
      sx: (x) => Number(x || 0) * width,
      sy: (y) => (1 - Number(y || 0)) * height,
    };
  }

  if (!points.length) {
    return { sx: (x) => x, sy: (y) => y };
  }

  const xs = points.map((point) => Number(point.x || 0));
  const ys = points.map((point) => Number(point.y || 0));
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const spanX = maxX - minX || 1;
  const spanY = maxY - minY || 1;
  const pad = 20;
  return {
    sx: (x) => pad + ((Number(x || 0) - minX) / spanX) * (width - pad * 2),
    sy: (y) => height - pad - ((Number(y || 0) - minY) / spanY) * (height - pad * 2),
  };
}

function appendSvg(svg, tagName, attrs) {
  const element = document.createElementNS("http://www.w3.org/2000/svg", tagName);
  Object.entries(attrs).forEach(([key, value]) => element.setAttribute(key, String(value)));
  svg.appendChild(element);
  return element;
}

function appendArrow(svg, x, y, dx, dy, size, color, id) {
  const length = Math.hypot(dx, dy);
  if (!length || size <= 0) return;
  const ux = dx / length;
  const uy = dy / length;
  const baseX = x - ux * size;
  const baseY = y - uy * size;
  const halfWidth = size * 0.45;
  appendSvg(svg, "polygon", {
    points: `${x},${y} ${baseX - uy * halfWidth},${baseY + ux * halfWidth} ${baseX + uy * halfWidth},${baseY - ux * halfWidth}`,
    fill: color,
    "data-arrow": id,
    "pointer-events": "none",
  });
}

export function drawTrajectoryOverlay(svg, rawSpec, frame, preferences = {}) {
  const style = getTrajectoryStyle({ ...rawSpec?.style, ...preferences });
  const spec = normalizeOverlaySpec(rawSpec);
  clear(svg);
  const width = Number(frame.width || 0);
  const height = Number(frame.height || 0);
  if (
    width <= 0 ||
    height <= 0 ||
    (!spec.nodes.length && !Object.keys(spec.waypointSegments).length)
  ) {
    return JSON.stringify({ empty: true, width, height });
  }

  if (frame.modelSpace && spec.coordinateSpace !== "normalized")
    return JSON.stringify({ empty: true, reason: "Expected host-normalized coordinates" });
  const { sx, sy } = scaleFor(spec, frame);
  const nodeById = Object.fromEntries(spec.nodes.map((node) => [node.id, node]));
  const nodeColors = getMilestoneColors(spec.nodes, style.showMilestoneColor);
  const edgeWidth = Math.max(1, Number(style.edgeWidth ?? rawSpec?.style?.edgeWidth ?? 1));
  const nodeRadius =
    Math.max(0, Number(style.nodeSize ?? rawSpec?.style?.nodeSize ?? 2.5) * 2) /
    (frame.modelSpace ? frame.pixelsPerUnit || 1 : 1);
  // SVG arrow geometry uses model units; keep its visible size stable during host zoom.
  const pixelsPerUnit = frame.modelSpace ? frame.pixelsPerUnit || 1 : 1;
  const arrowSize = Math.max(0, Number(style.arrowSize)) / pixelsPerUnit;
  const edgeById = Object.fromEntries(spec.edges.map((edge) => [edge.id, edge]));

  Object.entries(spec.waypointSegments).forEach(([groupId, points]) => {
    if (style.trajectoryType === "milestone") return;
    if (!points || points.length < 2) return;
    // Percentage 0 is the source, 1 the target; storage order is not directional.
    const positions = [...points]
      .sort((a, b) => a.percentage - b.percentage)
      .map((point) => ({ x: sx(point.x), y: sy(point.y) }));
    const d = positions
      .map((point, index) => `${index === 0 ? "M" : "L"} ${point.x} ${point.y}`)
      .join(" ");
    appendSvg(svg, "path", {
      d,
      fill: "none",
      stroke: style.edgeColor,
      "stroke-width": edgeWidth,
      opacity: "0.78",
      "data-group": groupId,
      "vector-effect": "non-scaling-stroke",
    });
    if (edgeById[groupId]?.directed) {
      const lengths = positions
        .slice(1)
        .map((point, i) => Math.hypot(point.x - positions[i].x, point.y - positions[i].y));
      const total = lengths.reduce((sum, length) => sum + length, 0);
      let travelled = 0;
      for (let i = 0; i < lengths.length; i += 1) {
        const length = lengths[i];
        if (length > 0 && travelled + length >= total / 2) {
          const dx = positions[i + 1].x - positions[i].x;
          const dy = positions[i + 1].y - positions[i].y;
          const fraction = (total / 2 - travelled) / length;
          appendArrow(
            svg,
            positions[i].x + dx * fraction,
            positions[i].y + dy * fraction,
            dx,
            dy,
            Math.min(arrowSize, total * 0.35),
            style.edgeColor,
            groupId,
          );
          break;
        }
        travelled += length;
      }
    }
  });

  spec.edges.forEach((edge) => {
    if (style.trajectoryType === "waypoint") return;
    const source = nodeById[edge.source];
    const target = nodeById[edge.target];
    if (!source || !target) return;
    const dx = sx(target.x) - sx(source.x);
    const dy = sy(target.y) - sy(source.y);
    const length = Math.hypot(dx, dy);
    const trim =
      edge.directed && length && style.showMilestones !== false
        ? Math.min(nodeRadius + 1.2 / pixelsPerUnit, length * 0.4) / length
        : 0;
    const x2 = sx(target.x) - dx * trim;
    const y2 = sy(target.y) - dy * trim;
    appendSvg(svg, "line", {
      x1: sx(source.x),
      y1: sy(source.y),
      x2,
      y2,
      stroke: style.edgeColor,
      "stroke-width": edgeWidth,
      opacity: "0.85",
      "data-edge": edge.id,
      "vector-effect": "non-scaling-stroke",
    });
    if (edge.directed)
      appendArrow(
        svg,
        x2,
        y2,
        dx,
        dy,
        Math.min(arrowSize, length * 0.35),
        style.edgeColor,
        edge.id,
      );
  });

  spec.nodes.forEach((node) => {
    if (style.showMilestones === false) return;
    appendSvg(svg, "circle", {
      cx: sx(node.x),
      cy: sy(node.y),
      r: nodeRadius,
      fill: nodeColors[node.id],
      stroke: nodeColors[node.id],
      // Presentation attributes alone lose to CELLxGENE's global circle CSS.
      style: `fill:${nodeColors[node.id]};stroke:${nodeColors[node.id]};stroke-width:1.2px`,
      "stroke-width": "1.2",
      "data-node": node.id,
      "vector-effect": "non-scaling-stroke",
    });
    if (style.showMilestoneText) {
      const labelX = sx(node.x) + nodeRadius + 3 / pixelsPerUnit;
      const labelY = sy(node.y) + (frame.modelSpace ? 1 : -1) * (nodeRadius + 2 / pixelsPerUnit);
      const label = appendSvg(svg, "text", {
        x: 0,
        y: 0,
        // Host model coordinates are Y-up; undo that reflection for glyphs only.
        transform: `translate(${labelX} ${labelY})${frame.modelSpace ? " scale(1,-1)" : ""}`,
        "font-size": 11 / pixelsPerUnit,
        // Host font rules override SVG presentation attributes; isolate the model-unit size.
        style: `font-size:${11 / pixelsPerUnit}px`,
        fill: "#2f4d6f",
        "data-node-label": node.id,
        "pointer-events": "none",
      });
      label.textContent = node.label || node.id;
    }
  });

  return JSON.stringify({
    width: Math.round(width),
    height: Math.round(height),
    coordinateSpace: spec.coordinateSpace,
    nodes: spec.nodes.map((node) => [node.id, node.x, node.y]),
    edges: spec.edges.map((edge) => [edge.id, edge.source, edge.target]),
    waypointSegments: Object.keys(spec.waypointSegments).sort(),
  });
}
