"""Tests of the reader of faizpuru/ha-meteofrance-montagne.

First on the states captured from a real installation
(`fixtures/faizpuru_3.3.2/`), then on synthetic cases: copies of the captured
states edited for what that day did not show.
"""

from __future__ import annotations

import copy
import json
from pathlib import Path
import re
from typing import Any

import pytest

from .card_js import run_card

CAPTURE = Path(__file__).parent / "fixtures" / "faizpuru_3.3.2"
PLATFORM = "meteofrance_montagne"
# The bulletins of the capture hold until 18:00 in Paris on 2026-12-01.
MORNING = "2026-12-01T09:00:00+01:00"
LANGUAGES = ["fr", "en", "it", "de", "es", "ca", "pt"]


def _load(name: str) -> Any:
    return json.loads((CAPTURE / name).read_text(encoding="utf-8"))


def captured_hass(language: str = "fr") -> dict:
    """The captured installation, shaped like the `hass` of a card."""
    return {
        "language": language,
        "states": {state["entity_id"]: state for state in _load("states.json")},
        "entities": {
            entry["entity_id"]: entry for entry in _load("entity_registry.json")
        },
        "devices": {device["id"]: device for device in _load("device_registry.json")},
    }


def risk_sensor(massif: str) -> str:
    return f"sensor.{massif}_avalanche_risk"


def attrs_of(hass: dict, massif: str, entity: str = "avalanche_risk") -> dict:
    """The attributes of one captured sensor, to be edited in place."""
    return hass["states"][f"sensor.{massif}_{entity}"]["attributes"]


def read(hass: dict, massif: str = "mont_blanc", **options: Any) -> dict:
    """What the reader makes of one massif."""
    options.setdefault("now", MORNING)
    return run_card(
        f"readMassif({json.dumps(hass)}, {json.dumps(risk_sensor(massif))})",
        real_reader=True,
        **options,
    )


def model(hass: dict, massif: str = "mont_blanc", **options: Any) -> dict:
    return read(hass, massif, **options)["attributes"]


def render(hass: dict, massif: str = "mont_blanc", **options: Any) -> str:
    """The HTML of a card of one massif, drawn by the real reader."""
    config = {"entity": risk_sensor(massif)} | options.pop("config", {})
    options.setdefault("now", MORNING)
    return run_card(
        f"""(() => {{
          const card = new MeteoFranceMontagneCard();
          card.setConfig({json.dumps(config)});
          card.hass = {json.dumps(hass)};
          return card.shadowRoot.innerHTML.split("</style>")[1];
        }})()""",
        real_reader=True,
        **options,
    )


def bands(*items: tuple) -> list[dict]:
    return [
        {"zone": zone, "level": level, "evolution": evolution}
        for zone, level, evolution in items
    ]


# ── The five captured massifs ────────────────────────────────────────────────


@pytest.mark.parametrize(
    ("massif", "name", "split", "altitude", "levels", "aspects", "problems"),
    [
        (
            "mont_blanc", "Mont-Blanc", "altitude", 1800,
            bands(("below", 1, None), ("above", 2, None)),
            ["N", "NE", "E", "W", "NW"], [2, 5],
        ),
        (
            "haute_tarentaise", "Haute-Tarentaise", "altitude", 1800,
            bands(("below", 1, None), ("above", 2, None)),
            ["N", "NE", "E", "W", "NW"], [2, 3],
        ),
        (
            "chartreuse", "Chartreuse", None, None,
            bands(("all", 1, None)), [], [5],
        ),
        (
            "cinto_rotondo", "Cinto Rotondo", "altitude", 1900,
            bands(("below", 1, None), ("above", 2, None)),
            ["N", "NE", "E"], [2],
        ),
        (
            "haute_bigorre", "Haute-Bigorre", None, None,
            bands(("all", 1, None)), [], [6],
        ),
    ],
)
def test_captured_massif(
    massif, name, split, altitude, levels, aspects, problems
) -> None:
    result = read(captured_hass(), massif)
    attrs = result["attributes"]
    assert result["recognized"] and result["missing"] == []
    assert attrs["massif"] == name
    assert attrs["status"] == "valid"
    assert attrs["valid_until"] == "2026-12-01T17:00:00.000Z"
    assert attrs["amended"] is False and attrs["warning"] is None
    assert attrs["risk"]["split"] == split
    assert attrs["risk"]["altitude"] == altitude
    assert attrs["risk"]["bands"] == levels
    assert attrs["risk"]["max_level"] == max(item["level"] for item in levels)
    assert attrs["slopes"]["aspects"] == aspects
    assert attrs["problems"] == [{"code": code} for code in problems]
    assert sorted(result["images"]) == [
        "fresh_snow", "risk", "slopes", "snow_cover", "weather",
    ]


def test_dates_and_outlook() -> None:
    attrs = model(captured_hass())
    assert attrs["issued"] == "2026-11-30T15:00:00.000Z"
    assert attrs["outlook"]["level"] == 2
    assert attrs["outlook"]["date"] == "2026-12-02"
    assert attrs["outlook"]["comment"].startswith("Temps ensoleillé et vent faible.")


def test_snow_cover_gathers_both_sides() -> None:
    assert model(captured_hass())["snow_cover"] == {
        "limit_north": 1400,
        "limit_south": 1400,
        "levels": [
            {"altitude": 1500, "north": 70, "south": 60},
            {"altitude": 2000, "north": 125, "south": 120},
            {"altitude": 2500, "north": 150, "south": 140},
        ],
    }


def test_fresh_snow_is_split_from_the_measures() -> None:
    """Four analyses, then the forecasts: the integration's `previsions` starts
    with the analysis of 11-30, and its state is that of 11-29."""
    hass = captured_hass()
    source = attrs_of(hass, "mont_blanc", "fresh_snow")
    assert source["previsions"][0]["date"].startswith("2026-11-30")
    fresh = model(hass)["fresh_snow"]
    assert fresh["altitude"] == 1800
    assert [(day["date"], day["forecast"]) for day in fresh["days"]] == [
        ("2026-11-27", False),
        ("2026-11-28", False),
        ("2026-11-29", False),
        ("2026-11-30", False),
        ("2026-12-01", True),
        ("2026-12-02", True),
    ]
    assert (fresh["days"][0]["min"], fresh["days"][0]["max"]) == (2, 3)


def test_weather_and_wind() -> None:
    weather = model(captured_hass())["weather"]
    assert (weather["wind_altitude_low"], weather["wind_altitude_high"]) == (2000, 4000)
    assert weather["comment"].startswith("Ensoleillé. Températures à 2000 m")
    assert [item["time"] for item in weather["forecasts"]] == [
        "2026-12-01T05:00:00.000Z",
        "2026-12-01T11:00:00.000Z",
        "2026-12-01T17:00:00.000Z",
        "2026-12-01T23:00:00.000Z",
    ]
    assert weather["forecasts"][0] == {
        "time": "2026-12-01T05:00:00.000Z",
        "weather": "clear",
        "freezing_level": 2500,
        "sea_of_clouds": None,
        "rain_snow_limit": None,
        "dry": True,
        "wind_low": {"direction": "variable", "speed": 5},
        "wind_high": {"direction": "N", "speed": 40},
    }


@pytest.mark.parametrize(
    ("massif", "index", "side", "direction"),
    [
        ("chartreuse", 1, "wind_high", "SW"),  # SO
        ("cinto_rotondo", 3, "wind_low", "W"),  # O
        ("cinto_rotondo", 3, "wind_high", "NW"),  # NO
    ],
)
def test_captured_wind_directions(massif, index, side, direction) -> None:
    forecast = model(captured_hass(), massif)["weather"]["forecasts"][index]
    assert forecast[side]["direction"] == direction


def test_captured_weather_keys() -> None:
    forecasts = model(captured_hass(), "chartreuse")["weather"]["forecasts"]
    assert [item["weather"] for item in forecasts] == [
        "partly_cloudy", "sea_of_clouds", "clear", "clear",
    ]


def test_long_texts_get_their_lines_back() -> None:
    attrs = model(captured_hass())
    text = attrs["stability"]["text"].split("\n")
    assert text[0] == "Déclenchements provoqués :"
    assert text[1].startswith("• Instabilités dans la neige froide :")
    assert any(line.startswith("Observables :") for line in text)
    assert any(line.startswith("Facteur aggravant :") for line in text)
    assert "Départs spontanés :" in text
    assert "*" not in attrs["stability"]["text"]
    assert attrs["quality"].startswith("Enneigement :\nPour la saison")
    assert attrs["activity"]["natural"].startswith("Plaques de fond")
    assert attrs["activity"]["accidental"].startswith("Instabilités")
    assert attrs["activity"]["summary"].split("\n")[1].startswith(
        "Déclenchements skieurs :"
    )


@pytest.mark.parametrize(
    ("massif", "name"),
    [
        ("mont_blanc", "Mont-Blanc"),
        ("haute_tarentaise", "Haute-Tarentaise"),
        ("chartreuse", "Chartreuse"),
        ("cinto_rotondo", "Cinto Rotondo"),
        ("haute_bigorre", "Haute-Bigorre"),
    ],
)
def test_captured_massif_is_drawn(massif: str, name: str) -> None:
    html = render(captured_hass(), massif)
    assert f'<div class="name">{name}</div>' in html
    assert "Risque pour mardi 1er déc." in html
    assert 'class="problems"' in html
    assert '<table class="weather"' in html
    assert 'class="snow"' in html and 'class="fresh"' in html
    assert "Émis lun. 30" in html
    assert "undefined" not in html and "NaN" not in html


@pytest.mark.parametrize("language", LANGUAGES)
def test_captured_massif_in_every_language(language: str) -> None:
    """The problems are translated from their numbers, not from the French
    labels of the integration."""
    html = render(captured_hass(language))
    chips = re.findall(r'<li class="chip">([^<]+)</li>', html)
    expected = run_card(
        f"[WORDS.{language}.problems.wind_slab, WORDS.{language}.problems.gliding_snow]"
    )
    assert chips == [text.replace("'", "&#39;") for text in expected]


def test_french_gliding_snow_is_named_as_in_the_official_bulletin() -> None:
    """The PDF of Météo-France writes « avalanches de glissement » for the
    avalanche problem 5."""
    html = render(captured_hass("fr"))
    assert '<li class="chip">Avalanches de glissement</li>' in html


# ── Entities of the massif ───────────────────────────────────────────────────


def test_entities_are_found_whatever_their_names() -> None:
    """By device and translation key: renamed, they are the same."""
    hass = captured_hass()
    renamed = {}
    for key in ("states", "entities"):
        hass[key] = {
            (
                entity_id
                if entity_id == risk_sensor("mont_blanc")
                or "mont_blanc" not in entity_id
                else renamed.setdefault(
                    entity_id, f"{entity_id.split('.')[0]}.x{len(renamed)}"
                )
            ): value
            for entity_id, value in hass[key].items()
        }
    result = read(hass)
    assert result["missing"] == []
    assert result["attributes"] == model(captured_hass())
    assert len(result["images"]) == 5


def test_name_of_the_device_given_by_the_user() -> None:
    hass = captured_hass()
    for device in hass["devices"].values():
        if device["name"] == "Mont-Blanc":
            device["name_by_user"] = "Chamonix"
    assert model(hass)["massif"] == "Chamonix"


def test_every_entity_of_the_massif_is_watched() -> None:
    hass = json.dumps(captured_hass())
    watched, touched = run_card(
        f"""(() => {{
          const hass = {hass};
          const id = "{risk_sensor('mont_blanc')}";
          const card = new MeteoFranceMontagneCard();
          card.setConfig({{ entity: id }});
          const changed = (entity) => card._touched(hass, {{
            ...hass,
            states: {{ ...hass.states, [entity]: {{ ...hass.states[entity] }} }},
          }});
          return [
            massifSource.watched(hass, id),
            [
              changed("sensor.mont_blanc_weather"),
              changed("image.mont_blanc_slope_rose"),
              changed("sensor.chartreuse_weather"),
              // A change of the registry: an entity disabled or renamed.
              card._touched(hass, {{ ...hass, entities: {{ ...hass.entities }} }}),
              card._touched(hass, hass),
            ],
          ];
        }})()""",
        real_reader=True,
    )
    assert risk_sensor("mont_blanc") in watched
    assert "sensor.mont_blanc_snowpack_stability" in watched
    assert all("mont_blanc" in entity for entity in watched)
    assert touched == [True, True, False, True, False]


def test_disabled_sister_hides_its_block() -> None:
    hass = captured_hass()
    for key in ("states", "entities"):
        del hass[key]["sensor.mont_blanc_snowpack_stability"]
        del hass[key]["sensor.mont_blanc_weather"]
    result = read(hass)
    assert result["missing"] == ["stabilite", "meteo"]
    attrs = result["attributes"]
    assert attrs["problems"] == [] and attrs["stability"] is None
    assert attrs["weather"] is None
    html = render(hass)
    assert 'class="level"' in html
    assert 'class="problems"' not in html and '<table class="weather"' not in html


@pytest.mark.parametrize(
    "sister", [{"state": "unavailable"}, {"hors_saison": True, "message": "x"}]
)
def test_sister_without_data_hides_its_block(sister: dict) -> None:
    hass = captured_hass()
    for name in ("avalanche_risk_forecast", "snowpack_stability", "fresh_snow"):
        entity = hass["states"][f"sensor.mont_blanc_{name}"]
        if "state" in sister:
            entity |= sister
        else:
            entity["attributes"] = sister
    result = read(hass)
    # Unavailable is missing data; out of season is not.
    assert result["missing"] == (
        ["risque_prevision", "stabilite", "neige_fraiche"] if "state" in sister else []
    )
    attrs = result["attributes"]
    assert attrs["outlook"] is None and attrs["fresh_snow"] is None
    assert attrs["problems"] == []


@pytest.mark.parametrize(
    "entry",
    [
        None,
        {"platform": PLATFORM, "translation_key": "neige_fraiche"},
        {"platform": "meteo_france_montagne", "translation_key": "risk"},
    ],
)
def test_only_a_risk_sensor_is_read(entry: dict | None) -> None:
    hass = captured_hass()
    sensor = risk_sensor("mont_blanc")
    if entry is None:
        del hass["entities"][sensor]
    else:
        hass["entities"][sensor] |= entry
    result = read(hass)
    assert result["recognized"] is False
    assert "risk" not in result["attributes"]
    assert run_card("WORDS.fr.wrongSensor").replace("'", "&#39;") in render(hass)


def test_missing_entity() -> None:
    assert run_card(
        'readMassif({ states: {} }, "sensor.nowhere")', real_reader=True
    ) is None
    assert 'class="notice error"' in render(captured_hass(), "nowhere")


# ── Official pictures ────────────────────────────────────────────────────────


def test_official_pictures_by_translation_key() -> None:
    hass = captured_hass()
    for entity_id, state in hass["states"].items():
        if entity_id.startswith("image."):
            state["attributes"]["entity_picture"] = f"/{entity_id}.png"
    # Not published: the address stays and serves nothing.
    hass["states"]["image.mont_blanc_slope_rose"]["state"] = "unknown"
    hass["states"]["image.mont_blanc_risk_map"]["state"] = "unavailable"
    images = read(hass)["images"]
    assert sorted(images) == ["fresh_snow", "snow_cover", "weather"]
    assert images["weather"] == {
        "src": "/image.mont_blanc_weather_overview.png",
        "name": "Mont-Blanc Weather overview",
    }
    html = render(hass, config={"official_images": True})
    assert 'src="/image.mont_blanc_weather_overview.png"' in html
    assert "slope_rose" not in html and "risk_map" not in html
    assert "/image." not in render(hass)


# ── States of the bulletin ───────────────────────────────────────────────────


@pytest.mark.parametrize(
    ("now", "status"),
    [
        ("2026-12-01T17:59:59+01:00", "valid"),
        ("2026-12-01T18:00:01+01:00", "expired"),
        # The same moments, told from elsewhere.
        ("2026-12-01T16:59:59+00:00", "valid"),
        ("2026-12-02T06:00:01+13:00", "expired"),
    ],
)
def test_expiry_follows_paris(now: str, status: str) -> None:
    assert model(captured_hass(), now=now)["status"] == status


@pytest.mark.parametrize(
    "time_zone", ["Pacific/Auckland", "America/Los_Angeles", "UTC"]
)
def test_dates_do_not_depend_on_the_browser(time_zone: str) -> None:
    local, instant, status = run_card(
        f"""[
          new Date(2026, 11, 1, 18).getTimezoneOffset(),
          parisInstant("2026-12-01T18:00:00"),
          readMassif({json.dumps(captured_hass())},
                     "{risk_sensor('mont_blanc')}").attributes.status,
        ]""",
        real_reader=True,
        time_zone=time_zone,
        now="2026-12-01T17:30:00+01:00",
    )
    # The zone was taken into account by Node.
    expected = {"Pacific/Auckland": -780, "America/Los_Angeles": 480, "UTC": 0}
    assert local == expected[time_zone]
    assert instant == "2026-12-01T17:00:00.000Z"
    assert status == "valid"


@pytest.mark.parametrize(
    ("value", "instant"),
    [
        ("2026-12-01T18:00:00", "2026-12-01T17:00:00.000Z"),
        ("2027-04-15T16:00:00", "2027-04-15T14:00:00.000Z"),
        ("2026-12-02T00:00:00", "2026-12-01T23:00:00.000Z"),
        ("2026-12-01 18:00", "2026-12-01T17:00:00.000Z"),
        ("2026-12-01T18:00:00.250", "2026-12-01T17:00:00.000Z"),
        # Summer time starts on 2027-03-28 at 02:00...
        ("2027-03-28T01:59:59", "2027-03-28T00:59:59.000Z"),
        ("2027-03-28T02:30:00", "2027-03-28T01:30:00.000Z"),
        ("2027-03-28T03:00:00", "2027-03-28T01:00:00.000Z"),
        # ...and ends on 2026-10-25 at 03:00: of the two 02:30, the first.
        ("2026-10-25T02:30:00", "2026-10-25T00:30:00.000Z"),
        ("2026-10-25T03:00:00", "2026-10-25T02:00:00.000Z"),
        # With a time zone, as they may come one day.
        ("2026-12-01T18:00:00+01:00", "2026-12-01T17:00:00.000Z"),
        ("2026-12-01T18:00:00+0100", "2026-12-01T17:00:00.000Z"),
        ("2026-12-01T17:00:00Z", "2026-12-01T17:00:00.000Z"),
        ("2026-12-01", None),
        ("2026-13-01T18:00:00", None),
        ("demain", None),
        ("", None),
        (None, None),
        (1800, None),
    ],
)
def test_paris_time(value: Any, instant: str | None) -> None:
    assert run_card(f"parisInstant({json.dumps(value)})", real_reader=True) == instant


def test_dates_with_a_time_zone_are_taken_as_they_are() -> None:
    hass = captured_hass()
    attrs_of(hass, "mont_blanc")["date_validite"] = "2026-12-01T18:00:00+01:00"
    attrs_of(hass, "mont_blanc")["last_update"] = "2026-11-30T16:00:00+01:00"
    assert model(hass) == model(captured_hass())


def test_expired_bulletin_is_drawn_greyed() -> None:
    html = render(captured_hass(), now="2026-12-01T18:00:01+01:00")
    assert "Bulletin périmé depuis mar. 1er" in html
    assert '<span class="level-number">2</span>' in html
    assert 'class="outlook"' not in html


def off_season(hass: dict) -> dict:
    """As the integration publishes it: every sensor of the massif keeps only
    these two attributes, without a state."""
    for entity_id, state in hass["states"].items():
        if entity_id.startswith("sensor.mont_blanc"):
            state["state"] = "unknown"
            state["attributes"] = {
                "hors_saison": True,
                "message": "Pas de bulletin. https://meteofrance.com",
            }
    return hass


def test_off_season() -> None:
    hass = off_season(captured_hass())
    assert model(hass) == {
        "massif": "Mont-Blanc",
        "status": "off_season",
        "message": "Pas de bulletin. https://meteofrance.com",
    }
    html = render(hass)
    assert '<div class="name">Mont-Blanc</div>' in html
    assert run_card("WORDS.fr.offSeason").replace("'", "&#39;") in html
    assert 'class="where"' not in html and 'class="level"' not in html


def test_unavailable_keeps_the_name() -> None:
    hass = captured_hass()
    hass["states"][risk_sensor("mont_blanc")] = {
        "state": "unavailable", "attributes": {},
    }
    assert model(hass) == {"massif": "Mont-Blanc"}
    html = render(hass)
    assert '<div class="name">Mont-Blanc</div>' in html
    assert run_card("WORDS.fr.unavailable").replace("'", "&#39;") in html


@pytest.mark.parametrize("value", [None, "", "bientôt"])
def test_bulletin_without_an_end_of_validity_is_not_shown(value: Any) -> None:
    """It could not be told from today's."""
    hass = captured_hass()
    attrs_of(hass, "mont_blanc")["date_validite"] = value
    assert "risk" not in model(hass)
    assert 'class="level"' not in render(hass)


def test_tabs_read_each_massif() -> None:
    hass = off_season(captured_hass())
    config = {
        "entities": [risk_sensor("chartreuse"), risk_sensor("mont_blanc")],
    }
    html = render(hass, "chartreuse", config=config)
    note = run_card("WORDS.fr.tabNotes.off_season").replace("'", "&#39;")
    assert 'aria-label="Chartreuse, risque 1, faible"' in html
    assert f'aria-label="Mont-Blanc, {note}"' in html


def test_warning_and_amendment() -> None:
    hass = captured_hass()
    attrs_of(hass, "mont_blanc").update(avis="FORT RISQUE D'AVALANCHE", amendement=True)
    attrs = model(hass)
    assert attrs["warning"] == "FORT RISQUE D'AVALANCHE" and attrs["amended"] is True


# ── Synthetic zones, slopes and problems ─────────────────────────────────────


def zone(value: Any, **where: str) -> dict:
    return {"valeur": value} | where


@pytest.mark.parametrize(
    ("zones", "split", "altitude", "expected"),
    [
        (
            [zone("3", localisation="E", evolution="4"), zone("2", localisation="O")],
            "geographic", None, bands(("east", 3, 4), ("west", 2, None)),
        ),
        (
            [zone("2", localisation="N"), zone("5", localisation="S")],
            "geographic", None, bands(("north", 2, None), ("south", 5, None)),
        ),
        # An altitude left in `localisation`.
        (
            [zone("1", localisation="<2200"), zone("2", localisation=">2200")],
            "altitude", 2200, bands(("below", 1, None), ("above", 2, None)),
        ),
        # A single zone is the whole massif, altitude or not.
        ([zone("3", altitude="<2000m")], None, None, bands(("all", 3, None))),
        # Unknown positions are kept as published.
        (
            [zone("2", localisation="NE"), zone("3", localisation="SO")],
            "geographic", None, bands(("NE", 2, None), ("SO", 3, None)),
        ),
        # Two zones with nowhere to put them are both listed.
        (
            [zone("2"), zone("3")],
            "geographic", None, bands(("all", 2, None), ("all", 3, None)),
        ),
        # A level outside the scale is not guessed.
        (
            [zone("1", altitude="<2000m"), zone("-1", altitude=">2000m")],
            "altitude", 2000, bands(("below", 1, None), ("above", None, None)),
        ),
        (None, None, None, bands(("all", 2, None))),
        ("x", None, None, bands(("all", 2, None))),
    ],
)
def test_zones(zones: Any, split, altitude, expected) -> None:
    hass = captured_hass()
    source = attrs_of(hass, "mont_blanc")
    del source["altitude_limite_m"]
    source["zones"] = zones
    risk = model(hass)["risk"]
    assert (risk["split"], risk["altitude"], risk["bands"]) == (split, altitude, expected)


@pytest.mark.parametrize(
    ("values", "expected"),
    [
        ({}, {"aspects": [], "comment": None}),
        ({"N": True, "S": None}, {"aspects": ["N"], "comment": None}),
        # Unknown is not "no dangerous slope".
        ({"S": None}, None),
        ({aspect: None for aspect in "N NE E SE S SW W NW".split()}, None),
    ],
)
def test_slopes_are_never_guessed(values: dict, expected: dict | None) -> None:
    hass = captured_hass()
    source = attrs_of(hass, "mont_blanc")
    for aspect in "N NE E SE S SW W NW".split():
        source[f"pentes_dangereuses_{aspect}"] = values.get(aspect, False)
    assert model(hass)["slopes"] == expected
    if expected is None:
        assert 'class="rose"' not in render(hass)


def test_slopes_without_their_attributes_are_hidden() -> None:
    hass = captured_hass()
    source = attrs_of(hass, "mont_blanc")
    for key in [key for key in source if key.startswith("pentes_")]:
        del source[key]
    assert model(hass)["slopes"] is None


def test_problems_once_each_and_unknown_ones_by_number() -> None:
    hass = captured_hass()
    # 6 and 6, as published for Couserans.
    attrs_of(hass, "mont_blanc", "snowpack_stability")["situations"] = [
        {"code": "6", "type": "x"}, {"code": "6", "type": "x"},
        {"code": 7}, {"code": "-1"}, {"code": ""}, None,
    ]
    assert model(hass)["problems"] == [{"code": 6}, {"code": 7}]
    chips = re.findall(r'<li class="chip">([^<]+)</li>', render(hass))
    assert chips[1] == run_card('fill(WORDS.fr.problem, 7)')


# ── Synthetic negative and missing values ────────────────────────────────────


def test_negative_values_are_no_values() -> None:
    hass = captured_hass()
    north = attrs_of(hass, "mont_blanc", "north_snow_line")
    north["niveaux"] = [
        {"altitude_m": 1500, "enneigement_cm": -1},
        {"altitude_m": -1, "enneigement_cm": 10},
    ]
    north["limite_nord_m"] = -1
    attrs_of(hass, "mont_blanc", "south_snow_line").update(
        niveaux=[{"altitude_m": 2000, "enneigement_cm": 0}], limite_sud_m=0
    )
    fresh = attrs_of(hass, "mont_blanc", "fresh_snow")
    fresh["altitude_mesure_m"] = -1
    fresh["mesures"][0] |= {"min_cm": -1, "max_cm": -1}
    weather = attrs_of(hass, "mont_blanc", "weather")
    weather["altitude_vent_1_m"] = -1
    weather["echeances"][0] |= {
        "vent": {"force_1": -1, "direction_1": "", "force_2": 0, "direction_2": "XX"},
        "iso_0": -1,
        "pluie_neige": -1,
        "temps_sensible": -1,
    }
    attrs = model(hass)
    assert attrs["snow_cover"] == {
        "limit_north": None,
        "limit_south": None,
        # One side missing at each altitude; 0 cm is a measure.
        "levels": [
            {"altitude": 1500, "north": None, "south": None},
            {"altitude": 2000, "north": None, "south": 0},
        ],
    }
    assert attrs["fresh_snow"]["altitude"] is None
    assert attrs["fresh_snow"]["days"][0] == {
        "date": "2026-11-27", "min": None, "max": None, "forecast": False,
    }
    assert attrs["weather"]["wind_altitude_low"] is None
    assert attrs["weather"]["forecasts"][0] == {
        "time": "2026-12-01T05:00:00.000Z",
        "weather": "unknown",
        "freezing_level": None,
        "sea_of_clouds": None,
        "rain_snow_limit": None,
        "dry": True,
        "wind_low": {"direction": None, "speed": None},
        "wind_high": {"direction": None, "speed": 0},
    }
    html = render(hass)
    assert not re.search(r">-1\b|-1 (m|cm)", html)


@pytest.mark.parametrize(
    ("raw", "direction"),
    [
        ("N", "N"), ("NE", "NE"), ("E", "E"), ("SE", "SE"), ("S", "S"),
        ("SO", "SW"), ("O", "W"), ("NO", "NW"),
        ("SW", "SW"), ("W", "W"), ("NW", "NW"),
        ("Vrb", "variable"), ("_", "variable"),
        ("", None), (None, None), ("NNO", None), ("constructor", None),
    ],
)
def test_wind_directions(raw: str | None, direction: str | None) -> None:
    assert run_card(
        f"readWind({json.dumps(raw)}, 10)", real_reader=True
    ) == {"direction": direction, "speed": 10}


@pytest.mark.parametrize(
    ("limit", "dry", "shown"),
    [(None, True, None), (-1, True, None), (1300, False, 1300), (-5, False, None)],
)
def test_rain_snow_limit(limit: int | None, dry: bool, shown: int | None) -> None:
    hass = captured_hass()
    attrs_of(hass, "mont_blanc", "weather")["echeances"][0]["pluie_neige"] = limit
    forecast = model(hass)["weather"]["forecasts"][0]
    assert (forecast["dry"], forecast["rain_snow_limit"]) == (dry, shown)


@pytest.mark.parametrize(
    ("code", "key"),
    [
        (0, "clear"), ("61", "light_snow"), (81, "few_snow_showers"), (5, "variable"),
        (49, "freezing_drizzle"), (99, "severe_thunderstorms"), (95, "thunderstorms"),
        (100, "unknown"), (None, "unknown"), (-1, "unknown"),
    ],
)
def test_weather_codes(code: Any, key: str) -> None:
    assert run_card(f"weatherKey({json.dumps(code)})", real_reader=True) == key


def test_a_broken_measure_does_not_move_the_forecasts() -> None:
    hass = captured_hass()
    attrs_of(hass, "mont_blanc", "fresh_snow")["mesures"][1] = None
    days = model(hass)["fresh_snow"]["days"]
    assert [day["forecast"] for day in days] == [False] * 4 + [True] * 2
    assert days[1] == {"date": None, "min": None, "max": None, "forecast": False}


@pytest.mark.parametrize("junk", [None, "", "x", 12, [], [None], {}, True])
def test_unexpected_types_do_not_break_the_card(junk: Any) -> None:
    hass = captured_hass()
    for entity_id, state in hass["states"].items():
        if entity_id.startswith("sensor.mont_blanc"):
            # The end of validity is kept, for the blocks to be read.
            state["attributes"] = {
                key: value if key == "date_validite" else copy.deepcopy(junk)
                for key, value in state["attributes"].items()
            }
    html = render(hass)
    assert '<div class="name">Mont-Blanc</div>' in html
    assert "undefined" not in html and "NaN" not in html
    assert "[object Object]" not in html


# ── Texts ────────────────────────────────────────────────────────────────────


@pytest.mark.parametrize(
    ("raw", "clean"),
    [
        ("lourde.Départs spontanés : rares.", "lourde.\nDéparts spontanés : rares."),
        ("Départs spontanés :* Au-dessus.* Plus bas.",
         "Départs spontanés :\n• Au-dessus.\n• Plus bas."),
        ("cette semaine.Limite skiable : 1500 m",
         "cette semaine.\nLimite skiable : 1500 m"),
        # An abbreviation is left alone.
        ("versants N.O. et S.E.", "versants N.O. et S.E."),
        ("Été.Écrit  deux fois\n\n  fin ", "Été. Écrit deux fois\nfin"),
        ("   ", None),
        ("", None),
        (None, None),
        (3, None),
    ],
)
def test_clean_text(raw: Any, clean: str | None) -> None:
    assert run_card(f"cleanText({json.dumps(raw)})", real_reader=True) == clean
