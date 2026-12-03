"""Tests of `sections`: what is listed is shown, the blocks in their order, the
rest hidden; the level never moves, the warning and the footer keep their place.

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

# The blocks which move, in the default order.
BLOCKS = [
    "risk", "problems", "activity", "snow_cover", "fresh_snow", "weather", "stability",
    "quality",
]
# Listed to be shown, never moved.
FIXED = ["warning", "footer"]
# Every key of `sections`, in the default order.
ALL = ["warning", *BLOCKS, "footer"]

# What tells each part of the card apart in its HTML, in French.
MARKS = {
    "risk": 'class="figures"',
    "problems": 'class="outlook"',
    "activity": '<section class="activity"',
    "snow_cover": "<h4>Enneigement ",
    "fresh_snow": "<h4>Neige fraîche",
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
    [k for k, d in (CASES | GROUPS).items() if "sections" not in d["config"]],
)
def test_every_block_without_a_list(key: str) -> None:
    """No option, every block spelled out, or a value which is not a list."""
    values = [ALL, "weather", "risk,weather", "", {"risk": 1}, 3, 0, True, False, None]
    plain, *others = draw(key, [{}, *({"sections": v} for v in values)])
    for value, html in zip(values, others):
        assert html == plain, value


def test_complete_order() -> None:
    order = BLOCKS[::-1]
    [html] = draw("risk-4", [{"sections": order + FIXED}])
    assert found(html) == order
    assert found(html, TOP) == ["head", "warning", "headline"]
    assert html.index("<footer>") > max(html.index(mark) for mark in MARKS.values())
    assert balanced(html)


@pytest.mark.parametrize("block", BLOCKS)
def test_a_block_left_out_is_hidden(block: str) -> None:
    others = [name for name in BLOCKS if name != block]
    [html] = draw("risk-4", [{"sections": others}])
    assert found(html) == others
    assert balanced(html)


@pytest.mark.parametrize("part", FIXED)
def test_the_warning_and_the_footer_are_listed_but_keep_their_place(part: str) -> None:
    """Wherever the list names them; left out, they are hidden."""
    first, last, without = draw(
        "risk-4",
        [
            {"sections": [part, *BLOCKS, *(p for p in FIXED if p != part)]},
            {"sections": [*(p for p in FIXED if p != part), *BLOCKS, part]},
            {"sections": [*BLOCKS, *(p for p in FIXED if p != part)]},
        ],
    )
    assert first == last
    assert found(first) == BLOCKS
    assert found(first, TOP) == ["head", "warning", "headline"]
    assert first.index("<footer>") > max(first.index(mark) for mark in MARKS.values())
    assert ('class="warning"' in without) is (part != "warning")
    assert ("<footer>" in without) is (part != "footer")
    assert found(without) == BLOCKS
    assert balanced(without)


def test_only_the_listed_blocks_in_their_order() -> None:
    [html] = draw("risk-4", [{"sections": ["fresh_snow", "weather"]}])
    assert found(html) == ["fresh_snow", "weather"]
    assert found(html, TOP) == ["head"]
    assert 'class="level' in html and "<footer>" not in html


@pytest.mark.parametrize("sections", [[], ["nope"], ["head", "snows", 4]])
def test_a_list_naming_no_block_shows_none(sections: list) -> None:
    [html] = draw("risk-4", [{"sections": sections}])
    assert found(html) == []
    assert found(html, TOP) == ["head"]
    assert 'class="level' in html and "<footer>" not in html
    assert 'class="column' not in html
    assert balanced(html)


def test_unknown_and_repeated_keys_are_ignored() -> None:
    clean, dirty = draw(
        "risk-4",
        [
            {"sections": ["weather", "risk"]},
            {"sections": [
                "weather", "nope", "weather", 7, None, ["risk"], "snows", "risk",
                "weather",
            ]},
        ],
    )
    assert dirty == clean


def test_removed_options_are_not_read() -> None:
    options = {
        f"show_{name}": False
        for name in ALL
    } | {"sections_order": BLOCKS[::-1]}
    plain, old = draw("risk-4", [{}, options])
    assert old == plain


def test_the_summary_of_the_bulletin_goes_with_the_stability() -> None:
    others = [name for name in BLOCKS if name != "stability"]
    with_it, without = draw("risk-4", [{}, {"sections": others}])
    assert TOP["headline"] in with_it
    assert TOP["headline"] not in without


def test_every_order_moves_the_blocks_and_nothing_else() -> None:
    # One order in ninety-seven of the 40 320: every block in every place, with
    # varied neighbours, in a few seconds. The two parts of the snow are kept
    # together here: apart, each has the title of the snow (see below).
    orders = [
        list(order) for order in list(permutations(BLOCKS))[::97]
        if abs(order.index("snow_cover") - order.index("fresh_snow")) == 1
        and order.index("snow_cover") < order.index("fresh_snow")
    ]
    assert len(orders) > 40
    plain, *drawn = draw("risk-4", [{}, *({"sections": o + FIXED} for o in orders)])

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
        (["problems", "risk"], 1, 0),
        (["risk", "snow_cover", "problems"], 2, 0),
        (["stability", "fresh_snow", "quality"], 0, 2),
        (["quality", "stability"], 0, 1),
        (["risk", "stability", "problems", "quality"], 2, 2),
        (["risk", "problems"], 1, 0),
    ],
)
def test_only_neighbours_share_a_frame(order: list, where: int, texts: int) -> None:
    [html] = draw("risk-4", [{"sections": order}])
    assert html.count('<div class="where">') == where
    assert html.count('<div class="texts">') == texts
    assert balanced(html)


def test_snow_names_both_parts_of_the_snow() -> None:
    short, spelled, twice = draw(
        "risk-4",
        [
            {"sections": ["snow", "weather", "risk"]},
            {"sections": ["snow_cover", "fresh_snow", "weather", "risk"]},
            {"sections": ["fresh_snow", "snow", "weather", "risk"]},
        ],
    )
    assert short == spelled
    assert found(short) == ["snow_cover", "fresh_snow", "weather", "risk"]
    # A part already named keeps its place.
    assert found(twice) == ["fresh_snow", "snow_cover", "weather", "risk"]


def test_the_two_parts_of_the_snow_share_a_block_when_they_follow_each_other() -> None:
    both, swapped, cover, fresh, apart, none = draw(
        "risk-4",
        [
            {"sections": ["snow_cover", "fresh_snow", "risk"]},
            {"sections": ["fresh_snow", "snow_cover", "risk"]},
            {"sections": ["snow_cover", "risk"]},
            {"sections": ["fresh_snow", "risk"]},
            {"sections": ["snow_cover", "risk", "fresh_snow"]},
            {"sections": ["risk"]},
        ],
    )
    title = "<section><h3>Neige</h3>"
    assert found(both) == ["snow_cover", "fresh_snow", "risk"]
    assert found(swapped) == ["fresh_snow", "snow_cover", "risk"]
    for html in (both, swapped):
        assert html.count(title) == 1
        assert html.count('<div class="snow-part">') == 2
    assert found(cover) == ["snow_cover", "risk"]
    assert found(fresh) == ["fresh_snow", "risk"]
    for html in (cover, fresh):
        assert html.count(title) == 1
        assert html.count('<div class="snow-part">') == 1
    # Apart, each is a block of its own, under the title of the snow.
    assert found(apart) == ["snow_cover", "risk", "fresh_snow"]
    assert apart.count(title) == 2
    assert found(none) == ["risk"] and title not in none
    for html in (both, swapped, cover, fresh, apart, none):
        assert balanced(html)


@pytest.mark.parametrize(
    ("options", "size"),
    [
        ({}, 21),
        ({"sections": []}, 1),
        ({"sections": ["warning", "footer"]}, 3),
        ({"sections": ["snow_cover", "fresh_snow"]}, 7),
        ({"sections": ["snow_cover"]}, 4),
        ({"sections": ["weather"]}, 5),
    ],
)
def test_the_size_counts_what_is_shown(options: dict, size: int) -> None:
    assert run_card(
        f"""(() => {{
          const card = new MeteoFranceMontagneCard();
          card.setConfig({json.dumps({"entity": "sensor.x"} | options)});
          return card.getCardSize();
        }})()"""
    ) == size


def test_expired_banner_stays_on_top_without_the_warning() -> None:
    [html] = draw(
        "risk-4", [{"sections": ALL[::-1]}], now="2026-12-03T09:00:00+01:00"
    )
    assert found(html, TOP) == ["head", "expired", "headline"]
    first = min(html.index(MARKS[block]) for block in found(html))
    assert all(html.index(TOP[name]) < first for name in found(html, TOP))
    # An expired bulletin has no outlook, wherever the problems are.
    assert 'class="outlook"' not in html and 'class="problems"' in html


def test_missing_data_and_french_note_stay_on_top() -> None:
    [html] = draw("missing-data", [{"sections": ["quality", "snow_cover", "fresh_snow"]}])
    assert found(html, TOP) == ["head", "missing"]
    [html] = draw("missing-data", [{"sections": ["stability", "snow_cover", "fresh_snow"]}])
    assert found(html, TOP) == ["head", "missing", "headline"]
    assert html.index(TOP["headline"]) < html.index(MARKS["stability"])
    [html] = draw("risk-4", [{"sections": ["warning", "quality"]}], language="en")
    assert found(html, TOP) == ["head", "warning", "french-note"]
    assert html.index(TOP["french-note"]) < html.index('<details data-key="quality"')


@pytest.mark.parametrize(
    "key",
    ["expired", "off-season", "not-published", "unavailable", "wrong-sensor", "absent"],
)
def test_without_a_current_bulletin(key: str) -> None:
    plain, moved = draw(key, [{}, {"sections": ALL[::-1]}])
    assert balanced(moved)
    if key == "expired":
        assert found(moved) == [b for b in BLOCKS[::-1] if b in found(plain)]
        assert found(moved, TOP) == found(plain, TOP)
    else:
        assert moved == plain


def test_one_order_for_every_massif() -> None:
    demo = GROUPS["tabs"]
    config = demo["config"] | {"sections": ["weather", "fresh_snow"]}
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
        assert found(body) == ["weather", "fresh_snow"]
        assert body.lstrip().startswith('<div class="head"')


# ── Editor ───────────────────────────────────────────────────────────────────


def edit(expression: str) -> Any:
    return run_card(
        f"""(() => {{
          const editor = new MeteoFranceMontagneCardEditor();
          editor._hass = {{ states: {{}}, entities: {{}} }};
          const events = [];
          editor.appendChild = () => {{}};
          editor._render = () => {{}};
          editor.dispatchEvent = (event) => events.push(event.detail.config);
          globalThis.Event = class {{ constructor(type) {{ this.type = type; }} }};
          {expression}
        }})()"""
    )


@pytest.mark.parametrize("language", LANGUAGES)
def test_editor_has_one_list_of_blocks_in_every_language(language: str) -> None:
    schema, words = edit(
        f"""return [editor._schema(WORDS.{language}), WORDS.{language}];"""
    )
    [field] = [f for f in schema if f.get("name") == "sections"]
    select = field["selector"]["select"]
    assert select["multiple"] is True and select["reorder"] is True
    assert [option["value"] for option in select["options"]] == ALL
    assert [option["label"] for option in select["options"]] == [
        words["sectionNames"][block] for block in ALL
    ]
    # One list for all that is shown: no switch of its own is left.
    assert not [f for f in schema if f.get("type") == "expandable"]
    assert not [f for f in schema if str(f.get("name", "")).startswith("show_")]
    assert "partsLegend" not in words
    assert words["blocks"] and words["blocksHelper"]


def test_editor_labels_the_field() -> None:
    label, helper = edit(
        """globalThis.document = { createElement: () => ({
             setAttribute() {}, addEventListener() {} }) };
           editor._render = MeteoFranceMontagneCardEditor.prototype._render;
           editor.setConfig({ entity: "sensor.x" });
           editor.hass = { language: "fr", states: {}, entities: {},
                           config: { components: [] } };
           const field = { name: "sections" };
           return [editor._form.computeLabel(field), editor._form.computeHelper(field)];"""
    )
    assert label == "Blocs affichés"
    assert helper.startswith("Glisser pour ranger")


@pytest.mark.parametrize(
    ("configured", "shown"),
    [
        ({}, ALL),
        ({"sections": ["footer", "nope", "footer", "weather"]}, ["footer", "weather"]),
        ({"sections": []}, []),
        ({"sections": "weather"}, ALL),
        ({"sections": None}, ALL),
    ],
)
def test_editor_list_is_filled_with_what_the_card_shows(
    configured: dict, shown: list
) -> None:
    data = edit(
        f"""editor.setConfig({json.dumps({"entity": "sensor.x"} | configured)});
           return editor._data();"""
    )
    assert data["sections"] == shown


def test_editor_writes_the_list_only_when_it_says_something() -> None:
    untouched, chosen, emptied, dropped, again, restored = edit(
        """editor.setConfig({ entity: "sensor.x" });
           const send = (change) => editor._changed({ ...editor._data(), ...change });
           send({});
           send({ sections: ["fresh_snow", "weather"] });
           send({ sections: [] });
           // What the form may give once the last block is removed.
           editor.setConfig({ entity: "sensor.x", sections: ["footer"] });
           send({ sections: undefined });
           send({ title: "Ski" });
           send({ sections: [...BLOCKS] });
           return events;"""
    )
    assert "sections" not in untouched
    assert chosen["sections"] == ["fresh_snow", "weather"]
    assert emptied["sections"] == []
    assert dropped["sections"] == []
    assert again["sections"] == [] and again["title"] == "Ski"
    assert "sections" not in restored


def test_editor_writes_another_order_of_every_block() -> None:
    [config] = edit(
        """editor.setConfig({ entity: "sensor.x" });
           editor._changed({ ...editor._data(), sections: [...BLOCKS].reverse() });
           return events;"""
    )
    assert config["sections"] == ALL[::-1]
    for name in ALL:
        assert f"show_{name}" not in config


def test_demo_case_shows_the_snow_and_the_weather_first() -> None:
    [html] = draw("snow-first", [{}])
    assert found(html) == ["snow_cover", "fresh_snow", "weather", "risk", "problems"]
