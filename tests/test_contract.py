"""Offline tests of the contract bench: its frozen reference against the capture
of a real installation and against the reader of the card, and what its
comparison reports."""

from __future__ import annotations

import copy
import json
from pathlib import Path
import urllib.error
import xml.etree.ElementTree as ET

import pytest

from .contract import bench, bulletins, upstream
from .contract.compare import compare, report, shape
from .contract.reader import read_with_the_card

CAPTURE = Path(__file__).parent / "fixtures" / "faizpuru_3.3.2"
# The reference made with the version of the capture.
REFERENCE = bench.load_reference(bench.reference_path("3.3.2"))

# Captured massif → the bulletin of the same massif given to the bench. They are
# of different days. Haute-Bigorre, also captured, has no recorded bulletin.
SAME_MASSIF = {
    "mont_blanc": "bra_3_mont_blanc",
    "haute_tarentaise": "bra_6_haute_tarentaise",
    "chartreuse": "bra_7_chartreuse",
    "cinto_rotondo": "bra_40_cinto_rotondo",
}

# Why the capture and the bench differ, and nothing else may:
# 1. Home Assistant adds these around what the integration's code builds (from
#    the entity description, the entity registry and `picture_fn`)...
ADDED_BY_HOME_ASSISTANT = {
    "device_class", "entity_picture", "friendly_name", "icon", "options",
    "state_class", "unit_of_measurement",
}
# 2. ...and these were taken out of the capture, being unread by the card.
LEFT_OUT_OF_THE_CAPTURE = {"historique", "echeances_historique"}
# 3. Fields the weather of that day did not have, which other bulletins of the
#    bench have: off season (Andorra), a geographic split (synthetic) and an
#    evolution in the course of the day (2026-11-21, synthetic).
NOT_SEEN_THAT_DAY = {
    "attributes.hors_saison",
    "attributes.message",
    "attributes.zones[].evolution",
    "attributes.zones[].localisation",
}


def captured_sensors() -> dict[str, dict]:
    """`{massif: {translation key: state}}` of the capture."""
    registry = {
        entry["entity_id"]: entry
        for entry in json.loads(
            (CAPTURE / "entity_registry.json").read_text(encoding="utf-8")
        )
    }
    massifs: dict[str, dict] = {}
    for state in json.loads((CAPTURE / "states.json").read_text(encoding="utf-8")):
        entity_id = state["entity_id"]
        if entity_id.startswith("sensor."):
            massif = next(
                name for name in (*SAME_MASSIF, "haute_bigorre")
                if entity_id.startswith(f"sensor.{name}_")
            )
            massifs.setdefault(massif, {})[registry[entity_id]["translation_key"]] = state
    return massifs


def without(sensors: dict, names: set[str]) -> dict:
    return {
        key: sensor
        | {"attributes": {
            k: v for k, v in sensor["attributes"].items() if k not in names
        }}
        for key, sensor in sensors.items()
    }


def union(massifs) -> dict[str, set[str]]:
    found: dict[str, set[str]] = {}
    for sensors in massifs:
        for path, types in shape(sensors).items():
            found.setdefault(path, set()).update(types)
    return found


@pytest.mark.parametrize(("massif", "bulletin"), SAME_MASSIF.items())
def test_bench_has_the_shape_of_the_real_installation(
    massif: str, bulletin: str
) -> None:
    captured = captured_sensors()[massif]
    built = {key: REFERENCE["bulletins"][bulletin][key] for key in captured}
    assert shape(without(captured, ADDED_BY_HOME_ASSISTANT)) == shape(
        without(built, LEFT_OUT_OF_THE_CAPTURE)
    )


def test_differences_with_the_whole_capture_are_explained() -> None:
    massifs = captured_sensors().values()
    keys = {key for sensors in massifs for key in sensors}
    captured = union(without(s, ADDED_BY_HOME_ASSISTANT) for s in massifs)
    built = union(
        without({key: sensors[key] for key in keys}, LEFT_OUT_OF_THE_CAPTURE)
        for sensors in REFERENCE["bulletins"].values()
    )
    # Nothing of the real installation is unknown to the bench.
    assert {
        path: types - built.get(path, set())
        for path, types in captured.items()
        if types - built.get(path, set())
    } == {}
    only_built = {path.split(".", 1)[1] for path in built.keys() - captured.keys()}
    assert only_built == NOT_SEEN_THAT_DAY
    # Dry everywhere on the day of the capture, rain on 11-21.
    assert {
        path for path in captured if captured[path] != built[path]
    } == {"meteo.attributes.echeances[].pluie_neige"}
    assert captured["meteo.attributes.echeances[].pluie_neige"] == {"null"}


# ── The reader of the card on the reference ──────────────────────────────────


@pytest.fixture(scope="module")
def card() -> dict:
    return read_with_the_card(REFERENCE)


def test_reference_has_every_attribute_the_reader_reads(card: dict) -> None:
    """Else a change of that attribute would go unseen: add a bulletin which has
    it to `contract/bulletins.py`, and freeze the reference again."""
    known = union(REFERENCE["bulletins"].values())
    assert [path for path in card["reads"] if path not in known] == []
    # The reads are tracked, down into the lists.
    assert "meteo.attributes.echeances[].vent.force_1" in card["reads"]
    assert "risque_max.attributes.zones[].localisation" in card["reads"]


def test_card_reads_every_bulletin_of_the_reference(card: dict) -> None:
    assert REFERENCE["domain"] == card["platform"]
    assert set(card["images"]) <= set(REFERENCE["images"])
    models = card["models"]
    for name, model in models.items():
        assert model["recognized"] and model["missing"] == [], name
        assert model["images"], name
    statuses = {name: model["attributes"]["status"] for name, model in models.items()}
    assert statuses.pop("bra_71_andorre_message") == "off_season"
    assert "off_season" not in statuses.values()
    synthetic = models[bulletins.SYNTHETIC]["attributes"]
    assert synthetic["risk"]["split"] == "geographic"
    assert [band["zone"] for band in synthetic["risk"]["bands"]] == ["east", "west"]
    assert synthetic["risk"]["bands"][0]["evolution"] == 3
    assert synthetic["amended"] is True and synthetic["warning"]


def test_bulletins_of_the_bench(tmp_path: Path) -> None:
    bulletins.write_bulletins(tmp_path / "xml")
    written = {path.stem for path in (tmp_path / "xml").glob("*.xml")}
    assert written == set(REFERENCE["bulletins"])
    for path in (tmp_path / "xml").glob("*.xml"):
        ET.parse(path)


# ── What the comparison reports ──────────────────────────────────────────────


def judge(edit) -> tuple:
    """The comparison of the reference with a copy of it changed by `edit`."""
    changed = copy.deepcopy(REFERENCE)
    edit(changed)
    comparison = compare(
        REFERENCE, changed, read_with_the_card(REFERENCE), read_with_the_card(changed)
    )
    return comparison, report(comparison, ["- Release tested: **9.9.9**"])


def every(result: dict, key: str):
    """The attributes of one sensor, for each bulletin which has a bulletin."""
    for sensors in result["bulletins"].values():
        if not sensors[key]["attributes"].get("hors_saison"):
            yield sensors[key]["attributes"]


def test_same_output_is_the_same_contract() -> None:
    comparison, text = judge(lambda result: None)
    assert not comparison.broken
    assert comparison.shape == [] and comparison.values == []
    assert "✅" in text and "9.9.9" in text


def test_field_which_disappeared() -> None:
    def edit(result):
        for attributes in every(result, "meteo"):
            del attributes["echeances"]

    comparison, text = judge(edit)
    assert comparison.broken and "❌" in text
    # Only the field is told, not all that it held.
    assert [(c.kind, c.path) for c in comparison.shape] == [
        ("disappeared", "meteo.attributes.echeances")
    ]
    assert (
        "| disappeared | `meteo.attributes.echeances` | list | — | **yes** |" in text
    )


def test_field_which_appeared() -> None:
    def edit(result):
        for attributes in every(result, "risque_max"):
            attributes["zones_cles"] = [{"zone": "below"}]

    comparison, text = judge(edit)
    assert comparison.broken
    assert (
        "| appeared | `risque_max.attributes.zones_cles` | — | list | no |" in text
    )
    assert comparison.model == []


def test_field_which_changed_type() -> None:
    def edit(result):
        for attributes in every(result, "stabilite"):
            for situation in attributes["situations"]:
                situation["code"] = int(situation["code"])

    comparison, text = judge(edit)
    assert comparison.broken
    assert (
        "| type changed | `stabilite.attributes.situations[].code` "
        "| str | int | **yes** |" in text
    )


def test_field_missing_from_a_single_bulletin() -> None:
    """As when a field is no longer written when it is empty."""
    comparison, _ = judge(
        lambda result: result["bulletins"]["bra_7_chartreuse"]["risque_max"][
            "attributes"
        ].pop("avis")
    )
    assert [(c.kind, c.bulletins) for c in comparison.shape] == [
        ("disappeared", ["bra_7_chartreuse"])
    ]


def test_new_format_of_a_string_is_seen_by_the_reader() -> None:
    """The shape does not change, what the card draws does."""

    def edit(result):
        for attributes in every(result, "risque_max"):
            for zone in attributes.get("zones", []):
                if "altitude" in zone:
                    zone["altitude"] = zone["altitude"].replace("<", "below ")

    comparison, text = judge(edit)
    assert comparison.shape == [] and comparison.model
    assert comparison.broken
    assert "`bra_3_mont_blanc.attributes.risk.bands[0].zone`" in text


def test_value_the_card_does_not_read_is_only_told() -> None:
    def edit(result):
        for attributes in every(result, "risque_max"):
            attributes["risque_max_couleur"] = "#000000"

    comparison, text = judge(edit)
    assert not comparison.broken
    assert comparison.values and "risque_max_couleur" in text


def test_sensor_the_card_does_not_read_is_only_told() -> None:
    def edit(result):
        for sensors in result["bulletins"].values():
            sensors["vent_bas"]["attributes"]["new"] = 1
            del sensors["mer_nuages"]

    comparison, text = judge(edit)
    assert not comparison.broken
    assert comparison.other_keys == ["sensor `mer_nuages` disappeared"]
    assert "vent_bas.attributes.new" in text


@pytest.mark.parametrize(
    ("edit", "told"),
    [
        (
            lambda r: [s.pop("meteo") for s in r["bulletins"].values()],
            "sensor `meteo`",
        ),
        (lambda r: r["images"].remove("rose_pentes"), "image `rose_pentes`"),
        (lambda r: r.update(domain="meteo_montagne"), "is now `meteo_montagne`"),
    ],
)
def test_entities_the_card_looks_for(edit, told: str) -> None:
    comparison, text = judge(edit)
    assert comparison.broken
    assert any(told in item for item in comparison.missing)
    assert told in text


# ── Downloads ────────────────────────────────────────────────────────────────


@pytest.mark.parametrize(
    ("requirements", "version"),
    [
        (["meteofrance-montagne==0.2.1"], "0.2.1"),
        (["other==1.0", "meteofrance-montagne == 0.3.0b1"], "0.3.0b1"),
        (["meteofrance-montagne>=0.2"], None),
        ([], None),
    ],
)
def test_library_pin(requirements: list[str], version: str | None) -> None:
    assert upstream.library_pin(requirements) == version


@pytest.mark.parametrize(
    "layout", ["", "owner-repository-abc/custom_components/meteofrance_montagne/"]
)
def test_integration_folder(tmp_path: Path, layout: str) -> None:
    """The release asset, or the sources."""
    folder = tmp_path / layout
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "manifest.json").write_text("{}", encoding="utf-8")
    assert upstream.integration_folder(tmp_path) == folder


@pytest.mark.parametrize(
    ("failure", "expected"),
    [
        (urllib.error.URLError("unreachable"), upstream.NetworkError),
        (TimeoutError(), upstream.NetworkError),
        (urllib.error.HTTPError("u", 503, "x", {}, None), upstream.NetworkError),
        (urllib.error.HTTPError("u", 404, "x", {}, None), upstream.UpstreamLayoutError),
    ],
)
def test_download_failures(monkeypatch, failure, expected) -> None:
    def fail(*args, **kwargs):
        raise failure

    monkeypatch.setattr("urllib.request.urlopen", fail)
    with pytest.raises(expected):
        upstream.fetch("https://api.github.com/x")


@pytest.mark.parametrize(
    ("actions", "url", "sent"),
    [
        ("true", "https://api.github.com/repos/x", True),
        ("true", "https://github.com/x.zip", False),
        # A token of someone's machine stays there.
        (None, "https://api.github.com/repos/x", False),
    ],
)
def test_token_only_goes_to_the_api_from_the_workflow(
    monkeypatch, actions: str | None, url: str, sent: bool
) -> None:
    requests = []

    def record(request, **kwargs):
        requests.append(request)
        raise TimeoutError

    monkeypatch.setattr("urllib.request.urlopen", record)
    monkeypatch.setenv("GITHUB_TOKEN", "secret")
    if actions:
        monkeypatch.setenv("GITHUB_ACTIONS", actions)
    else:
        monkeypatch.delenv("GITHUB_ACTIONS", raising=False)
    with pytest.raises(upstream.NetworkError):
        upstream.fetch(url)
    assert requests[0].has_header("Authorization") is sent
