# Changelog

## 0.1.0 — 2026-11-30

Première version, non publiée.

### Nouveautés

- **Le bulletin d'estimation du risque d'avalanche (BERA)** de 35 massifs des
  Alpes, des Pyrénées et de la Corse, lu dans l'API `DonneesPubliquesBRA` de
  Météo-France avec une clé gratuite.
- **Configuration graphique** : clé vérifiée à la saisie, choix des massifs,
  images officielles en option, intervalle réglable ; reconfiguration et
  réauthentification de la clé.
- **Un appareil par massif** : risque de 1 à 5 et tendance, avis de fort
  risque, état et date d'émission du bulletin, enneigement par altitude et
  versant, limites d'enneigement, neige fraîche, isotherme 0 °C, limite
  pluie-neige et vent à deux altitudes.
- **Carte Lovelace embarquée** avec son éditeur graphique, en thème clair ou
  sombre, chargée par l'intégration en mode « storage » comme en mode YAML.
- **Le danger sans ambiguïté sur la carte** : jour de validité, mention « max. »
  quand une partie du massif ou de la journée n'est pas au niveau affiché,
  évolution en cours de journée, bulletin périmé signalé et grisé dès la fin de
  sa validité, pastille « Rectifié », niveau 5 lisible.
- **Les textes du bulletin et des chiffres lisibles** : résumé sous l'en-tête,
  avis de fort risque en ligne d'alerte, tendance et pentes commentées en clair,
  commentaire météo (même sans tableau), neige et météo avec leurs légendes et
  leurs unités. Les textes de Météo-France sont marqués comme français, ce que
  la carte signale quand l'interface est dans une autre langue.
- **Plusieurs massifs dans une carte** (`entities`) : un onglet par massif avec
  la pastille de son niveau, ou une liste déroulante au-delà de six massifs et
  sur une carte de moins de 300 px ; le dernier massif choisi est retenu sur
  chaque appareil.
- **Six images officielles** par massif en entités `image`, désactivées par
  défaut.
- **Hors saison** : l'état `off_season`, le dernier bulletin gardé en mémoire et
  une ligne d'explication sur la carte.
- **Action `refresh`**, mises à jour de rattrapage, diagnostics avec clé masquée
  et réparations pour les valeurs de bulletin inconnues.
- **Traductions** : français, anglais, italien, allemand, espagnol, catalan et
  portugais (européen et brésilien).

Nécessite Home Assistant 2026.6 ou plus récent. Les limites connues sont listées
dans le [README](README.md#-limites-connues).
