"""Tests of the demonstration page: its data and what the card reads in them."""

from __future__ import annotations

import importlib.util
import json
from pathlib import Path
import re
from typing import Any

import pytest

from .card_js import run_card

DEMO = Path(__file__).parent.parent / "docs" / "demo"
LANGUAGES = ["fr", "en", "it", "de", "es", "ca", "pt"]


def _generator() -> Any:
    spec = importlib.util.spec_from_file_location(
        "build_demo_data", DEMO / "build_demo_data.py"
    )
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


GENERATOR = _generator()
CASES = {case["id"]: case for case in GENERATOR.cases()}
GROUPS = {group["id"]: group for group in GENERATOR.groups()}


def read(key: str) -> list[dict | None]:
    """What the card's own reader makes of each massif of a demo."""
    demo = (CASES | GROUPS)[key]
    config = json.dumps(demo["config"])
    return run_card(
        f"massifIds({config}).map((id) => "
        f"massifSource.read({json.dumps(demo['hass'])}, id))",
        real_reader=True,
        now=demo["now"],
    )


def draw(key: str, language: str = "fr") -> str:
    demo = (CASES | GROUPS)[key]
    hass = demo["hass"] | {"language": language}
    return run_card(
        f"""(() => {{
          const card = new MeteoFranceMontagneCard();
          card.setConfig({json.dumps(demo["config"])});
          card.hass = {json.dumps(hass)};
          return card.shadowRoot.innerHTML.split("</style>")[1];
        }})()""",
        real_reader=True,
        now=demo["now"],
    )


def test_data_file_is_up_to_date() -> None:
    written = (DEMO / "demo-data.js").read_text(encoding="utf-8")
    assert written == GENERATOR.render(), "run python docs/demo/build_demo_data.py"


def test_data_holds_nothing_private() -> None:
    data = GENERATOR.render()
    for pattern in (
        r"token", r"entity_picture", r"__SIGNED", r"\b\d{1,3}(\.\d{1,3}){3}\b",
        r"\.local\b", r"/api/",
    ):
        assert not re.search(pattern, data, re.IGNORECASE), pattern


def test_nothing_is_left_of_the_former_integration() -> None:
    for name in ("build_demo_data.py", "demo-data.js", "index.html"):
        text = (DEMO / name).read_text(encoding="utf-8")
        for trace in ("bra.py", "meteo_france_montagne", "custom_components"):
            assert trace not in text, f"{trace} in {name}"


def test_the_page_uses_the_reader_of_the_card() -> None:
    page = (DEMO / "index.html").read_text(encoding="utf-8")
    assert "../../dist/meteo-france-montagne-card.js" in page
    assert "massifSource" not in page


@pytest.mark.parametrize(
    ("key", "status"),
    [
        ("mont-blanc", "valid"), ("haute-tarentaise", "valid"),
        ("chartreuse", "valid"), ("cinto-rotondo", "valid"),
        ("haute-bigorre", "valid"), ("risk-4", "valid"), ("risk-5", "valid"),
        ("problems", "valid"), ("drizzle", "valid"), ("long-labels", "valid"),
        ("missing-data", "valid"), ("expired", "valid"),
        ("off-season", "off_season"), ("not-published", "off_season"),
        ("unavailable", None),
    ],
)
def test_each_case_is_read(key: str, status: str | None) -> None:
    [massif] = read(key)
    assert massif["recognized"]
    attrs = massif["attributes"]
    # "expired" is the captured bulletin read two days later.
    assert attrs.get("status") == ("expired" if key == "expired" else status)


def test_synthetic_cases_show_what_they_say() -> None:
    assert read("risk-4")[0]["attributes"]["risk"]["max_level"] == 4
    assert read("risk-4")[0]["attributes"]["risk"]["altitude"] == 2200
    five = read("risk-5")[0]["attributes"]["risk"]
    assert five["max_level"] == 5 and five["split"] == "geographic"
    assert [item["code"] for item in read("problems")[0]["attributes"]["problems"]] \
        == [1, 2, 3, 4, 5, 6, 7]
    weather = read("drizzle")[0]["attributes"]["weather"]["forecasts"]
    assert [item["weather"] for item in weather] == [
        "drizzle", "freezing_drizzle", "few_snow_showers",
        "few_snow_showers_overcast",
    ]
    long = read("long-labels")[0]["attributes"]
    assert long["massif"] == "Massif fictif Haut-Vallon-des-Exemples"
    assert long["risk"]["altitude"] == 2500
    assert read("not-published")[0]["attributes"]["message"].startswith("Pour")
    assert read("off-season")[0]["attributes"]["message"] is None
    assert read("missing-data")[0]["missing"] == ["neige_fraiche", "meteo"]
    assert not read("wrong-sensor")[0]["recognized"]
    assert read("absent") == [None]


def test_every_invented_bulletin_says_so_on_the_card() -> None:
    for key in ("risk-4", "risk-5", "problems", "drizzle", "long-labels"):
        assert GENERATOR.INVENTED.replace("'", "&#39;") in draw(key), key


@pytest.mark.parametrize("key", ["tabs", "list", "long-labels"])
def test_an_invented_massif_never_bears_a_real_name(key: str) -> None:
    """A real name next to an invented level would pass for a bulletin."""
    captured = {
        "Mont-Blanc", "Chartreuse", "Cinto Rotondo", "Haute-Bigorre", "Andorre",
    }
    for massif in read(key):
        attrs = massif["attributes"]
        if not attrs["massif"].startswith("Massif fictif"):
            title = (attrs.get("stability") or {}).get("title") or ""
            assert attrs["massif"] in captured, attrs["massif"]
            assert GENERATOR.INVENTED not in title, attrs["massif"]


def test_groups_hold_several_massifs() -> None:
    tabs, many = read("tabs"), read("list")
    assert len(tabs) == 4 and len(many) == 7
    assert all(massif and massif["recognized"] for massif in tabs + many)
    statuses = [massif["attributes"]["status"] for massif in many]
    assert statuses.count("expired") == 1 and statuses.count("off_season") == 1


@pytest.mark.parametrize("language", LANGUAGES)
def test_fresh_snow_unit_keeps_its_hour(language: str) -> None:
    """"24 h" is never cut over two lines."""
    assert "24 h</span>" in draw("mont-blanc", language)
