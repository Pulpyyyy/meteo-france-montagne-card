"""Tests of the sensible weather codes (TEMPSSENSIBLE) the card names."""

from __future__ import annotations

import json

import pytest

from .card_js import run_card
from .test_card_safety import render
from .test_card_texts import TEXTS, bulletin, forecast

LANGUAGES = ["fr", "en", "it", "de", "es", "ca", "pt"]

# The table of Météo-France's XML specification published on data.gouv.fr on
# 2026-08-05 (see docs/translations.md), as written there.
SPECIFICATION = {
    0: "clair", 1: "peu nuageux", 2: "nuageux", 3: "très nuageux", 4: "couvert",
    5: "variable", 6: "voilé", 7: "mer de nuage", 30: "brume/brouillard",
    31: "brume", 32: "brouillard", 33: "brouillard dense",
    38: "brouillard givrant", 39: "brouillard givrant dense", 40: "bruine",
    49: "bruine verglaçante", 50: "pluie", 51: "pluie faible",
    52: "pluie modérée", 53: "pluie forte", 58: "pluie et neige mêlées",
    59: "pluie verglaçante", 60: "neige", 61: "neige faible",
    62: "neige modérée", 63: "neige forte", 70: "averses", 71: "rares averses",
    72: "rares averses avec ciel couvert", 73: "averses avec ciel couvert",
    77: "averses de pluie et neige mêlées",
    78: "averses de pluie et neige mêlées avec ciel couvert",
    80: "averses de neige", 81: "rares averses de neige",
    82: "rares averses de neige avec ciel couvert",
    83: "averses de neige avec ciel couvert", 84: "averses de grésil",
    85: "averses de grêle", 90: "orages", 91: "orages possibles",
    92: "averses orageuses", 93: "orages avec pluie", 97: "orages avec neige",
    98: "orages avec grêle", 99: "orages violents",
}
# Where the card does not write the words of the table to the letter.
FRENCH_EXCEPTIONS = {7: "mer de nuages", 30: "brume / brouillard"}

# The codes the card already knew keep their key.
FORMER_CODES = {
    0: "clear", 1: "few_clouds", 2: "partly_cloudy", 3: "mostly_cloudy",
    4: "overcast", 6: "hazy", 7: "sea_of_clouds", 32: "fog", 38: "freezing_fog",
    51: "light_rain", 53: "heavy_rain", 58: "rain_and_snow", 59: "freezing_rain",
    61: "light_snow", 63: "heavy_snow", 70: "showers", 71: "few_showers",
    77: "rain_and_snow_showers", 80: "snow_showers", 85: "hail_showers",
    90: "thunderstorms", 99: "severe_thunderstorms",
}


def keys_of(codes: list) -> list:
    return run_card(f"{json.dumps(codes)}.map(weatherKey)", real_reader=True)


def labels(language: str) -> dict:
    return run_card(f"WORDS.{language}.weatherKeys")


def test_the_card_knows_the_codes_of_the_specification() -> None:
    assert len(SPECIFICATION) == 45
    known = run_card("Object.keys(WEATHER_CODES).map(Number)")
    assert sorted(known) == sorted(SPECIFICATION)
    # One key of its own for each code.
    assert len(set(keys_of(list(SPECIFICATION)))) == 45


@pytest.mark.parametrize("language", LANGUAGES)
def test_every_code_has_a_label_of_its_own(language: str) -> None:
    words = labels(language)
    keys = keys_of(list(SPECIFICATION))
    assert set(words) == {*keys, "unknown"}
    named = [words[key] for key in keys]
    assert all(label.strip() and label != words["unknown"] for label in named)
    assert len(set(named)) == len(named)


def test_french_labels_are_those_of_meteo_france() -> None:
    words = labels("fr")
    expected = SPECIFICATION | FRENCH_EXCEPTIONS
    for code, key in zip(expected, keys_of(list(expected))):
        assert words[key].lower() == expected[code], code


def test_former_codes_keep_their_key() -> None:
    assert len(FORMER_CODES) == 22
    assert keys_of(list(FORMER_CODES)) == list(FORMER_CODES.values())


@pytest.mark.parametrize(
    ("code", "french", "english"),
    [
        (40, "Bruine", "Drizzle"),
        (49, "Bruine verglaçante", "Freezing drizzle"),
        (81, "Rares averses de neige", "Few snow showers"),
    ],
)
def test_codes_once_misnamed_are_drawn(code: int, french: str, english: str) -> None:
    [key] = keys_of([code])
    weather = TEXTS["weather"] | {
        "forecasts": [forecast("2026-11-22T06:00:00+01:00") | {"weather": key}]
    }
    for language, label in (("fr", french), ("en", english)):
        html = render(bulletin(weather=weather), language)
        assert f'<td class="sky">{label}</td>' in html


@pytest.mark.parametrize(
    ("codes", "key"),
    [
        ([8, 15, 20, 29], "partly_cloudy"),
        ([34, 37], "fog"),
        ([41, 48], "drizzle"),
        ([54, 57], "rain"),
        ([64, 69], "snow"),
        ([74, 79], "showers"),
        ([86, 89], "snow_showers"),
        ([94, 96], "thunderstorms"),
        ([100, 1000], "unknown"),
    ],
)
def test_an_unknown_code_takes_the_label_of_its_tens(codes: list, key: str) -> None:
    assert keys_of(codes) == [key] * len(codes)
