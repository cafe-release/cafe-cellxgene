import React from "react";

import {
  fetchPerfEvents,
  fetchPerfSummary,
  getClientPerfEvents,
  resetPerfMetrics,
} from "../../lib/api";
import { CardSection, EmptyState } from "../common";

function formatMs(value) {
  const number = Number(value || 0);
  return `${number.toFixed(number >= 100 ? 0 : 1)} ms`;
}

class Perf extends React.Component {
  constructor(props) {
    super(props);
    this.state = { summary: null, events: null, loading: true, error: "" };
    this._cancelled = false;
    this._timer = null;
  }

  componentDidMount() {
    this._load();
    this._timer = setInterval(() => this._load({ quiet: true }), 1000);
  }

  componentWillUnmount() {
    this._cancelled = true;
    if (this._timer) clearInterval(this._timer);
  }

  async _load({ quiet = false } = {}) {
    if (!quiet) this.setState({ loading: true, error: "" });
    try {
      const [summary, events] = await Promise.all([fetchPerfSummary(), fetchPerfEvents()]);
      if (!this._cancelled) this.setState({ summary, events, loading: false, error: "" });
    } catch (err) {
      if (!this._cancelled)
        this.setState({
          error: err?.message || "Failed to load API performance data",
          loading: false,
        });
    }
  }

  _reset = async () => {
    await resetPerfMetrics();
    if (!this._cancelled) this.setState({ summary: null, events: null });
    this._load();
  };

  render() {
    const { summary, events, loading, error } = this.state;
    if (loading && !summary) return <div className="cafe-loading">Loading API performance...</div>;
    if (error) return <div className="cafe-error">{error}</div>;

    const routes = Object.entries(summary?.routes || {});
    const slowest = summary?.slowest || [];
    const inFlight = events?.inFlight || [];
    const clientEvents = getClientPerfEvents().slice(-20).reverse();

    return (
      <div>
        <div className="cafe-switch-row" style={{ marginBottom: 10 }}>
          <button type="button" className="cafe-btn" onClick={() => this._load()}>
            Refresh
          </button>
          <button type="button" className="cafe-btn" onClick={this._reset}>
            Reset
          </button>
        </div>

        <CardSection title="API Summary" defaultOpen badge={`${summary?.totals?.count || 0} calls`}>
          <div className="cafe-perf-kpis">
            <div>
              <strong>Total</strong>
              <span>{summary?.totals?.count || 0}</span>
            </div>
            <div>
              <strong>Avg</strong>
              <span>{formatMs(summary?.totals?.avgMs)}</span>
            </div>
            <div>
              <strong>P95</strong>
              <span>{formatMs(summary?.totals?.p95Ms)}</span>
            </div>
            <div>
              <strong>Max</strong>
              <span>{formatMs(summary?.totals?.maxMs)}</span>
            </div>
            <div>
              <strong>In Flight</strong>
              <span>{inFlight.length}</span>
            </div>
          </div>
        </CardSection>

        <CardSection title="Route Ranking" defaultOpen badge={`${routes.length} routes`}>
          {!routes.length ? (
            <EmptyState>No API calls recorded yet.</EmptyState>
          ) : (
            <div className="cafe-table-wrap">
              <table className="cafe-table">
                <thead>
                  <tr>
                    <th>Route</th>
                    <th>Count</th>
                    <th>Avg</th>
                    <th>P95</th>
                    <th>Max</th>
                    <th>Errors</th>
                  </tr>
                </thead>
                <tbody>
                  {routes.map(([route, stats]) => (
                    <tr key={route}>
                      <td>{route}</td>
                      <td>{stats.count}</td>
                      <td>{formatMs(stats.avgMs)}</td>
                      <td>{formatMs(stats.p95Ms)}</td>
                      <td>{formatMs(stats.maxMs)}</td>
                      <td>{stats.errorCount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardSection>

        <CardSection title="Slow Requests" defaultOpen={false} badge={`${slowest.length} samples`}>
          {!slowest.length ? (
            <EmptyState>No slow request samples yet.</EmptyState>
          ) : (
            <div className="cafe-table-wrap">
              <table className="cafe-table">
                <thead>
                  <tr>
                    <th>API</th>
                    <th>Status</th>
                    <th>Duration</th>
                    <th>Stages</th>
                  </tr>
                </thead>
                <tbody>
                  {slowest.map((event) => (
                    <tr key={event.requestId}>
                      <td>
                        {event.method} {event.path}
                      </td>
                      <td>{event.statusCode}</td>
                      <td>{formatMs(event.durationMs)}</td>
                      <td>
                        {(event.stages || [])
                          .map((stage) => `${stage.name}: ${formatMs(stage.durationMs)}`)
                          .join(" | ") || "n/a"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardSection>

        <CardSection
          title="Browser Calls"
          defaultOpen={false}
          badge={`${clientEvents.length} samples`}
        >
          {!clientEvents.length ? (
            <EmptyState>No browser-side API timings yet.</EmptyState>
          ) : (
            <div className="cafe-table-wrap">
              <table className="cafe-table">
                <thead>
                  <tr>
                    <th>API</th>
                    <th>Status</th>
                    <th>Duration</th>
                  </tr>
                </thead>
                <tbody>
                  {clientEvents.map((event, index) => (
                    <tr key={`${event.method}-${event.path}-${event.endedAt}-${index}`}>
                      <td>
                        {event.method} {event.path}
                      </td>
                      <td>{event.status}</td>
                      <td>{formatMs(event.durationMs)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardSection>
      </div>
    );
  }
}

export default Perf;
