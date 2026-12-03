"""Tests of how the card finds the massifs, and of what it says when it cannot.

On the states captured from a real installation (`fixtures/faizpuru_3.3.2/`)
and on synthetic cases built from them: an entity disabled, renamed or
unavailable, the integration reloading, absent or too old.
"""

from __future__ import annotations

import html as html_text
import json
from typing import Any

import pytest

from .card_js import run_card
from .test_card_reader import (
    LANGUAGES,
    PLATFORM,
    captured_hass,
    off_season,
    render,
    risk_sensor,
)

MASSIFS = ["chartreuse", "cinto_rotondo", "haute_bigorre", "haute_tarentaise", "mont_blanc"]
MONT_BLANC = risk_sensor("mont_blanc")
INTEGRATION_URL = "https://github.com/faizpuru/ha-meteofrance-montagne"


def words(language: str = "fr") -> dict:
    return run_card(f"WORDS.{language}")


def shown(text: str) -> str:
    """A word of the card as it is written in its HTML."""
    return html_text.escape(text, quote=True).replace("&#x27;", "&#39;")


def disable(hass: dict, *ids: str) -> dict:
    """A disabled entity is in neither the states nor the display registry."""
    for entity_id in ids:
        del hass["states"][entity_id]
        del hass["entities"][entity_id]
    return hass


def without_integration(hass: dict) -> dict:
    hass["states"] = {}
    hass["entities"] = {}
    hass["config"] = {"components": ["sensor"]}
    return hass


def old_integration(hass: dict) -> dict:
    """Version 2: the same entities, without any translation key."""
    for entry in hass["entities"].values():
        del entry["translation_key"]
    return hass


def js(expression: str) -> Any:
    return run_card(expression, real_reader=True)


# ── Discovery ────────────────────────────────────────────────────────────────


def test_only_the_risk_sensors_are_massifs() -> None:
    hass = captured_hass()
    found = js(f"riskSensors({json.dumps(hass)})")
    assert sorted(found) == [risk_sensor(massif) for massif in MASSIFS]


def test_a_risk_sensor_is_told_while_unavailable() -> None:
    hass = captured_hass()
    hass["states"][MONT_BLANC] = {"state": "unavailable", "attributes": {}}
    assert js(f'isRiskSensor({json.dumps(hass)}, "{MONT_BLANC}")') is True


@pytest.mark.parametrize(
    ("picked", "first"),
    [
        ([], None),
        ([risk_sensor("haute_bigorre")], risk_sensor("haute_bigorre")),
        # Neither another sensor of a massif nor an unknown one is picked.
        (["sensor.mont_blanc_weather", "sensor.nowhere"], None),
    ],
)
def test_stub_configuration_takes_real_massifs(picked: list, first: str | None) -> None:
    stub = js(
        f"MeteoFranceMontagneCard.getStubConfig("
        f"{json.dumps(captured_hass())}, {json.dumps(picked)}, [])"
    )
    assert sorted(stub["entities"]) == [risk_sensor(massif) for massif in MASSIFS]
    if first:
        assert stub["entities"][0] == first


def test_card_added_without_the_integration_says_so() -> None:
    hass = without_integration(captured_hass())
    stub, html = js(
        f"""(() => {{
          const hass = {json.dumps(hass)};
          const stub = MeteoFranceMontagneCard.getStubConfig(hass, [], []);
          const card = new MeteoFranceMontagneCard();
          card.setConfig(stub);
          card.hass = hass;
          return [stub, card.shadowRoot.innerHTML.split("</style>")[1]];
        }})()"""
    )
    assert stub["entities"] == []
    expected = words("fr")["integrationMissing"].replace("%s", "4.0.1")
    assert shown(expected) in html
    assert f'href="{INTEGRATION_URL}"' in html


@pytest.mark.parametrize(
    ("change", "problem"),
    [
        (lambda hass: hass, None),
        (without_integration, "absent"),
        (
            lambda hass: without_integration(hass)
            | {"config": {"components": [PLATFORM]}},
            "empty",
        ),
        (old_integration, "outdated"),
        # Nothing can be told without the registry.
        (lambda hass: {"states": {}}, None),
    ],
)
def test_problem_of_the_integration(change, problem: str | None) -> None:
    assert js(f"integrationProblem({json.dumps(change(captured_hass()))})") == problem


def test_a_card_without_a_massif_follows_the_integration() -> None:
    touched = js(
        """(() => {
          const card = new MeteoFranceMontagneCard();
          card.setConfig({ entities: [] });
          const hass = { language: "fr", states: {}, config: {} };
          return [card._touched(hass, hass), card._touched(hass, { ...hass, config: {} })];
        })()"""
    )
    assert touched == [False, True]


def test_empty_list_with_massifs_asks_to_choose_one() -> None:
    html = js(
        f"""(() => {{
          const card = new MeteoFranceMontagneCard();
          card.setConfig({{ entities: [] }});
          card.hass = {json.dumps(captured_hass())};
          return card.shadowRoot.innerHTML.split("</style>")[1];
        }})()"""
    )
    assert shown(words()["noEntity"]) in html


# ── Fallback messages ────────────────────────────────────────────────────────


def message(key: str, language: str = "fr") -> str:
    return shown(words(language)[key].replace("%s", "4.0.1"))


@pytest.mark.parametrize("language", LANGUAGES)
@pytest.mark.parametrize(
    ("change", "massif", "key"),
    [
        (without_integration, "mont_blanc", "integrationMissing"),
        (old_integration, "mont_blanc", "integrationOutdated"),
        (lambda hass: hass, "mont_blanc_weather", "wrongSensor"),
    ],
)
def test_integration_messages(language: str, change, massif: str, key: str) -> None:
    hass = change(captured_hass(language))
    entity = f"sensor.{massif}" if massif.endswith("weather") else risk_sensor(massif)
    html = render(hass, config={"entity": entity})
    assert message(key, language) in html
    assert 'class="level"' not in html
    assert (f'href="{INTEGRATION_URL}"' in html) is (key != "wrongSensor")


def test_sensor_of_another_integration_is_refused() -> None:
    hass = captured_hass()
    hass["states"]["sensor.other"] = {
        "state": "3",
        "attributes": {"integration": "meteo_france_montagne", "massif_id": 3},
    }
    hass["entities"]["sensor.other"] = {
        "platform": "meteo_france_montagne", "translation_key": "risk",
    }
    html = render(hass, config={"entity": "sensor.other"})
    assert message("wrongSensor") in html


@pytest.mark.parametrize("language", LANGUAGES)
@pytest.mark.parametrize("renamed", [False, True])
def test_risk_sensor_disabled_or_renamed(language: str, renamed: bool) -> None:
    """The card keeps the old entity id: it asks to choose the sensor again."""
    hass = captured_hass(language)
    if renamed:
        for key in ("states", "entities"):
            hass[key]["sensor.new_name"] = hass[key][MONT_BLANC]
    disable(hass, MONT_BLANC)
    html = render(hass)
    assert shown(words(language)["missing"].replace("%s", MONT_BLANC)) in html
    if renamed:
        # Under its new id it is the same massif, with all its entities.
        again = render(hass, config={"entity": "sensor.new_name"})
        assert 'class="level"' in again and 'class="missing-data"' not in again


def test_tab_of_an_unrecognised_sensor() -> None:
    html = render(
        captured_hass(),
        config={"entities": [MONT_BLANC, "sensor.mont_blanc_weather"]},
    )
    assert words()["tabNotes"]["unrecognized"] + '"' in html


def test_nothing_missing_in_the_capture() -> None:
    assert 'class="missing-data"' not in render(captured_hass())


@pytest.mark.parametrize("language", LANGUAGES)
def test_one_line_for_the_missing_data(language: str) -> None:
    hass = disable(
        captured_hass(language),
        "sensor.mont_blanc_snowpack_stability",
        "sensor.mont_blanc_weather",
    )
    html = render(hass)
    assert html.count('class="missing-data"') == 1
    assert message("missingData", language) in html
    assert 'class="level"' in html


def test_unavailable_sensor_is_missing_data() -> None:
    hass = captured_hass()
    hass["states"]["sensor.mont_blanc_weather"] = {
        "state": "unavailable", "attributes": {"restored": True},
    }
    assert 'class="missing-data"' in render(hass)


@pytest.mark.parametrize(
    ("config", "told"),
    [
        # The only section the missing sensor feeds, then another one.
        ({"sections": ["risk", "problems", "snow_cover", "fresh_snow"]}, False),
        ({"sections": ["risk", "weather"]}, True),
    ],
)
def test_hidden_section_misses_nothing(config: dict, told: bool) -> None:
    hass = disable(captured_hass(), "sensor.mont_blanc_weather")
    assert ('class="missing-data"' in render(hass, config=config)) is told


def test_disabled_pictures_leave_the_drawings() -> None:
    hass = disable(captured_hass(), "image.mont_blanc_weather_overview")
    html = render(hass, config={"official_images": True})
    assert '<table class="weather"' in html
    assert 'class="missing-data"' not in html


def test_integration_reloading_then_back() -> None:
    """While it reloads, its entities stay, unavailable and restored."""
    hass = captured_hass()
    reloading = captured_hass()
    for entity_id in reloading["states"]:
        if "mont_blanc" in entity_id:
            reloading["states"][entity_id] = {
                "entity_id": entity_id,
                "state": "unavailable",
                "attributes": {"restored": True},
            }
    during, after = run_card(
        f"""(() => {{
          const card = new MeteoFranceMontagneCard();
          card.setConfig({{ entity: "{MONT_BLANC}", official_images: true }});
          const draw = (hass) => {{
            card.hass = hass;
            return card.shadowRoot.innerHTML.split("</style>")[1];
          }};
          const before = {json.dumps(hass)};
          draw(before);
          const during = draw({json.dumps(reloading)});
          return [during, draw(before)];
        }})()""",
        real_reader=True,
        now="2026-12-01T09:00:00+01:00",
    )
    assert '<div class="name">Mont-Blanc</div>' in during
    assert message("unavailable") in during
    assert 'class="missing-data"' not in during and "<img" not in during
    assert 'class="level"' in after and "<img" in after


@pytest.mark.parametrize("language", LANGUAGES)
def test_off_season_is_neutral_with_the_message(language: str) -> None:
    html = render(off_season(captured_hass(language)))
    assert message("offSeason", language) in html
    assert 'Pas de bulletin. <a href="https://meteofrance.com"' in html
    assert '<div class="notice" lang="fr">' in html
    assert ('class="french-note"' in html) is (language != "fr")


@pytest.mark.parametrize("text", ["", None])
def test_off_season_without_a_message(text: str | None) -> None:
    hass = off_season(captured_hass())
    hass["states"][MONT_BLANC]["attributes"]["message"] = text
    html = render(hass)
    assert message("offSeason") in html
    assert ' lang="fr"' not in html.replace('data-lang', '')


# ── Safety mention ───────────────────────────────────────────────────────────


@pytest.mark.parametrize("language", LANGUAGES)
def test_the_danger_is_said_to_apply_off_the_pistes(language: str) -> None:
    html = render(captured_hass(language), config={"sections": ["risk"]})
    head = html.split('<div class="level')[0]
    assert f'<div class="scope">{shown(words(language)["scope"])}</div>' in head
    assert html.count('class="scope"') == 1


def test_no_mention_without_a_bulletin() -> None:
    assert 'class="scope"' not in render(off_season(captured_hass()))


# ── Card picker and editor ───────────────────────────────────────────────────


@pytest.mark.parametrize(
    ("browser", "name"),
    [
        ("fr-FR", "Carte avalanche et neige (BERA)"),
        ("en-US", "Avalanche and snow card (BERA)"),
    ],
)
def test_card_picker(browser: str, name: str) -> None:
    (entry,) = run_card("window.customCards", browser)
    assert entry["name"] == name
    assert entry["documentationURL"] == (
        "https://github.com/Pulpyyyy/meteo-france-montagne-card#readme"
    )


# Just enough of `document` for the editor to build itself.
EDITOR = """
globalThis.Event = class { constructor(type) { this.type = type; } };
globalThis.document = {
  createElement: (tag) => ({
    tag, attributes: {}, hidden: false, innerHTML: "",
    setAttribute(key, value) { this.attributes[key] = value; },
    addEventListener() {},
  }),
};
const editor = new MeteoFranceMontagneCardEditor();
const children = [];
editor.appendChild = (child) => children.push(child);
const seen = () => {
  const [alert, form] = children;
  const picker = form.schema.find((field) => field.name === "entities");
  return {
    tags: children.map((child) => child.tag),
    hidden: alert.hidden,
    alert: alert.innerHTML,
    picker: picker ? picker.selector.entity : null,
    schemas: form.schema,
  };
};
"""


def test_editor_offers_the_risk_sensors_only() -> None:
    result = js(
        f"""(() => {{ {EDITOR}
          editor.setConfig({{ entities: [] }});
          editor.hass = {json.dumps(captured_hass())};
          return seen();
        }})()"""
    )
    assert result["tags"] == ["ha-alert", "ha-form"]
    assert result["hidden"] is True
    picker = result["picker"]
    assert picker["integration"] == PLATFORM and picker["domain"] == "sensor"
    assert sorted(picker["include_entities"]) == [risk_sensor(m) for m in MASSIFS]


@pytest.mark.parametrize(
    ("change", "key"),
    [
        (without_integration, "integrationMissing"),
        (old_integration, "integrationOutdated"),
        (
            lambda hass: disable(hass, *(risk_sensor(m) for m in MASSIFS)),
            "noRiskSensor",
        ),
    ],
)
def test_editor_says_why_it_has_no_massif(change, key: str) -> None:
    """No empty picker, and the link to the integration."""
    result = js(
        f"""(() => {{ {EDITOR}
          editor.setConfig({{ entities: [] }});
          editor.hass = {json.dumps(change(captured_hass()))};
          return seen();
        }})()"""
    )
    assert result["picker"] is None
    assert result["hidden"] is False
    assert message(key) in result["alert"]
    assert f'href="{INTEGRATION_URL}"' in result["alert"]


def test_editor_follows_the_integration() -> None:
    """Redrawn when massifs appear, not at every other state change."""
    result = js(
        f"""(() => {{ {EDITOR}
          const full = {json.dumps(captured_hass())};
          const none = {{ ...full, states: {{}}, entities: {{}} }};
          editor.setConfig({{ entities: [] }});
          editor.hass = none;
          const before = seen();
          editor.hass = full;
          const after = seen();
          editor.hass = {{ ...full, states: {{ ...full.states }} }};
          return [before.picker, after.picker !== null, after.hidden,
                  seen().schemas === after.schemas, children.length];
        }})()"""
    )
    # The last state changed no massif: the form's schema is not written again.
    assert result == [None, True, True, True, 2]


# ── Translations ─────────────────────────────────────────────────────────────

NEW_WORDS = [
    "cardName", "scope", "missing", "missingData", "integrationMissing",
    "integrationOutdated", "noRiskSensor", "wrongSensor", "integrationLink",
    "offSeason", "officialImagesHelper",
]


def paths(block: dict, prefix: str = "") -> dict:
    found: dict = {}
    for key, value in block.items():
        if isinstance(value, dict):
            found |= paths(value, f"{prefix}{key}.")
        else:
            found[prefix + key] = value
    return found


@pytest.mark.parametrize("language", LANGUAGES)
def test_every_language_has_every_word(language: str) -> None:
    english, own = paths(words("en")), paths(words(language))
    assert own.keys() == english.keys()
    assert [key for key, value in own.items() if not value] == ["zones.all"]
    for key, value in english.items():
        assert own[key].count("%s") == value.count("%s") or key in (
            "dayOfMonth", "firstOfMonth",
        ), key
    if language != "en":
        for key in [*NEW_WORDS, "tabNotes.off_season", "tabNotes.unrecognized"]:
            assert own[key] != english[key], key
