# Météo-France Montagne

Home Assistant integration (work in progress) that brings Météo-France's
avalanche and snow bulletin (BERA) into Home Assistant, with a Lovelace card,
built on the same principle as
[Vigilance Météo France](https://github.com/hacf-fr/meteo_france_vigilance):
graphical configuration, sensors per mountain range ("massif"), and a card
shipped with the component.

The card follows the mockup in `docs/maquette/Main.dc.html` (light and dark
themes): avalanche risk and its altitude split, dangerous slopes, avalanche
problems, snow depth north/south by altitude, fresh snow over six days,
mountain weather (freezing level, rain-snow limit, wind at 2000 and 3000 m),
snowpack stability and snow quality.

Current state: the integration and its entities; the card is registered as a
Lovelace resource but still empty. The config flow checks the API key against
Météo-France's DonneesPubliquesBRA API and lets you choose the massifs to
follow; each massif then gets its own device and entities, updated by the hour.

The bulletin is read from the XML of the API, as described by Météo-France's
[format specification](https://donneespubliques.meteofrance.fr/client/document/descriptif_bulletinrisqueavalanche_formatxml_20231026_309.pdf).
Data: Météo-France, [Licence Ouverte 2.0](https://www.etalab.gouv.fr/licence-ouverte-open-licence/).

## Entities

One device per followed massif, linked to the integration's own device. The
entity ids are the same in every language (`mont_blanc` for Mont-Blanc):

| Entity | State | |
|---|---|---|
| `sensor.<massif>_risque` | danger level, 1 to 5 | `level_name` (the level in words, translated), `status`, `last_bulletin`, and the whole bulletin for the card |
| `sensor.<massif>_risque_j2` | danger level the day after, 1 to 5 | `date`, `label`, `comment` |
| `binary_sensor.<massif>_avis_fort_risque` | on while Météo-France publishes a high risk warning | `warning` |
| `sensor.<massif>_bulletin` | `valid`, `expired`, `off_season`, `not_published` (diagnostic) | values outside the specification, last error |
| `sensor.<massif>_emission` | publication time of the bulletin (diagnostic) | |
| `image.<massif>_<picture>` | the six official pictures, only when the option is ticked | |
| `sensor.<massif>_enneigement_nord_<altitude>`, `_sud_<altitude>` | snow depth (cm) on north / south slopes, one pair per altitude of the bulletin (`enneigement_nord_1500`) | `altitude`, `aspect`, `date` |
| `sensor.<massif>_limite_enneigement_nord`, `_sud` | altitude (m) of the continuous snow cover | `date` |
| `sensor.<massif>_neige_fraiche_24h` | fresh snow (cm) of the last 24 h analysed, upper value of the range | `min`, `max`, `precipitation` (mm), `altitude`, `date` |
| `sensor.<massif>_neige_fraiche_j1`, `_j2` | fresh snow forecast (cm) for the next two days, upper value | same |
| `sensor.<massif>_isotherme_0` | freezing level (m) of the forecast in force | `forecast_time`, `forecasts` (the four of the bulletin) |
| `sensor.<massif>_limite_pluie_neige` | rain-snow limit (m); `unknown` in dry weather | `dry`, `forecast_time`, `forecasts` |
| `sensor.<massif>_vent_basse_altitude`, `_haute_altitude` | wind speed (km/h) at the two altitudes of the bulletin; the second one is disabled by default | `altitude`, `direction` (`n`…`nw`, `variable`, shown translated: `sw` is « SO » in French), `bearing` (°), `forecast_time`, `forecasts` |

A level the bulletin does not give, or gives outside the 1-5 scale, is
`unknown`, never a guessed number. Off season (from spring to November) the
API has no bulletin: the levels are `unknown`, `status` is `off_season`, and
the attributes keep the last bulletin read.

The snow and weather figures are sensors of their own, with a history and
statistics. The number of snow depth altitudes depends on the massif
(1000/1500/2000 m in Chartreuse, 1500/2000/2500 m at Mont-Blanc): a new
altitude in a bulletin adds its sensors. The weather sensors show the forecast
that covers the current hour among those of 06:00, 12:00, 18:00 and midnight,
and move on to the next one on time; the evening a bulletin comes out, the
18:00 and midnight values of its own history cover the hours before its first
forecast: `forecast_time` is then not one of the times in `forecasts`. A value left empty, or the -1 of dry weather, is `unknown`, never 0
or -1; off season, every figure is `unknown`.

A new bulletin is recognised by its publication time; the pictures are only
downloaded again then. Around 16:00, when the next bulletin is due, and when a
bulletin expires, a refresh is drawn at random within half an hour, so that
installations do not all call the API in the same second. A massif whose
request fails keeps its last bulletin. Values the specification does not
describe are reported once in Settings → Repairs; weather codes found in
ordinary bulletins but missing from the specification (81 for instance) are
shown with the closest weather, without a repair.

The `meteo_france_montagne.refresh` action fetches every bulletin at once, and
the diagnostics of the entry give the state of each massif, API key redacted.

## Tests

```sh
pip install pytest-homeassistant-custom-component
pytest
```

The recorded bulletins of `tests/fixtures/` are described in its README.

Requires Home Assistant 2026.6 or later.

## API key

On [portail-api.meteofrance.fr](https://portail-api.meteofrance.fr/web/),
subscribe to « DonneesPubliquesBRA », then generate a token of type **API Key**
and choose how long it stays valid. Subscribe first: a token generated before a
subscription does not cover that API.

Do not paste an OAuth2 access token: it expires after an hour. The integration
sends the API key in the `apikey` header, as described in the
[portal FAQ](https://portail-api.meteofrance.fr/web/fr/faq). The examples of the
[avalanche bulletin API page](https://confluence-meteofrance.atlassian.net/wiki/spaces/OpenDataMeteoFrance/pages/854196230/API+Bulletin+Avalanche)
only show the OAuth2 form (`Authorization: Bearer`).
