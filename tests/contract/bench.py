"""The whole bench: download, build the sensors, compare."""

from __future__ import annotations

import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

from . import upstream
from .bulletins import write_bulletins
from .compare import Comparison, compare, report
from .reader import read_with_the_card

PRODUCE = Path(__file__).parent / "produce.py"
REFERENCES = Path(__file__).parent / "reference"
# What a process needs to start; nothing else of the environment, which may hold
# tokens, is given to the downloaded code.
KEPT_ENVIRONMENT = ("PATH", "SYSTEMROOT", "TEMP", "TMP", "TMPDIR", "LANG")


class BenchError(Exception):
    """Their code could not be run as the bench runs it."""


def _version_order(path: Path) -> list[tuple[int, str]]:
    return [
        (int(part), "") if part.isdigit() else (-1, part)
        for part in path.stem.split(".")
    ]


def reference_path(version: str | None = None) -> Path:
    """The frozen output of `version`, of the newest supported one without it."""
    if version:
        return REFERENCES / f"{version}.json"
    return max(REFERENCES.glob("*.json"), key=_version_order)


def load_reference(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def write_reference(path: Path, result: dict) -> None:
    path.parent.mkdir(exist_ok=True)
    path.write_text(
        json.dumps(result, ensure_ascii=False, indent=1) + "\n",
        encoding="utf-8", newline="\n",
    )


def run_release(release: upstream.Release, folder: Path) -> dict:
    """The output of `produce` for a downloaded release, in its own process."""
    write_bulletins(folder / "bulletins")
    output = folder / "output.json"
    done = subprocess.run(
        [
            sys.executable, "-I", str(PRODUCE), str(release.integration),
            str(release.library), str(folder / "bulletins"), str(output),
        ],
        cwd=folder,
        env={k: os.environ[k] for k in KEPT_ENVIRONMENT if k in os.environ},
        capture_output=True,
        encoding="utf-8",
        errors="replace",
        timeout=300,
        check=False,
    )
    if done.returncode != 0:
        raise BenchError(
            f"release {release.version}, library {release.library_version}\n"
            f"{done.stderr.strip()}"
        )
    return {
        "integration": release.version,
        "library": release.library_version,
        **json.loads(output.read_text(encoding="utf-8")),
    }


def run(version: str | None = None) -> tuple[dict, upstream.Release]:
    """Download a release (the latest without `version`) and run it."""
    with tempfile.TemporaryDirectory(prefix="contract-") as name:
        folder = Path(name)
        release = upstream.download(folder / "download", version)
        return run_release(release, folder), release


def compare_with(reference: dict, result: dict) -> Comparison:
    return compare(
        reference, result, read_with_the_card(reference), read_with_the_card(result)
    )


def describe(reference: dict, result: dict, release: upstream.Release) -> list[str]:
    lines = [
        f"- Release tested: **{result['integration']}**, "
        f"library {result['library']}",
        f"- Reference: {reference['integration']}, library {reference['library']}",
        f"- Bulletins: {len(result['bulletins'])}",
    ]
    if release.other_requirements:
        lines.append(
            "- Other requirements, not installed: "
            + ", ".join(release.other_requirements)
        )
    return lines


def check(version: str | None = None, against: str | None = None) -> tuple[bool, str]:
    """`(whether the contract changed, the report)`."""
    reference = load_reference(reference_path(against))
    result, release = run(version)
    comparison = compare_with(reference, result)
    return comparison.broken, report(comparison, describe(reference, result, release))
