"""Tests of a card of several massifs: configuration, tabs, list and expiry."""

from __future__ import annotations

import json
import re
from typing import Any

import pytest

from .card_js import run_card

# Far enough on both sides for the tests not to depend on the clock.
CURRENT = "2999-01-01T17:00:00Z"
PAST = "2020-11-30T17:00:00Z"

# Enough of the shadow DOM for the card to find, focus and update its elements:
# one object per element asked for, forgotten at each redraw as a browser would.
DOM = """
const fakeDom = (card) => {
  const root = card.shadowRoot;
  const focused = [];
  const draws = [];
  let html = "";
  let elements = {};
  Object.defineProperty(root, "innerHTML", {
    get: () => html,
    set: (value) => {
      html = value;
      elements = {};
      root.activeElement = null;
      draws.push(value);
    },
  });
  const element = (name, selector, dataset = {}) => (elements[name] ||= {
    name, dataset, attributes: {}, listeners: {}, innerHTML: "", hidden: null,
    scrollLeft: 0, scrollTop: 0, classes: {},
    classList: { toggle(key, on) { elements["ha-card"].classes[key] = on; } },
    setAttribute(key, value) { this.attributes[key] = String(value); },
    addEventListener(type, run) { this.listeners[type] = run; },
    focus() { root.activeElement = this; focused.push(name); },
    matches: (asked) => asked === selector,
    closest(asked) {
      if (asked === "[data-index]") return dataset.index === undefined ? null : this;
      return asked === selector ? this : null;
    },
    contains: () => false,
    querySelector: () => null,
  });
  const indexes = () => [...html.matchAll(/data-index="(\\d+)"/g)].map((m) => m[1]);
  root.querySelector = (selector) => {
    const index = /^\\[data-index="(\\d+)"\\]$/.exec(selector)?.[1];
    if (index !== undefined) {
      return indexes().includes(index) ? element(index, selector, { index }) : null;
    }
    const markers = {
      "ha-card": "<ha-card", ".massifs": 'class="massifs"', ".panel": 'class="panel"',
      ".picker": 'class="picker"', ".options": 'class="options"', ".head": 'class="head"',
    };
    return markers[selector] && html.includes(markers[selector])
      ? element(selector, selector)
      : null;
  };
  root.querySelectorAll = (selector) =>
    selector === "[data-index]"
      ? indexes().map((index) => root.querySelector(`[data-index="${index}"]`))
      : [];
  const send = (type, from, more = {}) => {
    let prevented = false;
    const target = root.querySelector(from);
    root.querySelector(".massifs").listeners[type]({
      target, preventDefault: () => { prevented = true; }, ...more,
    });
    return prevented;
  };
  return {
    focused, draws,
    get elements() { return elements; },
    tab: (index) => `[data-index="${index}"]`,
    key: (from, key, modifiers = {}) => send("keydown", from, { key, ...modifiers }),
    press: (from) => send("pointerdown", from),
    leave: () => send("focusout", ".massifs", { relatedTarget: null }),
    click: (from) => send("click", from),
  };
};
"""


def sensor(massif: str, level: int = 2, **changes: Any) -> dict:
    return {
        "state": str(level),
        "attributes": {
            "integration": "meteo_france_montagne",
            "entry_id": "e",
            "massif_id": massif,
            "massif": massif,
            "status": "valid",
            "valid_until": CURRENT,
            "risk": {
                "max_level": level,
                "split": None,
                "bands": [{"zone": "all", "level": level, "evolution": None}],
            },
        }
        | changes,
    }


def states(*names: str) -> dict:
    return {f"sensor.{name.lower()}": sensor(name) for name in names}


THREE = states("Chartreuse", "Vercors", "Queyras")
IDS = list(THREE)


def run(body: str, hass_states: dict = THREE, config: dict | None = None) -> Any:
    """`body` next to a card already drawn, with the fake DOM in `dom`."""
    return run_card(
        f"""(() => {{
          {DOM}
          const states = {json.dumps(hass_states)};
          const hass = {{ language: "fr", states }};
          const config = {json.dumps(config or {"entities": list(hass_states)})};
          const card = new MeteoFranceMontagneCard();
          const dom = fakeDom(card);
          card.setConfig(config);
          card.hass = hass;
          const html = () => card.shadowRoot.innerHTML.split("</style>")[1];
          {body}
        }})()"""
    )


@pytest.mark.parametrize(
    ("config", "expected"),
    [
        ({"entity": "sensor.a"}, ["sensor.a"]),
        ({"entities": ["sensor.a", "sensor.b"]}, ["sensor.a", "sensor.b"]),
        # `entity` first, nothing twice.
        (
            {"entity": "sensor.b", "entities": ["sensor.a", "sensor.b", "sensor.a"]},
            ["sensor.b", "sensor.a"],
        ),
        ({"entity": "", "entities": ["", None, "sensor.a"]}, ["sensor.a"]),
    ],
)
def test_massifs_of_a_configuration(config: dict, expected: list[str]) -> None:
    assert run_card(f"massifIds({json.dumps(config)})") == expected


@pytest.mark.parametrize(
    "config", [{}, {"entity": ""}, {"entities": [""]}]
)
def test_configuration_without_a_massif_is_refused(config: dict) -> None:
    message = run_card(
        f"""(() => {{
          try {{ new MeteoFranceMontagneCard().setConfig({json.dumps(config)}); }}
          catch (error) {{ return error.message; }}
        }})()""",
        "fr-FR",
    )
    assert "au moins un massif" in message


def test_one_massif_has_no_tabs() -> None:
    both = run(
        """const alone = html();
          card.setConfig({ entities: [config.entity] });
          return [alone, html()];""",
        config={"entity": IDS[0]},
    )
    # Only the identifiers of the drawings count on.
    first, second = (re.sub(r"mfm-chk-\d+", "mfm-chk", html) for html in both)
    assert first == second
    for part in ("massifs", "tablist", "panel", "data-index"):
        assert part not in both[0]


def test_tabs_name_every_massif_and_its_level() -> None:
    hass_states = {
        "sensor.a": sensor("Mont-Blanc", 3),
        "sensor.b": sensor("Vercors", 5),
        "sensor.c": sensor("Queyras", 4, valid_until=PAST),
        "sensor.d": sensor("Oisans", status="off_season"),
        "sensor.e": sensor("Andorre", risk=None),
    }
    html = run(
        "return html();",
        hass_states,
        {"entities": [*hass_states, "sensor.nowhere"]},
    )
    nav = html.split('<div class="panel"')[0]
    assert 'role="tablist" aria-label="Massifs"' in nav
    assert nav.count('role="tab"') == 6
    for label in (
        "Mont-Blanc, risque 3, marqué",
        "Vercors, risque 5, très fort",
        "Queyras, bulletin périmé",
        "Oisans, pas de bulletin",
        "Andorre, bulletin indisponible",
        "sensor.nowhere, entité introuvable",
    ):
        assert f'aria-label="{label}"' in nav
    # The colours of the scale, a grey dash where there is nothing to compare.
    assert 'style="--level:#FF9900">3</span>' in nav
    assert '<span class="dot five" aria-hidden="true">5</span>' in nav
    assert nav.count('<span class="dot none" aria-hidden="true">—</span>') == 4
    assert nav.count('aria-selected="true"') == 1
    assert nav.count('tabindex="0"') == 1
    assert 'role="tabpanel" aria-labelledby="mfm-tab-0"' in html


def test_tab_says_when_the_level_is_a_maximum() -> None:
    evolving = sensor("Vercors", 3)
    evolving["attributes"]["risk"] = {
        "max_level": 3,
        "split": None,
        "bands": [{"zone": "all", "level": 2, "evolution": 3}],
    }
    html = run("return html();", THREE | {"sensor.vercors": evolving})
    assert 'aria-label="Vercors, risque maximal 3, marqué"' in html


def test_tabs_in_english() -> None:
    html = run('card.hass = { language: "en", states }; return html();')
    assert 'aria-label="Vercors, danger 2, moderate"' in html


def test_arrows_home_and_end_move_between_tabs() -> None:
    result = run(
        """const seen = [];
          for (const key of ["ArrowRight", "ArrowRight", "ArrowRight",
                             "ArrowLeft", "Home", "End"]) {
            const from = card._massifs.indexOf(card._selected);
            const prevented = dom.key(dom.tab(from), key);
            const to = card._massifs.indexOf(card._selected);
            seen.push([to, prevented, card.shadowRoot.activeElement.name,
              [0, 1, 2].map((i) => dom.elements[i].attributes["aria-selected"]),
              [0, 1, 2].map((i) => dom.elements[i].attributes.tabindex)]);
          }
          const other = dom.key(dom.tab(2), "Tab");
          return {
            seen, other, draws: dom.draws.length,
            panel: dom.elements[".panel"].innerHTML,
            labelled: dom.elements[".panel"].attributes["aria-labelledby"],
          };"""
    )
    assert [step[0] for step in result["seen"]] == [1, 2, 0, 2, 0, 2]
    for index, prevented, focus, selected, tabindex in result["seen"]:
        assert prevented
        # The focus follows the tab shown.
        assert focus == str(index)
        assert selected == [str(i == index).lower() for i in range(3)]
        assert tabindex == ["0" if i == index else "-1" for i in range(3)]
    assert result["other"] is False
    # The card was drawn once: only the panel changed after that.
    assert result["draws"] == 1
    assert "Queyras" in result["panel"]
    assert result["labelled"] == "mfm-tab-2"


def test_click_shows_the_massif_and_its_dialog() -> None:
    result = run(
        """globalThis.Event = class { constructor(type) { this.type = type; } };
          const events = [];
          card.dispatchEvent = (event) => events.push(event.detail.entityId);
          dom.click(dom.tab(1));
          dom.elements[".head"].listeners.click();
          return [events, card.shadowRoot.activeElement.name];"""
    )
    assert result == [[IDS[1]], "1"]


def test_panel_greys_with_an_expired_massif_only() -> None:
    result = run(
        """const seen = [];
          for (const index of [1, 0]) {
            dom.click(dom.tab(index));
            seen.push(dom.elements["ha-card"].classes.expired);
          }
          return seen;""",
        THREE | {"sensor.vercors": sensor("Vercors", valid_until=PAST)},
    )
    assert result == [True, False]


def test_redraw_keeps_the_focus_on_the_tab() -> None:
    result = run(
        """dom.key(dom.tab(0), "ArrowRight");
          card.hass = { language: "fr", states: {
            ...states, "sensor.vercors": { ...states["sensor.vercors"] } } };
          return [dom.draws.length, card.shadowRoot.activeElement.name, card._selected];"""
    )
    assert result == [2, "1", "sensor.vercors"]


def test_any_massif_changing_redraws_the_dots() -> None:
    assert run(
        """return card._touched(hass, {
            ...hass, states: { ...states, "sensor.queyras": { state: "4" } } });"""
    )


def test_last_massif_chosen_is_remembered() -> None:
    result = run(
        """dom.click(dom.tab(2));
          const after = (entities) => {
            const next = new MeteoFranceMontagneCard();
            next.setConfig({ entities });
            return next._selected;
          };
          return {
            keys: [...stored.keys()],
            same: after(card._massifs),
            // The same massifs in another order.
            reordered: after([...card._massifs].reverse()),
            // Another card keeps its own memory.
            other: after(card._massifs.slice(0, 2)),
          };"""
    )
    assert len(result["keys"]) == 1
    assert result["keys"][0].startswith("meteo-france-montagne-card:massif:")
    assert result["same"] == result["reordered"] == IDS[2]
    assert result["other"] == IDS[0]


def test_unknown_or_refused_memory_gives_the_first_massif() -> None:
    result = run(
        """stored.set(storageKey(card._massifs), "sensor.gone");
          card.setConfig(config);
          const unknown = card._selected;
          window.localStorage = {
            getItem: () => { throw new Error("denied"); },
            setItem: () => { throw new Error("denied"); },
          };
          card.setConfig(config);
          const refused = card._selected;
          dom.click(dom.tab(1));
          return [unknown, refused, card._selected];"""
    )
    assert result == [IDS[0], IDS[0], IDS[1]]


@pytest.mark.parametrize(
    ("count", "width", "listed"),
    [
        (6, 400, False),
        (7, 400, True),
        (2, 299, True),
        (2, 300, False),
        # A hidden card has no width: nothing changes.
        (2, 0, False),
        (1, 200, False),
    ],
)
def test_drop_down_list_for_many_massifs_or_a_narrow_card(
    count: int, width: int, listed: bool
) -> None:
    html = run(
        f"card._setWidth({width}); return html();",
        states(*(f"M{i}" for i in range(count))),
    )
    assert ('role="listbox"' in html) is listed
    assert ('role="tablist"' in html) is (not listed and count > 1)
    if listed:
        # Every massif keeps its dot, and the panel loses its missing tab.
        assert html.count('role="option"') == count
        assert html.count('class="dot"') >= count
        assert 'role="region" aria-label="M0"' in html


def test_tabs_come_back_when_the_card_widens() -> None:
    result = run(
        """const seen = [];
          for (const width of [250, 260, 400]) {
            card._setWidth(width);
            seen.push([html().includes('role="listbox"'), dom.draws.length]);
          }
          return seen;"""
    )
    # Redrawn only when the list and the tabs change places.
    assert result == [[True, 2], [True, 2], [False, 3]]


def test_drop_down_list_with_the_keyboard() -> None:
    result = run(
        """card._setWidth(250);
          const state = () => [card._listOpen, card.shadowRoot.activeElement?.name,
            card._selected, dom.elements[".options"]?.hidden];
          const seen = [];
          dom.key(".picker", "ArrowDown"); seen.push(state());
          dom.key(dom.tab(0), "ArrowDown"); seen.push(state());
          dom.key(dom.tab(1), "End"); seen.push(state());
          dom.key(dom.tab(2), "Escape"); seen.push(state());
          dom.key(".picker", "ArrowUp");
          dom.key(dom.tab(0), "ArrowUp");
          dom.key(dom.tab(2), "Enter"); seen.push(state());
          const draws = dom.draws.length;
          return { seen, draws, button: dom.elements[".picker"].attributes };"""
    )
    first, second, third = IDS
    assert result["seen"] == [
        [True, "0", first, False],
        # Moving does not choose.
        [True, "1", first, False],
        [True, "2", first, False],
        [False, ".picker", first, True],
        [False, ".picker", third, True],
    ]
    assert result["draws"] == 2
    assert result["button"]["aria-expanded"] == "false"
    assert result["button"]["aria-label"] == "Massif : Queyras, risque 2, limité"


def test_drop_down_list_by_touch() -> None:
    result = run(
        """card._setWidth(250);
          dom.click(".picker");
          const opened = card._listOpen;
          dom.click(dom.tab(1));
          const chosen = [opened, card._listOpen, card._selected];
          dom.click(".picker");
          card.shadowRoot.querySelector(".massifs").listeners.focusout({ relatedTarget: null });
          return [...chosen, card._listOpen];"""
    )
    assert result == [True, False, IDS[1], False]


@pytest.mark.parametrize("focus_leaves", [True, False])
def test_button_of_the_open_list_closes_it(focus_leaves: bool) -> None:
    """Safari does not focus a button pressed: the list loses the focus, and
    closes, before the click."""
    result = run(
        """card._setWidth(250);
          const tap = (leaves) => {
            dom.press(".picker");
            if (leaves) dom.leave();
            dom.click(".picker");
            return [card._listOpen, dom.elements[".options"].hidden];
          };
          const seen = [tap(false), tap(%s), tap(false)];
          return seen;""" % json.dumps(focus_leaves)
    )
    assert result == [[True, False], [False, True], [True, False]]


def test_button_of_the_list_with_the_keyboard_after_a_press() -> None:
    """A press without a click (a scroll) does not weigh on the next click."""
    result = run(
        """card._setWidth(250);
          dom.press(".picker");
          dom.key(".picker", "Enter");
          card._toggleList(true);
          // Enter on a button clicks it, without any pointer.
          dom.click(".picker");
          return card._listOpen;"""
    )
    assert result is False


@pytest.mark.parametrize("modifier", ["altKey", "ctrlKey", "metaKey", "shiftKey"])
@pytest.mark.parametrize("key", ["ArrowLeft", "ArrowRight", "Home", "End"])
def test_keys_with_a_modifier_are_left_to_the_browser(
    modifier: str, key: str
) -> None:
    result = run(
        """dom.key(dom.tab(0), "ArrowRight");
          const prevented = dom.key(dom.tab(1), %s, { %s: true });
          return [prevented, card._selected];""" % (json.dumps(key), modifier)
    )
    assert result == [False, IDS[1]]


def test_arrow_with_a_modifier_does_not_open_the_list() -> None:
    result = run(
        """card._setWidth(250);
          const prevented = dom.key(".picker", "ArrowDown", { altKey: true });
          return [prevented, card._listOpen];"""
    )
    assert result == [False, False]


def test_redraw_keeps_the_scroll_of_the_open_list() -> None:
    result = run(
        """dom.click(".picker");
          dom.elements[".options"].scrollTop = 120;
          const update = () => { card.hass = { language: "fr", states: {
            ...states, "sensor.m1": { ...states["sensor.m1"] } } }; };
          update();
          const open = [dom.draws.length, dom.elements[".options"].scrollTop];
          // A closed list starts from its top again.
          card._toggleList(false);
          dom.elements[".options"].scrollTop = 120;
          card.hass = { language: "fr", states };
          return [open, dom.elements[".options"]?.scrollTop ?? 0];""",
        states(*(f"M{i}" for i in range(9))),
    )
    assert result == [[2, 120], 0]


@pytest.mark.parametrize(
    ("before", "expected"),
    [
        # The tab shown, then another one reached with the keyboard.
        ('dom.click(dom.tab(1));', [".picker", "1"]),
        # No focus on the massifs: none is taken.
        ('', [None, None]),
    ],
)
def test_focus_follows_between_tabs_and_list(before: str, expected: list) -> None:
    result = run(
        """%s
          const seen = [];
          for (const width of [250, 400]) {
            card._setWidth(width);
            seen.push(card.shadowRoot.activeElement?.name ?? null);
          }
          return seen;""" % before
    )
    assert result == expected


def test_focus_of_an_option_goes_to_the_tab_shown() -> None:
    result = run(
        """card._setWidth(250);
          dom.click(".picker");
          // Moving in the list does not choose.
          dom.key(dom.tab(0), "End");
          card._setWidth(400);
          return [card.shadowRoot.activeElement.name, card._selected, card._listOpen];"""
    )
    assert result == ["0", IDS[0], False]


def test_focus_of_the_header_stays_between_tabs_and_list() -> None:
    result = run(
        """card.shadowRoot.querySelector(".head").focus();
          card._setWidth(250);
          return card.shadowRoot.activeElement.name;"""
    )
    assert result == ".head"


def test_timer_redraws_when_a_bulletin_expires() -> None:
    result = run(
        """const RealDate = Date;
          let now = RealDate.parse("2026-11-30T16:00:00Z");
          globalThis.Date = class extends RealDate {
            constructor(...args) { super(...(args.length ? args : [now])); }
            static now() { return now; }
          };
          const until = (name, value) => ({ ...states[name],
            attributes: { ...states[name].attributes, valid_until: value } });
          // The massif shown ends after another one of the tabs.
          card.hass = { language: "fr", states: { ...states,
            "sensor.chartreuse": until("sensor.chartreuse", "2026-11-30T18:00:00Z"),
            "sensor.vercors": until("sensor.vercors", "2026-11-30T17:00:00Z") } };
          const fire = () => {
            const [[id, timer]] = [...timers];
            timers.delete(id);
            now += timer.delay;
            timer.run();
            return timer.delay;
          };
          const seen = [];
          for (let step = 0; step < 2; step++) {
            const pending = timers.size;
            const delay = fire();
            seen.push([pending, delay, html().match(/bulletin périmé"/g)?.length ?? 0,
                       html().includes('<ha-card class="expired"')]);
          }
          return { seen, delay: [...timers.values()][0].delay, max: 2 ** 31 - 1 };"""
    )
    assert result["seen"] == [
        # The dot of a massif not shown greys first, then the card itself.
        [1, 3_601_000, 1, False],
        [1, 3_600_000, 2, True],
    ]
    # The third massif is current for centuries: as long as a timer can wait.
    assert result["delay"] == result["max"]


def test_timer_is_cleared() -> None:
    result = run(
        """const sizes = [timers.size];
          card.setConfig(config);
          sizes.push(timers.size);
          card.disconnectedCallback();
          sizes.push(timers.size);
          // Off the page, a new state starts no timer.
          card.hass = { language: "en", states };
          sizes.push(timers.size);
          card.connectedCallback();
          sizes.push(timers.size);
          const expired = JSON.parse(JSON.stringify(states));
          for (const state of Object.values(expired)) {
            state.attributes.status = "expired";
          }
          card.hass = { language: "fr", states: expired };
          sizes.push(timers.size);
          return sizes;"""
    )
    assert result == [1, 1, 0, 0, 1, 0]


def test_new_configuration_drops_the_timer_before_hass() -> None:
    assert run(
        """card._hass = null;
          card.setConfig(config);
          return timers.size;"""
    ) == 0


def test_display_options_apply_to_every_massif() -> None:
    result = run(
        """const first = html();
          dom.click(dom.tab(1));
          return [first, dom.elements[".panel"].innerHTML];""",
        config={"entities": IDS, "title": "Ski", "sections": ["risk", "weather"]},
    )
    for part in result:
        assert '<div class="name">Ski</div>' in part
        assert "<footer>" not in part


def test_official_pictures_of_each_massif() -> None:
    hass_states = {
        f"sensor.{name.lower()}": sensor(
            name, images={"snow_cover": {"src": f"/{name}.png"}}
        )
        for name in ("Chartreuse", "Vercors", "Queyras")
    }
    result = run(
        """const first = html();
          dom.click(dom.tab(1));
          return [first, dom.elements[".panel"].innerHTML];""",
        hass_states=hass_states,
        config={"entities": IDS, "official_images": True},
    )
    assert "/Chartreuse.png" in result[0] and "/Vercors.png" not in result[0]
    assert "/Vercors.png" in result[1] and "/Chartreuse.png" not in result[1]


def test_card_size_counts_the_tabs() -> None:
    sizes = run(
        """const several = card.getCardSize();
          card.setConfig({ entity: card._massifs[0] });
          return [several, card.getCardSize()];"""
    )
    assert sizes[0] == sizes[1] + 1


def registry(*ids: str) -> dict:
    """The registry entries of risk sensors of the integration."""
    return {
        entity_id: {
            "platform": "meteofrance_montagne",
            "translation_key": "risque_max",
            "device_id": entity_id,
        }
        for entity_id in ids
    }


def test_stub_configuration_offers_every_massif() -> None:
    hass = {
        "states": THREE | {"sensor.other": {"state": "1", "attributes": {}}},
        "entities": registry(*IDS),
    }
    stub = run_card(
        f"""MeteoFranceMontagneCard.getStubConfig(
          {json.dumps(hass)}, ["sensor.other", "sensor.vercors"], [])"""
    )
    assert stub == {
        "type": "custom:meteo-france-montagne-card",
        "entities": ["sensor.vercors", "sensor.chartreuse", "sensor.queyras"],
    }


def test_editor_picks_several_massifs() -> None:
    result = run_card(
        f"""(() => {{
          const editor = new MeteoFranceMontagneCardEditor();
          editor._hass = {{ states: {json.dumps(THREE)},
                            entities: {json.dumps(registry(*IDS))} }};
          editor._config = {{ type: "custom:x", entity: "sensor.vercors",
                              entities: ["sensor.queyras"] }};
          const events = [];
          editor.dispatchEvent = (event) => events.push(event.detail.config);
          globalThis.Event = class {{ constructor(type) {{ this.type = type; }} }};
          const field = editor._schema(WORDS.fr)[0];
          const data = editor._data();
          editor._changed({{ ...data, entities: ["sensor.queyras"] }});
          return [field, data, events[0]];
        }})()"""
    )
    field, data, changed = result
    assert field["name"] == "entities"
    assert field["selector"]["entity"]["multiple"] is True
    assert field["selector"]["entity"]["include_entities"] == IDS
    assert data == {
        "type": "custom:x",
        "entities": ["sensor.vercors", "sensor.queyras"],
        # The switch shows its default, which is not written back.
        "multi_columns": True,
        # So is the list of blocks, filled with those shown.
        "sections": [
            "warning", "risk", "problems", "activity", "snow_cover", "fresh_snow",
            "weather", "stability", "quality", "footer",
        ],
    }
    # A massif removed does not come back through `entity`.
    assert changed == {"type": "custom:x", "entities": ["sensor.queyras"]}
