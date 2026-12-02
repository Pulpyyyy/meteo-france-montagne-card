# States of faizpuru/ha-meteofrance-montagne 4.0.1

Captured on 2026-12-02 from a real Home Assistant (2026.12.0b7) running
[faizpuru/ha-meteofrance-montagne](https://github.com/faizpuru/ha-meteofrance-montagne)
4.0.1, with the library `meteofrance-montagne` 0.3.0. Bulletin data:
Météo-France, Licence Ouverte / Open Licence 2.0 (Etalab).

The same massifs, files and reductions as [`../faizpuru_3.3.2/`](../faizpuru_3.3.2/README.md):
no value is edited, except the `entity_picture` of the images, whose access
token is replaced by `__SIGNED_URL_REDACTED__` (and `access_token` removed).

What it has that 3.3.2 had not: the codes as states of the stability and weather
sensors, the line breaks of the texts, `pluie_mm` on the fresh snow and
`bulletin_expire`, `false` everywhere.

Not covered: an expired bulletin and out of season. The tests build them from
this capture, and say so.
