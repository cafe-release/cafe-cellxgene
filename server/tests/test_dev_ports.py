import subprocess
import os
from pathlib import Path

import pytest


DEV_SCRIPT = Path(__file__).resolve().parents[2] / "scripts" / "dev.sh"


@pytest.mark.parametrize("previous_port", [3000, 3100])
def test_dev_template_uses_selected_port_without_duplicate_scripts(tmp_path, previous_port):
    template = tmp_path / "index.html"
    template.write_text(
        f'<head><script defer src="http://localhost:{previous_port}/static/js/bundle.js"></script>'
        f'<link href="http://localhost:{previous_port}/static/main.css" rel="stylesheet"></head><body></body>',
        encoding="utf-8",
    )
    command = [
        "bash",
        "-c",
        'source "$1"; patch_backend_template_for_dev_bundle "$2" "$3"',
        "bash",
        str(DEV_SCRIPT),
        str(template),
        "3100",
    ]
    subprocess.run(command, check=True, capture_output=True, text=True)
    subprocess.run(command, check=True, capture_output=True, text=True)
    content = template.read_text(encoding="utf-8")
    assert "http://localhost:3100/static/js/bundle.js" in content
    assert "http://localhost:3100/static/main.css" in content
    assert "localhost:3000/" not in content
    assert content.count("static/js/bundle.js") == 1


@pytest.mark.parametrize("options", [None, "--verbose --debug"])
def test_dev_backend_overrides_hosts_single_threaded_default(options):
    env = os.environ.copy()
    env.pop("CELLXGENE_SERVER_OPTIONS", None)
    if options is not None:
        env["CELLXGENE_SERVER_OPTIONS"] = options
    result = subprocess.run(
        [
            "bash",
            "-c",
            'source "$1"; conda() { printf "%s\\n" "$@"; }; run_dev_backend cellxgene_cafe',
            "bash",
            str(DEV_SCRIPT),
        ],
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )
    assert result.returncode == 0, result.stderr
    assert result.stdout.splitlines() == [
        "run",
        "--live-stream",
        "-n",
        "cellxgene_cafe",
        "make",
        "start-server",
        "CXG_OPTIONS=" + (options if options is not None else "--verbose"),
    ]
