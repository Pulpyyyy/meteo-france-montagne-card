"""Run the Lovelace card in Node, with just enough of a browser around it."""

from __future__ import annotations

from datetime import datetime
import json
import os
from pathlib import Path
import shutil
import subprocess
from typing import Any

import pytest

CARD_PATH = (
    Path(__file__).parent.parent
    / "dist"
    / "meteo-france-montagne-card.js"
)

# The card and then the expression run in one context, so that the expression
# sees the card's top-level constants. `console.info` is recorded in `logs`.
# Timers never fire by themselves: those pending are in `timers`, by their id.
# `window.localStorage` is a plain one, empty at each run.
RUNNER = """
const fs = require("fs");
const vm = require("vm");
const input = JSON.parse(fs.readFileSync(0, "utf-8"));
const logs = [];
class HTMLElement {
  attachShadow() {
    this.shadowRoot = {
      innerHTML: "", querySelector: () => null, querySelectorAll: () => [],
    };
    return this.shadowRoot;
  }
}
const defined = new Map();
const timers = new Map();
let timerCount = 0;
const stored = new Map();
const localStorage = {
  getItem: (key) => (stored.has(key) ? stored.get(key) : null),
  setItem: (key, value) => stored.set(key, String(value)),
};
const context = vm.createContext({
  HTMLElement, Intl, logs,
  navigator: input.navigator,
  window: { localStorage }, timers, stored,
  setTimeout: (run, delay) => {
    timers.set(++timerCount, { run, delay });
    return timerCount;
  },
  clearTimeout: (id) => timers.delete(id),
  customElements: { get: (n) => defined.get(n), define: (n, c) => defined.set(n, c) },
  console: { info: (message) => logs.push(message) },
});
vm.runInContext(fs.readFileSync(input.card, "utf-8"), context);
vm.runInContext(input.prelude, context);
process.stdout.write(JSON.stringify(vm.runInContext(input.expression, context)));
"""

# In place of the reader of the integration's entities: the one sensor of a
# massif already holds, in its attributes, the model the card draws, with its
# official pictures in `images`. For the tests of the drawing.
IDENTITY_READER = """
massifSource.read = (hass, id) => {
  const sensor = hass.states[id];
  return sensor
    ? { ...sensor, attributes: sensor.attributes || {},
        images: sensor.attributes?.images || {} }
    : null;
};
massifSource.watched = (hass, id) => [id];
"""

# The clock of the card stopped at one moment.
FIXED_CLOCK = """
globalThis.Date = class extends Date {
  constructor(...args) { super(...(args.length ? args : [%d])); }
  static now() { return %d; }
};
"""


def run_card(
    expression: str,
    browser_language: str | None = "en-US",
    *,
    real_reader: bool = False,
    now: str | None = None,
    time_zone: str | None = None,
) -> Any:
    """The value of a JavaScript expression evaluated next to the card.

    The card draws from `IDENTITY_READER` unless `real_reader` asks for its own.
    `now` stops its clock (ISO 8601 with its offset); `time_zone` is that of
    the browser.
    """
    prelude = "" if real_reader else IDENTITY_READER
    if now is not None:
        stopped = int(datetime.fromisoformat(now).timestamp() * 1000)
        prelude += FIXED_CLOCK % (stopped, stopped)
    node = shutil.which("node")
    if node is None:
        pytest.skip("Node.js is needed to run the card")
    done = subprocess.run(
        [node, "-e", RUNNER],
        input=json.dumps(
            {
                "card": str(CARD_PATH),
                "prelude": prelude,
                "expression": expression,
                "navigator": {"language": browser_language},
            }
        ),
        capture_output=True,
        env=os.environ | ({"TZ": time_zone} if time_zone else {}),
        encoding="utf-8",
        timeout=60,
        check=False,
    )
    assert done.returncode == 0, done.stderr
    return json.loads(done.stdout)
