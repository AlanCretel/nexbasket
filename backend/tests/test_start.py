"""nexbasket starts as in production, with its background on: the tests of the rest switch it off
(``NEXBASKET_DISABLE_BACKGROUND``), so a mistake that only shows with it on (a module naming a function at import before
it is defined) would pass them all. A fresh process on a throwaway data folder, without the network."""

from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]

START = """
from fastapi.testclient import TestClient

from app.main import app

with TestClient(app) as client:
    answer = client.get("/api/health")
    assert answer.status_code == 200, answer.text
print("started")
"""


def test_nexbasket_starts_with_its_background_on(tmp_path: Path) -> None:
    # The mounted data folder of a fresh installation, empty.
    (tmp_path / "data").mkdir()
    environment = {key: value for key, value in os.environ.items() if not key.startswith("NEXBASKET_")}
    # Set, not removed: a value in the environment wins over a .env file.
    environment |= {
        "PYTHONPATH": str(BACKEND),
        "NEXBASKET_DATA_DIR": str(tmp_path / "data"),
        "NEXBASKET_DISABLE_BACKGROUND": "0",
        "NEXBASKET_FRONTEND_DIST": str(tmp_path / "no-frontend"),
        "NEXBASKET_LOCALES_DIR": str(tmp_path / "data" / "locales"),
        # No call leaves the machine: the update check goes to a closed port.
        "NEXBASKET_UPDATE_URL": "http://127.0.0.1:9/releases/latest",
        "NEXBASKET_SECRET_KEY": "test-secret-key-for-the-start-only",
        "NEXBASKET_LOG_LEVEL": "",
    }
    done = subprocess.run([sys.executable, "-c", START], cwd=tmp_path, env=environment, capture_output=True,
                          text=True, timeout=120, check=False)
    assert done.returncode == 0, done.stderr[-3000:]
    assert "started" in done.stdout
