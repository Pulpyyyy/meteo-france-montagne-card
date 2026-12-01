# Translating Météo-France Montagne

English is the reference, French is the other complete language. A new language
is **two things delivered together**: a translation file for the integration and
a block of words in the card. The tests refuse one without the other.

A translation only adds its file and fills its block: no test, constant or
other code has to change.

## 1. The integration: `translations/<code>.json`

`custom_components/meteo_france_montagne/translations/<code>.json`: copy
`en.json` (the same content as `strings.json`) and translate the values.

- Keep every key, **in the same order**: the tests compare the lists of states.
- Keep the `{placeholders}` as they are (`{altitude}`, `{massif}`, `{value}`…),
  and what is between backticks (`` `{field}` ``, `` `<{root}>` ``).
- Every key is required: a file with a missing key fails the tests, which name it.

A **regional file** (`pt-BR.json`, next to `pt.json`) is a copy of the file of
its language where only the wording that really differs is changed. It has no
block of its own in the card, which drops the region (`pt-BR` and `pt-PT` read
`WORDS.pt`), so its level names and its word for `expired` must match that
block. Home Assistant does not lay `pt` under `pt-BR`: each file is complete.

**Without a file, Home Assistant shows English.** It loads `en.json` first and
lays the user's language over it, key by key
([`homeassistant/helpers/translation.py`](https://github.com/home-assistant/core/blob/2026.6.0/homeassistant/helpers/translation.py),
`_TranslationCache._async_load`): this covers the setup form, entity names,
states, errors and repairs, as well as the `level_name` attribute, which the
integration reads from the same translations. A test checks it with a language
that has no file. Entity ids (`sensor.mont_blanc_risque`) never change with the
language.

## 2. The card: `WORDS.<code>`

In `custom_components/meteo_france_montagne/frontend/meteo-france-montagne-card.js`,
`WORDS` already has an empty block for `it`, `de`, `es` and `ca`. Copy the
content of `WORDS.en` into yours and translate it.

- **Write only inside your block.** Leave the comment lines around it as they
  are: they let several translations be merged without conflicts. Another
  language gets a block of its own, framed the same way, after the last one.
- An empty block means the card does not speak the language yet: texts and
  dates are in English. In use, a key that a block lacks takes its English
  value, but the tests require **every key** of `en` as soon as the block has
  one, and list those missing.
- `%s` marks a value put in by the card. Keep as many as in English, **in the
  same order**: they are filled from left to right and cannot be swapped, so
  word the sentence around that order. In `snowAt` it is altitude, north, south;
  in `tabLabel`, massif, level, level name.
- `colon`: the colon with its spacing (`": "` in most languages).
- `dayOfMonth` and `firstOfMonth`: the day of the month in a date. `"%s"` and
  `"1"` in English, `"%s"` and `"1er"` in French; German writes `"%s."` and
  `"1."`. Names of days and months come from the browser, and times are written
  `06:00`: neither is a word to translate. The six days of fresh snow keep the
  bare number under each weekday, in every language.
- `weekdaySeparator`: what stands between the weekday and the day in a date
  written in full. A space in most languages; German writes `", "`
  (« Dienstag, 1. Dez. »).
- `zones.all` stays empty.
- `aspectLetters` and `zoneLetters` are the compass abbreviations of the
  language (west is `O` in Spanish, while `O` is east in German). The keys stay
  in English.
- Texts are short on purpose: the card must fit a phone. Check long words in the
  tabs, the weather table and the six days of fresh snow, with
  [`docs/demo/index.html`](demo/index.html)`?lang=<code>`.

The two parts must agree, and the tests check it:

- the five level names: `levels` in the card, `level_name` of `risk` and
  `risk_j2` in the JSON file;
- `expiredSince` and `expiredNoDate` contain the word of the `expired` state of
  the `bulletin` sensor, in any case of letters.

## 3. Official terms (EAWS)

Danger levels and avalanche problems are not free wording: use the terms of the
European Avalanche Warning Services in your language. Capitalize them as the
other labels of the card.

### Danger levels

| Level | `en` | `fr` | `it` | `de` | `es` | `ca` |
|:-:|---|---|---|---|---|---|
| 1 | Low | Faible | Debole | Gering | Débil | Feble |
| 2 | Moderate | Limité | Moderato | Mäßig | Limitado | Moderat |
| 3 | Considerable | Marqué | Marcato | Erheblich | Notable | Marcat |
| 4 | High | Fort | Forte | Groß | Fuerte | Fort |
| 5 | Very high | Très fort | Molto forte | Sehr groß | Muy fuerte | Molt fort |

Sources, the European avalanche danger scale published by the EAWS:
[English](https://www.avalanches.org/wp-content/uploads/2022/09/European_Avalanche_Danger_Scale-EAWS.pdf),
[French (France)](https://www.avalanches.org/wp-content/uploads/2022/09/Echelle_de_risque_davalanche-EAWS.pdf),
[Italian](https://www.avalanches.org/wp-content/uploads/2022/09/Scala_del_pericolo_valanghe-EAWS.pdf),
[German](https://www.avalanches.org/wp-content/uploads/2022/09/Europaische_Lawinengefahrenskala-EAWS.pdf),
[Spanish](https://www.avalanches.org/wp-content/uploads/2022/09/Escala_europea_peligro_aludes_EAWS.pdf),
[Catalan](https://www.avalanches.org/wp-content/uploads/2022/09/Escala_europea_perill_allaus_EAWS.pdf).
The German document mostly uses Swiss spelling (`mässig`, `gross`,
`sehr gross`); the table gives the same words with the `ß` of Germany and
Austria.

### Avalanche problems

| Key | `en` | `it` | `de` | `es` | `ca` |
|---|---|---|---|---|---|
| `new_snow` | New snow | Neve fresca | Neuschnee | Nieve reciente | Neu recent |
| `wind_slab` | Wind slab | Lastroni da vento | Triebschnee | Placas de viento | Plaques de vent |
| `persistent_weak_layers` | Persistent weak layers | Strati deboli persistenti | Altschnee | Capas débiles persistentes | Capes febles persistents |
| `wet_snow` | Wet snow | Neve bagnata | Nassschnee | Nieve húmeda | Neu humida |
| `gliding_snow` | Gliding snow | Valanghe di slittamento | Gleitschnee | Deslizamientos basales | Lliscaments basals |
| `no_distinct_avalanche_problem` | No distinct avalanche problem | Nessun problema valanghivo evidente | Kein ausgeprägtes Lawinenproblem | Problema de alud no diferenciado | Problema d'allau no identificat |

Sources, the EAWS avalanche problems
([page](https://www.avalanches.org/standards/avalanche-problems/)):
[English](https://www.avalanches.org/wp-content/uploads/2022/09/EN_EAWS_avalanche_problems.pdf),
[Italian](https://www.avalanches.org/wp-content/uploads/2022/09/IT_EAWS_avalanche_problems.pdf),
[German](https://www.avalanches.org/wp-content/uploads/2022/09/DE_EAWS_avalanche_problems.pdf),
[Spanish](https://www.avalanches.org/wp-content/uploads/2022/09/ES_EAWS_avalanche_problems.pdf),
[Catalan](https://www.avalanches.org/wp-content/uploads/2022/09/CAT_EAWS_avalanche_problems.pdf).

The French words of the card follow Météo-France's own terms (« situations
avalancheuses typiques »), not a translation of this table.

The same documents give the vocabulary around them (avalanche bulletin, danger
level, natural and skier-triggered avalanches, aspects): prefer their words to
a literal translation.

### Portuguese

The EAWS publishes neither its danger scale nor its avalanche problems in
Portuguese: the
[page of the danger scale](https://www.avalanches.org/standards/avalanche-danger-scale/)
offers 13 PDFs in 12 languages, none of them Portuguese (read on 2026-12-01),
and no Portuguese or Brazilian avalanche warning service was found. **The words
below are therefore not official.**

| Level | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|
| `pt` | Fraco | Moderado | Considerável | Forte | Muito forte |

They follow the English scale; level 2 is « Moderado » rather than the
« Limitado » of the French and Spanish scales.

| Key | `pt` |
|---|---|
| `new_snow` | Neve recente |
| `wind_slab` | Placas de vento |
| `persistent_weak_layers` | Camadas frágeis persistentes |
| `wet_snow` | Neve húmida |
| `gliding_snow` | Deslizamento basal |
| `no_distinct_avalanche_problem` | Sem problema de avalanche distinto |

These translate the English terms. For « neve húmida », « placas »,
« manto de neve » and « vertentes », see the usage of a Portuguese
mountaineering club (for new snow, its article writes « neve solta ou
recente »):
[Clube de Montanhismo de Braga, « As avalanches (1ª parte) »](https://clubemontanhismodebraga.blogspot.com/2012/04/as-avalanches-1-parte.html).
It is a club's article, not an official source.

### Sensible weather

`weatherKeys` names the 45 `TEMPSSENSIBLE` codes of Météo-France, plus
`unknown`. Source: Météo-France, « Descriptif technique des informations du
bulletin avalanche » (XML format), table of the `TEMPSSENSIBLE` codes,
published on data.gouv.fr on 2026-08-05 in the dataset
[Archive des bulletins avalanches](https://www.data.gouv.fr/datasets/archive-des-bulletins-avalanches)
(Licence Ouverte 2.0):
[PDF](https://static.data.gouv.fr/resources/archive-des-bulletins-avalanches/20260805-132029/donnees-expertisees-descriptif-bulletin-avalanche-format-xml-20260805.pdf)
(read on 2026-12-01).

- The French labels are those of the table, capitalized, with two exceptions:
  code 7 reads « Mer de nuages » (the table writes « mer de nuage ») and code 30
  « Brume / brouillard » (the spaces let it wrap in a narrow column).
- The other languages use plain, usual weather words. They are not official
  terms: the specification is in French only.
- A code the table lacks takes the plainest label of its tens (« Drizzle » from
  41 to 48, for instance); one under 30 reads « Cloudy ». A missing or negative
  code, or one from 100 up, reads « — ».

## 4. What is not translated

- **Names of massifs** (Mont-Blanc, Haute-Tarentaise, Cerdagne-Canigou…) and of
  their ranges: they are place names, kept in French in every language.
- `Météo-France`, `Météo-France Montagne`, `BERA`, `DonneesPubliquesBRA`, and
  the labels of Météo-France's portal such as « API Key ».
- **The text of the bulletins stays in French**: Météo-France publishes it in
  French only. Headline, comments, snowpack stability, snow quality and warnings
  are shown as written, and the card says so once to a reader of another
  language (`frenchText`: translate that sentence).

## 5. Check

```sh
python -m pytest tests/test_translations.py tests/test_card_language.py
```

Then run the whole suite (see « Tests » in the [README](../README.md)); Node.js
is needed for the tests of the card.
