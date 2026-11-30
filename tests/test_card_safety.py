"""Tests of what the card says about the danger: how much, when, still or not."""

from __future__ import annotations

import json
import re

import pytest

from .card_js import run_card

# Far enough on both sides for the tests not to depend on the clock.
CURRENT = "2999-01-01T17:00:00Z"
PAST = "2020-11-30T17:00:00Z"


def band(level: int, evolution: int | None = None, zone: str = "all") -> dict:
    return {"zone": zone, "level": level, "evolution": evolution}


def attributes(*bands: dict, split: str | None = None, **changes) -> dict:
    levels = [
        value
        for item in bands
        for value in (item["level"], item["evolution"])
        if value is not None
    ]
    return {
        "massif": "X",
        "status": "valid",
        "valid_until": CURRENT,
        "amended": False,
        "risk": {
            "max_level": max(levels),
            "split": split,
            "altitude": 2200 if split == "altitude" else None,
            "bands": list(bands),
        },
        "outlook": {"date": "2999-01-02", "level": 3, "comment": "Suite"},
    } | changes


def render(attrs: dict, language: str = "fr", state: str | None = None) -> str:
    """The HTML of the card for one risk sensor."""
    sensor = {
        "state": state or str(attrs["risk"]["max_level"]),
        "attributes": attrs,
    }
    return run_card(
        f"""(() => {{
          const card = new MeteoFranceMontagneCard();
          card.setConfig({{ entity: "sensor.x_risque" }});
          card.hass = {{
            language: "{language}",
            states: {{ "sensor.x_risque": {json.dumps(sensor)} }},
          }};
          return card.shadowRoot.innerHTML.split("</style>")[1];
        }})()"""
    )


@pytest.mark.parametrize(
    ("bands", "split", "maximum_only"),
    [
        ([band(2)], None, False),
        ([band(3, zone="below"), band(3, zone="above")], "altitude", False),
        # An evolution to the level it already has changes nothing.
        ([band(4, 4)], None, False),
        ([band(3, zone="below"), band(4, zone="above")], "altitude", True),
        # One level everywhere, but not all day.
        ([band(3, 4)], None, True),
        ([band(4, 3)], None, True),
        ([band(3, zone="below"), band(3, 4, zone="above")], "altitude", True),
    ],
)
def test_badge_says_it_is_a_maximum(
    bands: list[dict], split: str | None, maximum_only: bool
) -> None:
    html = render(attributes(*bands, split=split))
    assert ('<span class="level-max">max.</span>' in html) is maximum_only
    assert ("avalanche maximal " in html) is maximum_only


@pytest.mark.parametrize(
    ("valid_until", "language", "expected"),
    [
        # 18:00 in Paris, the usual end of validity.
        ("2026-12-01T17:00:00Z", "fr", "Risque pour mardi 1er déc."),
        # Already the next day in Paris, still the day before in UTC.
        ("2026-12-01T23:30:00Z", "fr", "Risque pour mercredi 2 déc."),
        ("2026-11-22T18:00:00+01:00", "fr", "Risque pour dimanche 22 nov."),
        ("2026-12-01T17:00:00Z", "en", "Danger for Tuesday 1 Dec"),
    ],
)
def test_day_the_danger_is_for(valid_until: str, language: str, expected: str) -> None:
    html = render(attributes(band(2), valid_until=valid_until), language)
    assert f'<span class="day">{expected}</span>' in html


def test_first_of_the_month_in_the_dates_of_the_bulletin() -> None:
    assert run_card(
        'moment({ language: "fr" }, "2026-12-01T17:00:00Z")'
    ) == "mar. 1er déc. 18 h"


def test_amended_is_told_in_the_header() -> None:
    html = render(attributes(band(2), amended=True))
    head, rest = html.split('<div class="where">')
    assert '<span class="pill amended">Rectifié</span>' in head
    assert "Rectifié" not in rest
    assert "Rectifié" not in render(attributes(band(2)))


def test_current_bulletin() -> None:
    html = render(attributes(band(2)))
    assert "expired" not in html
    assert 'class="outlook"' in html


@pytest.mark.parametrize(
    ("changes", "state"),
    [
        ({"status": "expired", "valid_until": PAST}, "unknown"),
        # The end of validity is past, the integration has not updated yet.
        ({"valid_until": PAST}, "2"),
    ],
)
def test_expired_bulletin(changes: dict, state: str) -> None:
    html = render(attributes(band(2), **changes), state=state)
    assert '<ha-card class="expired"' in html
    # Written on the card, in Paris time, not in a tooltip.
    assert (
        "<span>Bulletin périmé depuis lun. 30 nov. 18 h : "
        "dernières données reçues</span>"
    ) in html
    assert not re.search(r'title="[^"]*périmé', html)
    assert 'class="outlook"' not in html
    assert '<span class="level-number">2</span>' in html


def test_expired_status_with_an_end_of_validity_to_come() -> None:
    html = render(attributes(band(2), status="expired"), "en")
    assert "<span>Bulletin expired: last data received</span>" in html


def test_expired_card_is_grey() -> None:
    styles = run_card("MeteoFranceMontagneCard.styles")
    assert ".expired .figures > * { filter: grayscale(1); }" in styles
    assert ".expired .level, .expired .mini-level" in styles


def test_card_redraws_once_the_validity_ends() -> None:
    """No state of the bulletin changes at that moment: the clock is read."""
    touched = run_card(
        """(() => {
          const card = new MeteoFranceMontagneCard();
          card.setConfig({ entity: "sensor.x_risque" });
          const hass = { language: "fr", states: {} };
          const before = card._touched(hass, hass);
          card._expiresAt = new Date(Date.now() - 1000);
          return [before, card._touched(hass, hass)];
        })()"""
    )
    assert touched == [False, True]


@pytest.mark.parametrize(
    ("bands", "split"),
    [
        ([band(3, 4)], None),
        ([band(2, zone="below"), band(3, 4, zone="above")], "altitude"),
        ([band(2, zone="west"), band(3, 4, zone="east")], "geographic"),
        ([band(2, zone="north"), band(3, 4, zone="south")], "geographic"),
    ],
)
def test_evolving_band_has_both_colours(bands: list[dict], split: str | None) -> None:
    html = render(attributes(*bands, split=split))
    (evolving,) = re.findall(r'<g class="evolving".*?</g>', html, re.S)
    assert re.findall(r'fill="(#\w+)"', evolving) == ["#FF9900", "#FF0000"]
    assert ">3→4</text>" in html
    assert "↗" not in html


def test_level_5_figures_are_on_plates() -> None:
    html = render(
        attributes(
            band(3, zone="west"), band(5, 4, zone="east"), split="geographic"
        )
    )
    # The chequerboard only fills the zone.
    assert re.search(r'fill="url\(#mfm-chk-\d+\)"', html)
    assert re.search(
        r'<rect [^>]*fill="#fff"[^>]*></rect>\s*<text class="figure"[^>]*>5→4</text>',
        html,
    )
    assert 'class="level level-5"' in html


def test_unplaced_zones_show_the_evolution() -> None:
    html = render(
        attributes(band(2, zone="SO"), band(3, 4, zone="NE"), split="geographic")
    )
    levels = re.findall(r'<span class="mini-level"[^>]*>(\d)</span>(→?)', html)
    # The two bands, then the outlook.
    assert levels == [("2", ""), ("3", "→"), ("4", ""), ("3", "")]
