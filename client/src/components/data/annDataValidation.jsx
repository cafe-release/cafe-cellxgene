import React, { useEffect, useRef, useState } from "react";
import { CardSection } from "../common";

/** No Danfo import or data request until explicitly requested. */
export default function AnnDataValidation({ adapter }) {
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  const read = async () => {
    setLoading(true);
    setError("");
    setResult(null);
    try {
      const { loadValidation } = await import("./loadAnnDataValidation");
      const value = await loadValidation({ adapter });
      if (active.current) setResult(value);
    } catch (err) {
      if (active.current) setError(err.message || "Validation failed");
    } finally {
      if (active.current) setLoading(false);
    }
  };
  const rows = result
    ? result.annotation.index.slice(0, 5).map((id, i) => ({
        id,
        value: result.annotation.values[i],
      }))
    : [];
  return (
    <CardSection title="AnnData-Web validation" defaultOpen={false}>
      <p className="cafe-note">
        Read-only example: one annotation column and one stored trajectory. No inference or file
        writes.
      </p>
      <button type="button" className="cafe-btn" onClick={read} disabled={loading}>
        {loading ? "Reading..." : "Read annotation + trajectory"}
      </button>
      {error && <div className="cafe-error">{error}</div>}
      {result && (
        <div>
          <p>
            Shape: {result.adata.shape.join(" × ")} | Obs: {result.column} | Trajectory:{" "}
            {result.trajectoryName}
          </p>
          <table className="cafe-table">
            <thead>
              <tr>
                <th>Cell ID</th>
                <th>{result.column}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ id, value }) => (
                <tr key={id}>
                  <td>{id}</td>
                  <td>{String(value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <pre className="cafe-json-block">
            {JSON.stringify(
              {
                trajectory: result.trajectoryName,
                keys: Object.keys(result.trajectory),
                layouts: Object.keys(result.trajectory.trajectory_embedding || {}),
                metrics: result.trajectory.metric_dict || {},
              },
              null,
              2,
            )}
          </pre>
        </div>
      )}
    </CardSection>
  );
}
