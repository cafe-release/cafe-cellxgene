import React from "react";
import { act, render, screen, fireEvent } from "@testing-library/react";
import { Method } from "../../src/components/method";
import { AppContext } from "../../src/lib/appProvider";
import cafeStore from "../../src/lib/cafeStore";
import * as api from "../../src/lib/api";
jest.mock("../../src/lib/api", () => ({
  fetchMethodCatalog: jest.fn(async () => ({
    methods: [
      {
        key: "comp1",
        schema: [],
        defaultRuntime: "python_function",
        availableRuntimes: [{ key: "python_function" }],
      },
    ],
  })),
  submitMethodJob: jest.fn(async () => ({
    jobId: "j",
    status: "queued",
    trajectoryId: "comp1-new",
  })),
  queryMethodJob: jest.fn(async () => ({
    jobId: "j",
    status: "succeeded",
    trajectoryId: "comp1-new",
  })),
  fetchMethodJobResult: jest.fn(async () => ({
    status: "succeeded",
    result: { trajectoryId: "comp1-new" },
  })),
  fetchMethodJobLogs: jest.fn(async () => ({ logs: "actual log text" })),
  clearCafeApiCache: jest.fn(),
  cancelMethodJob: jest.fn(),
}));
test("successful job refreshes context before visualizing its actual result", async () => {
  jest.useFakeTimers();
  const reloadContext = jest.fn(async () => {});
  render(
    <AppContext.Provider value={{ reloadContext }}>
      <Method dispatch={cafeStore.dispatch} availableTrajectories={["ref"]} />
    </AppContext.Provider>,
  );
  await act(async () => {});
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Submit Job" })));
  expect(api.submitMethodJob.mock.calls[0][0]).not.toHaveProperty("trajectoryId", "comp1");
  await act(async () => {
    jest.advanceTimersByTime(1500);
  });
  expect(reloadContext).toHaveBeenCalledWith(expect.objectContaining({ trajectory: "comp1-new" }), {
    force: true,
  });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Logs" })));
  expect(screen.getByText("actual log text")).toBeTruthy();
  fireEvent.click(screen.getAllByRole("button", { name: "Visualize in Plot" })[0]);
  expect(cafeStore.getState().trajectory.trajectoryName).toBe("comp1-new");
  expect(cafeStore.getState().trajectory.showTrajectory).toBe(true);
  expect(cafeStore.getState().context.activeTab).toBe("plot");
  jest.useRealTimers();
});
