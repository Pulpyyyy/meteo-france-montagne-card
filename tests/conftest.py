"""Shared helpers of the tests: the recorded bulletins of `fixtures/`."""

from __future__ import annotations

from pathlib import Path

import pytest

FIXTURES = Path(__file__).parent / "fixtures"


def load_fixture(name: str) -> bytes:
    """The raw bytes of a recorded answer, as the API sent them."""
    return (FIXTURES / name).read_bytes()


@pytest.fixture
def fixture_bytes():
    """`fixture_bytes(name)`: a recorded answer."""
    return load_fixture
