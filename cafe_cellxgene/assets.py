from __future__ import annotations

from pathlib import Path


def packaged_assets_root() -> Path:
    """Return the runtime assets bundled inside the installed wheel."""

    return Path(__file__).resolve().parent / "assets"
