"""Give the sensors the bench built to the reader of the card.

Two things come out: what the reader makes of each bulletin, and every
attribute it looked for, whether it was there or not.
"""

from __future__ import annotations

import json

from ..card_js import run_card

# One moment for every run: only the status of a bulletin depends on it.
NOW = "2026-11-22T09:00:00+01:00"


def hass_of(output: dict) -> dict:
    """The `hass` of an installation holding one massif for each bulletin."""
    states, entities, devices = {}, {}, {}

    def add(massif: str, domain: str, key: str, state: str, attributes: dict) -> None:
        entity_id = f"{domain}.{massif}_{key}"
        states[entity_id] = {
            "entity_id": entity_id, "state": state, "attributes": attributes,
        }
        entities[entity_id] = {
            "platform": output["domain"], "translation_key": key, "device_id": massif,
        }

    for massif, sensors in output["bulletins"].items():
        devices[massif] = {"id": massif, "name": massif}
        for key, sensor in sensors.items():
            add(massif, "sensor", key, sensor["state"], sensor["attributes"])
        for key in output["images"]:
            add(massif, "image", key, "2026-11-21T15:00:00+00:00",
                {"entity_picture": f"/{massif}/{key}.png", "friendly_name": key})
    return {"language": "fr", "states": states, "entities": entities, "devices": devices}


# Wraps the attributes so that each read is noted as `key.attributes.path`.
TRACKED_READ = """
(() => {
  const hass = %s;
  const massifs = %s;
  const reads = new Set();
  const track = (value, path) => {
    if (!value || typeof value !== "object") return value;
    return new Proxy(value, {
      get(target, name) {
        const found = Reflect.get(target, name);
        if (typeof name !== "string") return found;
        if (Array.isArray(target)) {
          return /^\\d+$/.test(name) ? track(found, `${path}[]`) : found;
        }
        if (name === "toJSON") return found;
        reads.add(`${path}.${name}`);
        return track(found, `${path}.${name}`);
      },
    });
  };
  for (const [id, state] of Object.entries(hass.states)) {
    const key = hass.entities[id].translation_key;
    if (id.startsWith("sensor.")) {
      state.attributes = track(state.attributes, `${key}.attributes`);
    }
  }
  const models = Object.fromEntries(massifs.map((massif) => {
    const read = readMassif(hass, `sensor.${massif}_${RISK_KEY}`);
    return [massif, read && JSON.parse(JSON.stringify({
      recognized: read.recognized,
      missing: read.missing,
      images: Object.keys(read.images).sort(),
      attributes: read.attributes,
    }))];
  }));
  return {
    models,
    reads: [...reads].sort(),
    platform: SOURCE_PLATFORM,
    sensors: [RISK_KEY, ...SISTER_KEYS],
    images: Object.values(IMAGE_KEYS),
  };
})()
"""


def read_with_the_card(output: dict) -> dict:
    """`{"models", "reads", "platform", "sensors", "images"}`: what the card
    makes of the output of the bench, and what it expects of the integration."""
    return run_card(
        TRACKED_READ
        % (json.dumps(hass_of(output)), json.dumps(sorted(output["bulletins"]))),
        real_reader=True,
        now=NOW,
    )
