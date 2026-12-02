# Following the releases of the integration

The card reads the entities of
[faizpuru/ha-meteofrance-montagne](https://github.com/faizpuru/ha-meteofrance-montagne)
(domain `meteofrance_montagne`). Their attributes changed in 3.0.0 and 3.1.0.
This page tells how a new release is watched, and what to do when it comes.

Only the **latest published release** is supported: **4.0.1** at the time of card
0.2.0. The bench is judged on that release: a failure on a former one is not a
defect. The references and captures of former releases still in `tests/` carry no
promise of support. A new release is compared with the newest reference of
`tests/contract/reference/`.

## The contract bench

```bash
python -m tests.contract                        # the latest release
python -m tests.contract --version <version>    # a given one
python -m pytest -m contract                    # the latest, as a test
```

It needs Python, pytest, Node.js and the network, but no Home Assistant.

**It runs the code of the release it downloads.** On your machine it runs under
your account: a separate process with a reduced environment is not a sandbox.
Read what changed in a release before running the bench on it.

1. It downloads the release (the asset `meteofrance_montagne.zip`) and the
   version of the library `meteofrance-montagne` its manifest pins, from PyPI,
   into a temporary folder. Nothing of theirs is kept in this repository.
2. It gives them the bulletins of `tests/fixtures/*.xml`, plus a synthetic one
   (`tests/contract/bulletins.py`) for what no recorded bulletin has. Their
   client reads each one, and their sensor entity builds the state and the
   attributes. `homeassistant` and `aiohttp` are replaced by stand-ins
   (`tests/contract/produce.py`).
3. It compares the result with `tests/contract/reference/<version>.json`, which
   is what the same code made of the same bulletins for the supported version.
4. It gives both results to the reader of the card, as it is now, and compares
   what the reader makes of them. A new format of a string is caught there.

| It fails when, for what the card reads | It only tells about |
|---|---|
| a field appeared, disappeared or changed type, in any bulletin | the other sensors and pictures |
| the domain, a sensor or a picture the card looks for is gone | values the card draws the same way |
| the reader makes something else of a bulletin | |

A field which appeared fails the bench too: it may be a better one to read.

The files of `reference/` are written by the bench, never by hand. Their
bulletin data is Météo-France's, Licence Ouverte / Open Licence 2.0 (see
`tests/fixtures/README.md`).

| Exit code | Meaning |
|---|---|
| 0 | same contract |
| 1 | the contract changed: the report lists what |
| 2 | the contract was not checked: network, or their code is built differently |

**What it does not cover**: what Home Assistant adds around their code (names,
`entity_picture`, units, registries), their `image` entities beyond their
translation keys, their config flow, and when the entities are unavailable.
Only a real installation shows these.

On Windows without the `tzdata` package, Paris is taken to be at UTC+1, which
is right for the winter bulletins of the bench.

### How it compares with a real installation

`tests/test_contract.py` compares the references of 3.3.2 and 4.0.1 with the
states captured from a real Home Assistant (`tests/fixtures/faizpuru_3.3.2/` and
`faizpuru_4.0.1/`). The bulletins are of different days, so the shapes are
compared, not the values. On 4.0.1 some types of the day differ (no rain value,
no sea of clouds): the test lists them. On 3.3.2, for the four massifs in both (Mont-Blanc, Haute-Tarentaise, Chartreuse, Cinto
Rotondo), the shapes are the same once these are set aside:

| Difference | Why |
|---|---|
| `device_class`, `entity_picture`, `friendly_name`, `icon`, `options`, `state_class`, `unit_of_measurement` only in the capture | Home Assistant adds them; the bench only has what their code builds |
| `historique`, `echeances_historique` only in the bench | taken out of the capture (`attribution` too, which the bench does not build) |

Over all the bulletins, the bench also has `hors_saison` and `message` (the
Andorra bulletin, a `<message>`), `zones[].localisation` and
`zones[].evolution` (synthetic and 2026-11-21 bulletins), and a number in
`echeances[].pluie_neige`, null everywhere on the day of the capture.

## The weekly workflow

`.github/workflows/contract.yml` runs the bench every Monday on their latest
release; *Actions → Upstream contract → Run workflow* runs it at any time. Leave
`version` empty: the latest release is the one the card is judged on. The report
is in the summary of the run and in the artifact `contract-report`. It opens no
issue.

It runs only once the repository is published on GitHub. GitHub then tells the
author of the schedule about a failure, as their notification settings say, and
disables the schedules of a public repository after 60 days without activity:
enable it again at the start of the season. Watching their releases (*Watch →
Custom → Releases* on their repository) tells about a new version sooner.

## When a new release comes out

1. **Read** their release notes and the changes of the code since the supported
   version, then **run the bench** on it.
2. **Same contract**: no code to change. The new release is now the supported
   one: check it on a real Home Assistant (steps 3 and 7), then do step 8.
3. **Capture the states on a test installation of Home Assistant**, in season
   (early November to mid June; out of season there is only the "no bulletin"
   state to capture):
   - use a throw-away installation, not your own, and note its state first;
   - never edit `/config/.storage` by hand: use the interface, the REST and
     WebSocket APIs and the services;
   - never write the API key or the access token in a file of the repository;
   - update their integration to the release, and add massifs of various
     shapes: split by altitude, single risk, Corsica, Pyrenees;
   - save the states of their platform (REST API), and their entries of the
     entity and device registries (WebSocket).
4. **Add the fixtures** in `tests/fixtures/faizpuru_<version>/`, with the same
   four files as `faizpuru_3.3.2/`. Only reduce the capture: edit no value.
   Take out `access_token`, replace each signed `entity_picture` of the images
   with `__SIGNED_URL_REDACTED__`, and search the files for a token before
   committing. Say the date and the versions in their `README.md`. Add the line
   keeping their bytes to `.gitattributes`. A former folder is of use only while
   a test reads it.
5. **Adapt the reader** (`dist/meteo-france-montagne-card.js`, "Reader of the
   faizpuru/ha-meteofrance-montagne entities"):
   - read what the new release publishes. Add no fallback for a former release,
     and detect from the data, field by field, never from a version number;
   - an attribute missing or of an unexpected type hides its block, and an
     unknown value is shown raw or as "—": never guessed;
   - a fallback which only serves former releases may be dropped;
   - a new visible string goes in every block of `WORDS`;
   - test the reader on the capture of the new release.
6. **Freeze the new reference**, once the changes are understood:
   ```bash
   python -m tests.contract --version <version> --freeze
   python -m pytest
   ```
   The bench compares with the newest file of `reference/`.
   Add the version to `VERSIONS` (and `CAPTURED`) in
   `tests/test_contract.py`, and bring
   its list of explained differences up to date. If it names an attribute the
   reader reads and no bulletin has, add a bulletin which has it, then freeze
   again.
7. **Check on the test installation** that the card draws the new version, against the official
   bulletin of the day.
8. Update the supported version here, in `contributing.md` and in both READMEs,
   and note it in the changelog.
