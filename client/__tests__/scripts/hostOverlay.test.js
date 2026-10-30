import fs from "fs";
import path from "path";

function loadOverlayTargetFunctions() {
  const htmlPath = path.resolve(__dirname, "../../../scripts/inject_client.html");
  const html = fs.readFileSync(htmlPath, "utf8");
  const start = html.indexOf("function hostGraphTarget");
  const end = html.indexOf("function clearOverlay", start);
  if (start < 0 || end < 0) {
    throw new Error("Unable to extract host overlay target functions from inject_client.html");
  }
  const source = html.slice(start, end);
  return Function(`
    const overlayRootId = "cafe-host-trajectory-overlay";
    ${source};
    return { hostGraphTarget, ensureOverlayRoot };
  `)();
}

describe("host trajectory overlay", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("does not leave noisy debug logging in the injected host overlay script", () => {
    const htmlPath = path.resolve(__dirname, "../../../scripts/inject_client.html");
    const html = fs.readFileSync(htmlPath, "utf8");

    expect(html).not.toMatch(/console\.(log|debug)\(/);
  });

  it("does not pretend a canvas-only host provides an aligned model transform", () => {
    const { ensureOverlayRoot } = loadOverlayTargetFunctions();
    const canvas = document.createElement("canvas");
    Object.defineProperty(canvas, "getBoundingClientRect", {
      value: () => ({ left: 10, top: 20, width: 800, height: 600 }),
    });
    document.body.appendChild(canvas);

    const overlay = ensureOverlayRoot();

    expect(overlay).toBeNull();
  });

  it("attaches trajectory geometry inside the host model/camera transform chain", () => {
    document.body.innerHTML =
      '<svg width="800" height="600"><g id="camera-transformation-group" transform="scale(2)"><g id="model-transformation-group" transform="scale(2) translate(-.5 -.5)"></g></g></svg>';
    const { ensureOverlayRoot } = loadOverlayTargetFunctions();
    const root = ensureOverlayRoot();
    expect(root.tagName.toLowerCase()).toBe("g");
    expect(root.parentNode.id).toBe("model-transformation-group");
    expect(root.getAttribute("data-coordinate-space")).toBe("host-model");
    document
      .getElementById("camera-transformation-group")
      .setAttribute("transform", "translate(3 4) scale(5)");
    expect(ensureOverlayRoot()).toBe(root);
  });

  it("keeps renderer implementation out of the injected host script", () => {
    const htmlPath = path.resolve(__dirname, "../../../scripts/inject_client.html");
    const html = fs.readFileSync(htmlPath, "utf8");

    expect(html).not.toContain("function drawSVGTrajectory");
    expect(html).not.toContain("function overlayDataSignature");
    expect(html).not.toContain("function normalizeOverlayData");
    expect(html).toContain("window.CafeHostBridge");
    expect(html).toContain("getOverlayRoot");
  });
});
