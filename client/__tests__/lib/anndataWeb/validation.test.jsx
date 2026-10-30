import { AnnData } from "../../../src/lib/anndataWeb";
import { createCafeAdapter } from "../../../src/lib/anndataWeb/adapters/cafe";
import { loadValidation } from "../../../src/components/data/loadAnnDataValidation";
import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import AnnDataValidation from "../../../src/components/data/annDataValidation";
import cafeStore from "../../../src/lib/cafeStore";

jest.mock("plotly.js-dist-min", () => ({}));

function transport() {
  const calls = [];
  const request = async (path, options) => {
    calls.push([path, options]);
    if (path === "/metadata")
      return {
        datasetId: "real-contract",
        revision: "1",
        shape: [2, 1],
        obsNames: ["c2", "c1"],
        varNames: ["g1"],
        obs: ["clusters"],
        var: [],
        obsm: [],
        trajectories: ["ref"],
      };
    const query = JSON.parse(options.body);
    if (query.field === "obs") return { index: ["c1", "c2"], values: ["Beta", "Alpha"] };
    if (query.field === "uns")
      return { metric_dict: { correlation: 0.9 }, trajectory_embedding: { X_umap: {} } };
    throw new Error("Unexpected read");
  };
  return { request, calls };
}
test("validation uses the Cafe adapter to read only one annotation and one trajectory", async () => {
  const { request, calls } = transport();
  const result = await loadValidation({ adapter: createCafeAdapter({ request }) });
  expect(result.adata).toBeInstanceOf(AnnData);
  expect(result.column).toBe("clusters");
  expect((await result.adata.obs["clusters"]).values).toEqual(["Alpha", "Beta"]);
  expect(cafeStore.getState().annData.obs.clusters).toEqual(["Alpha", "Beta"]);
  expect(
    cafeStore.getState().annData.uns.cafe.trajectory_history_dict.ref.metric_dict.correlation,
  ).toBe(0.9);
  expect(result.trajectory.metric_dict.correlation).toBe(0.9);
  expect(calls).toHaveLength(3);
  expect(JSON.parse(calls[2][1].body).revision).toBe("1");
});
test("Data-page validation is manual and renders annotation plus trajectory", async () => {
  const { request, calls } = transport();
  render(<AnnDataValidation adapter={createCafeAdapter({ request })} />);
  expect(calls).toHaveLength(0);
  fireEvent.click(screen.getByRole("heading", { name: "AnnData-Web validation" }));
  fireEvent.click(screen.getByRole("button", { name: "Read annotation + trajectory" }));
  await screen.findByText("Alpha");
  expect(screen.getByText("Beta")).toBeTruthy();
  expect(screen.getByText(/correlation/)).toBeTruthy();
  expect(calls).toHaveLength(3);
});
