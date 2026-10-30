import React, { useId } from "react";
import { connect } from "react-redux";
import { getTrajectoryStyle, getMilestoneColors } from "../../../lib/trajectoryStyle";

import "./index.css";

function scaleCoords(nodes, width, height, pad) {
  if (!nodes.length) return { sx: (x) => x, sy: (y) => y };
  const xs = nodes.map((n) => Number(n.x || 0)),
    ys = nodes.map((n) => Number(n.y || 0));
  const minX = Math.min(...xs),
    maxX = Math.max(...xs),
    xSpan = maxX - minX || 1;
  const minY = Math.min(...ys),
    maxY = Math.max(...ys),
    ySpan = maxY - minY || 1;
  const scale = Math.min((width - pad * 2) / xSpan, (height - pad * 2) / ySpan);
  const offsetX = (width - (maxX - minX) * scale) / 2;
  const offsetY = (height - (maxY - minY) * scale) / 2;
  return {
    sx: (x) => offsetX + (Number(x || 0) - minX) * scale,
    sy: (y) => height - offsetY - (Number(y || 0) - minY) * scale,
  };
}

function ArrowMarker({ id, color, size }) {
  return (
    <defs>
      <marker
        id={id}
        viewBox="0 0 10 10"
        refX="10"
        refY="5"
        markerWidth={size}
        markerHeight={size}
        markerUnits="userSpaceOnUse"
        orient="auto"
      >
        <path d="M 0 0 L 10 5 L 0 10 Z" fill={color} />
      </marker>
    </defs>
  );
}

function midCurveArrow(points, sx, sy) {
  const positions = points.map((point) => ({ x: sx(point.x), y: sy(point.y) }));
  const lengths = positions
    .slice(1)
    .map((point, i) => Math.hypot(point.x - positions[i].x, point.y - positions[i].y));
  const half = lengths.reduce((sum, length) => sum + length, 0) / 2;
  if (!half) return null;
  let travelled = 0;
  for (let i = 0; i < lengths.length; i += 1) {
    const length = lengths[i];
    if (length > 0 && travelled + length >= half) {
      const dx = (positions[i + 1].x - positions[i].x) / length;
      const dy = (positions[i + 1].y - positions[i].y) / length;
      const x = positions[i].x + dx * (half - travelled);
      const y = positions[i].y + dy * (half - travelled);
      return `M ${x - dx * 6} ${y - dy * 6} L ${x} ${y}`;
    }
    travelled += length;
  }
  return null;
}

function MilestoneSVG({
  preview,
  width,
  height,
  nodeSize,
  edgeWidth,
  showMilestones,
  showMilestoneText,
  showMilestoneColor,
  arrowSize,
  edgeColor,
}) {
  const markerId = `cafe-milestone-arrow-${useId().replace(/:/g, "")}`;
  const nodes = preview?.nodes || [],
    edges = preview?.edges || [];
  if (!nodes.length) return <div className="cafe-note">No milestone data.</div>;
  const pad = 32,
    { sx, sy } = scaleCoords(nodes, width, height, pad);
  const nodeById = {};
  nodes.forEach((n) => {
    nodeById[String(n.id)] = n;
  });
  const r = Math.max(0, 2 * nodeSize);
  const nodeColors = getMilestoneColors(nodes, showMilestoneColor);
  const strokeWidth = Math.max(1, edgeWidth * 1.5);
  return (
    <svg
      width={width}
      height={height}
      style={{ background: "#f8fbff", border: "1px solid #d8e1ec", borderRadius: "4px" }}
    >
      <ArrowMarker id={markerId} color={edgeColor} size={arrowSize} />
      {edges.map((e) => {
        const src = nodeById[e.source],
          tgt = nodeById[e.target];
        if (!src || !tgt) return null;
        const dx = sx(tgt.x) - sx(src.x),
          dy = sy(tgt.y) - sy(src.y);
        const length = Math.hypot(dx, dy);
        // Stop outside the target circle so its fill does not cover the arrowhead.
        const trim = length ? Math.min(showMilestones ? r + 1.2 : 0, length * 0.4) / length : 0;
        return (
          <line
            key={String(e.id || `${e.source}_${e.target}`)}
            x1={sx(src.x)}
            y1={sy(src.y)}
            x2={sx(tgt.x) - dx * trim}
            y2={sy(tgt.y) - dy * trim}
            stroke={edgeColor}
            strokeWidth={strokeWidth}
            markerEnd={
              e.directed === true && length > 0 && arrowSize > 0 ? `url(#${markerId})` : undefined
            }
            opacity={0.85}
          />
        );
      })}
      {showMilestones &&
        nodes.map((n) => (
          <g key={String(n.id)}>
            <circle
              cx={sx(n.x)}
              cy={sy(n.y)}
              r={r}
              fill={nodeColors[n.id]}
              stroke={nodeColors[n.id]}
              style={{
                fill: nodeColors[n.id],
                stroke: nodeColors[n.id],
                strokeWidth: 1.2,
              }}
              strokeWidth={1.2}
            />
            {showMilestoneText && (
              <text x={sx(n.x) + r + 3} y={sy(n.y) - r - 2} fontSize={11} fill="#2f4d6f">
                {n.label || n.id}
              </text>
            )}
          </g>
        ))}
    </svg>
  );
}

function WaypointSVG({
  preview,
  width,
  height,
  nodeSize,
  edgeWidth,
  showMilestones,
  showMilestoneText,
  showMilestoneColor,
  arrowSize,
  edgeColor,
}) {
  const markerId = `cafe-waypoint-arrow-${useId().replace(/:/g, "")}`;
  const nodes = preview?.nodes || [],
    segments = preview?.waypointSegments || {};
  if (!nodes.length && !Object.keys(segments).length)
    return <div className="cafe-note">No waypoint data.</div>;
  const allPts = [...nodes, ...Object.values(segments).flatMap((pts) => pts || [])];
  const nodeColors = getMilestoneColors(nodes, showMilestoneColor);
  const pad = 32,
    { sx, sy } = scaleCoords(allPts, width, height, pad);
  const r = Math.max(0, 2 * nodeSize),
    sw = Math.max(1, edgeWidth * 1.2);
  const edgeById = Object.fromEntries((preview?.edges || []).map((edge) => [edge.id, edge]));
  return (
    <svg
      width={width}
      height={height}
      style={{ background: "#f8fbff", border: "1px solid #d8e1ec", borderRadius: "4px" }}
    >
      <ArrowMarker id={markerId} color={edgeColor} size={arrowSize} />
      {Object.entries(segments).map(([groupId, pts]) => {
        if (!pts || pts.length < 2) return null;
        const ordered = [...pts].sort(
          (a, b) => Number(a.percentage ?? 0) - Number(b.percentage ?? 0),
        );
        const d = ordered
          .map((p, i) => `${i === 0 ? "M" : "L"} ${sx(p.x).toFixed(1)} ${sy(p.y).toFixed(1)}`)
          .join(" ");
        const arrow =
          edgeById[groupId]?.directed === true && arrowSize > 0
            ? midCurveArrow(ordered, sx, sy)
            : null;
        return (
          <g key={groupId}>
            <path d={d} fill="none" stroke={edgeColor} strokeWidth={sw} />
            {arrow && (
              <path
                data-arrow={groupId}
                d={arrow}
                fill="none"
                stroke={edgeColor}
                strokeWidth={sw}
                markerEnd={`url(#${markerId})`}
              />
            )}
          </g>
        );
      })}
      {showMilestones &&
        nodes.map((n) => (
          <g key={String(n.id)}>
            <circle
              cx={sx(n.x)}
              cy={sy(n.y)}
              r={r}
              fill={nodeColors[n.id]}
              stroke={nodeColors[n.id]}
              style={{
                fill: nodeColors[n.id],
                stroke: nodeColors[n.id],
                strokeWidth: 1.2,
              }}
              strokeWidth={1.2}
            />
            {showMilestoneText && (
              <text x={sx(n.x) + r + 3} y={sy(n.y) - r - 2} fontSize={11} fill="#2f4d6f">
                {n.label || n.id}
              </text>
            )}
          </g>
        ))}
    </svg>
  );
}

@connect((state) => ({
  ...getTrajectoryStyle(state.trajectory),
  preview: state.trajectory?.preview || {},
  trajectoryType: state.trajectory?.trajectoryType || "milestone",
  nodeSize: Number(state.trajectory?.nodeSize ?? 2.5),
  edgeWidth: Number(state.trajectory?.edgeWidth ?? 1),
  showMilestones: state.trajectory?.showMilestones !== false,
  previewStatus: state.trajectory?.previewStatus || "idle",
  previewError: state.trajectory?.previewError || "",
}))
export default class TrajectoryPreview extends React.Component {
  constructor(props) {
    super(props);
    this.state = { open: true };
  }

  render() {
    const {
      preview,
      trajectoryType,
      nodeSize,
      edgeWidth,
      showMilestones,
      previewStatus,
      previewError,
    } = this.props;
    const { open } = this.state;
    const nodes = preview?.nodes || [],
      W = 340,
      H = 280;
    return (
      <div className="cafe-dynamics-preview-panel">
        <button
          type="button"
          className="cafe-dynamics-panel-header"
          aria-expanded={open}
          onClick={() => this.setState((state) => ({ open: !state.open }))}
        >
          <span className="cafe-card-chevron">{open ? "▾" : "▸"}</span>
          <span className="cafe-subsection-title">Trajectory Preview</span>
        </button>
        {open ? (
          <div className="cafe-dynamics-panel-body">
            {previewStatus === "loading" ? (
              <div className="cafe-note" role="status">
                Loading trajectory preview...
              </div>
            ) : previewStatus === "error" ? (
              <div className="cafe-error" role="alert">
                {previewError}
              </div>
            ) : trajectoryType === "waypoint" ? (
              <WaypointSVG
                {...getTrajectoryStyle(this.props)}
                preview={preview}
                width={W}
                height={H}
                nodeSize={nodeSize}
                edgeWidth={edgeWidth}
                showMilestones={showMilestones}
              />
            ) : !nodes.length ? (
              <div className="cafe-note">No preview data for current trajectory/layout.</div>
            ) : (
              <MilestoneSVG
                {...getTrajectoryStyle(this.props)}
                preview={preview}
                width={W}
                height={H}
                nodeSize={nodeSize}
                edgeWidth={edgeWidth}
                showMilestones={showMilestones}
              />
            )}
          </div>
        ) : null}
      </div>
    );
  }
}
