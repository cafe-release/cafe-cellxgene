// This js file bridge is responsible for syncing state between the cafe plugin and the host cellxgene app.

import { fetchOverlaySpec } from "./api";
import cafeStore from "./cafeStore";
import { drawTrajectoryOverlay } from "./overlayRenderer";
import {
  CELLXGENE_LAYOUT_CHOICE_SET,
  CAFE_TRAJECTORY_NAME_SET,
  CAFE_TRAJECTORY_UPDATE,
  CAFE_TRAJECTORY_VISIBILITY_SET,
  CAFE_TRAJECTORY_ANCHOR_SET,
  CAFE_TRAJECTORY_TYPE_SET,
  CAFE_TRAJECTORY_NODE_SIZE_SET,
  CAFE_TRAJECTORY_EDGE_WIDTH_SET,
} from "../reducers/actions";
import { createDefaultCafeBridgeState } from "../reducers/selectors";

function hasHostBridge() {
  const bridge = window.CafeHostBridge;
  return !!(bridge && typeof bridge.getState === "function");
}

function frameFromSvg(svg) {
  const transform = svg.getScreenCTM?.();
  return {
    width: Number(svg.getAttribute("width") || svg.clientWidth || 0),
    height: Number(svg.getAttribute("height") || svg.clientHeight || 0),
    modelSpace: svg.getAttribute("data-coordinate-space") === "host-model",
    pixelsPerUnit: transform ? Math.hypot(transform.a, transform.b) : 1,
  };
}

let overlayRequest = 0;
export const layoutKey = (name) =>
  String(name || "")
    .replace(/^X_/i, "")
    .toLowerCase();

export async function refreshHostOverlay() {
  overlayRequest += 1;
  const requestId = overlayRequest;
  const bridge = window.CafeHostBridge;
  if (!bridge || typeof bridge.getState !== "function") {
    return;
  }

  const hostState = bridge.getState() || {};
  const state = cafeStore.getState();
  const overlayHost = window.CafeOverlayHost || bridge;
  if (!state.trajectory?.showTrajectory) {
    if (typeof overlayHost.clearOverlay === "function") {
      overlayHost.clearOverlay();
    }
    return;
  }

  if (typeof overlayHost.getOverlayRoot !== "function") {
    return;
  }
  const svg = overlayHost.getOverlayRoot();
  if (!svg) {
    return;
  }

  const trajectory = state.trajectory?.trajectoryName || "";
  const layout = hostState.layoutChoice?.current || state.cellxgene?.layoutChoice?.current || "";
  const spec = await fetchOverlaySpec({ trajectory, layout });
  if (requestId !== overlayRequest) return;
  drawTrajectoryOverlay(svg, spec, frameFromSvg(svg), state.trajectory || {});
  svg.style.display = "";
}

export function createBridgeState() {
  const localState = cafeStore.getState() || createDefaultCafeBridgeState();
  const hostState = hasHostBridge() ? window.CafeHostBridge.getState() : {};

  return {
    ...localState,
    host: hostState?.host || {
      nObs: null,
      nVar: null,
      currentLayout: localState.cellxgene?.layoutChoice?.current || "",
      availableLayouts: localState.cellxgene?.layoutChoice?.available || [],
      currentDimNames: localState.cellxgene?.layoutChoice?.currentDimNames || [],
    },
  };
}

function syncLayoutFromHost() {
  if (!hasHostBridge()) {
    return;
  }

  const hostState = window.CafeHostBridge.getState() || {};
  const nextLayout = hostState?.layoutChoice?.current || "";
  const currentLayout = cafeStore.getState()?.cellxgene?.layoutChoice?.current || "";
  if (!nextLayout || layoutKey(nextLayout) === layoutKey(currentLayout)) {
    return;
  }

  cafeStore.dispatch({
    type: CELLXGENE_LAYOUT_CHOICE_SET,
    layoutChoice: nextLayout,
    currentDimNames: hostState?.layoutChoice?.currentDimNames || [],
  });
}

export function getBridgeState() {
  syncLayoutFromHost();
  return createBridgeState();
}

export function subscribeBridgeState(listener) {
  if (typeof listener !== "function") {
    return () => {};
  }

  const redraw = () => {
    refreshHostOverlay().catch(() => window.CafeOverlayHost?.clearOverlay?.());
  };
  const notify = () => {
    listener(createBridgeState());
    redraw();
  };
  const unsubscribeStore = cafeStore.subscribe(notify);
  let unsubscribeHost = () => {};

  if (hasHostBridge() && typeof window.CafeHostBridge.subscribe === "function") {
    unsubscribeHost = window.CafeHostBridge.subscribe(() => {
      syncLayoutFromHost();
      notify();
    });
  }

  notify();
  window.addEventListener("cafe:hostbridge:state", notify);
  return () => {
    unsubscribeStore();
    unsubscribeHost();
    window.removeEventListener("cafe:hostbridge:state", notify);
  };
}

export function applyTrajectoryPatch(patch) {
  if (!patch || typeof patch !== "object") {
    return;
  }

  const hostBridge = window.CafeHostBridge;
  if (Object.prototype.hasOwnProperty.call(patch, "layoutChoice") && hostBridge) {
    hostBridge.dispatch({
      type: "set layout choice",
      layoutChoice: patch.layoutChoice,
    });
  }

  cafeStore.dispatch({
    type: CAFE_TRAJECTORY_UPDATE,
    patch,
  });
}

export function dispatchCafeAction(action) {
  if (!action || typeof action !== "object") {
    return;
  }

  cafeStore.dispatch(action);

  if (!hasHostBridge() || typeof window.CafeHostBridge.dispatch !== "function") {
    return;
  }

  const bridge = window.CafeHostBridge;

  const safeDispatch = (payload) => {
    try {
      bridge.dispatch(payload);
    } catch (e) {
      /* ignore */
    }
  };

  // Bidirectional sync: propagate plugin actions to host Redux
  if (action.type === CELLXGENE_LAYOUT_CHOICE_SET) {
    safeDispatch({
      type: "set layout choice",
      layoutChoice: String(action.layoutChoice || "").replace(/^X_/i, ""),
    });
  }

  if (action.type === CAFE_TRAJECTORY_NAME_SET) {
    safeDispatch({
      type: "cafe/trajectoryChoice/set",
      trajectoryChoice: action.trajectoryName,
      available: action.available,
    });
  }

  if (action.type === CAFE_TRAJECTORY_VISIBILITY_SET) {
    safeDispatch({ type: "cafe/trajectory/show", showTrajectory: action.showTrajectory });
  }

  if (action.type === CAFE_TRAJECTORY_ANCHOR_SET) {
    safeDispatch({ type: "cafe/trajectory/anchor", anchorTrajectory: action.anchorTrajectory });
  }

  if (action.type === CAFE_TRAJECTORY_TYPE_SET) {
    safeDispatch({ type: "cafe/trajectory/type", trajectoryType: action.trajectoryType });
  }

  if (action.type === CAFE_TRAJECTORY_NODE_SIZE_SET) {
    safeDispatch({ type: "cafe/trajectory/nodeSize", nodeSize: action.nodeSize });
  }

  if (action.type === CAFE_TRAJECTORY_EDGE_WIDTH_SET) {
    safeDispatch({ type: "cafe/trajectory/edgeWidth", edgeWidth: action.edgeWidth });
  }

  if (action.type === CAFE_TRAJECTORY_UPDATE) {
    safeDispatch({ type: "cafe/trajectory/update", patch: action.patch });
  }

  if (
    [
      CELLXGENE_LAYOUT_CHOICE_SET,
      CAFE_TRAJECTORY_NAME_SET,
      CAFE_TRAJECTORY_VISIBILITY_SET,
      CAFE_TRAJECTORY_TYPE_SET,
      CAFE_TRAJECTORY_NODE_SIZE_SET,
      CAFE_TRAJECTORY_EDGE_WIDTH_SET,
      CAFE_TRAJECTORY_UPDATE,
    ].includes(action.type)
  ) {
    refreshHostOverlay().catch(() => (window.CafeOverlayHost || bridge).clearOverlay?.());
  }
}
