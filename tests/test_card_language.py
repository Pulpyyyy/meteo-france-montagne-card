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
        ({"locale": {"language": "de"}}, "fr-FR", "en"),
        ({}, None, "en"),
    ],
)
def test_language(hass: dict | None, browser: str | None, expected: str) -> None:
    assert run_card(f"language({json.dumps(hass)})", browser) == expected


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
