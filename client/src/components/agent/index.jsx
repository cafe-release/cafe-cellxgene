import React from "react";
import { connect } from "react-redux";

import { CardSection } from "../common";
import { queryAgent } from "../../lib/api";

const ANALYSIS_TEMPLATES = [
  {
    id: "trajectory_overview",
    label: "Trajectory Overview",
    prompt: "Trajectory overview: show the stored structure of the selected trajectory.",
  },
  {
    id: "stored_metrics",
    label: "Stored Metrics",
    prompt: "Stored metrics: show available scores and their reference/root information.",
  },
  {
    id: "preview_limits",
    label: "Preview Limitations",
    prompt: "Preview limitations: explain what this local preview can and cannot do.",
  },
];

export class Agent extends React.Component {
  constructor(props) {
    super(props);
    this.state = { messages: [], input: "", sending: false, error: "" };
    this._msgEnd = React.createRef();
  }

  componentWillUnmount() {
    this._cancelled = true;
    this._controller?.abort();
  }

  _scrollToBottom() {
    this._msgEnd.current?.scrollIntoView?.({ behavior: "smooth" });
  }

  _sendMessage = async (text) => {
    const content = String(text || this.state.input).trim();
    if (!content || this.state.sending) return;
    const messages = [...this.state.messages, { role: "user", content }];
    this.setState({ messages, input: "", sending: true, error: "" });
    this._scrollToBottom();
    try {
      this._controller = new AbortController();
      const data = await queryAgent(
        {
          query: content,
          trajectory: this.props.trajectory || "",
          layout: this.props.layout || "",
          mode: "local",
        },
        { signal: this._controller.signal },
      );
      if (this._cancelled) return;
      this.setState(
        (prev) => ({
          messages: [
            ...prev.messages,
            {
              role: "assistant",
              content: data.response,
              mode: data.mode,
              source: data.source,
              selection: data.context?.selection,
              warning: data.warning,
            },
          ],
          sending: false,
        }),
        () => this._scrollToBottom(),
      );
    } catch (err) {
      if (!this._cancelled)
        this.setState({
          error: err.response?.data?.message || err.message || "Agent request failed",
          sending: false,
        });
    }
  };

  _handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      this._sendMessage();
    }
  };

  render() {
    const { messages, input, sending, error } = this.state;
    return (
      <div className="cafe-agent">
        <div className="cafe-note">
          Local preview only — not a reasoning agent. No external model requests. Current selection:{" "}
          {this.props.trajectory || "none"} / {this.props.layout || "none"}.
        </div>
        {error && (
          <div className="cafe-error" role="alert">
            {error}
          </div>
        )}
        <CardSection
          title="Agent · Local Preview"
          defaultOpen
          badge={`${messages.length} messages`}
          className="cafe-agent-chat"
        >
          <div className="cafe-agent-templates">
            {ANALYSIS_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                className="cafe-chip-btn"
                disabled={sending}
                onClick={() => this._sendMessage(tpl.prompt)}
              >
                {tpl.label}
              </button>
            ))}
          </div>
          <div className="cafe-agent-messages">
            {!messages.length && (
              <div className="cafe-note" style={{ textAlign: "center", padding: "20px 0" }}>
                Choose a stored-data view below. This preview does not infer biology or execute
                analysis.
              </div>
            )}
            {messages.map((msg, i) => (
              <div key={i} className={`cafe-agent-msg cafe-agent-msg-${msg.role}`}>
                <div className="cafe-agent-msg-role">
                  {msg.role === "user" ? "You" : "Cafe Agent"}
                </div>
                {msg.source && (
                  <div className="cafe-note">
                    {msg.mode} · {msg.source} · {msg.selection?.trajectory} /{" "}
                    {msg.selection?.layout}
                  </div>
                )}
                {msg.warning && <div role="status">{msg.warning}</div>}
                <div className="cafe-agent-msg-content" style={{ whiteSpace: "pre-wrap" }}>
                  {msg.content}
                </div>
              </div>
            ))}
            {sending && (
              <div className="cafe-agent-msg cafe-agent-msg-assistant">
                <div className="cafe-agent-msg-role">Cafe Agent</div>
                <div className="cafe-agent-msg-content">
                  <span className="cafe-agent-typing">Reading local data...</span>
                </div>
              </div>
            )}
            <div ref={this._msgEnd} />
          </div>
          <div className="cafe-agent-input-row">
            <input
              type="text"
              className="cafe-agent-input"
              value={input}
              onChange={(e) => this.setState({ input: e.target.value })}
              onKeyDown={this._handleKeyDown}
              placeholder="Ask for stored facts or preview limitations..."
              maxLength={4000}
              disabled={sending}
            />
            <button
              type="button"
              className="cafe-btn cafe-btn-primary"
              onClick={() => this._sendMessage()}
              disabled={sending || !input.trim()}
            >
              Send
            </button>
          </div>
        </CardSection>
      </div>
    );
  }
}

const mapState = (state) => ({
  trajectory: state.trajectory?.trajectoryName || "",
  layout: state.cellxgene?.layoutChoice?.current || "",
});

export default connect(mapState)(Agent);
