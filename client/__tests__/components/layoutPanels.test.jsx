import "@testing-library/jest-dom";
import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Provider } from "react-redux";

import Data from "../../src/components/data";
import Explorer from "../../src/components/explorer";
import Method from "../../src/components/method";
import Plot from "../../src/components/plot";
import Agent from "../../src/components/agent";
import {
  fetchCafeCache,
  fetchDataSummary,
  fetchExplorerSummary,
  fetchMethodCatalog,
  submitMethodJob,
} from "../__mocks__/api";

jest.mock("../../src/lib/api", () => require("../__mocks__/api"));

jest.mock("../../src/components/plot/DynamicPanel", () => () => <div>Dynamics</div>);
jest.mock("../../src/components/plot/StaticPanel", () => () => <div>Static</div>);

function renderWithStore(ui, overrides = {}) {
  const state = {
    context: { manifest: { version: "test" } },
    trajectory: {
      trajectoryName: "ref",
      available: ["ref"],
      trajectoryType: "milestone",
      showTrajectory: true,
    },
    cellxgene: { layoutChoice: { current: "umap" } },
    ...overrides,
  };
  const store = {
    getState: () => state,
    subscribe: () => () => {},
    dispatch: jest.fn(),
  };
  return render(<Provider store={store}>{ui}</Provider>);
}

describe("module layout panels", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("does not render the Plot Current Selection panel", () => {
    renderWithStore(<Plot />);
    expect(screen.queryByText("Current Selection")).not.toBeInTheDocument();
    expect(screen.getByText("Dynamics")).toBeInTheDocument();
    expect(screen.getByText("Static")).toBeInTheDocument();
  });

  it("does not render the Data Dataset Overview panel", async () => {
    fetchDataSummary.mockResolvedValue({
      dataset: {},
      fateAnnData: {},
      trajectories: [],
      exports: {},
      embeddings: {},
      colorMappings: [],
      source: {},
    });
    fetchCafeCache.mockResolvedValue({ cacheDir: "", subdirs: {}, trajFiles: [] });

    renderWithStore(<Data />);

    await waitFor(() => expect(screen.getByText("Prior Knowledge")).toBeInTheDocument());
    expect(screen.queryByText("Dataset Overview")).not.toBeInTheDocument();
    const cards = Array.from(document.querySelectorAll(".cafe-card"));
    expect(cards[cards.length - 1]).toHaveTextContent("AnnData-Web validation");
  });

  it("renders Method sections as collapsible cards with organized parameter groups", async () => {
    fetchMethodCatalog.mockResolvedValue({
      methods: [{
        key: "slingshot",
        label: "Slingshot",
        description: "Infer lineages",
        status: "ready",
        defaultRuntime: "python",
        availableRuntimes: [{ key: "python", label: "Python" }],
        schema: [
          { name: "cluster_key", label: "Cluster key", inputKind: "text", required: true },
          { name: "allow_breaks", label: "Allow breaks", inputKind: "boolean", default: false },
        ],
      }],
    });

    renderWithStore(<Method />);

    await waitFor(() => expect(screen.getByText("Method")).toBeInTheDocument());
    const parameterCard = screen.getByText("Parameters").closest(".cafe-card");

    expect(screen.getAllByText(/[▾▸]/).length).toBeGreaterThanOrEqual(2);
    const toolbar = screen.getByRole("group", { name: "Method execution" });
    expect(within(toolbar).getByLabelText("Select method")).toBeInTheDocument();
    expect(within(toolbar).getByLabelText("Runtime")).toBeInTheDocument();
    expect(within(toolbar).getByRole("button", { name: "Submit Job" })).toBeInTheDocument();
    expect(within(parameterCard).queryByText("Runtime")).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Submit Job" })).toHaveLength(1);
    expect(within(parameterCard).getByText("Method Parameters")).toBeInTheDocument();
    expect(within(parameterCard).getByLabelText("Cluster key *")).toBeInTheDocument();
  });

  it("shows Method job progress inline after submission", async () => {
    fetchMethodCatalog.mockResolvedValue({
      methods: [{
        key: "slingshot",
        label: "Slingshot",
        defaultRuntime: "python_function",
        availableRuntimes: [{ key: "python_function", label: "Python" }],
        schema: [{ name: "cluster_key", label: "Cluster key", inputKind: "text", required: true }],
      }],
    });
    submitMethodJob.mockResolvedValue({ jobId: "job-1", status: "queued", progress: 15, message: "Queued" });

    renderWithStore(<Method />);

    await waitFor(() => expect(screen.getByLabelText("Cluster key *")).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText("Cluster key *"), { target: { value: "clusters" } });
    fireEvent.click(screen.getByRole("button", { name: "Submit Job" }));

    await waitFor(() => expect(screen.getByText("Job")).toBeInTheDocument());
    expect(submitMethodJob).toHaveBeenCalledWith({
      methodName: "slingshot",
      backendName: "python_function",
      parameters: { cluster_key: "clusters" },
    });
    const jobCard = screen.getByText("Job").closest(".cafe-card");
    expect(within(jobCard).getByText("job-1")).toBeInTheDocument();
    expect(within(jobCard).getByText(/15%/)).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows the backend Method submission message for 400 responses", async () => {
    fetchMethodCatalog.mockResolvedValue({
      methods: [{
        key: "slingshot",
        label: "Slingshot",
        defaultRuntime: "python_function",
        availableRuntimes: [{ key: "python_function", label: "Python" }],
        schema: [{ name: "cluster_key", label: "Cluster key", inputKind: "text", required: true }],
      }],
    });
    submitMethodJob.mockRejectedValue({ response: { data: { message: "methodName is required." } } });

    renderWithStore(<Method />);

    await waitFor(() => expect(screen.getByLabelText("Cluster key *")).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText("Cluster key *"), { target: { value: "clusters" } });
    fireEvent.click(screen.getByRole("button", { name: "Submit Job" }));

    await waitFor(() => expect(screen.getAllByText(/methodName is required/).length).toBeGreaterThan(0));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("shows a Method inline error when submission validation fails", async () => {
    fetchMethodCatalog.mockResolvedValue({
      methods: [{
        key: "slingshot",
        label: "Slingshot",
        defaultRuntime: "python",
        availableRuntimes: [{ key: "python", label: "Python" }],
        schema: [{ name: "cluster_key", label: "Cluster key", inputKind: "text", required: true }],
      }],
    });

    renderWithStore(<Method />);

    await waitFor(() => expect(screen.getByRole("button", { name: "Submit Job" })).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Submit Job" }));

    await waitFor(() => expect(screen.getAllByText(/Parameter 'cluster_key' is required/).length).toBeGreaterThan(0));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("renders Explorer as three compact collapsible modules without redundant overview tabs", async () => {
    fetchExplorerSummary.mockResolvedValueOnce({
      benchmark: {
        rows: [{ id: "ref", edge_flip: 1 }],
        metricKeys: ["edge_flip"],
      },
      driverGenes: {
        available: true,
        sourceKeys: ["drivers"],
        items: [{ trajectoryId: "ref", rank: 1, gene: "GATA3", score: 0.8, sourceKey: "drivers" }],
      },
      geneSelection: { matches: ["GATA3"] },
      geneTrends: {
        available: false,
        series: [],
      },
      integrations: [{ key: "grn", label: "GRN", enabled: true, itemCount: 1, message: "ready", items: [] }],
      detailDeferred: true,
    }).mockResolvedValueOnce({
      benchmark: {
        rows: [{ id: "ref", edge_flip: 1 }],
        metricKeys: ["edge_flip"],
      },
      driverGenes: {
        available: true,
        sourceKeys: ["drivers"],
        items: [{ trajectoryId: "ref", rank: 1, gene: "GATA3", score: 0.8, sourceKey: "drivers" }],
      },
      geneSelection: { matches: ["GATA3"] },
      geneTrends: {
        available: true,
        series: [{ trajectoryId: "ref", gene: "GATA3", points: [{ x: 0, y: 1 }, { x: 1, y: 2 }] }],
      },
      integrations: [{ key: "grn", label: "GRN", enabled: true, itemCount: 1, message: "ready", items: [] }],
      detailDeferred: false,
    });

    renderWithStore(<Explorer active />);

    await waitFor(() => expect(screen.getByText("Benchmark")).toBeInTheDocument());
    expect(fetchExplorerSummary).toHaveBeenNthCalledWith(1, {
      trajectory: "ref",
      layout: "umap",
      geneQuery: "",
      genes: "",
      includeHeavy: "0",
    });
    expect(fetchExplorerSummary).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Load Detailed Analysis" }));
    await waitFor(() => expect(fetchExplorerSummary).toHaveBeenNthCalledWith(2, {
      trajectory: "ref",
      layout: "umap",
      geneQuery: "",
      genes: "",
      includeHeavy: "1",
    }));
    expect(screen.queryByText("Explorer Overview")).not.toBeInTheDocument();
    expect(screen.queryByText("Explorer")).not.toBeInTheDocument();
    expect(screen.queryByText("Comparison")).not.toBeInTheDocument();
    expect(screen.queryByText("Trends")).not.toBeInTheDocument();
    expect(screen.queryByText("Drivers")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Refresh" })).not.toBeInTheDocument();
    const downstream = screen.getByText("Downstream Analysis").closest(".cafe-card");
    expect(within(downstream).getByText("Driver Gene")).toBeInTheDocument();
    expect(within(downstream).getByText("Gene Regulatory Network")).toBeInTheDocument();
    expect(within(downstream).getByText("Enrichment")).toBeInTheDocument();
    expect(within(downstream).getByText("Pathway")).toBeInTheDocument();
    expect(screen.queryByText("Integration")).not.toBeInTheDocument();
  });

  it("keeps supported local views inside the Agent Local Preview panel", () => {
    renderWithStore(<Agent />);

    expect(screen.queryByText("Analysis Templates")).not.toBeInTheDocument();
    const conversationCard = screen.getByText("Agent · Local Preview").closest(".cafe-card");
    expect(within(conversationCard).getByText("Trajectory Overview")).toBeInTheDocument();
    expect(within(conversationCard).getByText("Stored Metrics")).toBeInTheDocument();
    expect(within(conversationCard).getByText("Preview Limitations")).toBeInTheDocument();
  });
});
