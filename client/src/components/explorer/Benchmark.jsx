import React, { useEffect, useState } from "react";
import { runBenchmark } from "../../lib/api";

import { CardSection } from "../common";

function formatMetricValue(value) {
  if (value === null || value === undefined || value === "") return "n/a";
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return "n/a";
    return Math.abs(value) >= 100 ? value.toFixed(2) : value.toFixed(3);
  }
  return String(value);
}

export default function Benchmark({
  metricKeys,
  rows,
  trajectoryIds = [],
  onComplete,
  searchText,
  sortMetric,
  sortDirection,
  onSearchTextChange,
  onSortMetricChange,
  onSortDirectionChange,
}) {
  const [reference, setReference] = useState("ref");
  const [trajectory, setTrajectory] = useState("");
  const [startCell, setStartCell] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const idsKey = trajectoryIds.join("\n");
  useEffect(() => {
    if (!trajectoryIds.includes(reference)) setReference(trajectoryIds[0] || "");
    if (!trajectoryIds.includes(trajectory) || trajectory === reference) {
      setTrajectory(trajectoryIds.find((id) => id !== reference) || "");
    }
  }, [idsKey, reference]);
  async function run() {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await runBenchmark({ reference, trajectory, startCell: startCell.trim() });
      await onComplete?.();
      setMessage(
        `${result.trajectory} vs ${result.reference}: ${result.metric} = ${result.score.toFixed(3)}`,
      );
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Benchmark failed");
    } finally {
      setBusy(false);
    }
  }
  return (
    <CardSection title="Benchmark" defaultOpen badge={`${rows.length} rows`}>
      <div className="cafe-explorer-toolbar">
        <div className="cafe-field">
          <label htmlFor="benchmark-reference">Reference trajectory</label>
          <select
            id="benchmark-reference"
            value={reference}
            disabled={busy}
            onChange={(e) => setReference(e.target.value)}
          >
            {trajectoryIds.map((id) => (
              <option key={id} value={id}>
                {id}
              </option>
            ))}
          </select>
        </div>
        <div className="cafe-field">
          <label htmlFor="benchmark-candidate">Candidate trajectory</label>
          <select
            id="benchmark-candidate"
            value={trajectory}
            disabled={busy}
            onChange={(e) => setTrajectory(e.target.value)}
          >
            {trajectoryIds
              .filter((id) => id !== reference)
              .map((id) => (
                <option key={id} value={id}>
                  {id}
                </option>
              ))}
          </select>
        </div>
        <div className="cafe-field">
          <label htmlFor="benchmark-start">Start cell</label>
          <input
            id="benchmark-start"
            value={startCell}
            disabled={busy}
            placeholder="Shared root cell ID"
            onChange={(e) => setStartCell(e.target.value)}
          />
        </div>
        <button
          className="cafe-btn"
          type="button"
          disabled={
            busy || !reference || !trajectory || reference === trajectory || !startCell.trim()
          }
          onClick={run}
        >
          {busy ? "Computing..." : "Run pseudotime benchmark"}
        </button>
      </div>
      <div className="cafe-note">
        Spearman correlation of pseudotime using the same start cell. Scores apply only to the
        chosen reference and root; they are not an overall method ranking.
      </div>
      {message && <div role="status">{message}</div>}
      {error && (
        <div role="alert" className="cafe-error">
          {error}
        </div>
      )}
      {!rows.length ? (
        <div className="cafe-note">No benchmark metrics found in current trajectory history.</div>
      ) : (
        <div>
          <div className="cafe-explorer-toolbar">
            <div className="cafe-field">
              <label htmlFor="explorer-search">Search trajectory</label>
              <input
                id="explorer-search"
                type="text"
                value={searchText}
                onChange={(e) => onSearchTextChange(e.target.value)}
                placeholder="Filter by trajectory id"
              />
            </div>
            <div className="cafe-field">
              <label htmlFor="explorer-sort">Sort by</label>
              <select
                id="explorer-sort"
                value={sortMetric || "id"}
                onChange={(e) => onSortMetricChange(e.target.value)}
              >
                <option value="id">id</option>
                {metricKeys.map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
            </div>
            <div className="cafe-field">
              <label htmlFor="explorer-direction">Direction</label>
              <select
                id="explorer-direction"
                value={sortDirection}
                onChange={(e) => onSortDirectionChange(e.target.value)}
              >
                <option value="desc">desc</option>
                <option value="asc">asc</option>
              </select>
            </div>
          </div>
          <div className="cafe-table-wrap">
            <table className="cafe-table">
              <thead>
                <tr>
                  <th>ID</th>
                  {metricKeys.map((k) => (
                    <th key={k}>{k}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td>{row.id}</td>
                    {metricKeys.map((k) => (
                      <td key={`${row.id}-${k}`}>
                        {formatMetricValue(row[k])}
                        {row.provenance?.[k] && (
                          <div className="cafe-note">
                            ref: {row.provenance[k].reference}; root: {row.provenance[k].startCell}
                          </div>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </CardSection>
  );
}
