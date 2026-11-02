import React from "react";
import { connect } from "react-redux";

import { dispatchCafeAction } from "../../../lib/hostBridge";
import { setCafeTrajectoryVisible } from "../../../reducers/actions";
import { CardSection } from "../../common";

import TrajectoryPreview from "./TrajectoryPreview";
import TrajectorySetting from "./TrajectorySetting";

import "./index.css";

@connect((state) => ({
  showTrajectory: !!state.trajectory?.showTrajectory,
  preview: state.trajectory?.preview || null,
}))
export default class DynamicPanel extends React.Component {
  render() {
    const { showTrajectory, preview } = this.props;
    const nodes = Array.isArray(preview?.nodes) ? preview.nodes : [];
    const waypointSegments = preview?.waypointSegments || {};
    const hasWaypointCoordinates = Object.values(waypointSegments).some(
      (segment) => Array.isArray(segment) && segment.length > 0,
    );
    const hasOverlayCoordinates = nodes.length > 0 || hasWaypointCoordinates;

    return (
      <CardSection
        title="Dynamics"
        defaultOpen
        badge={showTrajectory ? "shown" : "hidden"}
        className="cafe-dynamics-card"
      >
        <div className="cafe-dynamics-note-row">
          <div className="cafe-note cafe-dynamics-note">
            Display trajectory dynamically on cellxgene main panel.
          </div>
          <label className="cafe-dynamics-show-toggle">
            <input
              type="checkbox"
              checked={showTrajectory}
              onChange={(e) => dispatchCafeAction(setCafeTrajectoryVisible(e.target.checked))}
            />
            Show
          </label>
        </div>
        {showTrajectory ? (
          <div className="cafe-note cafe-dynamics-overlay-status">
            {hasOverlayCoordinates ? "Overlay ready" : "Overlay has no trajectory coordinates"}
          </div>
        ) : null}
        <div className="cafe-dynamics-layout">
          <TrajectorySetting />
          <TrajectoryPreview />
        </div>
      </CardSection>
    );
  }
}
