"""`python -m tests.contract`: run the bench.

Exit code 0: same contract. 1: it changed. 2: the bench could not run (network,
or their code no longer loads the way the bench loads it).

It runs the code of the release it downloads.
"""

from __future__ import annotations

import argparse
from pathlib import Path
import sys
import traceback

from . import bench, upstream


def main() -> int:
    parser = argparse.ArgumentParser(prog="python -m tests.contract")
    parser.add_argument("--version", help="release to test (default: the latest)")
    parser.add_argument(
        "--against", help="reference to compare with (default: the newest)"
    )
    parser.add_argument("--report", type=Path, help="also write the report here")
    parser.add_argument(
        "--freeze", action="store_true",
        help="write the output of the release in reference/, without comparing",
    )
    options = parser.parse_args()

    try:
        if options.freeze:
            result, _ = bench.run(options.version)
            path = bench.reference_path(result["integration"])
            bench.write_reference(path, result)
            code, text = 0, f"Reference written: {path}\n"
        else:
            changed, text = bench.check(options.version, options.against)
            code = int(changed)
    except Exception as error:  # every failure must end in a report
        code = 2
        cause = (
            "GitHub or PyPI did not answer: run it again later."
            if isinstance(error, upstream.NetworkError)
            else "If their release is built differently from the one the bench "
            "knows, check it by hand: see docs/upstream-releases.md."
        )
        text = (
            "# Contract bench\n\n"
            f"- Release asked for: {options.version or 'the latest'}\n\n"
            "⚠️ **The bench could not run:** the contract was not checked. "
            f"{cause}\n\n"
            f"`{type(error).__name__}`\n\n```\n{error}\n```\n"
        )
        traceback.print_exc()

    if options.report:
        options.report.write_text(text, encoding="utf-8", newline="\n")
    # A Windows console may not print the whole of the report.
    sys.stdout.reconfigure(errors="replace")
    print(text)
    return code


if __name__ == "__main__":
    sys.exit(main())
