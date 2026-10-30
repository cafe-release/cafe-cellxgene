const finiteOrNull = (value) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

export function normalizeOverlaySpec(spec = {}) {
  const nodes = Array.isArray(spec.nodes) ? spec.nodes : [];
  const edges = Array.isArray(spec.edges) ? spec.edges : [];
  const waypointSegments =
    spec.waypointSegments && typeof spec.waypointSegments === "object" ? spec.waypointSegments : {};

  return {
    trajectory: String(spec.trajectory || ""),
    layout: String(spec.layout || ""),
    coordinateSpace: spec.coordinateSpace || "embedding",
    nodes: nodes
      .map((node) => ({
        id: String(node.id || ""),
        label: String(node.label || node.id || ""),
        x: finiteOrNull(node.x),
        y: finiteOrNull(node.y),
        color: node.color || "#9aa7b0",
      }))
      .filter((node) => node.id && node.x !== null && node.y !== null),
    edges: edges
      .map((edge) => ({
        id: String(edge.id || `${edge.source || ""}-${edge.target || ""}`),
        source: String(edge.source || ""),
        target: String(edge.target || ""),
        label: String(edge.label || edge.id || ""),
        directed: edge.directed === true,
      }))
      .filter((edge) => edge.source && edge.target),
    waypointSegments: Object.fromEntries(
      Object.entries(waypointSegments).map(([key, points]) => [
        key,
        (Array.isArray(points) ? points : [])
          .map((point) => ({
            x: finiteOrNull(point.x),
            y: finiteOrNull(point.y),
            percentage: finiteOrNull(point.percentage) ?? 0,
          }))
          .filter((point) => point.x !== null && point.y !== null),
      ]),
    ),
    diagnostics: spec.diagnostics || { ok: true, reason: "" },
  };
}
