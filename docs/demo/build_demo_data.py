"""Build the states of the card's demonstration page from real bulletins.

    python docs/demo/build_demo_data.py

Reads the recorded bulletins of `tests/fixtures/` with the integration's own
reader (`bra.py`), without Home Assistant, and writes `demo-data.js`: one fake
`hass.states` entry per bulletin, shaped like the attributes of the risk
sensor (`sensor.<massif>_risque`), so that the card is drawn from the same
data it will get in Home Assistant.

Cases no published bulletin covers yet (geographic split, level 5, amended,
expired, off season, a zone outside the specification) are built by editing a
real bulletin, and their title says so.

A card of several massifs (`window.DEMO_GROUPS`) is drawn at one moment, with
bulletins of different massifs, one of them past by then.
"""

from __future__ import annotations

from dataclasses import asdict
from datetime import date, datetime, timedelta, timezone
import importlib.util
import json
from pathlib import Path
import sys
import types
from typing import Any
import zoneinfo

ROOT = Path(__file__).resolve().parents[2]
COMPONENT = ROOT / "custom_components" / "meteo_france_montagne"
FIXTURES = ROOT / "tests" / "fixtures"
OUTPUT = Path(__file__).with_name("demo-data.js")
INTEGRATION = "meteo_france_montagne"

# The component's `__init__` imports Home Assistant: load `const` and `bra`
# alone, under a bare package, so the demo needs nothing but Python.
_package = types.ModuleType("mfm")
_package.__path__ = [str(COMPONENT)]
sys.modules["mfm"] = _package

# Windows ships no time zone database: without the `tzdata` package, Paris
# falls back on winter time, which is right for the November bulletins of the
# fixtures.
try:
    zoneinfo.ZoneInfo("Europe/Paris")
except zoneinfo.ZoneInfoNotFoundError:
    zoneinfo.ZoneInfo = lambda key: timezone(timedelta(hours=1), "CET")


def _load(name: str) -> types.ModuleType:
    spec = importlib.util.spec_from_file_location(f"mfm.{name}", COMPONENT / f"{name}.py")
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


const = _load("const")
bra = _load("bra")

LEVEL_NAMES = {1: "Faible", 2: "Limité", 3: "Marqué", 4: "Fort", 5: "Très fort"}


def bulletin_attributes(bulletin: Any) -> dict[str, Any]:
    """The detail of the bulletin, as the risk sensor publishes it."""
    return {
        "issued": bulletin.issued,
        "published": bulletin.published,
        "valid_until": bulletin.valid_until,
        "amended": bulletin.amended,
        "warning": bulletin.risk.warning,
        "risk": {
            "max_level": bulletin.risk.max_level,
            "split": bulletin.risk.split,
            "altitude": bulletin.risk.altitude,
            "bands": [asdict(band) for band in bulletin.risk.bands],
            "comment": bulletin.risk.comment,
        },
        "outlook": asdict(bulletin.outlook),
        "slopes": asdict(bulletin.slopes),
        "problems": [asdict(problem) for problem in bulletin.problems],
        "activity": asdict(bulletin.activity),
        "stability": asdict(bulletin.stability),
        "quality": bulletin.quality,
        "snow_cover": asdict(bulletin.snow_cover) if bulletin.snow_cover else None,
        "fresh_snow": asdict(bulletin.fresh_snow) if bulletin.fresh_snow else None,
        "weather": asdict(bulletin.weather) if bulletin.weather else None,
    }


def state(
    title: str,
    raw: bytes,
    massif_id: int,
    *,
    status: str = "valid",
    level_known: bool = True,
) -> dict[str, Any]:
    """One entry of `hass.states`, with a title for the demo page."""
    result = bra.parse_bulletin(raw, massif_id)
    # Andorra is not offered by the integration, so not in its table.
    name = const.MASSIFS.get(massif_id, {}).get(
        "name", "Andorre" if massif_id == 71 else str(massif_id)
    )
    attributes: dict[str, Any] = {
        "integration": INTEGRATION,
        "entry_id": "demo",
        "massif_id": massif_id,
        "massif": name,
        "status": status,
        "friendly_name": f"{name} Risque d'avalanche",
    }
    value: Any = "unknown"
    # The page's clock, per bulletin: the card marks a bulletin outdated by
    # itself once `valid_until` is past, so each one is drawn at a moment it
    # was current (an hour after its release), or past it when expired.
    now: datetime | None = None
    if isinstance(result, bra.NoBulletin):
        attributes["status"] = result.reason
        attributes["last_bulletin"] = None
        if result.message:
            attributes["message"] = result.message
    else:
        level = result.risk.max_level
        if level_known and status in ("valid", "expired"):
            value = str(level) if level else "unknown"
            attributes["level_name"] = LEVEL_NAMES.get(level)
        attributes["last_bulletin"] = result.issued
        attributes |= bulletin_attributes(result)
        now = (
            result.valid_until + timedelta(hours=12)
            if status == "expired"
            else (result.published or result.issued) + timedelta(hours=1)
        )
    entity_id = f"sensor.{massif_id}_{name.lower()}_risque".replace("-", "_")
    return {
        "title": title,
        "now": now,
        "entity_id": entity_id,
        "state": {"entity_id": entity_id, "state": value, "attributes": attributes},
    }


def with_zones(case: dict[str, Any], *zones: str) -> dict[str, Any]:
    """A geographic split whose zones are written as published.

    The specification lists E / O and S / N only; a reader that keeps any other
    position as it is (rather than refusing the bulletin) hands the card the
    raw text, which it must show without placing it on a map.
    """
    bands = case["state"]["attributes"]["risk"]["bands"]
    for band, zone in zip(bands, zones, strict=True):
        band["zone"] = zone
    return case


def fixture(name: str) -> bytes:
    return (FIXTURES / name).read_bytes()


def edited(name: str, *changes: tuple[str, str]) -> bytes:
    """A real bulletin with a few attributes rewritten."""
    text = fixture(name).decode("utf-8")
    for old, new in changes:
        if old not in text:
            raise ValueError(f"{old!r} not in {name}")
        text = text.replace(old, new, 1)
    return text.encode("utf-8")


TARENTAISE_21 = "c2corg_bra_6_haute_tarentaise_2026-11-21.xml"
MONT_BLANC_21 = "c2corg_bra_3_mont_blanc_2026-11-21.xml"
TARENTAISE_RISK = (
    'RISQUE1="3" EVOLURISQUE1="" LOC1="&lt;2500" ALTITUDE="2500" RISQUE2="3" '
    'EVOLURISQUE2="4" LOC2="&gt;2500"'
)


def cases() -> list[dict[str, Any]]:
    """The bulletins shown, real ones first."""
    return [
        state("Mont-Blanc, 21/11 — avis de fort risque, 3/4 à 2200 m", fixture(MONT_BLANC_21), 3),
        state(
            "Haute-Tarentaise, 21/11 — 3 évoluant en 4 au-dessus de 2500 m",
            fixture(TARENTAISE_21),
            6,
        ),
        state("Mont-Blanc, 29/11 — vent à 2000/4000 m", fixture("bra_3_mont_blanc.xml"), 3),
        state("Haute-Tarentaise, 29/11 — SAT 2 + 3", fixture("bra_6_haute_tarentaise.xml"), 6),
        state("Chartreuse, 29/11 — risque unique 1", fixture("bra_7_chartreuse.xml"), 7),
        state("Cinto-Rotondo, 29/11 — Corse", fixture("bra_40_cinto_rotondo.xml"), 40),
        state("Pays-Basque, 29/11 — SAT 4 + 5", fixture("bra_64_pays_basque.xml"), 64),
        state("Couserans, 29/11 — SAT 6", fixture("bra_69_couserans.xml"), 69),
        state(
            "Synthétique : découpage Ouest/Est (Haute-Tarentaise 21/11 modifié)",
            edited(
                TARENTAISE_21,
                (
                    TARENTAISE_RISK,
                    'RISQUE1="2" EVOLURISQUE1="" LOC1="O" ALTITUDE="" RISQUE2="3" '
                    'EVOLURISQUE2="4" LOC2="E"',
                ),
            ),
            6,
        ),
        state(
            "Synthétique : découpage Sud/Nord, bulletin modifié",
            edited(
                TARENTAISE_21,
                (
                    TARENTAISE_RISK,
                    'RISQUE1="2" EVOLURISQUE1="" LOC1="S" ALTITUDE="" RISQUE2="3" '
                    'EVOLURISQUE2="" LOC2="N"',
                ),
                ('AMENDEMENT="false"', 'AMENDEMENT="true"'),
            ),
            6,
        ),
        state(
            "Synthétique : Ouest 3, Est 5 évoluant en 4 (Haute-Tarentaise 21/11 modifié)",
            edited(
                TARENTAISE_21,
                (
                    TARENTAISE_RISK,
                    'RISQUE1="3" EVOLURISQUE1="" LOC1="O" ALTITUDE="" RISQUE2="5" '
                    'EVOLURISQUE2="4" LOC2="E"',
                ),
                ('RISQUEMAXI="4"', 'RISQUEMAXI="5"'),
                ("<AVIS>FORT RISQUE", "<AVIS>TRES FORT RISQUE"),
            ),
            6,
        ),
        with_zones(
            state(
                "Synthétique : zones « SO » et « NE », hors spécification",
                edited(
                    TARENTAISE_21,
                    (
                        TARENTAISE_RISK,
                        'RISQUE1="2" EVOLURISQUE1="" LOC1="O" ALTITUDE="" RISQUE2="3" '
                        'EVOLURISQUE2="4" LOC2="E"',
                    ),
                ),
                6,
            ),
            "SO",
            "NE",
        ),
        state(
            "Synthétique : risque 5, très fort risque",
            edited(
                MONT_BLANC_21,
                ('RISQUE2="4"', 'RISQUE2="5"'),
                ('RISQUEMAXI="4"', 'RISQUEMAXI="5"'),
                ("<AVIS>FORT RISQUE", "<AVIS>TRES FORT RISQUE"),
            ),
            3,
        ),
        state(
            "Périmé : le dernier bulletin reçu",
            fixture("bra_64_pays_basque.xml"),
            64,
            status="expired",
        ),
        state(
            "Hors saison (l'API répond 404)",
            fixture("bra_7_chartreuse.xml"),
            7,
            status="off_season",
        ),
        state("Andorre : pas de bulletin", fixture("bra_71_andorre_message.xml"), 71),
    ]


def groups() -> list[dict[str, Any]]:
    """The cards of several massifs: tabs, then enough for the list."""
    current = [
        state("", fixture("bra_3_mont_blanc.xml"), 3),
        state("", fixture("bra_7_chartreuse.xml"), 7),
        state("", fixture("bra_64_pays_basque.xml"), 64),
    ]
    # The last bulletin received for this massif is eight days older.
    expired = state("", fixture(TARENTAISE_21), 6, status="expired")
    many = [
        *current,
        expired,
        state("", fixture("bra_40_cinto_rotondo.xml"), 40),
        state("", fixture("bra_69_couserans.xml"), 69),
        state("", fixture("bra_71_andorre_message.xml"), 71),
    ]
    now = max(case["now"] for case in current)
    return [
        {
            "title": title,
            "now": now,
            "entity_ids": [case["entity_id"] for case in shown],
            "states": {case["entity_id"]: case["state"] for case in shown},
        }
        for title, shown in (
            (
                "Quatre massifs en onglets, dont un périmé",
                [current[0], expired, *current[1:]],
            ),
            ("Sept massifs : liste déroulante", many),
        )
    ]


def _json(value: Any) -> str:
    """As Home Assistant sends dates to the frontend: ISO 8601."""
    if isinstance(value, (date, datetime)):
        return value.isoformat()
    raise TypeError(type(value))


def main() -> None:
    data, several = (
        json.dumps(part, default=_json, ensure_ascii=False, indent=1)
        for part in (cases(), groups())
    )
    OUTPUT.write_text(
        "// Generated by build_demo_data.py from tests/fixtures/ "
        "(Météo-France, Licence Ouverte 2.0). Do not edit.\n"
        f"window.DEMO_CASES = {data};\n"
        f"window.DEMO_GROUPS = {several};\n",
        encoding="utf-8",
    )
    print(f"{OUTPUT.name}: {len(cases())} bulletins, {len(groups())} groups")


if __name__ == "__main__":
    main()
