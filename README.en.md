# Avalanche and snow card (BERA)

[Français](README.md) · **English**

A Home Assistant dashboard card for the French avalanche bulletin (BERA) of
Météo-France, massif by massif (Alps, Pyrenees, Corsica): danger level and where
it applies, dangerous slopes, avalanche problems, outlook, snow depth, fresh
snow, mountain weather and wind. This is the short version; the
[French README](README.md) is the complete one.

Version **0.2.0** · [changelog](CHANGELOG.md) *(in French)*

> ⚠️ **This card does not replace reading the official bulletin.** Read it on
> [meteofrance.com](https://meteofrance.com/meteo-montagne) before you go. What
> is displayed may be late, incomplete or wrong. The danger of the bulletin
> applies outside marked and open pistes: going off-piste is your own
> responsibility.

## The visual editor

<img src="images/card-editor.png" alt="The visual editor of the card in Home Assistant: the massifs to put in order, the options and the preview" width="780">

<sub>Taken in Home Assistant 2026.12 (beta), with a French profile. Bulletin
data: Météo-France.</sub>

## Requirements

1. **First install the latest version of
   [faizpuru/ha-meteofrance-montagne](https://github.com/faizpuru/ha-meteofrance-montagne)**,
   set it up and add a massif. Only the latest version is supported: at the time
   of card 0.2.0, that is **4.0.1**. The integration provides all the data;
   thanks to its author, [faizpuru](https://github.com/faizpuru), and its
   contributors. It needs a free Météo-France API key. **The card asks for no
   key.**
2. Home Assistant 2026.6 or later.

## Installation

[![Open the repository in Home Assistant](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=Pulpyyyy&repository=meteo-france-montagne-card&category=plugin)

With HACS or the Marketplace, add
`https://github.com/Pulpyyyy/meteo-france-montagne-card` as a custom repository
of type **Dashboard**, install it and reload the browser. In the
[Marketplace](https://www.home-assistant.io/integrations/marketplace/), adding a
custom repository requires an **administrator** and a **connected GitHub
account**.

| How | Where | Resource (JavaScript module) |
|---|---|---|
| HACS, before HA 2026.11 | HACS → **⋮** → **Custom repositories** | `/hacsfiles/meteo-france-montagne-card/meteo-france-montagne-card.js` |
| Marketplace, HA 2026.11 and later | **Settings → Marketplace → Add from link** | `/local/community/meteo-france-montagne-card/meteo-france-montagne-card.js?v=…` |
| Manual | Copy [`dist/meteo-france-montagne-card.js`](dist/meteo-france-montagne-card.js) to `config/www/`, then add the resource | `/local/meteo-france-montagne-card.js` |

HACS and the Marketplace add the resource themselves, unless resources are
managed in YAML (`resource_mode: yaml`): then add it under `resources:` in the
`lovelace:` section of `configuration.yaml` (`url`, and `type: module`),
completing an existing `lovelace:` section and listing all your other resources
there too, then restart Home Assistant.

## Configuration

Use the visual editor, or YAML. The card takes the **avalanche danger sensor** of
each massif and finds the other entities by itself. Entity ids depend on the
language of the server when they were created.

```yaml
type: custom:meteo-france-montagne-card
entities:
  - sensor.mont_blanc_avalanche_risk
  - sensor.chartreuse_avalanche_risk
```

`entity` takes a single massif. Other options: `title`, `official_images`,
`expand_texts`, and those below (see also the
[table, in French](README.md#options)). Several massifs show as tabs, or as a
drop-down list beyond six massifs or on a narrow card.

| Option | Default | Role |
|---|---|---|
| `multi_columns` | `true` | Blocks in columns when the card is wide (see below). `false`: always one column |
| `sections` | everything | All the card shows, in the order wanted; what is not listed is hidden: `warning` (high danger warning, in the header, never on an outdated bulletin), `risk`, `problems` (and outlook), `activity`, `snow_cover` (snow depth), `fresh_snow`, `weather`, `stability` (and the summary of the bulletin), `quality`, `footer` (issue time and source) |

To see the high danger warning, the snow, the weather and the danger only, in
that order, with the issue time and source:

```yaml
type: custom:meteo-france-montagne-card
entity: sensor.mont_blanc_avalanche_risk
sections: [warning, snow_cover, fresh_snow, weather, risk, footer]
```

Without the option everything is shown, in the order listed above. With it,
what is not listed is hidden, and **leaving `stability` out also hides the
summary of the bulletin**. **Keep `warning` in your list**: a list which does
not name it hides the high danger warning. `warning` and `footer` keep their
place (the header, the bottom) wherever the list names them. `snow_cover` and
`fresh_snow` share the "Snow" title when they follow each other, and `snow`
names both at once (`sections: [snow, weather, risk]`). An empty list
only leaves the header and the banners. Unknown or repeated keys are ignored,
as is a value which is not a list (everything is then shown). The header (with
the danger level), the "outdated bulletin" banner and the missing data line
never move nor go with the list.

Once a bulletin is outdated (past its validity, or flagged `bulletin_expire` by
the integration), a banner says so, the level turns grey, and neither the outlook
nor the high danger warning is shown.

In the visual editor, the "Blocks shown" field is filled in beforehand: drag to
order, **×** to hide, **Add** to bring back.

> **Coming from 0.1.x**: every `show_…` option (`show_warning`, `show_risk`,
> `show_problems`, `show_activity`, `show_snow_cover`, `show_fresh_snow`,
> `show_weather`, `show_stability`, `show_quality`, `show_footer`) is gone and
> no longer read. What you hid with them **shows again**: remove it from the
> list of blocks shown.

### Wide card: the blocks in columns

A wide card sets its blocks in columns, and is much shorter: **two columns from
640 px, three from 1000 px**. The width of the card counts, not that of the
window. This is automatic
(`multi_columns`, on by default). Read **one column after the other**, top
to bottom, in the usual order or that of `sections`; the blocks are shared
out to even the heights. The header, the banners and the summary stay on top over
the whole width, the issue time and source at the bottom.

<img src="images/card-wide.png" alt="A wide card of several massifs, in three columns under the tabs and the header" width="780">

<sub>Taken in Home Assistant 2026.12 (beta), with a French profile. Bulletin
data: Météo-France.</sub>

**Sections view.** A card does not go past its section: widen the **section**.

1. Edit the dashboard, then the section holding the card: **⋮** menu of the
   section → **Edit**.
2. Set **Width** to two sections or more (in the 2026.12 beta: **Double** or
   **Full width**), and save. The view must allow at least as many sections side
   by side (view setting **Max sections side by side**).
3. The card then fills the section. If you had set its size by hand (the
   **Layout** tab of the card), turn **Full width** on there.

A section is only as wide as the screen allows: on a phone or in a narrow window,
Home Assistant brings it back to one section and the card to one column.

**Panel view.** A view of type **Panel (single card)** gives the card the whole
width of the screen, and it draws columns according to that width.

**Keeping one column.** With `multi_columns: false` (in the editor, the switch
"Several columns when the card is wide"), the card keeps one column however wide
it is, and in a widened section it takes the width of one section only, as before:

```yaml
type: custom:meteo-france-montagne-card
entity: sensor.mont_blanc_avalanche_risk
multi_columns: false
```

The card speaks French, English, Italian, German, Spanish, Catalan and
Portuguese, following the language of the user's profile, and English otherwise.
The text of the bulletin stays in French.

## Known limitations

The first ones come from the data the integration publishes.

- When Météo-France has no bulletin to give, "out of season" and "not published"
  cannot be told apart. On a day without a new bulletin, the last one is usually
  served again: the card shows it as expired, and the integration says so too
  (`bulletin_expire`, no value for the risk).
- When the entities are unavailable, the card says the bulletin is unavailable.
  According to its code, the integration keeps the last bulletin until the end
  of its validity when an update fails.
- Not shown: the station sensors, the "last seven days" picture and the rain
  (`pluie_mm`) of the fresh snow sensor.

## Troubleshooting and reports

When the configuration names the wrong sensor, or an entity that no longer
exists, the card says so (here in French):

<img src="images/card-fallback.png" alt="Two messages of the card: choose the avalanche danger sensor, and entity not found" width="560">

- "Some data is missing": check that the entities of the massif are enabled.
- "Custom element doesn't exist": check the resource.
- An old version is shown: clear the browser cache (Ctrl+F5). The
  `MÉTÉO-FRANCE-MONTAGNE-CARD` banner of the browser console tells the version
  loaded.

Wrong or missing **data** in the entities:
[the integration's issues](https://github.com/faizpuru/ha-meteofrance-montagne/issues).
Wrong **display**:
[the card's issues](https://github.com/Pulpyyyy/meteo-france-montagne-card/issues).

## Legal

This card is neither published nor endorsed by Météo-France, nor by the author
of the integration. Data: Météo-France,
[Licence Ouverte / Open Licence 2.0](https://www.etalab.gouv.fr/wp-content/uploads/2017/04/ETALAB-Licence-Ouverte-v2.0.pdf).
Code of the card: [MIT](LICENSE), © 2026 Pulpyyyy. It reuses no code of the
integration and none of its pictograms; with `official_images`, it shows the
bulletin pictures that the integration exposes as `image` entities.
