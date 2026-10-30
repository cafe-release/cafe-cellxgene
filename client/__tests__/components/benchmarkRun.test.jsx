import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import Benchmark from "../../src/components/explorer/Benchmark";
import { runBenchmark } from "../../src/lib/api";
jest.mock("../../src/lib/api", () => ({ runBenchmark: jest.fn() }));

test("explicit benchmark passes selected IDs and refreshes only after success", async () => {
  runBenchmark.mockResolvedValue({
    metric: "pseudotime_correlation",
    score: 0.75,
    reference: "ref",
    trajectory: "pred",
  });
  const complete = jest.fn();
  render(
    <Benchmark metricKeys={[]} rows={[]} trajectoryIds={["ref", "pred"]} onComplete={complete} />,
  );
  fireEvent.change(screen.getByLabelText("Start cell"), { target: { value: "c1" } });
  fireEvent.click(screen.getByRole("button", { name: "Run pseudotime benchmark" }));
  await waitFor(() => expect(complete).toHaveBeenCalled());
  expect(runBenchmark).toHaveBeenCalledWith({
    reference: "ref",
    trajectory: "pred",
    startCell: "c1",
  });
  expect(screen.getByRole("status").textContent).toContain("0.750");
  runBenchmark.mockRejectedValue(new Error("undefined correlation"));
  fireEvent.click(screen.getByRole("button", { name: "Run pseudotime benchmark" }));
  await waitFor(() =>
    expect(screen.getByRole("alert").textContent).toContain("undefined correlation"),
  );
  expect(complete).toHaveBeenCalledTimes(1);
});
