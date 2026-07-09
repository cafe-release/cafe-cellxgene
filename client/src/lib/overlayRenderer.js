import { normalizeOverlaySpec } from "./overlaySpec";

function clear(svg) {
  while (svg.firstChild) svg.removeChild(svg.firstChild);
}

function scaleFor(spec, frame) {
  const width = Number(frame.width || 0);
  const height = Number(frame.height || 0);
  const points = [
    ...spec.nodes,
    ...Object.values(spec.waypointSegments).flatMap((items) => items),
  ];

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

export function drawTrajectoryOverlay(svg, rawSpec, frame, style = {}) {
  const spec = normalizeOverlaySpec(rawSpec);
  clear(svg);
  const width = Number(frame.width || 0);
  const height = Number(frame.height || 0);
  if (width <= 0 || height <= 0 || (!spec.nodes.length && !Object.keys(spec.waypointSegments).length)) {
    return JSON.stringify({ empty: true, width, height });
  }

  const { sx, sy } = scaleFor(spec, { width, height });
  const nodeById = Object.fromEntries(spec.nodes.map((node) => [node.id, node]));
  const edgeWidth = Math.max(1, Number(style.edgeWidth ?? rawSpec?.style?.edgeWidth ?? 1));
  const nodeRadius = Math.max(3, Number(style.nodeSize ?? rawSpec?.style?.nodeSize ?? 2.5) * 2);

  Object.entries(spec.waypointSegments).forEach(([groupId, points]) => {
    if (!points || points.length < 2) return;
    const d = points.map((point, index) => `${index === 0 ? "M" : "L"} ${sx(point.x)} ${sy(point.y)}`).join(" ");
    appendSvg(svg, "path", {
      d,
      fill: "none",
      stroke: "#556677",
      "stroke-width": edgeWidth,
      opacity: "0.78",
      "data-group": groupId,
    });
  });

  spec.edges.forEach((edge) => {
    const source = nodeById[edge.source];
    const target = nodeById[edge.target];
    if (!source || !target) return;
    appendSvg(svg, "line", {
      x1: sx(source.x),
      y1: sy(source.y),
      x2: sx(target.x),
      y2: sy(target.y),
      stroke: "#2f4d6f",
      "stroke-width": edgeWidth,
      opacity: "0.85",
      "data-edge": edge.id,
    });
  });

  spec.nodes.forEach((node) => {
    appendSvg(svg, "circle", {
      cx: sx(node.x),
      cy: sy(node.y),
      r: nodeRadius,
      fill: node.color || "#7eb5df",
      stroke: "#1f3d5d",
      "stroke-width": "1.2",
      "data-node": node.id,
    });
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
