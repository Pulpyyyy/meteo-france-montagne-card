# Contributing

The card is one file, `dist/meteo-france-montagne-card.js`: plain JavaScript,
no build step, no dependency. Edit it directly.

Its data comes from the
[faizpuru/ha-meteofrance-montagne](https://github.com/faizpuru/ha-meteofrance-montagne)
integration, which is a separate project: report problems with the data there
(see « Où signaler un problème » in the [README](../README.md)). Do not copy its
code or its pictures into the card.

Only the **latest release** of the integration is supported (4.0.1 at the time of
card 0.2.0). Add no code or test whose only purpose is a former release. See
[Following the releases of the integration](upstream-releases.md).

## Tests

```sh
pip install -r requirements_test.txt
python -m pytest
```

- The tests are pytest tests which run the card in Node.js
  (`tests/card_js.py`). They need Python, pytest and Node.js, **not Home
  Assistant**. The CI uses Python 3.14 and Node.js 24.
- Without Node.js the tests which run the card are skipped: check that nothing
  was skipped before trusting a green run.
- The CI also runs the HACS validation (`hacs/action`, category `plugin`).
- The states captured from the integration are in
  [`tests/fixtures/faizpuru_3.3.2/`](../tests/fixtures/faizpuru_3.3.2/README.md)
  and [`faizpuru_4.0.1/`](../tests/fixtures/faizpuru_4.0.1/README.md).
  Do not edit their values. A case the capture lacks is built from it in the
  test, which says it is synthetic. Never commit an API key or the access token
  of a picture.
- A change in what the card reads or shows comes with its test.

The tests run the card with a minimal imitation of a browser: they do not replace
a check in a real Home Assistant, in both themes and at a narrow width.

## Reading the data

The card reads the integration's entities in one place, `readMassif`. Its values
are never trusted: a missing or unexpected one hides its block or reads « — »,
and an unknown one is never guessed. This is a safety bulletin: showing nothing
is better than showing something wrong.

## Words, in the seven languages

Every visible string is in `WORDS`, which has one block per language: `fr`,
`en`, `it`, `de`, `es`, `ca` and `pt`. **A new or changed string goes into all
seven blocks, in the same commit.** Use the official EAWS terms. The
[translation notes](translations.md) give them, and tell how to add a language.

## Commits

- Commit messages, merge messages and code comments are written in English.
- A message says what the change brings. A merge message says what the merged
  work brings, not only the name of a branch.
- A change comes in the same commit as its tests and its translations.
- Sign with an e-mail address you accept to see published (your GitHub
  `noreply` address, for instance).
- No trailer, signature or advertisement of a tool, in messages or in files.
- User-visible changes are noted in the [CHANGELOG](../CHANGELOG.md), which is
  written in French.
