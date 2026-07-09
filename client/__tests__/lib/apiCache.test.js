describe("api module request cache", () => {
  let getMock;
  let postMock;

  beforeEach(() => {
    jest.resetModules();
    getMock = jest.fn();
    postMock = jest.fn();
    jest.doMock("axios", () => ({
      create: jest.fn(() => ({
        get: getMock,
        post: postMock,
      })),
    }));
  });

  afterEach(() => {
    jest.dontMock("axios");
  });

  it("deduplicates concurrent GET requests with the same cache key", async () => {
    getMock.mockResolvedValue({ data: { dataset: { name: "demo" } } });

    const { fetchDataSummary } = require("../../src/lib/api");
    const [first, second] = await Promise.all([
      fetchDataSummary(),
      fetchDataSummary(),
    ]);

    expect(getMock).toHaveBeenCalledTimes(1);
    expect(getMock).toHaveBeenCalledWith("/data/summary");
    expect(first).toEqual({ dataset: { name: "demo" } });
    expect(second).toBe(first);
  });

  it("keeps prefetch limited to lightweight Explorer data", async () => {
    getMock.mockResolvedValue({ data: {} });

    const { prefetchModuleData } = require("../../src/lib/api");
    await prefetchModuleData({ trajectory: "ref", layout: "umap" });

    expect(getMock).toHaveBeenCalledTimes(1);
    expect(getMock).toHaveBeenCalledWith("/explorer/summary", {
      params: {
        trajectory: "ref",
        layout: "umap",
        includeHeavy: "0",
      },
    });
  });

  it("fetches overlay specs through the request cache", async () => {
    getMock.mockResolvedValue({ data: { nodes: [] } });

    const { fetchOverlaySpec } = require("../../src/lib/api");
    const result = await fetchOverlaySpec({ trajectory: "ref", layout: "umap" });

    expect(getMock).toHaveBeenCalledWith("/trajectory/overlay-spec", {
      params: { trajectory: "ref", layout: "umap" },
    });
    expect(result).toEqual({ nodes: [] });
  });

  it("fetches performance monitor summary, events, and reset endpoints", async () => {
    getMock.mockResolvedValueOnce({ data: { routes: {} } });
    getMock.mockResolvedValueOnce({ data: { events: [] } });
    postMock.mockResolvedValueOnce({ data: { status: "ok" } });

    const { fetchPerfSummary, fetchPerfEvents, resetPerfMetrics } = require("../../src/lib/api");

    expect(await fetchPerfSummary()).toEqual({ routes: {} });
    expect(await fetchPerfEvents()).toEqual({ events: [] });
    expect(await resetPerfMetrics()).toEqual({ status: "ok" });
    expect(getMock).toHaveBeenCalledWith("/debug/perf/summary");
    expect(getMock).toHaveBeenCalledWith("/debug/perf/events");
    expect(postMock).toHaveBeenCalledWith("/debug/perf/reset");
  });

  it("records client-side API timings for uncached requests", async () => {
    let now = 1000;
    jest.spyOn(Date, "now").mockImplementation(() => {
      const value = now;
      now = 1125;
      return value;
    });
    getMock.mockResolvedValue({ data: { ok: true } });

    const { fetchManifest, getClientPerfEvents } = require("../../src/lib/api");
    await fetchManifest();

    const events = getClientPerfEvents();
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      method: "GET",
      path: "/manifest",
      durationMs: 125,
      status: "ok",
    });
    Date.now.mockRestore();
  });
});
