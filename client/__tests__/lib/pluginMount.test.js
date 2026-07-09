import React from "react";

const mockRender = jest.fn();
const mockUnmount = jest.fn();

jest.mock("react-dom/client", () => ({
  createRoot: jest.fn(() => ({ render: mockRender, unmount: mockUnmount })),
}));
jest.mock("../../src/components/app", () => () => <div>Cafe App</div>);
jest.mock("../../src/components/perf", () => function Perf() { return <div>Perf Monitor</div>; });

describe("plugin mount entrypoints", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    mockRender.mockClear();
    mockUnmount.mockClear();
    jest.resetModules();
  });

  it("exposes an independent Perf monitor mount entrypoint", () => {
    document.body.innerHTML = '<div id="perf-root"></div>';

    require("../../src/index.jsx");
    window.CafePlugin.mountPerf("perf-root");

    expect(mockRender).toHaveBeenCalledTimes(1);
    expect(mockRender.mock.calls[0][0].type.name).toBe("Perf");
  });
});
