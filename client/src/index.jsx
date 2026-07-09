import React from "react";
import { createRoot } from "react-dom/client";

import App from "./components/app";
import Perf from "./components/perf";
import { CafeAppProvider } from "./lib/appProvider";
import "./styles.css";

const roots = new Map();
let hotAcceptRegistered = false;

function render(root) {
  root.render(
    <CafeAppProvider>
      <App />
    </CafeAppProvider>,
  );

  if (module.hot && !hotAcceptRegistered) {
    hotAcceptRegistered = true;
    module.hot.accept("./components/app", () => {
      root.render(
        <CafeAppProvider>
          <App />
        </CafeAppProvider>,
      );
    });
  }
}

function renderPerf(root) {
  root.render(<Perf />);
}

function mountWithRenderer(containerId, renderer, label) {
  const container = document.getElementById(containerId);
  if (!container) {
    console.error(`${label} mount target not found:`, containerId);
    return;
  }

  let root = roots.get(containerId);
  if (!root) {
    root = createRoot(container);
    roots.set(containerId, root);
  }

  renderer(root);
}

function mount(containerId) {
  mountWithRenderer(containerId, render, "Cafe plugin");
}

function mountPerf(containerId) {
  mountWithRenderer(containerId, renderPerf, "Cafe performance monitor");
}

function unmount(containerId) {
  const root = roots.get(containerId);
  if (!root) {
    return;
  }
  root.unmount();
  roots.delete(containerId);
}

window.CafePlugin = {
  mount,
  mountPerf,
  unmount,
  version: "0.1.0",
};

window.mountCafeApp = mount;
window.mountCafePerf = mountPerf;
