"""Build the sensors of the integration from XML bulletins, with its own code.

Run on its own, as `python -I produce.py INTEGRATION LIBRARY BULLETINS OUTPUT`:
it executes the downloaded code, so it runs apart from the tests and imports
nothing of this repository.

Home Assistant is not needed, and not installed. The attributes come from pure
functions of `sensor.py`, so `homeassistant` and `aiohttp` are replaced by
stand-ins which accept anything at import. Only what those functions use is
real: a few functions of `homeassistant.util.dt` and one constant.

The bulletin goes the way it goes in the integration: through the client of the
library (its network call answered with our file), then through the
`native_value` and `extra_state_attributes` of its sensor entity. What Home
Assistant adds around them (name, icon, unit, device class, picture...) is not
part of the output.
"""

from __future__ import annotations

import asyncio
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
import importlib.abc
import importlib.machinery
import importlib.util
import json
from pathlib import Path
import sys
import types
from typing import Any
import xml.etree.ElementTree as ET
import zoneinfo

STUBBED = ("homeassistant", "aiohttp")

# The package names under which the downloaded code is loaded.
INTEGRATION = "upstream_integration"
LIBRARY = "meteofrance_montagne"


class _AnythingType(type):
    """A class with every attribute, which can be subscripted."""

    def __getattr__(cls, name: str) -> Any:
        if name.startswith("__"):
            raise AttributeError(name)
        value = _stub(f"{cls.__qualname__}.{name}")
        setattr(cls, name, value)
        return value

    def __getitem__(cls, item: Any) -> Any:
        return cls


def _stub(name: str) -> type:
    """A new stand-in class: one per name, so that bases never collide."""

    def __init__(self, *args: Any, **kwargs: Any) -> None:
        pass

    def __call__(self, *args: Any, **kwargs: Any) -> Any:
        return args[0] if len(args) == 1 and callable(args[0]) else self

    def __getattr__(self, attribute: str) -> Any:
        if attribute.startswith("__"):
            raise AttributeError(attribute)
        return getattr(type(self), attribute)

    return _AnythingType(
        name,
        (),
        {"__init__": __init__, "__call__": __call__, "__getattr__": __getattr__},
    )


class _StubModule(types.ModuleType):
    def __getattr__(self, name: str) -> Any:
        if name.startswith("__"):
            raise AttributeError(name)
        value = _stub(name)
        setattr(self, name, value)
        return value


class _StubFinder(importlib.abc.MetaPathFinder, importlib.abc.Loader):
    def find_spec(self, name, path=None, target=None):
        if name.split(".")[0] not in STUBBED:
            return None
        return importlib.machinery.ModuleSpec(name, self, is_package=True)

    def create_module(self, spec):
        return _StubModule(spec.name)

    def exec_module(self, module):
        pass


@dataclass(frozen=True, kw_only=True)
class _SensorEntityDescription:
    """The fields of Home Assistant's, which theirs extends as a dataclass."""

    key: str
    device_class: Any = None
    entity_category: Any = None
    entity_registry_enabled_default: bool = True
    entity_registry_visible_default: bool = True
    force_update: bool = False
    icon: str | None = None
    has_entity_name: bool = False
    name: Any = None
    translation_key: str | None = None
    translation_placeholders: Any = None
    unit_of_measurement: str | None = None
    last_reset: Any = None
    native_unit_of_measurement: Any = None
    options: Any = None
    state_class: Any = None
    suggested_display_precision: int | None = None
    suggested_unit_of_measurement: Any = None


class _Clock:
    """`homeassistant.util.dt`, with a clock stopped for each bulletin: the
    next forecast step must not depend on the day the bench runs."""

    now = datetime(2026, 1, 1, tzinfo=timezone.utc)

    @classmethod
    def utcnow(cls) -> datetime:
        return cls.now

    @staticmethod
    def get_time_zone(name: str):
        try:
            return zoneinfo.ZoneInfo(name)
        except zoneinfo.ZoneInfoNotFoundError:
            # Windows without the `tzdata` package. The bulletins are winter
            # ones, an hour ahead of UTC.
            return timezone(timedelta(hours=1))

    @staticmethod
    def as_utc(value: datetime) -> datetime:
        return value.astimezone(timezone.utc)

    @staticmethod
    def parse_datetime(value: str) -> datetime:
        return datetime.fromisoformat(value)


def _install_stubs() -> None:
    sys.meta_path.insert(0, _StubFinder())
    # A number they compare the length of a state with.
    importlib.import_module("homeassistant.const").MAX_LENGTH_STATE_STATE = 255
    importlib.import_module("homeassistant.components.sensor").SensorEntityDescription = (
        _SensorEntityDescription
    )
    clock = types.ModuleType("homeassistant.util.dt")
    for name in ("utcnow", "get_time_zone", "as_utc", "parse_datetime"):
        setattr(clock, name, getattr(_Clock, name))
    sys.modules[clock.__name__] = clock
    importlib.import_module("homeassistant.util").dt = clock


def _load_package(name: str, folder: Path) -> types.ModuleType:
    """The package of `folder`, without adding anything to `sys.path`."""
    spec = importlib.util.spec_from_file_location(
        name, folder / "__init__.py", submodule_search_locations=[str(folder)]
    )
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


def _encode(value: Any) -> Any:
    """What Home Assistant's JSON encoder does with the other types."""
    if isinstance(value, (date, datetime)):
        return value.isoformat()
    if isinstance(value, (set, frozenset)):
        return list(value)
    raise TypeError(f"{type(value).__name__} in an attribute")


def produce(integration: Path, library: Path, bulletins: Path) -> dict:
    """`{"domain", "images", "bulletins": {name: {sensor key: state}}}`."""
    _install_stubs()
    api_library = _load_package(LIBRARY, library)
    _load_package(INTEGRATION, integration)
    sensor = importlib.import_module(f"{INTEGRATION}.sensor")
    coordinator = importlib.import_module(f"{INTEGRATION}.coordinator")
    const = importlib.import_module(f"{INTEGRATION}.const")
    manifest = json.loads((integration / "manifest.json").read_text(encoding="utf-8"))

    def read_bulletin(content: bytes):
        class Api(api_library.MeteoFranceMontagneApi):
            async def call_api(self, url: str) -> bytes:
                return content

        try:
            bulletin = asyncio.run(Api(None, "").bulletin(0))
        except api_library.MeteoFranceMontagneOffSeason as off_season:
            return coordinator.MassifData(bulletin=None, message=str(off_season))
        return coordinator.MassifData(bulletin=bulletin)

    results = {}
    for path in sorted(bulletins.glob("*.xml")):
        content = path.read_bytes()
        # The morning after the bulletin was written.
        written = ET.fromstring(content).get("DATEBULLETIN")
        if written:
            morning = datetime.fromisoformat(written).replace(hour=8, minute=0)
            _Clock.now = morning.replace(tzinfo=timezone.utc) + timedelta(days=1)
        data = read_bulletin(content)
        # Their coordinator with the data alone, for the methods an entity may
        # call (`bulletin_expired` since 4.0.1).
        holder = object.__new__(coordinator.MeteoFranceMontagneDataUpdateCoordinator)
        holder.data = data
        sensors = {}
        for description in sensor.SENSOR_TYPES:
            entity = object.__new__(sensor.MeteoFranceMontagneSensor)
            entity.coordinator = holder
            entity.entity_description = description
            value = entity.native_value
            sensors[description.translation_key] = {
                # As Home Assistant writes a state.
                "state": "unknown" if value is None else str(value),
                "attributes": entity.extra_state_attributes,
            }
        results[path.stem] = sensors

    return {
        "domain": manifest.get("domain"),
        "images": list(const.IMAGE_TYPES),
        "bulletins": results,
    }


def main(arguments: list[str]) -> None:
    integration, library, bulletins, output = map(Path, arguments)
    result = produce(integration, library, bulletins)
    output.write_text(
        json.dumps(result, ensure_ascii=False, default=_encode), encoding="utf-8"
    )


if __name__ == "__main__":
    main(sys.argv[1:])
