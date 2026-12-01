"""Tests of the top of the sea of clouds, given by time in the weather table."""

from __future__ import annotations

import re
from typing import Any

import pytest

from .test_card_reader import LANGUAGES, attrs_of, captured_hass, model, render
from .test_card_texts import TEXTS, bulletin, forecast
from .test_card_safety import render as render_bulletin

SKY = re.compile(r'<td class="sky">(.*?)</td>', re.S)


def cells(html: str) -> list[str]:
    return SKY.findall(html)


def drawn(values: list[Any], weather: str = "sea_of_clouds", language: str = "fr") -> str:
    forecasts = [
        forecast(f"2026-11-22T{6 * i:02d}:00:00+01:00") | {"weather": weather, "sea_of_clouds": value}
        for i, value in enumerate(values)
    ]
    attrs = bulletin(weather=TEXTS["weather"] | {"forecasts": forecasts})
    return render_bulletin(attrs, language)


def test_real_chartreuse_time_carries_its_altitude() -> None:
    hass = captured_hass()
    forecasts = model(hass, "chartreuse")["weather"]["forecasts"]
    assert [f["sea_of_clouds"] for f in forecasts] == [None, 1300, None, None]
    assert forecasts[1]["weather"] == "sea_of_clouds"
    skies = cells(render(hass, "chartreuse"))
    assert len(skies) == 4
    assert "Mer de nuages" in skies[1] and "1300 m" in skies[1]
    assert all("sea-top" not in sky for sky in skies[:1] + skies[2:])


@pytest.mark.parametrize(
    "raw", [None, -1, 0, "", "  ", "abc", "-1", "nan", True, [], {}, "unknown"]
)
def test_no_altitude_means_nothing_is_shown(raw: Any) -> None:
    hass = captured_hass()
    attrs_of(hass, "chartreuse", "weather")["echeances"][1]["mer_nuages"] = raw
    forecasts = model(hass, "chartreuse")["weather"]["forecasts"]
    assert forecasts[1]["sea_of_clouds"] is None
    assert "sea-top" not in render(hass, "chartreuse")


def test_a_missing_key_is_no_altitude() -> None:
    hass = captured_hass()
    del attrs_of(hass, "chartreuse", "weather")["echeances"][1]["mer_nuages"]
    assert model(hass, "chartreuse")["weather"]["forecasts"][1]["sea_of_clouds"] is None


def test_a_numeric_string_is_read() -> None:
    hass = captured_hass()
    attrs_of(hass, "chartreuse", "weather")["echeances"][1]["mer_nuages"] = "1450"
    assert model(hass, "chartreuse")["weather"]["forecasts"][1]["sea_of_clouds"] == 1450


def test_several_times_each_have_their_own_altitude() -> None:
    skies = cells(drawn([1300, None, 1500, -1]))
    assert "1300 m" in skies[0]
    assert "sea-top" not in skies[1]
    assert "1500 m" in skies[2]
    assert "sea-top" not in skies[3]
    assert not re.search(r"-1|>0 m", "".join(skies))


def test_an_altitude_is_shown_even_when_the_sky_is_not_a_sea_of_clouds() -> None:
    [sky] = cells(drawn([1300], weather="clear"))
    assert sky.startswith("Clair")
    assert "1300 m" in sky
    assert 'aria-label="Mer de nuages : 1300 m"' in sky


@pytest.mark.parametrize("language", LANGUAGES)
def test_the_altitude_is_spoken_in_every_language(language: str) -> None:
    [sky] = cells(drawn([1300], language=language))
    label = re.search(r'aria-label="([^"]*)"', sky)[1]
    assert label.endswith("1300 m") and len(label) > len("1300 m") + 3


def test_the_altitude_has_its_own_unbroken_line() -> None:
    html = drawn([1300])
    # The number and its unit share a no-break space, the line never wraps.
    assert "1300 m</span>" in html
    assert not re.search(r"1300 m", html)
    from .card_js import run_card

    styles = run_card("MeteoFranceMontagneCard.styles")
    rule = re.search(r"\.sea-top \{([^}]*)\}", styles)[1]
    assert "white-space: nowrap" in rule and "display: flex" in rule
    # The two narrow-card thresholds shrink it with the rest of the table.
    assert re.search(r"max-width: 259px\) \{[^@]*\.sea-top \{ font-size: 10px", styles, re.S)


@pytest.mark.parametrize("language", ["de", "es", "pt"])
def test_long_languages_keep_their_words_whole_with_an_altitude(language: str) -> None:
    from .card_js import run_card

    label = run_card(f"WORDS.{language}.weatherKeys.sea_of_clouds")
    [sky] = cells(drawn([1300], language=language))
    # The sky word is untouched by the altitude: it is its own text node, the
    # altitude follows in a block of its own (no word is cut or isolated).
    assert sky.startswith(label + "<span class=\"sea-top\"")
    styles = run_card("MeteoFranceMontagneCard.styles")
    assert "td.sky { white-space: normal; overflow-wrap: normal; hyphens: manual; }" in styles
