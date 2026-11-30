"""Run the Lovelace card in Node, with just enough of a browser around it."""

from __future__ import annotations

import json
from pathlib import Path
import shutil
import subprocess
from typing import Any

import pytest

CARD_PATH = (
    Path(__file__).parent.parent
    / "custom_components"
    / "meteo_france_montagne"
    / "frontend"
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
process.stdout.write(JSON.stringify(vm.runInContext(input.expression, context)));
"""


def run_card(expression: str, browser_language: str | None = "en-US") -> Any:
    """The value of a JavaScript expression evaluated next to the card."""
    node = shutil.which("node")
    if node is None:
        pytest.skip("Node.js is needed to run the card")
    done = subprocess.run(
        [node, "-e", RUNNER],
        input=json.dumps(
            {
                "card": str(CARD_PATH),
                "expression": expression,
                "navigator": {"language": browser_language},
            }
        ),
        capture_output=True,
        encoding="utf-8",
        timeout=60,
        check=False,
    )
    assert done.returncode == 0, done.stderr
    return json.loads(done.stdout)
