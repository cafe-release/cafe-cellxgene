from __future__ import annotations

import os
import threading
import time
import uuid
from collections import deque
from contextlib import contextmanager
from typing import Any, Deque, Dict, List

from flask import g, request

_MAX_EVENTS = 500
_LOCK = threading.Lock()
_EVENTS: Deque[Dict[str, Any]] = deque(maxlen=_MAX_EVENTS)
_IN_FLIGHT: Dict[str, Dict[str, Any]] = {}


def is_perf_monitor_enabled() -> bool:
    return str(os.environ.get("CAFE_PERF_MONITOR", "")).strip().lower() in {"1", "true", "yes", "on"}


def should_trace_request() -> bool:
    if not is_perf_monitor_enabled():
        return False
    path = request.path or ""
    return path.startswith("/api/cafe/") and not path.startswith("/api/cafe/debug/perf")


def start_request_trace() -> None:
    if not should_trace_request():
        return
    request_id = uuid.uuid4().hex[:12]
    started_at = time.perf_counter()
    trace = {
        "requestId": request_id,
        "method": request.method,
        "path": request.path,
        "query": {key: request.args.get(key) for key in sorted(request.args.keys())},
        "startedAt": time.time(),
        "startedPerf": started_at,
        "stages": [],
    }
    g.cafe_perf_trace = trace
    with _LOCK:
        _IN_FLIGHT[request_id] = {
            "requestId": request_id,
            "method": trace["method"],
            "path": trace["path"],
            "query": trace["query"],
            "startedAt": trace["startedAt"],
            "_startedPerf": started_at,
            "elapsedMs": 0.0,
        }


def finish_request_trace(response=None, error: Exception | None = None):
    trace = getattr(g, "cafe_perf_trace", None)
    if not trace:
        return response

    now_perf = time.perf_counter()
    duration_ms = round((now_perf - trace["startedPerf"]) * 1000, 3)
    status_code = int(getattr(response, "status_code", 500) or 500)
    response_bytes = _response_size(response)
    event = {
        "requestId": trace["requestId"],
        "method": trace["method"],
        "path": trace["path"],
        "route": f"{trace['method']} {trace['path']}",
        "query": trace["query"],
        "statusCode": status_code,
        "durationMs": duration_ms,
        "responseBytes": response_bytes,
        "startedAt": trace["startedAt"],
        "endedAt": time.time(),
        "error": str(error or ""),
        "stages": list(trace.get("stages", [])),
    }
    with _LOCK:
        _IN_FLIGHT.pop(trace["requestId"], None)
        _EVENTS.append(event)
    g.pop("cafe_perf_trace", None)
    return response


def mark_request_error(error: Exception) -> None:
    trace = getattr(g, "cafe_perf_trace", None)
    if trace is not None:
        trace["error"] = str(error)


@contextmanager
def perf_stage(name: str):
    trace = getattr(g, "cafe_perf_trace", None)
    if not trace:
        yield
        return
    started = time.perf_counter()
    error = ""
    try:
        yield
    except Exception as exc:
        error = str(exc)
        raise
    finally:
        trace.setdefault("stages", []).append(
            {
                "name": str(name),
                "durationMs": round((time.perf_counter() - started) * 1000, 3),
                "error": error,
            }
        )


def reset_perf_events() -> None:
    with _LOCK:
        _EVENTS.clear()
        _IN_FLIGHT.clear()
    g.pop("cafe_perf_trace", None)


def perf_events_payload(limit: int = 200) -> Dict[str, Any]:
    with _LOCK:
        events = list(_EVENTS)[-max(1, min(int(limit or 200), _MAX_EVENTS)) :]
        in_flight = list(_IN_FLIGHT.values())
    now = time.perf_counter()
    for item in in_flight:
        started = float(item.pop("_startedPerf", now)) if "_startedPerf" in item else now
        item["elapsedMs"] = round((now - started) * 1000, 3)
    return {"enabled": is_perf_monitor_enabled(), "events": events, "inFlight": in_flight}


def perf_summary_payload() -> Dict[str, Any]:
    with _LOCK:
        events = list(_EVENTS)
        in_flight = list(_IN_FLIGHT.values())
    routes: Dict[str, List[float]] = {}
    errors: Dict[str, int] = {}
    for event in events:
        route = event["route"]
        routes.setdefault(route, []).append(float(event["durationMs"]))
        if event.get("statusCode", 0) >= 500 or event.get("error"):
            errors[route] = errors.get(route, 0) + 1

    route_stats = {
        route: _duration_stats(values, errors.get(route, 0))
        for route, values in sorted(routes.items(), key=lambda item: max(item[1]), reverse=True)
    }
    all_durations = [float(event["durationMs"]) for event in events]
    return {
        "enabled": is_perf_monitor_enabled(),
        "totals": _duration_stats(all_durations, sum(errors.values())),
        "routes": route_stats,
        "slowest": sorted(events, key=lambda item: item["durationMs"], reverse=True)[:20],
        "inFlight": in_flight,
        "capacity": _MAX_EVENTS,
    }


def _duration_stats(values: List[float], error_count: int) -> Dict[str, Any]:
    if not values:
        return {"count": 0, "avgMs": 0, "p50Ms": 0, "p95Ms": 0, "maxMs": 0, "errorCount": error_count}
    ordered = sorted(values)
    return {
        "count": len(values),
        "avgMs": round(sum(values) / len(values), 3),
        "p50Ms": round(_percentile(ordered, 50), 3),
        "p95Ms": round(_percentile(ordered, 95), 3),
        "maxMs": round(max(ordered), 3),
        "errorCount": error_count,
    }


def _percentile(ordered_values: List[float], percentile: int) -> float:
    if not ordered_values:
        return 0.0
    index = int(round((len(ordered_values) - 1) * percentile / 100))
    return ordered_values[max(0, min(index, len(ordered_values) - 1))]


def _response_size(response) -> int:
    if response is None:
        return 0
    if getattr(response, "content_length", None) is not None:
        return int(response.content_length or 0)
    try:
        return len(response.get_data())
    except Exception:
        return 0
