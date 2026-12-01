"""Compare two outputs of the bench, and tell the differences in Markdown.

The same bulletins went in, so any difference comes from the code of the
integration or of its library.

A path is `sensor_key.state` or `sensor_key.attributes.name`, with `[]` for the
items of a list: `meteo.attributes.echeances[].vent.force_1`.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

# The most lines a section of the report lists.
LIMIT = 40


def type_name(value: Any) -> str:
    if value is None:
        return "null"
    for kind, name in (
        (bool, "bool"), (int, "int"), (float, "float"), (str, "str"),
        (list, "list"), (dict, "object"),
    ):
        if isinstance(value, kind):
            return name
    raise TypeError(type(value).__name__)


def walk(value: Any, path: str):
    """`(path, value)` for the value and everything it holds."""
    yield path, value
    if isinstance(value, dict):
        for key, item in value.items():
            yield from walk(item, f"{path}.{key}")
    elif isinstance(value, list):
        for item in value:
            yield from walk(item, f"{path}[]")


def shape(sensors: dict) -> dict[str, set[str]]:
    """The types found at each path of the sensors of one massif."""
    found: dict[str, set[str]] = {}
    for key, sensor in sensors.items():
        found[f"{key}.state"] = {type_name(sensor["state"])}
        for name, value in sensor["attributes"].items():
            for path, item in walk(value, f"{key}.attributes.{name}"):
                found.setdefault(path, set()).add(type_name(item))
    return found


@dataclass
class Change:
    """One difference of shape, with the bulletins which show it."""

    kind: str  # "appeared", "disappeared" or "retyped"
    path: str
    before: tuple[str, ...]
    after: tuple[str, ...]
    bulletins: list[str] = field(default_factory=list)


def _parents(path: str):
    while "." in path or path.endswith("[]"):
        path = path[:-2] if path.endswith("[]") else path.rsplit(".", 1)[0]
        yield path


def shape_changes(before: dict, after: dict) -> list[Change]:
    """The differences between the `bulletins` of two outputs."""
    changes: dict[tuple, Change] = {}
    for bulletin in sorted(before.keys() & after.keys()):
        old, new = shape(before[bulletin]), shape(after[bulletin])
        different = {p for p in old.keys() | new.keys() if old.get(p) != new.get(p)}
        for path in sorted(different):
            was = tuple(sorted(old.get(path, ())))
            now = tuple(sorted(new.get(path, ())))
            # What a field holds follows it: only the field is told.
            if not (was and now) and any(p in different for p in _parents(path)):
                continue
            kind = "appeared" if not was else "disappeared" if not now else "retyped"
            change = changes.setdefault(
                (kind, path, was, now), Change(kind, path, was, now)
            )
            change.bulletins.append(bulletin)
    return sorted(changes.values(), key=lambda c: (c.path, c.kind))


def differences(before: Any, after: Any, path: str = ""):
    """`(path, before, after)` where two JSON values differ."""
    if isinstance(before, dict) and isinstance(after, dict):
        for key in sorted(before.keys() | after.keys()):
            inner = f"{path}.{key}" if path else key
            if key not in before:
                yield inner, "(absent)", after[key]
            elif key not in after:
                yield inner, before[key], "(absent)"
            else:
                yield from differences(before[key], after[key], inner)
    elif (
        isinstance(before, list)
        and isinstance(after, list)
        and len(before) == len(after)
    ):
        for index, (old, new) in enumerate(zip(before, after)):
            yield from differences(old, new, f"{path}[{index}]")
    elif type(before) is not type(after) or before != after:
        yield path, before, after


@dataclass
class Comparison:
    """What differs. `broken` is what changes the contract of the card."""

    # About the sensors the card reads.
    shape: list[Change]
    # About the other sensors: told, without failing.
    other_shape: list[Change]
    # Domain, sensors and pictures the card expects and does not find.
    missing: list[str]
    # Translation keys which came or went among those the card does not read.
    other_keys: list[str]
    # `(bulletin and path of the model, before, after)`.
    model: list[tuple]
    # Raw values of the sensors read: told, the model says whether they matter.
    values: list[tuple]
    reads: set[str]

    @property
    def broken(self) -> bool:
        return bool(self.shape or self.missing or self.model)


def compare(reference: dict, output: dict, card_before: dict, card_after: dict) -> Comparison:
    """`reference` and `output` are outputs of `produce`; `card_before` and
    `card_after` what `read_with_the_card` makes of them."""
    read_sensors = set(card_after["sensors"])
    changes = shape_changes(reference["bulletins"], output["bulletins"])

    def keys(result: dict) -> tuple[set[str], set[str]]:
        sensors = {key for massif in result["bulletins"].values() for key in massif}
        return sensors, set(result["images"])

    (old_sensors, old_images), (sensors, images) = keys(reference), keys(output)
    missing = []
    if output["domain"] != card_after["platform"]:
        missing.append(f"domain `{card_after['platform']}` is now `{output['domain']}`")
    missing += [f"sensor `{key}`" for key in sorted(read_sensors - sensors)]
    missing += [f"image `{key}`" for key in sorted(set(card_after["images"]) - images)]
    other_keys = [
        f"{kind} `{key}` {verb}"
        for kind, old, new, expected in (
            ("sensor", old_sensors, sensors, read_sensors),
            ("image", old_images, images, set(card_after["images"])),
        )
        for verb, found in (("appeared", new - old), ("disappeared", old - new))
        for key in sorted(found - expected)
    ]
    lost = sorted(reference["bulletins"].keys() - output["bulletins"].keys())
    missing += [f"bulletin `{name}`" for name in lost]

    values = []
    for bulletin, old in sorted(reference["bulletins"].items()):
        new = output["bulletins"].get(bulletin, {})
        for key in sorted(read_sensors & old.keys() & new.keys()):
            values += [
                (f"{bulletin}: {key}.{path}", before, after)
                for path, before, after in differences(old[key], new[key])
            ]

    return Comparison(
        shape=[c for c in changes if c.path.split(".")[0] in read_sensors],
        other_shape=[c for c in changes if c.path.split(".")[0] not in read_sensors],
        missing=missing,
        other_keys=other_keys,
        model=list(differences(card_before["models"], card_after["models"])),
        values=values,
        reads=set(card_after["reads"]) | set(card_before["reads"]),
    )


def _short(value: Any) -> str:
    text = repr(value).replace("|", "\\|").replace("`", "'")
    return text if len(text) <= 70 else f"{text[:69]}…"


def _listed(lines: list[str]) -> list[str]:
    if len(lines) <= LIMIT:
        return lines
    return [*lines[:LIMIT], "", f"…and {len(lines) - LIMIT} more."]


def _shape_table(changes: list[Change], reads: set[str]) -> list[str]:
    kinds = {"appeared": "appeared", "disappeared": "disappeared", "retyped": "type changed"}
    rows = [
        f"| {kinds[c.kind]} | `{c.path}` | {', '.join(c.before) or '—'} "
        f"| {', '.join(c.after) or '—'} | {'**yes**' if c.path in reads else 'no'} "
        f"| {len(c.bulletins)} (e.g. {c.bulletins[0]}) |"
        for c in changes
    ]
    return [
        "| Change | Field | Before | After | Read by the card | Bulletins |",
        "|---|---|---|---|---|---|",
        *_listed(rows),
    ]


def report(comparison: Comparison, heading: list[str]) -> str:
    """The Markdown report of a comparison."""
    verdict = (
        "❌ **The contract of the card changed.** See docs/upstream-releases.md."
        if comparison.broken
        else "✅ **Same contract:** what the card reads did not change."
    )
    lines = ["# Contract bench", "", *heading, "", verdict]

    def section(title: str, body: list[str]) -> None:
        lines.extend(["", f"## {title}", "", *body])

    if comparison.missing:
        section("Expected and not found", [f"- {item}" for item in comparison.missing])
    if comparison.shape:
        section("Shape of the sensors the card reads",
                _shape_table(comparison.shape, comparison.reads))
    if comparison.model:
        section(
            "What the reader of the card makes of the same bulletins",
            ["| Bulletin and field | Before | After |", "|---|---|---|", *_listed([
                f"| `{path}` | {_short(old)} | {_short(new)} |"
                for path, old, new in comparison.model
            ])],
        )
    if comparison.other_keys:
        section("Other entities (not read, for information)",
                [f"- {item}" for item in comparison.other_keys])
    if comparison.other_shape:
        section("Shape of the other sensors (not read, for information)",
                _shape_table(comparison.other_shape, comparison.reads))
    if comparison.values:
        section(
            f"Values of the sensors read: {len(comparison.values)} differ "
            "(for information)",
            ["| Bulletin and field | Before | After |", "|---|---|---|", *_listed([
                f"| `{path}` | {_short(old)} | {_short(new)} |"
                for path, old, new in comparison.values
            ])],
        )
    return "\n".join(lines) + "\n"
