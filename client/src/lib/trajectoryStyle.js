export const defaultTrajectoryStyle = {
  showMilestones: true,
  showMilestoneText: true,
  showMilestoneColor: false,
  nodeSize: 2.5,
  edgeWidth: 1,
  arrowSize: 8,
  edgeColor: "#2f4d6f",
};

export function getTrajectoryStyle(style = {}) {
  return { ...defaultTrajectoryStyle, ...style };
}

// Assign the fixed palette by sorted IDs, avoiding hash collisions and order dependence.
const milestonePalette = [
  "#4e79a7",
  "#f28e2b",
  "#e15759",
  "#76b7b2",
  "#59a14f",
  "#edc948",
  "#b07aa1",
  "#ff9da7",
  "#9c755f",
  "#79706e",
];
export function getMilestoneColors(nodes, colored) {
  const ids = [...new Set(nodes.map((node) => String(node.id)))].sort();
  return Object.fromEntries(
    ids.map((id, i) => [
      id,
      colored
        ? milestonePalette[i] || `hsl(${((i - milestonePalette.length) * 137.508) % 360}, 65%, 45%)`
        : "#2f4d6f",
    ]),
  );
}
