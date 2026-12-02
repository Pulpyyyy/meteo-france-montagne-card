"""Tests of the wide layout: the blocks grouped into columns.

On the cards of the demonstration page, read with the card's own reader. Node
lays nothing out: these tests hold the groups and the style rules, the drawing
itself is checked on the demonstration page (`?check=1`).
"""

from __future__ import annotations

from itertools import combinations
import json
import re
from typing import Any

import pytest

from .card_js import run_card
from .test_card_demo import CASES, GROUPS, LANGUAGES
from .test_card_sections import BLOCKS, MARKS, balanced, draw, found

COLUMNS = re.compile(r'<div class="columns groups-(\d) first-(\d)">')


def groups(html: str) -> list[list[str]]:
    """The blocks of each group of a card, in the order of the document."""
    parts = html.split('<div class="column">')[1:]
    return [found(part) for part in parts]


def styles() -> str:
    return run_card("MeteoFranceMontagneCard.styles")


def wide_rules(css: str) -> str:
    """The container queries of wide cards, from the first to the narrow ones."""
    start = css.index("@container mfm-whole")
    return css[start : css.index("@container mfm (max-width: 379px)")]


def test_blocks_are_shared_in_reading_order() -> None:
    [html] = draw("mont-blanc", [{}])
    assert COLUMNS.search(html).groups() == ("3", "2")
    assert groups(html) == [
        ["risk", "problems", "activity"], ["snow"], ["weather", "stability", "quality"],
    ]
    assert found(html) == BLOCKS
    assert balanced(html)


def test_what_is_above_and_below_the_blocks_stays_out_of_the_columns() -> None:
    [html] = draw(
        "risk-4", [{}], language="en", now="2026-12-03T09:00:00+01:00"
    )
    start = COLUMNS.search(html).start()
    assert 'class="warning"' not in html
    for mark in (
        'class="head"', 'class="expired-banner"',
        'class="headline', 'class="french-note"',
    ):
        assert -1 < html.find(mark) < start, mark
    assert html.endswith("</footer></ha-card>")
    assert re.search(r"</div></div><footer>", html)


def test_missing_data_line_stays_above_the_columns() -> None:
    [html] = draw("missing-data", [{}])
    assert -1 < html.find('class="missing-data"') < COLUMNS.search(html).start()


def test_every_order_reads_group_after_group() -> None:
    orders = [BLOCKS[i:] + BLOCKS[:i] for i in range(len(BLOCKS))] + [BLOCKS[::-1]]
    drawn = draw("risk-4", [{"sections": order} for order in orders])
    for order, html in zip(orders, drawn):
        assert [block for group in groups(html) for block in group] == order
        assert all(groups(html)), order
        assert balanced(html), order


def test_hidden_blocks_never_leave_an_empty_column() -> None:
    """Every set of hidden blocks and snow parts: as many groups as there is
    room for."""
    sections = [
        "risk", "problems", "activity", "snow_cover", "fresh_snow", "weather",
        "stability", "quality",
    ]
    hidden = [
        list(names)
        for size in range(len(sections) + 1)
        for names in combinations(sections, size)
    ]
    drawn = draw(
        "risk-4",
        [
            {"sections": [block for block in BLOCKS if block not in names]}
            | {f"show_{name}": False for name in names if name not in BLOCKS}
            for names in hidden
        ],
    )
    for names, html in zip(hidden, drawn):
        # Neighbours of one frame are one block of a column.
        units = len(re.findall(r'<div class="(?:where|texts)">|<section', html))
        match = COLUMNS.search(html)
        if units < 2:
            assert match is None and 'class="column"' not in html, names
        else:
            count, first = map(int, match.groups())
            assert count == min(units, 3) == len(groups(html)), names
            assert 1 <= first < count, names
            assert all(groups(html)), names
        assert balanced(html), names


@pytest.mark.parametrize(
    "key", ["off-season", "not-published", "unavailable", "wrong-sensor", "absent"]
)
def test_no_columns_without_a_bulletin(key: str) -> None:
    [html] = draw(key, [{}])
    assert 'class="column' not in html


def test_an_unfolded_text_moves_no_block() -> None:
    demo = CASES["mont-blanc"]
    before, after = run_card(
        f"""(() => {{
          const card = new MeteoFranceMontagneCard();
          card.setConfig({json.dumps(demo["config"])});
          card.hass = {json.dumps(demo["hass"] | {"language": "fr"})};
          const body = () => card._view(words(card._hass)).body;
          const before = body();
          card._open = new Set(["stability", "quality", "outlook"]);
          return [before, body()];
        }})()""",
        real_reader=True,
        now=demo["now"],
    )
    assert groups(before) == groups(after)


def test_texts_unfolded_by_the_configuration_weigh_their_length() -> None:
    folded, unfolded = draw(
        "risk-4",
        [{"sections": ["stability", "quality"] + BLOCKS[:5]} | extra
         for extra in ({}, {"expand_texts": True})],
    )
    assert len(groups(unfolded)[0]) < len(groups(folded)[0])


@pytest.mark.parametrize(
    ("heights", "two", "cuts"),
    [
        ([10, 10], 1, [1]),
        ([250, 75, 400, 290, 90], 3, [2, 3]),
        ([400, 100, 100], 1, [1, 2]),
        ([10, 10, 10, 500], 3, [1, 3]),
        ([300, 300, 300, 10, 10, 10], 2, [1, 2]),
    ],
)
def test_columns_are_cut_as_even_as_possible(
    heights: list[int], two: int, cuts: list[int]
) -> None:
    assert run_card(f"columnCuts({heights})") == {"two": two, "cuts": cuts}


def test_nothing_of_the_columns_applies_to_a_narrow_card() -> None:
    """Outside the queries of wide cards, the groups have no box, and the only
    other rules naming them keep the separator of a block which starts one."""
    css = re.sub(r"/\*.*?\*/", "", styles(), flags=re.DOTALL)
    wide = wide_rules(css)
    outside = css.replace(wide, "")
    assert ".columns, .column { display: contents; }" in outside
    named = [
        selector.strip()
        for selector in re.findall(r"([^{}]+)\{", outside)
        if ".column" in selector
    ]
    assert len(named) == 3
    assert all(".where:first-child" in selector for selector in named[1:])
    assert ".column" in wide and "grid-template-columns" in wide


def test_widths_follow_the_card_not_the_window() -> None:
    css = styles()
    assert "container: mfm mfm-whole / inline-size;" in css
    assert "@container mfm-whole (min-width: 1000px)" in css
    assert "@media" not in css
    # A column is drawn as a card of its width.
    assert "container: mfm / inline-size;" in wide_rules(css)


def test_the_card_takes_the_whole_width_of_a_section_several_wide() -> None:
    assert run_card("new MeteoFranceMontagneCard().getGridOptions()") == {
        "columns": "full", "min_columns": 9, "rows": "auto",
    }


@pytest.mark.parametrize("language", LANGUAGES)
@pytest.mark.parametrize("key", ["tabs", "list"])
def test_several_massifs_in_every_language(key: str, language: str) -> None:
    demo = GROUPS[key]
    bodies: list[Any] = run_card(
        f"""(() => {{
          const card = new MeteoFranceMontagneCard();
          card.setConfig({json.dumps(demo["config"])});
          card.hass = {json.dumps(demo["hass"] | {"language": language})};
          return card._massifs.map((id) => {{
            card._selected = id;
            return card._view(words(card._hass)).body;
          }});
        }})()""",
        real_reader=True,
        now=demo["now"],
    )
    for body in bodies:
        assert balanced(body)
        if any(mark in body for mark in MARKS.values()):
            assert COLUMNS.search(body)


def test_demo_has_a_wide_card() -> None:
    assert CASES["wide"]["width"] >= 640


# ── multi_columns ───────────────────────────────────────────────────────────


def columns_at(html: str, css: str, width: int) -> int:
    """The columns a card of this width draws, from its HTML and its queries."""
    match = COLUMNS.search(html)
    if match is None:
        return 1
    two, three = (
        int(value)
        for value in re.findall(r"@container mfm-whole \(min-width: (\d+)px\)", css)
    )
    if width >= three:
        return int(match[1])
    return 2 if width >= two else 1


@pytest.mark.parametrize(
    "options",
    [
        {},
        {"sections": BLOCKS[::-1]},
        {"sections": ["risk", "problems", "snow", "stability", "quality"]},
        {"sections": ["weather", "snow", "activity"], "show_fresh_snow": False},
    ],
)
@pytest.mark.parametrize(
    ("value", "expected"),
    [
        (True, [1, 2, 3, 3]), (False, [1, 1, 1, 1]), ("false", [1, 2, 3, 3]),
        (0, [1, 2, 3, 3]), (None, [1, 2, 3, 3]), ("no", [1, 2, 3, 3]),
    ],
)
def test_multi_columns_at_every_width(
    options: dict, value: Any, expected: list[int]
) -> None:
    """Only `false` keeps one column; the order and the hidden blocks stay."""
    plain, html = draw("risk-4", [options, options | {"multi_columns": value}])
    css = styles()
    assert [columns_at(html, css, width) for width in (400, 700, 1100, 1400)] == expected
    assert found(html) == found(plain)
    assert balanced(html)
    if value is False:
        assert 'class="column' not in html
    else:
        assert html == plain


def test_without_columns_the_html_is_that_of_one_column() -> None:
    wide, single = draw("risk-4", [{}, {"multi_columns": False}])
    assert re.sub(r'<div class="columns?[^"]*">', "", wide).count("<div") \
        == single.count("<div")
    assert 'class="column' not in single
    assert single.count('<div class="where">') == 1


@pytest.mark.parametrize(("value", "columns"), [(False, 12), (True, "full"), ("false", "full")])
def test_multi_columns_and_the_size_in_a_section(value: Any, columns: Any) -> None:
    options = run_card(
        f"""(() => {{
          const card = new MeteoFranceMontagneCard();
          card.setConfig({{ entity: "sensor.x", multi_columns: {json.dumps(value)} }});
          return card.getGridOptions();
        }})()"""
    )
    assert options["columns"] == columns


def test_multi_columns_of_several_massifs() -> None:
    demo = GROUPS["tabs"]
    bodies = run_card(
        f"""(() => {{
          const card = new MeteoFranceMontagneCard();
          card.setConfig({json.dumps(demo["config"] | {"multi_columns": False})});
          card.hass = {json.dumps(demo["hass"] | {"language": "fr"})};
          return card._massifs.map((id) => {{
            card._selected = id;
            return card._view(words(card._hass)).body;
          }});
        }})()""",
        real_reader=True,
        now=demo["now"],
    )
    assert len(bodies) == 4
    assert not any('class="column' in body for body in bodies)


@pytest.mark.parametrize("language", LANGUAGES)
def test_editor_has_a_switch_for_the_columns(language: str) -> None:
    schema, label = run_card(
        f"""(() => {{
          const editor = new MeteoFranceMontagneCardEditor();
          editor._hass = {{ states: {{}}, entities: {{}} }};
          return [editor._schema(WORDS.{language}), WORDS.{language}.multiColumns];
        }})()"""
    )
    names = [field["name"] for field in schema]
    at = names.index("multi_columns")
    assert names[at - 1] == "expand_texts"
    assert schema[at]["selector"] == {"boolean": {}}
    assert label


def test_editor_writes_only_false() -> None:
    shown, untouched, off, on = run_card(
        """(() => {
          const editor = new MeteoFranceMontagneCardEditor();
          editor._hass = { states: {}, entities: {} };
          const events = [];
          editor.dispatchEvent = (event) => events.push(event.detail.config);
          globalThis.Event = class { constructor(type) { this.type = type; } };
          editor._config = { entity: "sensor.x" };
          const shown = editor._data().multi_columns;
          editor._changed(editor._data());
          editor._changed({ ...editor._data(), multi_columns: false });
          editor._changed({ ...editor._data(), multi_columns: true });
          return [shown, ...events];
        })()"""
    )
    assert shown is True
    assert "multi_columns" not in untouched and "multi_columns" not in on
    assert off["multi_columns"] is False


# ── Fresh snow graph ────────────────────────────────────────────────────────


@pytest.mark.parametrize(
    ("amounts", "height"),
    [
        ([0, 0, 0, 0, 0, 0], 22),
        ([0, 1, 3, 0, 0, 0], 47),
        ([0, 0, 9, 0, 0, 0], 98),
        ([0, 0, 10, 0, 0, 0], None),
        ([0, 5, 40, 0, 0, 0], None),
    ],
)
def test_fresh_snow_graph_is_no_taller_than_it_needs(
    amounts: list[int], height: int | None
) -> None:
    days = [
        {"date": f"2026-12-0{index + 1}", "min": value, "max": value}
        for index, value in enumerate(amounts)
    ]
    html = run_card(
        f"""(() => {{
          const card = new MeteoFranceMontagneCard();
          card._hass = {{ language: "fr" }};
          return card._freshSnow({json.dumps({"days": days})}, words(card._hass));
        }})()"""
    )
    if height is None:
        assert "--mfm-fresh-height" not in html
    else:
        assert f'style="--mfm-fresh-height:{height}px"' in html
    # The scale does not move: 10 cm at least for the tallest bar of 84 px.
    scale = max(10, *amounts)
    for value in filter(None, amounts):
        assert f'style="height:{int(value / scale * 84 + 0.5)}px"' in html
