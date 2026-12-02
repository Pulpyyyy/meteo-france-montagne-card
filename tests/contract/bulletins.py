"""The bulletins given to the integration: the recorded ones of `fixtures/`, and
synthetic ones for what none of them has."""

from __future__ import annotations

from pathlib import Path
import shutil

FIXTURES = Path(__file__).parent.parent / "fixtures"

# Made from a real bulletin: split by orientation instead of altitude, with an
# evolution in the course of the day, an amendment, a warning and level 5.
SYNTHETIC = "synthetic_geographic"
SYNTHETIC_SOURCE = "bra_3_mont_blanc.xml"
SYNTHETIC_EDITS = (
    (b'LOC1="&lt;1800" ALTITUDE="1800"', b'LOC1="E" ALTITUDE=""'),
    (b'LOC2="&gt;1800"', b'LOC2="O"'),
    (b'EVOLURISQUE1=""', b'EVOLURISQUE1="3"'),
    (b'RISQUE2="2"', b'RISQUE2="5"'),
    (b'RISQUEMAXI="2"', b'RISQUEMAXI="5"'),
    (b'AMENDEMENT="false"', b'AMENDEMENT="true"'),
    (b"<AVIS/>", b"<AVIS><![CDATA[TRES FORT RISQUE D'AVALANCHE]]></AVIS>"),
)

# The same one, its validity over by the time the integration and the card read
# it: Météo-France serves its last bulletin again on a day without one.
EXPIRED = "synthetic_expired"
EXPIRED_EDITS = (
    (b'DATEVALIDITE="2026-11-30T18:00:00"', b'DATEVALIDITE="2026-11-20T18:00:00"'),
)


def write_bulletins(folder: Path) -> None:
    """Every bulletin of the bench, as one XML file each in `folder`."""
    folder.mkdir(parents=True)
    for path in FIXTURES.glob("*.xml"):
        shutil.copyfile(path, folder / path.name)
    for name, edits in ((SYNTHETIC, SYNTHETIC_EDITS), (EXPIRED, EXPIRED_EDITS)):
        content = (FIXTURES / SYNTHETIC_SOURCE).read_bytes()
        for old, new in edits:
            if content.count(old) != 1:
                raise ValueError(f"{SYNTHETIC_SOURCE}: {old!r} is not there once")
            content = content.replace(old, new)
        (folder / f"{name}.xml").write_bytes(content)
