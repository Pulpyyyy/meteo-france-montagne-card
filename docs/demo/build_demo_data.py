"""Build the data of the card's demonstration page.

    python docs/demo/build_demo_data.py

Starts from the states captured from faizpuru/ha-meteofrance-montagne
(`tests/fixtures/faizpuru_3.3.2/`) and writes `demo-data.js`. Each demo is a
small `hass`, with its states, entity registry and devices, which the card
reads as it does in Home Assistant. Only Python's standard library is needed.

What the capture does not show (high danger, several avalanche problems, no
bulletin, unavailable entities, other weather codes, a long massif name...) is
made by editing a captured massif. Those demos are synthetic: their title says
so, and so does the summary of every bulletin drawn with invented values.

No picture address is kept: the page draws its own placeholders.
"""

from __future__ import annotations

import copy
import json
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
CAPTURE = ROOT / "tests" / "fixtures" / "faizpuru_3.3.2"
OUTPUT = Path(__file__).with_name("demo-data.js")
PLATFORM = "meteofrance_montagne"
RISK = "avalanche_risk"

# The captured bulletins hold until 18:00 in Paris on 2026-12-01.
MORNING = "2026-12-01T09:00:00+01:00"
# Two days later, the same bulletins are past.
LATER = "2026-12-03T09:00:00+01:00"
SUMMER = "2027-07-15T09:00:00+02:00"

SYNTHETIC = "Synthétique : "
# Shown on the card itself, so that no picture of it passes for a real bulletin.
INVENTED = "Exemple fictif de démonstration, pas un bulletin réel"

# The message of Météo-France for a massif without a bulletin
# (tests/fixtures/bra_71_andorre_message.xml, Licence Ouverte 2.0).
ANDORRA_MESSAGE = (
    "Pour connaître les conditions neige et avalanche sur l'Andorre, consultez "
    "le service météorologique d'Andorre : https://www.meteo.ad/fr/etatneige ."
)
LEVELS = {1: "Faible", 2: "Limité", 3: "Marqué", 4: "Fort", 5: "Très fort"}


def _load(name: str) -> Any:
    return json.loads((CAPTURE / name).read_text(encoding="utf-8"))


class Massif:
    """The entities of one massif, free to be edited: a copy of a capture."""

    def __init__(self, slug: str) -> None:
        states = {state["entity_id"]: state for state in _load("states.json")}
        self.slug = slug
        self.entities = {
            entry["entity_id"]: dict(entry)
            for entry in _load("entity_registry.json")
            if entry["entity_id"] in states
            and entry["entity_id"].split(".")[1].startswith(f"{slug}_")
        }
        self.states = {key: copy.deepcopy(states[key]) for key in self.entities}
        for state in self.states.values():
            state["attributes"].pop("entity_picture", None)
        device_id = self.entities[self.entity_id(RISK)]["device_id"]
        device = next(d for d in _load("device_registry.json") if d["id"] == device_id)
        self.device = {
            key: device[key] for key in ("id", "name", "name_by_user")
        }

    def entity_id(self, name: str, domain: str = "sensor") -> str:
        return f"{domain}.{self.slug}_{name}"

    def state(self, name: str) -> dict[str, Any]:
        return self.states[self.entity_id(name)]

    def attrs(self, name: str = RISK) -> dict[str, Any]:
        return self.state(name)["attributes"]

    def renamed(self, slug: str, name: str) -> Massif:
        """The same data as another massif, with its own device and entities."""
        old = self.slug
        move = lambda key: key.replace(f".{old}_", f".{slug}_", 1)  # noqa: E731
        previous = self.device["name"]
        self.slug = slug
        self.device = {"id": f"demo_{slug}", "name": name, "name_by_user": None}
        self.entities = {
            move(key): {**entry, "entity_id": move(key), "device_id": self.device["id"]}
            for key, entry in self.entities.items()
        }
        self.states = {
            move(key): {**state, "entity_id": move(key)}
            for key, state in self.states.items()
        }
        for state in self.states.values():
            attributes = state["attributes"]
            if "friendly_name" in attributes:
                attributes["friendly_name"] = attributes["friendly_name"].replace(
                    previous, name, 1
                )
        return self

    def invented(self, text: str) -> Massif:
        """Mark the bulletin as invented, and say what it shows."""
        self.attrs("snowpack_stability")["titre"] = f"{INVENTED} : {text}"
        return self

    def danger(self, *zones: tuple, maximum: int | None = None) -> Massif:
        """Zones as `(level, altitude, evolution)`; the first two keys of the
        integration's `zones`, and `evolution` only when there is one."""
        top = maximum or max(
            max(level, evolution or 0) for level, _, evolution in zones
        )
        attributes = self.attrs()
        attributes["zones"] = [
            {"valeur": str(level), "texte": LEVELS[level]}
            | ({"altitude": where} if where else {})
            | ({"evolution": str(evolution)} if evolution else {})
            for level, where, evolution in zones
        ]
        # The limit goes with the zones: none for the captured one to linger.
        limits = [
            int(where.strip("<>m")) for _, where, _ in zones if where[:1] in ("<", ">")
        ]
        if limits:
            attributes["altitude_limite_m"] = limits[0]
        else:
            attributes.pop("altitude_limite_m", None)
        attributes["risque_max_valeur"] = str(top)
        attributes["risque_max_texte"] = LEVELS[top]
        self.state(RISK)["state"] = str(top)
        return self

    def outlook(self, level: int, comment: str) -> Massif:
        state = self.state("avalanche_risk_forecast")
        state["state"] = str(level)
        state["attributes"] |= {
            "risque_max_valeur": str(level),
            "risque_max_texte": LEVELS[level],
            "commentaire": comment,
        }
        return self

    def slopes(self, *aspects: str) -> Massif:
        for aspect in ("N", "NE", "E", "SE", "S", "SW", "W", "NW"):
            self.attrs()[f"pentes_dangereuses_{aspect}"] = aspect in aspects
        return self

    def problems(self, *codes: int) -> Massif:
        self.attrs("snowpack_stability")["situations"] = [
            {"code": str(code), "type": ""} for code in codes
        ]
        return self

    def weather(self, *forecasts: tuple) -> Massif:
        """Forecasts as `(code, iso_0, pluie_neige, wind, wind)`, a wind being
        `(speed, direction)`; the captured times are kept."""
        for item, (code, iso, limit, low, high) in zip(
            self.attrs("weather")["echeances"], forecasts, strict=True
        ):
            item |= {
                "temps_sensible": code,
                "temps_sensible_texte": "",
                "iso_0": iso,
                "pluie_neige": limit,
                "vent": {
                    "force_1": low[0], "direction_1": low[1],
                    "force_2": high[0], "direction_2": high[1],
                },
            }
        return self

    def fresh_snow(self, *amounts: tuple[int, int]) -> Massif:
        for item, (low, high) in zip(
            self.attrs("fresh_snow")["mesures"], amounts, strict=True
        ):
            item |= {"min_cm": low, "max_cm": high}
        return self

    def no_bulletin(self, message: str = "") -> Massif:
        """What the integration publishes out of season, and for a massif
        without a bulletin: it does not tell them apart."""
        for key, state in self.states.items():
            if key.startswith("sensor."):
                state["state"] = "unknown"
                state["attributes"] = {
                    "friendly_name": state["attributes"]["friendly_name"],
                    "hors_saison": True,
                    "message": message,
                }
            else:
                state["state"] = "unknown"
        return self

    def unavailable(self) -> Massif:
        """After a failed update: no state and no attributes are left."""
        for state in self.states.values():
            state["state"] = "unavailable"
            state["attributes"] = {
                "friendly_name": state["attributes"]["friendly_name"]
            }
        return self

    def disabled(self, *names: str) -> Massif:
        """A disabled entity is neither in the registry nor in the states."""
        for name in names:
            del self.states[self.entity_id(name)]
            del self.entities[self.entity_id(name)]
        return self

    def valid_until(self, moment: str) -> Massif:
        self.attrs()["date_validite"] = moment
        return self


def hass_of(*massifs: Massif, loaded: bool = True) -> dict[str, Any]:
    hass: dict[str, Any] = {"states": {}, "entities": {}, "devices": {}}
    for massif in massifs:
        hass["states"] |= massif.states
        hass["entities"] |= massif.entities
        hass["devices"][massif.device["id"]] = massif.device
    hass["config"] = {"components": [PLATFORM] if loaded else []}
    return hass


def demo(
    key: str,
    title: str,
    *massifs: Massif,
    now: str = MORNING,
    config: dict[str, Any] | None = None,
    width: int | None = None,
) -> dict[str, Any]:
    """One card of the page: `key` is its name in `?case=`, `width` that of a
    card which is not drawn at the width of the page."""
    ids = [massif.entity_id(RISK) for massif in massifs]
    return {
        "id": key,
        "title": title,
        "now": now,
        "config": config
        or ({"entity": ids[0]} if len(ids) == 1 else {"entities": ids}),
        "hass": hass_of(*massifs),
    } | ({"width": width} if width else {})


# ── Synthetic massifs ────────────────────────────────────────────────────────


def invented_massif(source: str, letter: str, text: str) -> Massif:
    """A captured massif under an invented name, for a bulletin with invented
    values: a real name would let it pass for a bulletin."""
    massif = Massif(source).renamed(
        f"fictif_{letter.lower()}", f"Massif fictif {letter}"
    )
    return massif.invented(text)


def high_danger() -> Massif:
    massif = invented_massif("mont_blanc", "A", "neige ventée sur une couche fragile.")
    massif.danger((3, "<2200m", None), (4, ">2200m", None))
    massif.slopes("N", "NE", "E", "SE", "NW")
    massif.attrs().update({
        "avis": "AVIS DE FORT RISQUE D'AVALANCHE",
        "amendement": True,
        "departs_spontanes": "Nombreuses coulées et plaques en cours de journée.",
        "declenchements_skieurs": "Déclenchements faciles au passage d'un seul skieur.",
        "commentaire": "Au-dessus de 2200 m risque fort, plus bas risque marqué.",
    })
    massif.problems(1, 2, 3)
    massif.outlook(3, "Le vent faiblit et la neige fraîche se tasse lentement.")
    massif.fresh_snow((0, 2), (5, 10), (25, 35), (40, 60), (15, 20), (0, 5))
    return massif.weather(
        (63, 1500, 900, (40, "SO"), (90, "O")),
        (62, 1700, 1100, (35, "SO"), (80, "O")),
        (82, 1400, 800, (20, "O"), (70, "NO")),
        (3, 1200, None, (15, "NO"), (60, "NO")),
    )


def very_high_danger() -> Massif:
    massif = invented_massif("haute_tarentaise", "C", "ouest et est du massif.")
    massif.danger((3, "O", None), (5, "E", 4))
    massif.slopes("N", "NE", "E", "SE", "S", "SW", "W", "NW")
    massif.attrs()["avis"] = "AVIS DE TRÈS FORT RISQUE D'AVALANCHE"
    massif.outlook(4, "La situation reste très instable.")
    return massif.problems(1, 3)


def all_problems() -> Massif:
    """Every avalanche problem of the bulletin, one twice, one unknown."""
    massif = invented_massif("cinto_rotondo", "D", "toutes les situations.")
    massif.danger((2, "<1900m", None), (3, ">1900m", None))
    return massif.problems(1, 2, 3, 4, 5, 6, 6, 7)


def drizzle() -> Massif:
    """The weather codes the 2026 specification added: drizzle, freezing
    drizzle and few snow showers."""
    massif = invented_massif("chartreuse", "E", "bruine et rares averses de neige.")
    return massif.weather(
        (40, 1900, 1500, (10, "Vrb"), (30, "SO")),
        (49, 1700, 1300, (10, "Vrb"), (35, "O")),
        (81, 1400, 900, (15, "NO"), (45, "NO")),
        (82, 1200, 700, (100, "Vrb"), (120, "N")),
    )


def long_labels() -> Massif:
    """The longest words and labels, on a massif with a long name."""
    massif = Massif("mont_blanc").renamed(
        "fictif_long", "Massif fictif Haut-Vallon-des-Exemples"
    )
    massif.invented("libellés les plus longs.")
    massif.danger((4, "<2500m", 5), (5, ">2500m", None))
    massif.slopes("NE", "SE", "SW", "NW")
    massif.problems(3, 6)
    massif.fresh_snow(
        (100, 120), (40, 60), (80, 100), (110, 150), (20, 30), (100, 100)
    )
    return massif.weather(
        (78, 2600, 2100, (110, "Vrb"), (130, "SO")),
        (39, 2500, 2000, (100, "Vrb"), (120, "NO")),
        (82, 2300, 1800, (45, "SE"), (100, "Vrb")),
        (72, 2100, -1, (20, "NE"), (80, "Vrb")),
    )


def one_more() -> Massif:
    """A captured bulletin under an invented name, to lengthen the list."""
    return invented_massif("haute_bigorre", "B", "un massif de plus pour la liste.")


def andorra() -> Massif:
    return (
        Massif("haute_bigorre")
        .renamed("andorre", "Andorre")
        .no_bulletin(ANDORRA_MESSAGE)
    )


def fictitious_past() -> Massif:
    """A bulletin whose validity ended the day before the others'. Its dates
    are invented, so its massif is too."""
    massif = Massif("haute_tarentaise").renamed("fictif_perime", "Massif fictif périmé")
    return massif.invented("bulletin périmé.").valid_until("2026-11-30T18:00:00")


# ── The page ─────────────────────────────────────────────────────────────────


def cases() -> list[dict[str, Any]]:
    """One card per massif or situation, captured ones first."""
    captured = [
        demo(key, f"{title} — états capturés le 01/12", Massif(key.replace("-", "_")))
        for key, title in (
            ("mont-blanc", "Mont-Blanc"),
            ("haute-tarentaise", "Haute-Tarentaise"),
            ("chartreuse", "Chartreuse"),
            ("cinto-rotondo", "Cinto Rotondo"),
            ("haute-bigorre", "Haute-Bigorre"),
        )
    ]
    wrong = Massif("mont_blanc")
    absent = demo(
        "absent",
        SYNTHETIC + "intégration absente",
        Massif("mont_blanc"),
    )
    absent["hass"] = {
        "states": {}, "entities": {}, "devices": {}, "config": {"components": []},
    }
    return [
        *captured,
        demo("risk-4", SYNTHETIC + "risque 4, avis, rectifié", high_danger()),
        demo(
            "risk-5",
            SYNTHETIC + "risque 5, découpage ouest/est, évolution",
            very_high_danger(),
        ),
        demo(
            "problems",
            SYNTHETIC + "toutes les situations, un doublon et un code inconnu",
            all_problems(),
        ),
        demo(
            "drizzle",
            SYNTHETIC + "bruine, bruine verglaçante, rares averses de neige",
            drizzle(),
        ),
        demo("long-labels", SYNTHETIC + "libellés les plus longs", long_labels()),
        snow_first(),
        demo(
            "wide",
            "Mont-Blanc — états capturés, carte large : blocs en colonnes",
            Massif("mont_blanc"),
            width=900,
        ),
        demo(
            "expired",
            "Haute-Bigorre — états capturés, lus deux jours plus tard : périmé",
            Massif("haute_bigorre"),
            now=LATER,
        ),
        demo(
            "off-season",
            SYNTHETIC + "hors saison",
            Massif("chartreuse").no_bulletin(),
            now=SUMMER,
        ),
        demo("not-published", SYNTHETIC + "bulletin non publié", andorra()),
        demo(
            "unavailable",
            SYNTHETIC + "entités indisponibles",
            Massif("mont_blanc").unavailable(),
        ),
        demo(
            "missing-data",
            SYNTHETIC + "météo et neige fraîche désactivées",
            Massif("mont_blanc").disabled("weather", "fresh_snow"),
        ),
        demo(
            "wrong-sensor",
            SYNTHETIC + "la carte désigne un autre capteur",
            wrong,
            config={"entity": wrong.entity_id("fresh_snow")},
        ),
        absent,
    ]


def snow_first() -> dict[str, Any]:
    """The snow and the weather first, some blocks left out."""
    massif = Massif("mont_blanc")
    return demo(
        "snow-first",
        "Mont-Blanc — états capturés, neige et météo en premier, blocs masqués",
        massif,
        config={
            "entity": massif.entity_id(RISK),
            "sections": ["warning", "snow_cover", "fresh_snow", "weather", "risk", "problems", "footer"],
        },
    )


def groups() -> list[dict[str, Any]]:
    """The cards of several massifs: tabs, then enough for the list."""
    tabs = [
        Massif("mont_blanc"),
        fictitious_past(),
        Massif("chartreuse"),
        high_danger(),
    ]
    many = [
        Massif("mont_blanc"),
        high_danger(),
        fictitious_past(),
        Massif("cinto_rotondo"),
        Massif("haute_bigorre"),
        one_more(),
        andorra(),
    ]
    return [
        demo("tabs", "Quatre massifs en onglets, dont deux fictifs, l'un périmé", *tabs),
        demo("list", "Sept massifs : liste déroulante", *many),
    ]


def render() -> str:
    """The content of `demo-data.js`."""
    data, several = (
        json.dumps(part, ensure_ascii=False, indent=1) for part in (cases(), groups())
    )
    return (
        "// Generated by build_demo_data.py from the states captured from "
        "faizpuru/ha-meteofrance-montagne 3.3.2.\n"
        "// Bulletin data: Météo-France, Licence Ouverte 2.0. Do not edit.\n"
        f"window.DEMO_CASES = {data};\n"
        f"window.DEMO_GROUPS = {several};\n"
    )


def main() -> None:
    OUTPUT.write_text(render(), encoding="utf-8", newline="\n")
    print(f"{OUTPUT.name}: {len(cases())} cards, {len(groups())} of several massifs")


if __name__ == "__main__":
    main()
