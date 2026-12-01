"""Tests of the language the card speaks: where it is looked for, and told."""

from __future__ import annotations

import json

import pytest

from .card_js import run_card

# 06:00 in Paris, a Monday.
MORNING = "2026-11-30T05:00:00Z"


@pytest.mark.parametrize(
    ("hass", "browser", "expected"),
    [
        # Each source wins over those after it.
        (
            {
                "locale": {"language": "fr"},
                "language": "en",
                "selectedLanguage": "en",
            },
            "en-US",
            "fr",
        ),
        ({"locale": {}, "language": "fr", "selectedLanguage": "en"}, "en-US", "fr"),
        ({"selectedLanguage": "fr"}, "en-US", "fr"),
        ({"locale": {"language": ""}, "selectedLanguage": None}, "fr-FR", "fr"),
        # Before `hass` exists: the card picker.
        (None, "fr-FR", "fr"),
        # Regional codes keep their first part.
        ({"locale": {"language": "fr-FR"}}, "en-US", "fr"),
        ({"language": "fr-CA"}, "en-US", "fr"),
        ({"locale": {"language": "en-GB"}}, "fr-FR", "en"),
        # A language the card does not speak, or none at all: English.
        ({"locale": {"language": "nl"}}, "fr-FR", "en"),
        ({}, None, "en"),
    ],
)
def test_language(hass: dict | None, browser: str | None, expected: str) -> None:
    assert run_card(f"language({json.dumps(hass)})", browser) == expected


# The blocks below are replaced, not read: these tests hold whatever the
# translations of the card say.


def test_a_missing_key_takes_the_english_word() -> None:
    """Key by key, down to the nested ones."""
    result = run_card(
        """(() => {
          const before = JSON.stringify(WORDS.en);
          WORDS.de = { snow: "Schnee", levels: { 3: "Erheblich" }, zones: { all: "" } };
          return {
            spoken: words({ language: "de-AT" }),
            english: WORDS.en,
            untouched: before === JSON.stringify(WORDS.en),
          };
        })()"""
    )
    spoken, english = result["spoken"], result["english"]

    assert spoken["snow"] == "Schnee"
    assert spoken["cm"] == english["cm"]
    assert spoken["levels"] == {**english["levels"], "3": "Erheblich"}
    assert spoken["zones"] == english["zones"]
    assert spoken["problems"] == english["problems"]
    assert spoken.keys() == english.keys()
    assert result["untouched"]


@pytest.mark.parametrize("code", ["fr", "en"])
def test_a_complete_language_keeps_its_words(code: str) -> None:
    spoken, own = run_card(f'[words({{ language: "{code}" }}), WORDS.{code}]')
    assert spoken == own


def test_an_empty_block_or_an_unknown_language_speaks_english() -> None:
    """Dates included: never half in one language, half in another."""
    result = run_card(
        f"""(() => {{
          WORDS.it = {{}};
          return ["it-IT", "nl"].map((code) => {{
            const hass = {{ language: code }};
            return [
              language(hass),
              JSON.stringify(words(hass)) === JSON.stringify(WORDS.en),
              longDay(hass, "{MORNING}"),
            ];
          }});
        }})()"""
    )
    assert result == [["en", True, "Monday 30 Nov"]] * 2


def test_the_day_of_the_month_is_written_with_words() -> None:
    result = run_card(
        """(() => {
          WORDS.de = { dayOfMonth: "%s.", firstOfMonth: "1." };
          const hass = { language: "de" };
          return [
            longDay(hass, "2026-12-01T12:00:00Z"),
            longDay(hass, "2026-12-02T12:00:00Z"),
          ];
        })()"""
    )
    assert result == ["Dienstag 1. Dez.", "Mittwoch 2. Dez."]


@pytest.mark.parametrize(
    ("hass", "language", "level", "hour"),
    [
        ({"language": "fr-FR"}, "fr", "Limité", "06 h"),
        ({"locale": {"language": "en-GB"}}, "en", "Moderate", "06:00"),
    ],
)
def test_card_tells_its_language(
    hass: dict, language: str, level: str, hour: str
) -> None:
    """Texts and dates follow it; `data-lang` and the console show it."""
    result = run_card(
        f"""(() => {{
          const hass = {{
            ...{json.dumps(hass)},
            states: {{ "sensor.x_risque": {{
              state: "2",
              attributes: {{ massif: "X", status: "valid", risk: {{ bands: [] }} }},
            }} }},
          }};
          const card = new MeteoFranceMontagneCard();
          card.setConfig({{ entity: "sensor.x_risque" }});
          card.hass = hass;
          card._render();
          return {{
            html: card.shadowRoot.innerHTML,
            hour: hourLabel(hass, "{MORNING}"),
            day: shortDay(hass, "{MORNING}"),
            logs,
          }};
        }})()"""
    )

    assert f'data-lang="{language}"' in result["html"]
    assert level in result["html"]
    assert result["hour"] == hour
    assert result["day"] == ("lun 30" if language == "fr" else "Mon 30")
    # The start-up message (browser's language, no `hass` yet), then the one
    # of the first card drawn, once.
    loaded, told = result["logs"]
    assert "loaded, lang en" in loaded
    assert f"lang {language} (hass.locale.language=" in told
    assert "navigator.language=en-US" in told


def test_start_up_message_in_the_browser_language() -> None:
    (message,) = run_card("logs", "fr-FR")
    assert "chargée, lang fr" in message


def test_card_redraws_when_the_language_changes() -> None:
    touched = run_card(
        """(() => {
          const card = new MeteoFranceMontagneCard();
          card.setConfig({ entity: "sensor.x_risque" });
          const states = {};
          return [
            card._touched({ states, language: "en" }, { states, language: "fr" }),
            card._touched({ states, language: "fr" }, { states, language: "fr" }),
          ];
        })()"""
    )
    assert touched == [True, False]
