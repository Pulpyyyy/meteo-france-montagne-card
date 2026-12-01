"""The contract bench against the latest release of the integration.

Left out of the suite: `python -m pytest -m contract` runs it, and it executes
the code it downloads. Skipped without a network, so the weekly workflow runs
`python -m tests.contract` instead, which fails then.
"""

from __future__ import annotations

import pytest

from .contract import bench, upstream


@pytest.mark.contract
def test_latest_release_keeps_the_contract() -> None:
    try:
        changed, report = bench.check()
    except upstream.NetworkError as error:
        pytest.skip(f"no network: {error}")
    assert not changed, report
