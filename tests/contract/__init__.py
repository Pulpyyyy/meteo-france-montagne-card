"""Contract bench against faizpuru/ha-meteofrance-montagne.

It downloads a release of the integration the card reads, builds the attributes
of its sensors from our recorded bulletins with its own code, and compares them
with the output frozen for the supported version, in `reference/`.

`python -m tests.contract`, and docs/upstream-releases.md.
"""
