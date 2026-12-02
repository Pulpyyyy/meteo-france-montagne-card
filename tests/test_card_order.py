"""Tests of `sections_order`: the blocks move, the level and the alerts do not.

On the cards of the demonstration page, read with the card's own reader.
"""

from __future__ import annotations

from itertools import permutations
import json
import re
from typing import Any

import pytest

from .card_js import run_card
from .test_card_demo import CASES, GROUPS, LANGUAGES

BLOCKS = ["risk", "problems", "activity", "snow", "weather", "stability", "quality"]

# What tells each part of the card apart in its HTML, in French.
MARKS = {
    "risk": 'class="figures"',
    "problems": 'class="outlook"',
    "activity": '<section class="activity"',
    "snow": "<section><h3>Neige</h3>",
    "weather": "<section><h3>Météo",
    "stability": '<details data-key="stability"',
    "quality": '<details data-key="quality"',
}
# Above the blocks whatever the order, as they come.
TOP = {
    "head": 'class="head"',
    "warning": 'class="warning"',
    "expired": 'class="expired-banner"',
    "missing": 'class="missing-data"',
    "headline": 'class="headline',
    "french-note": 'class="french-note"',
}


def draw(
    key: str,
    configs: list[dict[str, Any]],
    *,
    language: str = "fr",
    now: str | None = None,
) -> list[str]:
    """The HTML of one demo card, once per set of options added to its own."""
    demo = (CASES | GROUPS)[key]
    hass = demo["hass"] | {"language": language}
    drawn = run_card(
        f"""{json.dumps(configs)}.map((options) => {{
          const card = new MeteoFranceMontagneCard();
          card.setConfig({{ ...{json.dumps(demo["config"])}, ...options }});
          card.hass = {json.dumps(hass)};
          return card.shadowRoot.innerHTML.split("</style>")[1];
        }})""",
        real_reader=True,
        now=now or demo["now"],
    )
    # The ids of the drawings are counted from the first card drawn.
    return [re.sub(r"mfm-chk-\d+", "mfm-chk", html) for html in drawn]


def found(html: str, marks: dict[str, str] = MARKS) -> list[str]:
    """The parts of a card, in the order of the document."""
    at = {name: html.find(mark) for name, mark in marks.items()}
    return sorted((name for name in at if at[name] >= 0), key=at.get)


def balanced(html: str) -> bool:
    return all(
        len(re.findall(rf"<{tag}[\s>]", html)) == html.count(f"</{tag}>")
        for tag in ("div", "section", "details")
    )


def test_default_order() -> None:
    [html] = draw("risk-4", [{}])
    assert found(html) == BLOCKS
    assert found(html, TOP) == ["head", "warning", "headline"]
    assert html.count('<div class="where">') == 1
    assert html.count('<div class="texts">') == 1


@pytest.mark.parametrize(
    "key",
    [k for k, d in (CASES | GROUPS).items() if "sections_order" not in d["config"]],
)
def test_nothing_changes_without_an_order(key: str) -> None:
    """No option, the default order spelled out, or a value that is not one."""
    values = [
        [], BLOCKS, ["risk"], "snow", "snow,weather", {"snow": 1}, 3, True, None,
        ["unknown", 4, None, ["snow"]], ["head", "warning", "footer"],
    ]
    plain, *others = draw(key, [{}, *({"sections_order": v} for v in values)])
    for value, html in zip(values, others):
        assert html == plain, value


def test_complete_order() -> None:
    order = BLOCKS[::-1]
    [html] = draw("risk-4", [{"sections_order": order}])
    assert found(html) == order
    assert found(html, TOP) == ["head", "warning", "headline"]
    assert html.index("<footer>") > max(html.index(mark) for mark in MARKS.values())
    assert balanced(html)


def test_partial_order_keeps_the_others_in_the_default_one() -> None:
    [html] = draw("risk-4", [{"sections_order": ["snow", "weather"]}])
    assert found(html) == [
        "snow", "weather", "risk", "problems", "activity", "stability", "quality",
    ]


def test_unknown_and_repeated_keys_are_ignored() -> None:
    clean, dirty = draw(
        "risk-4",
        [
            {"sections_order": ["weather", "risk"]},
            {"sections_order": [
                "weather", "nope", "weather", 7, "snow_cover", "risk", "weather",
            ]},
        ],
    )
    assert dirty == clean


def test_every_order_moves_the_blocks_and_nothing_else() -> None:
    # One order in thirteen of the 5040: every block in every place, with
    # varied neighbours, in a few seconds.
    orders = [list(order) for order in permutations(BLOCKS)][::13]
    plain, *drawn = draw("risk-4", [{}, *({"sections_order": o} for o in orders)])

    def pieces(html: str) -> list[str]:
        """The tags and texts of a card, frames and columns left out."""
        html = re.sub(r'<div class="(where|texts|columns?)[^"]*">|</div>', "", html)
        return sorted(part.strip() for part in re.split(r"(?=<)", html) if part.strip())

    top = plain[: plain.index('<div class="columns ')]
    footer = plain[plain.index("<footer>"):]
    for order, html in zip(orders, drawn):
        assert found(html) == order
        assert html.startswith(top), order
        assert html.endswith(footer), order
        assert pieces(html) == pieces(plain), order
        assert balanced(html), order


@pytest.mark.parametrize(
    ("order", "where", "texts"),
    [
        (["problems", "risk"], 1, 1),
        (["risk", "snow", "problems"], 2, 1),
        (["stability", "snow", "quality"], 1, 2),
        (["quality", "stability"], 1, 1),
        (["risk", "stability", "problems", "quality"], 2, 2),
    ],
)
def test_only_neighbours_share_a_frame(order: list, where: int, texts: int) -> None:
    [html] = draw("risk-4", [{"sections_order": order}])
    assert html.count('<div class="where">') == where
    assert html.count('<div class="texts">') == texts
    assert balanced(html)


def test_a_hidden_block_leaves_its_neighbours_in_one_frame() -> None:
    [html] = draw(
        "risk-4",
        [{"sections_order": ["risk", "activity", "problems"], "show_activity": False}],
    )
    assert html.count('<div class="where">') == 1


@pytest.mark.parametrize(
    ("hidden", "gone"),
    [
        ("warning", []), ("risk", ["risk"]), ("problems", ["problems"]),
        ("activity", ["activity"]), ("snow_cover", []), ("fresh_snow", []),
        ("weather", ["weather"]), ("stability", ["stability"]),
        ("quality", ["quality"]), ("footer", []),
    ],
)
def test_the_order_hides_nothing_and_shows_nothing(hidden: str, gone: list) -> None:
    order = BLOCKS[::-1]
    options = {f"show_{hidden}": False}
    default, moved = draw("risk-4", [options, options | {"sections_order": order}])
    expected = [block for block in order if block not in gone]
    assert found(moved) == expected
    assert sorted(found(default)) == sorted(expected)
    assert ('class="warning"' in moved) is (hidden != "warning")
    assert ("<footer>" in moved) is (hidden != "footer")
    assert balanced(moved)


def test_snow_stays_one_block_and_goes_when_both_parts_are_hidden() -> None:
    order = {"sections_order": ["snow"]}
    both, cover, fresh, none = draw(
        "risk-4",
        [
            order,
            order | {"show_fresh_snow": False},
            order | {"show_snow_cover": False},
            order | {"show_fresh_snow": False, "show_snow_cover": False},
        ],
    )
    assert both.count('<div class="snow-part">') == 2
    for html in (cover, fresh):
        assert found(html)[0] == "snow"
        assert html.count('<div class="snow-part">') == 1
    assert "snow" not in found(none)


def test_expired_banner_and_warning_stay_on_top() -> None:
    [html] = draw(
        "risk-4", [{"sections_order": BLOCKS[::-1]}], now="2026-12-03T09:00:00+01:00"
    )
    assert found(html, TOP) == ["head", "warning", "expired", "headline"]
    first = min(html.index(MARKS[block]) for block in found(html))
    assert all(html.index(TOP[name]) < first for name in found(html, TOP))
    # An expired bulletin has no outlook, wherever the problems are.
    assert 'class="outlook"' not in html and 'class="problems"' in html


def test_missing_data_and_french_note_stay_on_top() -> None:
    [html] = draw("missing-data", [{"sections_order": ["quality", "snow"]}])
    assert found(html, TOP) == ["head", "missing", "headline"]
    assert html.index(TOP["headline"]) < html.index(MARKS["quality"])
    [html] = draw("risk-4", [{"sections_order": ["quality"]}], language="en")
    assert found(html, TOP) == ["head", "warning", "headline", "french-note"]
    assert html.index(TOP["french-note"]) < html.index('<details data-key="quality"')


@pytest.mark.parametrize(
    "key",
    ["expired", "off-season", "not-published", "unavailable", "wrong-sensor", "absent"],
)
def test_without_a_current_bulletin(key: str) -> None:
    plain, moved = draw(key, [{}, {"sections_order": BLOCKS[::-1]}])
    assert balanced(moved)
    if key == "expired":
        assert found(moved) == [b for b in BLOCKS[::-1] if b in found(plain)]
        assert found(moved, TOP) == found(plain, TOP)
    else:
        assert moved == plain


def test_one_order_for_every_massif() -> None:
    demo = GROUPS["tabs"]
    config = demo["config"] | {"sections_order": ["weather", "snow"]}
    drawn = run_card(
        f"""(() => {{
          const card = new MeteoFranceMontagneCard();
          card.setConfig({json.dumps(config)});
          card.hass = {json.dumps(demo["hass"] | {"language": "fr"})};
          return card._massifs.map((id) => {{
            card._selected = id;
            return card._view(words(card._hass)).body;
          }});
        }})()""",
        real_reader=True,
        now=demo["now"],
    )
    assert len(drawn) == 4
    for body in drawn:
        assert found(body)[:3] == ["weather", "snow", "risk"]
        assert body.lstrip().startswith('<div class="head"')


# ── Editor ───────────────────────────────────────────────────────────────────


def edit(expression: str) -> Any:
    return run_card(
        f"""(() => {{
          const editor = new MeteoFranceMontagneCardEditor();
          editor._hass = {{ states: {{}}, entities: {{}} }};
          const events = [];
          editor.dispatchEvent = (event) => events.push(event.detail.config);
          globalThis.Event = class {{ constructor(type) {{ this.type = type; }} }};
          {expression}
        }})()"""
    )


@pytest.mark.parametrize("language", LANGUAGES)
def test_editor_orders_the_blocks_in_every_language(language: str) -> None:
    field, words = edit(
        f"""return [
          editor._schema(WORDS.{language}).find((f) => f.name === "sections_order"),
          WORDS.{language}];"""
    )
    select = field["selector"]["select"]
    assert select["multiple"] is True and select["reorder"] is True
    assert [option["value"] for option in select["options"]] == BLOCKS
    names = words["sectionNames"] | {"snow": words["snow"]}
    assert [option["label"] for option in select["options"]] == [
        names[block] for block in BLOCKS
    ]
    assert words["blockOrder"] and words["blockOrderHelper"]


def test_editor_labels_the_field() -> None:
    label, helper = edit(
        """globalThis.document = { createElement: () => ({
             setAttribute() {}, addEventListener() {} }) };
           editor.appendChild = () => {};
           editor.setConfig({ entity: "sensor.x" });
           editor.hass = { language: "fr", states: {}, entities: {},
                           config: { components: [] } };
           const field = { name: "sections_order" };
           return [editor._form.computeLabel(field), editor._form.computeHelper(field)];"""
    )
    assert label == "Blocs à placer en premier"
    assert helper.startswith("Dans l'ordre choisi")


@pytest.mark.parametrize(
    ("configured", "shown"),
    [
        (["snow", "nope", "snow", "weather"], ["snow", "weather"]),
        ("snow", []),
    ],
)
def test_editor_is_only_given_known_blocks(configured: Any, shown: list) -> None:
    data = edit(
        f"""editor._config = {{ entity: "sensor.x",
             sections_order: {json.dumps(configured)} }};
           return editor._data();"""
    )
    assert data["sections_order"] == shown


def test_editor_writes_the_order_only_when_there_is_one() -> None:
    untouched, chosen, emptied, cleared = edit(
        """editor._config = { entity: "sensor.x" };
           editor._changed(editor._data());
           editor._changed({ ...editor._data(), sections_order: ["snow", "weather"] });
           editor._changed({ ...editor._data(), sections_order: [] });
           editor._changed({ ...editor._data(), sections_order: undefined });
           return events;"""
    )
    assert "sections_order" not in untouched
    assert chosen["sections_order"] == ["snow", "weather"]
    assert "sections_order" not in emptied and "sections_order" not in cleared


def test_demo_case_shows_the_snow_and_the_weather_first() -> None:
    [html] = draw("snow-first", [{}])
    assert found(html)[:3] == ["snow", "weather", "risk"]
