import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { Agent } from "../../src/components/agent";
import { queryAgent } from "../../src/lib/api";
jest.mock("../../src/lib/api", () => ({ queryAgent: jest.fn() }));

test("agent sends selected context locally and labels provenance and failures", async () => {
  queryAgent.mockResolvedValue({
    response: "8 milestones",
    mode: "local",
    source: "live AnnData / Cafe trajectory history",
    context: { selection: { trajectory: "ref", layout: "umap" } },
  });
  render(<Agent trajectory="ref" layout="umap" />);
  expect(screen.getByRole("heading", { name: "Agent · Local Preview" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Stored Metrics" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Preview Limitations" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Driver Gene Analysis" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Trajectory Overview" }));
  await waitFor(() => expect(screen.getByText("8 milestones")).toBeTruthy());
  expect(queryAgent.mock.calls[0][0]).toEqual(
    expect.objectContaining({ trajectory: "ref", layout: "umap", mode: "local" }),
  );
  expect(queryAgent.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
  expect(screen.getByText(/live AnnData \/ Cafe trajectory history/)).toBeTruthy();
  queryAgent.mockRejectedValue(new Error("backend unavailable"));
  fireEvent.click(screen.getByRole("button", { name: "Trajectory Overview" }));
  await waitFor(() =>
    expect(screen.getByRole("alert").textContent).toContain("backend unavailable"),
  );
});

test("leaving Agent aborts its in-flight request", () => {
  queryAgent.mockClear();
  queryAgent.mockReturnValue(new Promise(() => {}));
  const { unmount } = render(<Agent trajectory="ref" layout="umap" />);
  fireEvent.click(screen.getByRole("button", { name: "Trajectory Overview" }));
  const { signal } = queryAgent.mock.calls[0][1];
  expect(signal.aborted).toBe(false);
  unmount();
  expect(signal.aborted).toBe(true);
});
