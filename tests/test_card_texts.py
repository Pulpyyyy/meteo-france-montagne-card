"""Tests of the texts of the card, and of how its figures are read."""

from __future__ import annotations

import re

import pytest

from .test_card_safety import PAST, attributes, band, render

# What Météo-France writes, each text its own word to be found by.
TEXTS = {
    "stability": {"title": "Chapo du bulletin", "text": "Texte de stabilite"},
    "activity": {"natural": "Activite naturelle", "accidental": "Activite skieur"},
    "slopes": {"aspects": ["N", "NE", "SW", "W"], "comment": "Commentaire des pentes"},
    "quality": "Texte de qualite",
    "weather": {
        "comment": "Commentaire meteo",
        "wind_altitude_low": 2000,
        "wind_altitude_high": 3000,
        "forecasts": [],
    },
}
FRENCH_TEXTS = [
    "Chapo du bulletin",
    "Texte de stabilite",
    "Activite naturelle",
    "Activite skieur",
    "Commentaire des pentes",
    "Texte de qualite",
    "Commentaire meteo",
    "Suite",
    "Commentaire du risque",
]
NOTE = "Bulletin text in French (Météo-France)"


def forecast(time: str, *, dry: bool = True, direction: str = "N") -> dict:
    return {
        "time": time,
        "weather": "clear",
        "freezing_level": 2000,
        "rain_snow_limit": None if dry else 1300,
        "dry": dry,
        "wind_low": {"direction": direction, "speed": 30},
        "wind_high": {"direction": direction, "speed": 80},
    }


def bulletin(**changes) -> dict:
    attrs = attributes(band(3)) | TEXTS
    attrs["risk"] = attrs["risk"] | {"comment": "Commentaire du risque"}
    attrs["weather"] = TEXTS["weather"] | {
        "forecasts": [forecast("2026-11-22T06:00:00+01:00")]
    }
    return attrs | changes


def lang_fr_contents(html: str) -> str:
    """The text of every element marked as French, joined."""
    return " | ".join(
        match[2]
        for match in re.finditer(r'<(\w+)[^<>]* lang="fr">(.*?)</\1>', html, re.S)
    )


@pytest.mark.parametrize("language", ["en", "fr"])
def test_texts_of_meteo_france_are_marked_french(language: str) -> None:
    html = render(bulletin(), language)
    marked = lang_fr_contents(html)
    for text in FRENCH_TEXTS:
        assert text in marked, text
    # Neither the card as a whole nor its own words.
    assert not re.search(r"<ha-card[^>]* lang=", html)
    for own in ("Natural avalanches", "Départs spontanés", "Snow", "Neige continue"):
        assert own not in marked


@pytest.mark.parametrize(
    ("language", "noted"),
    # "nl" has no words of its own: it reads the English note.
    [("en", True), ("fr", False), ("fr-CA", False), ("nl", True)],
)
def test_one_mention_of_the_french_text(language: str, noted: bool) -> None:
    html = render(bulletin(), language)
    assert html.count('class="french-note"') == int(noted)
    if noted:
        assert html.count(NOTE) == 1
        assert '<span class="french-pill" aria-hidden="true">FR</span>' in html
        # Right under the headline.
        assert (
            html.index('class="headline')
            < html.index('class="french-note"')
            < html.index('class="where"')
        )


def test_no_mention_without_a_french_text() -> None:
    html = render(
        attributes(band(2), outlook={"date": "2999-01-02", "level": 3}), "en"
    )
    assert 'lang="fr"' not in html
    assert NOTE not in html


def test_headline_of_the_bulletin() -> None:
    html = render(bulletin())
    assert '<p class="headline" lang="fr">Chapo du bulletin</p>' in html
    assert html.index('class="headline') < html.index('class="where"')
    capitals = {"title": "DEPARTS SPONTANES AU SOLEIL", "text": None}
    # Capitals stay as published, in a normal weight.
    assert (
        '<p class="headline capitals" lang="fr">DEPARTS SPONTANES AU SOLEIL</p>'
        in render(bulletin(stability=capitals))
    )


def test_comment_of_the_danger_is_for_screen_readers_only() -> None:
    html = render(bulletin())
    assert '<p class="sr-only" lang="fr">Commentaire du risque</p>' in html
    assert html.count("Commentaire du risque") == 1


def test_comment_of_the_weather() -> None:
    html = render(bulletin())
    assert '<p class="weather-comment" lang="fr">Commentaire meteo</p>' in html
    assert html.index("Commentaire meteo") < html.index('<table class="weather"')


def test_comment_of_the_weather_alone_without_forecast_nor_picture() -> None:
    weather = TEXTS["weather"] | {"forecasts": []}
    html = render(bulletin(weather=weather))
    assert (
        '<section><h3>Météo</h3><p class="weather-comment" lang="fr">'
        "Commentaire meteo</p></section>"
    ) in html
    assert '<table class="weather"' not in html
    # Nothing to say: no section at all.
    silent = render(bulletin(weather=weather | {"comment": None}))
    assert "<h3>Météo</h3>" not in silent


def test_warning_is_a_line_of_the_header_without_alert_role() -> None:
    html = render(bulletin(warning="FORT RISQUE D'AVALANCHE"))
    head = html.split('class="headline')[0]
    assert 'class="warning"' in head
    assert "Avis de fort risque d&#39;avalanche" in head
    assert 'role="alert"' not in html


def test_unknown_warning_is_in_french() -> None:
    html = render(bulletin(warning="AVIS NOUVEAU"), "en")
    assert '<span lang="fr">Avis nouveau</span>' in html


@pytest.mark.parametrize(
    ("language", "label"),
    [("fr", "Tendance mer.\u00a02"), ("en", "Outlook Wed\u00a02")],
)
def test_outlook_is_a_line_of_its_own(language: str, label: str) -> None:
    html = render(bulletin(), language)
    outlook = html.split('<div class="outlook">')[1].split("<section")[0]
    assert f"<span>{label}</span>" in outlook
    assert re.search(r'class="mini-level" role="img"\s+aria-label="[^"]+ 3, ', outlook)
    assert '<span class="trend-text" lang="fr">Suite</span>' in outlook
    # A short comment has nothing to unfold, and none is left to a tooltip.
    assert "<details" not in outlook
    assert "title=" not in outlook


def test_long_comment_of_the_outlook_folds() -> None:
    comment = "Encore quelques chutes de neige. " * 8
    attrs = bulletin(
        outlook={"date": "2999-01-01", "level": 4, "comment": comment}
    )
    html = render(attrs)
    # The first of January is "1er" in French.
    assert "Tendance mar.\u00a01er" in html
    assert re.search(
        r'<details class="trend-comment" data-key="outlook">\s*<summary>'
        r'<span class="trend-text" lang="fr">Encore',
        html,
    )
    assert comment in html
    assert "Lire la suite" in html and "Réduire" in html


def test_outlook_without_a_date_or_a_level() -> None:
    html = render(bulletin(outlook={"comment": "Seul"}))
    assert "<span>Tendance</span></div>" in html
    assert "Seul" in html


def test_expired_bulletin_has_no_outlook() -> None:
    html = render(bulletin(valid_until=PAST), state="3")
    assert 'class="outlook"' not in html


@pytest.mark.parametrize(
    ("aspects", "language", "legend"),
    [
        (["N", "NE", "E"], "fr", "N, NE, E"),
        (["W", "SW", "N"], "fr", "N, SO, O"),
        (["W", "SW", "N"], "en", "N, SW, W"),
        (["N", "NE", "E", "SE", "S", "SW", "W", "NW"], "fr", "toutes"),
        (["N", "NE", "E", "SE", "S", "SW", "W", "NW"], "en", "all"),
    ],
)
def test_legend_of_the_rose(aspects: list, language: str, legend: str) -> None:
    html = render(bulletin(slopes={"aspects": aspects, "comment": None}), language)
    assert f"<strong>{legend}</strong>" in html
    assert 'viewBox="0 0 100 100"' in html
    assert "slopes-comment" not in html


def test_the_colon_of_the_french_legend_never_wraps_alone() -> None:
    html = render(bulletin(slopes={"aspects": ["N"], "comment": None}))
    assert "Pentes les plus exposées\u00a0: <strong>N</strong>" in html


def test_comment_of_the_slopes_is_written_under_the_rose() -> None:
    html = render(bulletin())
    assert '« <span lang="fr">Commentaire des pentes</span> »' in html
    assert "<title>" not in html


@pytest.mark.parametrize(
    ("language", "text", "quoted"),
    [
        ("fr", "Pas d&#39;orientation particulière", "« {} »"),
        ("en", "No particular aspect", "“{}”"),
    ],
)
def test_no_rose_without_a_dangerous_aspect(
    language: str, text: str, quoted: str
) -> None:
    html = render(
        bulletin(slopes={"aspects": [], "comment": "Rares, fissurées ?"}), language
    )
    assert 'viewBox="0 0 100 100"' not in html
    assert f'<div class="no-slopes">{text}</div>' in html
    assert quoted.format('<span lang="fr">Rares, fissurées ?</span>') in html


@pytest.mark.parametrize(
    ("dry", "shown"),
    [((True, True), False), ((True, False), True), ((False, False), True)],
)
def test_rain_snow_row_only_when_it_rains_or_snows(
    dry: tuple, shown: bool
) -> None:
    weather = TEXTS["weather"] | {
        "forecasts": [
            forecast(f"2026-11-22T{hour}:00:00+01:00", dry=value)
            for hour, value in zip(("06", "12"), dry)
        ]
    }
    html = render(bulletin(weather=weather))
    assert (">Pluie-neige</th>" in html) is shown


def test_weather_units_variable_wind_and_midnight() -> None:
    weather = TEXTS["weather"] | {
        "forecasts": [
            forecast("2026-11-22T06:00:00+01:00"),
            forecast("2026-11-23T00:00:00+01:00", direction="variable"),
        ]
    }
    html = render(bulletin(weather=weather))
    assert "Vent 2000\u00a0m <small>km/h</small></th>" in html
    assert "<span>variable</span> <span>30</span>" in html
    assert "Var." not in html
    # Only the hour of the next day says its day.
    assert '<th scope="col">06 h</th>' in html
    assert '<th scope="col">00 h <small>lun</small></th>' in html
    assert html.count("flèche : sens du vent") == 1


def test_no_arrow_note_without_an_arrow() -> None:
    weather = TEXTS["weather"] | {
        "forecasts": [forecast("2026-11-22T06:00:00+01:00", direction="variable")]
    }
    assert "sens du vent" not in render(bulletin(weather=weather))


def snow() -> dict:
    return {
        "snow_cover": {
            "limit_north": 1300,
            "limit_south": 1500,
            "levels": [{"altitude": 2000, "north": 70, "south": 55}],
        },
        "fresh_snow": {
            "altitude": 1800,
            "days": [
                {"date": "2026-11-20", "min": 0, "max": 0, "forecast": False},
                {"date": "2026-11-21", "min": 30, "max": 40, "forecast": False},
                {"date": "2026-11-22", "min": 5, "max": 10, "forecast": True},
            ],
        },
    }


def test_snow_under_one_title() -> None:
    html = render(bulletin(**snow()))
    assert html.count("<h3>Neige</h3>") == 1
    assert "Neige continue dès 1300\u00a0m (nord) et 1500\u00a0m (sud)" in html
    for entry in ("Versant nord", "Versant sud", "observée", "prévue"):
        assert f"</i>{entry}</span>" in html
    assert "Neige fraîche à 1800\u00a0m" in html
    # One bar per day with snow, up to the most expected.
    assert html.count('class="fresh-bar"') == 2
    assert '<div class="fresh-label">30–40</div>' in html
    assert '<div class="fresh-label none">0</div>' in html


def test_off_season_message_links_https_only() -> None:
    attrs = {
        "massif": "Andorre",
        "status": "off_season",
        "message": (
            "Voir (https://www.meteo.ad/fr/etatneige?a=1&b=2). "
            "Pas http://example.org ni javascript:alert(1) "
            '<img src=x> https://x.test/"onmouseover=1'
        ),
        "risk": {"max_level": 1},
    }
    html = render(attrs, "en")
    links = re.findall(r'<a href="([^"]*)"', html)
    assert links == [
        "https://www.meteo.ad/fr/etatneige?a=1&amp;b=2",
        "https://x.test/",
    ]
    assert 'rel="noopener noreferrer"' in html
    assert "<img" not in html
    assert '<div class="notice" lang="fr">' in html
    assert html.count(NOTE) == 1


def test_own_words_of_a_missing_bulletin_are_not_marked() -> None:
    html = render({"status": "off_season", "risk": {"max_level": 1}}, "en")
    assert 'lang="fr"' not in html
    assert NOTE not in html


def test_problems_have_no_number() -> None:
    html = render(
        bulletin(problems=[{"code": 2, "key": "wind_slab", "known": True}])
    )
    assert '<li class="chip">Neige ventée</li>' in html


def test_footer_is_short() -> None:
    attrs = bulletin(issued="2026-11-30T14:00:00Z")
    assert "<footer>Émis lun. 30, 15\u00a0h · Météo-France</footer>" in render(attrs)
    assert "<footer>Issued Mon 30, 15:00 · Météo-France</footer>" in render(
        attrs, "en"
    )
