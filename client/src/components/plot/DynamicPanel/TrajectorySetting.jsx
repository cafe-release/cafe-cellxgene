import React from "react";
import { connect } from "react-redux";

import { dispatchCafeAction } from "../../../lib/hostBridge";
import {
  setCellxgeneLayoutChoice,
  setCafeTrajectoryName,
  setCafeTrajectoryType,
  setCafeTrajectoryNodeSize,
  setCafeTrajectoryEdgeWidth,
  updateCafeTrajectory,
} from "../../../reducers/actions";

import "./index.css";
import { getTrajectoryStyle } from "../../../lib/trajectoryStyle";

const norm = (s) =>
  String(s || "")
    .replace(/^X_/i, "")
    .toLowerCase()
    .trim();

@connect((state) => {
  const t = state.trajectory || {};
  const lc = state.cellxgene?.layoutChoice || {};
  const raw = lc.available || [];
  const layoutMap = new Map();
  raw.forEach((n) => {
    const k = norm(n);
    if (k) layoutMap.set(k, n);
  });
  const layouts = Array.from(layoutMap.values());
  if (!layouts.length) layouts.push("umap", "pca");

  return {
    ...getTrajectoryStyle(t),
    currentTrajectory: t.trajectoryName || "",
    currentLayout:
      layouts.find((layout) => norm(layout) === norm(lc.current)) ||
      lc.current ||
      layouts[0] ||
      "umap",
    trajectoryOptions: t.available || [],
    layoutOptions: layouts,
    trajectoryType: t.trajectoryType || "milestone",
    nodeSize: t.nodeSize ?? 2.5,
    showMilestones: t.showMilestones !== false,
    edgeWidth: t.edgeWidth ?? 1,
  };
})
export default class TrajectorySetting extends React.Component {
  constructor(props) {
    super(props);
    this.state = { open: true };
  }

  render() {
    const {
      currentTrajectory,
      currentLayout,
      trajectoryOptions,
      layoutOptions,
      trajectoryType,
      nodeSize,
      edgeWidth,
      showMilestones,
      showMilestoneText,
      showMilestoneColor,
      arrowSize,
      edgeColor,
    } = this.props;
    const { open } = this.state;
    return (
      <div className="cafe-dynamics-controls-panel">
        <button
          type="button"
          className="cafe-dynamics-panel-header"
          aria-expanded={open}
          onClick={() => this.setState((state) => ({ open: !state.open }))}
        >
          <span className="cafe-card-chevron">{open ? "▾" : "▸"}</span>
          <span className="cafe-subsection-title">Trajectory Setting</span>
        </button>
        {open ? (
          <div className="cafe-dynamics-panel-body">
            <div className="cafe-dynamics-control-grid">
              <div className="cafe-dynamics-field-row">
                <label htmlFor="trajectory-method">Method / Trajectory</label>
                <select
                  id="trajectory-method"
                  value={currentTrajectory}
                  onChange={(e) => dispatchCafeAction(setCafeTrajectoryName(e.target.value))}
                >
                  {trajectoryOptions.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </div>
              <div className="cafe-dynamics-field-row">
                <label htmlFor="trajectory-layout">Embedding Layout</label>
                <select
                  id="trajectory-layout"
                  value={currentLayout}
                  onChange={(e) => dispatchCafeAction(setCellxgeneLayoutChoice(e.target.value))}
                >
                  {layoutOptions.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="cafe-switch-row cafe-dynamics-switches">
              <span className="cafe-dynamics-mode-label">Plot Mode:</span>
              <label>
                <input
                  type="radio"
                  name="trajectoryType"
                  checked={trajectoryType === "milestone"}
                  onChange={() => dispatchCafeAction(setCafeTrajectoryType("milestone"))}
                />{" "}
                milestone
              </label>
              <label>
                <input
                  type="radio"
                  name="trajectoryType"
                  checked={trajectoryType === "waypoint"}
                  onChange={() => dispatchCafeAction(setCafeTrajectoryType("waypoint"))}
                />{" "}
                waypoint
              </label>
            </div>
            <fieldset className="cafe-dynamics-sliders cafe-preferences">
              <legend>Preference setting</legend>
              <label className="cafe-dynamics-show-toggle">
                <input
                  type="checkbox"
                  checked={showMilestones}
                  onChange={(e) =>
                    dispatchCafeAction(updateCafeTrajectory({ showMilestones: e.target.checked }))
                  }
                />
                Show milestone nodes
              </label>
              <label className="cafe-dynamics-show-toggle">
                <input
                  type="checkbox"
                  checked={showMilestoneText}
                  onChange={(e) =>
                    dispatchCafeAction(
                      updateCafeTrajectory({ showMilestoneText: e.target.checked }),
                    )
                  }
                />
                Show milestone text
              </label>
              <label className="cafe-dynamics-show-toggle">
                <input
                  type="checkbox"
                  checked={showMilestoneColor}
                  onChange={(e) =>
                    dispatchCafeAction(
                      updateCafeTrajectory({ showMilestoneColor: e.target.checked }),
                    )
                  }
                />
                Show milestone color
              </label>
              <div className="cafe-dynamics-slider-row">
                <label htmlFor="trajectory-node-size">Milestone node size</label>
                <input
                  id="trajectory-node-size"
                  type="range"
                  min="0"
                  max="10"
                  step="0.1"
                  value={nodeSize}
                  onChange={(e) =>
                    dispatchCafeAction(setCafeTrajectoryNodeSize(Number(e.target.value)))
                  }
                />
                <span className="cafe-dynamics-slider-value">{nodeSize.toFixed(1)}</span>
              </div>
              <div className="cafe-dynamics-slider-row">
                <label htmlFor="trajectory-edge-width">Milestone edge width</label>
                <input
                  id="trajectory-edge-width"
                  type="range"
                  min="0"
                  max="10"
                  step="0.1"
                  value={edgeWidth}
                  onChange={(e) =>
                    dispatchCafeAction(setCafeTrajectoryEdgeWidth(Number(e.target.value)))
                  }
                />
                <span className="cafe-dynamics-slider-value">{edgeWidth.toFixed(1)}</span>
              </div>
              <div className="cafe-dynamics-slider-row">
                <label htmlFor="trajectory-arrow-size">Arrow size</label>
                <input
                  id="trajectory-arrow-size"
                  type="range"
                  min="0"
                  max="24"
                  step="1"
                  value={arrowSize}
                  onChange={(e) =>
                    dispatchCafeAction(updateCafeTrajectory({ arrowSize: Number(e.target.value) }))
                  }
                />
                <span className="cafe-dynamics-slider-value">{arrowSize}px</span>
              </div>
              <div className="cafe-dynamics-slider-row">
                <label htmlFor="trajectory-edge-color">Milestone edge color</label>
                <input
                  id="trajectory-edge-color"
                  type="color"
                  value={edgeColor}
                  onChange={(e) =>
                    dispatchCafeAction(updateCafeTrajectory({ edgeColor: e.target.value }))
                  }
                />
                <span>{edgeColor}</span>
              </div>
            </fieldset>
          </div>
        ) : null}
      </div>
    );
  }
}
