# Test fixtures

Real responses of the Météo-France public API `DPBRA/v1` (Bulletin d'estimation du
Risque d'Avalanche), recorded on 2026-11-30 for the bulletins issued on 2026-11-29.

Source: Météo-France, https://portail-api.meteofrance.fr — Licence Ouverte / Open
Licence 2.0 (Etalab). No API key is stored here.

| File | Massif | What it covers |
|---|---|---|
| `liste_massifs.json` | all | `GET /liste-massifs` (35 massifs, GeoJSON) |
| `bra_3_mont_blanc.xml` | 3 | altitude split 1/2 at 1800 m, SAT 2 + 4, J+2 |
| `bra_6_haute_tarentaise.xml` | 6 | altitude split, SAT 2 + 3 (persistent weak layer) |
| `bra_7_chartreuse.xml` | 7 | single risk 1, no split, SAT 5 only |
| `bra_40_cinto_rotondo.xml` | 40 | Corsica, altitude split at 1900 m |
| `bra_64_pays_basque.xml` | 64 | single risk 2, lower J+2 (1), SAT 4 + 5 |
| `bra_69_couserans.xml` | 69 | SAT 6 + 6 (no prevailing situation) |
| `bra_71_andorre_message.xml` | 71 | `<message>` root: massif without a bulletin |

Not covered by these real bulletins (none on that day): geographic split (E/W, N/S),
"en cours de journée" evolution, amendment, risk 3-5, off-season 404.

## Examples from c2corg

Two bulletins of 2026-11-21, as published by the DPBRA API (Météo-France,
Licence Ouverte 2.0), taken verbatim from the test fixtures of the c2corg API
(https://github.com/c2corg/v6_api/pull/2687,
`c2corg_api/tests/avalanche_bulletins/fixtures/`). Only the Météo-France data
is reused, none of c2corg's code.

| File | Massif | What it covers |
|---|---|---|
| `c2corg_bra_3_mont_blanc_2026-11-21.xml` | 3 | risk 3/4 at 2200 m, `FORT RISQUE D'AVALANCHE`, SAT 1 + 4, rain |
| `c2corg_bra_6_haute_tarentaise_2026-11-21.xml` | 6 | risk 3 evolving to 4 during the day above 2500 m, SAT 2 + 4 |

## Synthetic variants

The cases no published bulletin covers yet (geographic E/W or N/S split,
amendment, unknown codes, off-season 404) are built in the tests by editing a
real file above; each such test says it is synthetic.
