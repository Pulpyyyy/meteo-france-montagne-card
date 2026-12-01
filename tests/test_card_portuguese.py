"""Tests of the card in Portuguese, one block of words for every variant."""

from __future__ import annotations

import json

import pytest

from .card_js import run_card

VARIANTS = ["pt", "pt-PT", "pt-BR"]


@pytest.mark.parametrize("code", VARIANTS)
@pytest.mark.parametrize("source", ["profile", "browser"])
def test_every_variant_is_portuguese(code: str, source: str) -> None:
    hass = {"locale": {"language": code}} if source == "profile" else None
    browser = "en-US" if source == "profile" else code
    result = run_card(
        f"[language({json.dumps(hass)}), "
        f"JSON.stringify(words({json.dumps(hass)})) === JSON.stringify(WORDS.pt)]",
        browser,
    )
    assert result == ["pt", True]


@pytest.mark.parametrize("code", VARIANTS)
def test_card_is_drawn_in_portuguese(code: str) -> None:
    """Words and dates; the text of Météo-France stays French, and says so."""
    result = run_card(
        f"""(() => {{
          const hass = {{
            locale: {{ language: "{code}" }},
            states: {{ "sensor.x_risque": {{
              state: "2",
              attributes: {{
                massif: "X", status: "valid", risk: {{ bands: [] }},
                stability: {{ title: "Chapo du bulletin" }},
              }},
            }} }},
          }};
          const card = new MeteoFranceMontagneCard();
          card.setConfig({{ entity: "sensor.x_risque" }});
          card.hass = hass;
          card._render();
          const at = "2026-11-30T05:00:00Z";
          return {{
            html: card.shadowRoot.innerHTML,
            dates: [
              hourLabel(hass, at), shortDay(hass, at), longDay(hass, at),
              moment(hass, at),
            ],
          }};
        }})()"""
    )

    assert 'data-lang="pt"' in result["html"]
    assert 'aria-label="Perigo de avalanche 2, Moderado"' in result["html"]
    assert "Texto do boletim em francês (Météo-France)" in result["html"]
    assert "Chapo du bulletin" in result["html"]
    assert result["dates"] == [
        "06:00",
        "seg 30",
        "segunda-feira 30 nov.",
        "seg. 30 nov. 06:00",
    ]
