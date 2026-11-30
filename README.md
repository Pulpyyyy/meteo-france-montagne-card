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

Current state: the integration skeleton and the bulletin reader. The config
flow checks the API key against Météo-France's DonneesPubliquesBRA API and lets
you choose the massifs to follow; the card is registered as a Lovelace resource
but still empty. The API client and the reader of the XML bulletin are written
and tested on real bulletins; the sensors and the card come next.

The bulletin is read from the XML of the API, as described by Météo-France's
[format specification](https://donneespubliques.meteofrance.fr/client/document/descriptif_bulletinrisqueavalanche_formatxml_20231026_309.pdf).
Data: Météo-France, [Licence Ouverte 2.0](https://www.etalab.gouv.fr/licence-ouverte-open-licence/).

## Tests

```sh
pip install "homeassistant==2026.6.4" pytest pytest-asyncio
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
