"""The card on faizpuru/ha-meteofrance-montagne 4.0.1.

On the states captured from a real installation (`fixtures/faizpuru_4.0.1/`),
and on copies of them edited for what that day did not show: an expired bulletin
as 4.0.1 publishes it, and a massif out of season. The tests of the reader on
3.3.2 are in `test_card_reader.py`.
"""

from __future__ import annotations

import copy
import json
from pathlib import Path
import re

import pytest

from .card_js import run_card
from .test_card_reader import attrs_of, model, read, render, risk_sensor

CAPTURE = Path(__file__).parent / "fixtures" / "faizpuru_4.0.1"
MASSIFS = ["mont_blanc", "haute_tarentaise", "chartreuse", "cinto_rotondo", "haute_bigorre"]
# The bulletins of the capture hold until 18:00 in Paris on 2026-12-03.
EVENING = "2026-12-02T21:00:00+01:00"
AFTER = "2026-12-03T19:00:00+01:00"


def _load(name: str):
    return json.loads((CAPTURE / name).read_text(encoding="utf-8"))


def captured_hass(language: str = "fr") -> dict:
    return {
        "language": language,
        "states": {state["entity_id"]: state for state in _load("states.json")},
        "entities": {e["entity_id"]: e for e in _load("entity_registry.json")},
        "devices": {device["id"]: device for device in _load("device_registry.json")},
    }


def expired(hass: dict, massif: str) -> dict:
    """The massif as 4.0.1 publishes it once its bulletin is past: no risk, no
    warning, and `bulletin_expire` on every sensor. The rest is kept."""
    hass = copy.deepcopy(hass)
    for entity_id, state in hass["states"].items():
        domain, name = entity_id.split(".")
        if domain == "sensor" and name.startswith(f"{massif}_"):
            state["attributes"]["bulletin_expire"] = True
    sensor = hass["states"][risk_sensor(massif)]
    sensor["state"] = "unknown"
    sensor["attributes"].pop("entity_picture", None)
    return hass


def draw(hass: dict, massif: str = "mont_blanc", now: str = EVENING, **config) -> str:
    return render(hass, massif, now=now, config=config)


def test_the_capture_is_of_4_0_1() -> None:
    hass = captured_hass()
    # The states which became codes, and the attribute 4.0.1 added.
    assert hass["states"]["sensor.mont_blanc_snowpack_stability"]["state"] == "2"
    assert hass["states"]["sensor.mont_blanc_weather"]["state"] == "6"
    assert attrs_of(hass, "mont_blanc")["bulletin_expire"] is False


@pytest.mark.parametrize("massif", MASSIFS)
def test_every_massif_is_read_whole(massif: str) -> None:
    result = read(captured_hass(), massif, now=EVENING)
    assert result["recognized"] and result["missing"] == []
    attributes = result["attributes"]
    assert attributes["status"] == "valid"
    for part in ("risk", "problems", "stability", "quality", "snow_cover",
                 "fresh_snow", "weather"):
        assert attributes[part], part
    assert all(f["weather"] != "unknown" for f in attributes["weather"]["forecasts"])


@pytest.mark.parametrize("key", ["weather", "snowpack_stability"])
def test_the_coded_states_are_not_read(key: str) -> None:
    """Their words come from the attributes: no code can reach the screen."""
    hass = captured_hass()
    other = copy.deepcopy(hass)
    other["states"][f"sensor.mont_blanc_{key}"]["state"] = "98765"
    assert draw(other) == draw(hass)
    assert "98765" not in draw(other)


def test_rain_is_neither_read_nor_shown() -> None:
    hass = captured_hass()
    other = copy.deepcopy(hass)
    fresh = attrs_of(other, "mont_blanc", "fresh_snow")
    fresh["pluie_mm"] = 87654.0
    for item in fresh["mesures"] + fresh["previsions"]:
        item["pluie_mm"] = 87654.0
    assert model(other, now=EVENING) == model(hass, now=EVENING)
    assert "87654" not in draw(other)


@pytest.mark.parametrize("massif", MASSIFS)
def test_fresh_snow_split_is_that_of_the_integration(massif: str) -> None:
    hass = captured_hass()
    published = attrs_of(hass, massif, "fresh_snow")
    days = model(hass, massif, now=EVENING)["fresh_snow"]["days"]
    assert [d["date"] for d in days if d["forecast"]] == [
        p["date"][:10] for p in published["previsions"]
    ]
    observed = [d["date"] for d in days if not d["forecast"]]
    assert observed[-1] == published["date_mesure"][:10]


@pytest.mark.parametrize("massif", MASSIFS)
def test_texts_keep_their_lines_without_doubling_bullets(massif: str) -> None:
    hass = captured_hass()
    raw = attrs_of(hass, massif, "snowpack_stability")["texte"]
    shown = model(hass, massif, now=EVENING)["stability"]["text"]
    expected = [line.strip() for line in raw.split("\n") if line.strip()]
    assert [line.replace("•", "*") for line in shown.split("\n")] == expected


@pytest.mark.parametrize(
    ("text", "shown"),
    [
        ("Neige :\n- Enneigement : bon.", "Neige :\n- Enneigement : bon."),
        ("- Qualité de la neige : poudre.", "- Qualité de la neige : poudre."),
        ("* Observables : fissures.", "• Observables : fissures."),
        ("En bas :\n  – Limite skiable : 1500 m.", "En bas :\n– Limite skiable : 1500 m."),
        # Glued or on one line, as before 3.4.0: the heading takes its line.
        ("Lourde.Enneigement : bon.", "Lourde.\nEnneigement : bon."),
    ],
)
def test_a_heading_stays_with_the_mark_of_its_line(text: str, shown: str) -> None:
    assert run_card(f"cleanText({json.dumps(text)})") == shown


# ── Expired bulletin ─────────────────────────────────────────────────────────


@pytest.mark.parametrize("now", [AFTER, EVENING], ids=["past", "browser_clock_behind"])
def test_expired_bulletin_of_4_0_1(now: str) -> None:
    hass = expired(captured_hass(), "mont_blanc")
    attributes = model(hass, now=now)
    assert attributes["status"] == "expired"
    assert attributes["risk"]["max_level"] == 2
    html = draw(hass, now=now)
    assert 'class="expired-banner"' in html
    # The level, greyed by the style of an expired card, from the attributes.
    assert re.search(r'class="level-number">2<', html)
    assert "unknown" not in html
    # No outlook from a past bulletin, the rest of it stays.
    assert 'class="columns' in html


def test_expired_massif_in_the_tabs_and_the_editor() -> None:
    hass = expired(captured_hass(), "chartreuse")
    ids = [risk_sensor("mont_blanc"), risk_sensor("chartreuse")]
    result = run_card(
        f"""(() => {{
          const hass = {json.dumps(hass)};
          return {{
            tabs: {json.dumps(ids)}.map((id) => summary(hass, id)),
            found: riskSensors(hass),
            stub: MeteoFranceMontagneCard.getStubConfig(hass, [], []).entities,
          }};
        }})()""",
        real_reader=True,
        now=EVENING,
    )
    assert [(tab["level"], tab.get("note")) for tab in result["tabs"]] == [
        (2, None), (None, "expired")
    ]
    expected = sorted(risk_sensor(massif) for massif in MASSIFS)
    assert sorted(result["found"]) == expected
    assert sorted(result["stub"]) == expected


WARNING = "FORT RISQUE D'AVALANCHE"
SHOWN_WARNING = "Avis de fort risque d&#39;avalanche"


def warned(hass: dict, massif: str = "mont_blanc") -> dict:
    """The massif with a high danger warning on its risk sensor (synthetic)."""
    hass = copy.deepcopy(hass)
    attrs_of(hass, massif)["avis"] = WARNING
    return hass


def test_warning_of_a_current_bulletin() -> None:
    hass = warned(captured_hass())
    html = draw(hass)
    assert 'class="warning"' in html and SHOWN_WARNING in html
    assert 'class="expired-banner"' not in html
    assert 'class="warning"' not in draw(hass, sections=["risk", "footer"])


@pytest.mark.parametrize(
    ("flagged", "now"),
    [(False, AFTER), (True, EVENING), (True, AFTER)],
    ids=["past_validity", "bulletin_expire", "both"],
)
def test_no_warning_on_an_expired_bulletin(flagged: bool, now: str) -> None:
    hass = warned(captured_hass())
    if flagged:
        # The warning left on the sensor, so that only the card can drop it.
        hass = expired(hass, "mont_blanc")
    for options in ({}, {"sections": ["warning", "risk"]}):
        html = draw(hass, now=now, **options)
        assert 'class="expired-banner"' in html
        assert re.search(r'class="level-number">2<', html)
        assert 'class="warning"' not in html and SHOWN_WARNING not in html
        assert WARNING.lower() not in html.lower()


def test_no_warning_of_an_expired_massif_among_the_tabs() -> None:
    """Neither on the card, nor in a tab, nor in what a screen reader hears."""
    hass = expired(warned(captured_hass(), "chartreuse"), "chartreuse")
    ids = [risk_sensor("chartreuse"), risk_sensor("mont_blanc")]
    html = run_card(
        f"""(() => {{
          const card = new MeteoFranceMontagneCard();
          card.setConfig({{ entities: {json.dumps(ids)} }});
          card.hass = {json.dumps(hass)};
          return card.shadowRoot.innerHTML.split("</style>")[1];
        }})()""",
        real_reader=True,
        now=EVENING,
    )
    assert 'class="expired-banner"' in html
    assert 'class="warning"' not in html
    assert "avalanche&#39;" not in html and "fort risque" not in html.lower()


def test_the_warning_goes_when_the_bulletin_expires_on_screen() -> None:
    """No state changes at the end of validity: the timer draws again."""
    hass = warned(captured_hass())
    before, after = run_card(
        f"""(() => {{
          const card = new MeteoFranceMontagneCard();
          card.setConfig({json.dumps({"entity": risk_sensor("mont_blanc")})});
          card.hass = {json.dumps(hass)};
          const before = card.shadowRoot.innerHTML.split("</style>")[1];
          const later = Date.parse({json.dumps(AFTER)});
          globalThis.Date = class extends Date {{
            constructor(...args) {{ super(...(args.length ? args : [later])); }}
            static now() {{ return later; }}
          }};
          [...timers.values()].pop().run();
          return [before, card.shadowRoot.innerHTML.split("</style>")[1]];
        }})()""",
        real_reader=True,
        now=EVENING,
    )
    assert 'class="warning"' in before
    assert 'class="expired-banner"' in after and 'class="warning"' not in after


def test_a_false_flag_does_not_hide_the_end_of_validity() -> None:
    assert model(captured_hass(), now=AFTER)["status"] == "expired"


def test_out_of_season() -> None:
    hass = captured_hass()
    sensor = hass["states"][risk_sensor("mont_blanc")]
    sensor["state"] = "unknown"
    sensor["attributes"] = {"hors_saison": True, "message": "Reprise en novembre."}
    assert model(hass, now=EVENING)["status"] == "off_season"
    assert "Reprise en novembre." in draw(hass)
