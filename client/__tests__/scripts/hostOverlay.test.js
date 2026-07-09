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

  it("creates an overlay over the main graph canvas when the legacy svg group is absent", () => {
    const { ensureOverlayRoot } = loadOverlayTargetFunctions();
    const canvas = document.createElement("canvas");
    Object.defineProperty(canvas, "getBoundingClientRect", {
      value: () => ({ left: 10, top: 20, width: 800, height: 600 }),
    });
    document.body.appendChild(canvas);

    const overlay = ensureOverlayRoot();

    expect(overlay).not.toBeNull();
    expect(overlay.getAttribute("id")).toBe("cafe-host-trajectory-overlay");
    expect(overlay.style.left).toBe("10px");
    expect(overlay.style.top).toBe("20px");
    expect(overlay.getAttribute("width")).toBe("800");
    expect(overlay.getAttribute("height")).toBe("600");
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
