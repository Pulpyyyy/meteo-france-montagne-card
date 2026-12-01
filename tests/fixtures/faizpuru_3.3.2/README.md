# States of faizpuru/ha-meteofrance-montagne 3.3.2

Captured on 2026-12-01 from a real Home Assistant (2026.12.0b3) running
[faizpuru/ha-meteofrance-montagne](https://github.com/faizpuru/ha-meteofrance-montagne)
3.3.2, with the library `meteofrance-montagne` 0.2.1. Bulletin data:
Météo-France, Licence Ouverte / Open Licence 2.0 (Etalab).

| Massif | What it covers |
|---|---|
| Mont-Blanc | altitude split 1/2 at 1800 m, SAT 2 + 5, wind `Vrb` |
| Haute-Tarentaise | altitude split, SAT 2 + 3, winds `NO`, `O` |
| Chartreuse | single risk 1, no dangerous aspect, sea of clouds, wind `SO` |
| Cinto Rotondo | Corsica, altitude split at 1900 m |
| Haute-Bigorre | Pyrenees, single risk 1, SAT 6 |

| File | Content |
|---|---|
| `states.json` | the 8 sensors the card reads and its 5 pictures, for each massif |
| `entity_registry.json` | every entity of the 5 massifs: id, platform, translation key, device |
| `device_registry.json` | the 5 devices |

The capture is only reduced: entities left out, and the attributes
`historique`, `echeances_historique` and `attribution`, which the card does not
read. No value is edited, except the `entity_picture` of the images, whose
access token is replaced by `__SIGNED_URL_REDACTED__` (and `access_token`
removed).

Not covered: out of season, geographic split, evolution in the course of the
day, amendment, levels 3 to 5, negative values. The tests build these cases
from this capture, and say so.
