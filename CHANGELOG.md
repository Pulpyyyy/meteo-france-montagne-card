# Changelog

## 0.2.0 — 2026-12-03

### Changement incompatible

- **Toutes les options `show_…` sont supprimées** (`show_warning`, `show_risk`,
  `show_problems`, `show_activity`, `show_snow_cover`, `show_fresh_snow`,
  `show_weather`, `show_stability`, `show_quality`, `show_footer`). La nouvelle
  liste `sections` les remplace. Elles ne sont plus lues : **ce que vous
  masquiez avec `show_…: false` depuis la 0.1.x réapparaît.** Retirez-le dans
  l'éditeur (« Blocs affichés », bouton **×**) ou listez en YAML ce qu'il faut
  garder.

### Ajouté

- **Carte large en colonnes** : à partir de 640 px de large, les blocs se rangent
  sur deux colonnes, et sur trois à partir de 1000 px ; la carte est nettement
  moins haute. On lit colonne après colonne, dans l'ordre habituel ou celui de
  `sections` ; l'en-tête, les bandeaux, le résumé et le pied restent sur
  toute la largeur. Les blocs masqués ou absents ne laissent pas de colonne vide.
  En dessous de 640 px, la disposition ne change pas. Dans une vue « sections »,
  élargissez la section (réglage « Largeur ») ; une vue « panneau » convient
  aussi. La nouvelle option `multi_columns` (`true` par défaut, interrupteur dans
  l'éditeur) permet de garder une seule colonne avec `false`.
- **Blocs affichés et leur ordre** : la nouvelle option `sections` est une liste
  ordonnée de tout ce que la carte montre ; ce qui y figure s'affiche dans cet
  ordre, le reste est masqué. Par exemple
  `sections: [warning, snow_cover, fresh_snow, weather, risk, footer]`. Clés :
  `warning`, `risk`, `problems`, `activity`, `snow_cover`, `fresh_snow`,
  `weather`, `stability`, `quality`, `footer`. Sans l'option, tout est affiché
  dans l'ordre habituel. Retirer `stability` masque aussi le résumé du bulletin.
  `warning` (l'avis de fort risque, dans l'en-tête) et `footer` (la date
  d'émission et la source, en bas) gardent leur place où qu'ils soient écrits :
  la liste dit seulement s'ils sont affichés. **Une liste qui ne nomme pas
  `warning` masque l'avis de fort risque.** L'enneigement et la neige fraîche
  partagent le titre « Neige » quand ils se suivent, et `snow` les nomme tous
  les deux d'un coup. L'en-tête avec le niveau,
  le bandeau « Bulletin périmé » et la ligne des données manquantes restent
  toujours en haut. Dans l'éditeur graphique, un seul champ « Blocs affichés »,
  rempli d'avance : glisser pour ranger, × pour masquer, « Ajouter » pour
  remettre.

### Modifié

- **Largeur dans une section élargie** : la carte demande désormais la pleine
  largeur de sa section (`columns: "full"` au lieu de 12). Il s'agit ici des
  colonnes de la grille de Home Assistant, pas de celles de la carte. Sur une
  section d'une seule largeur, rien ne change. Dans une section déjà élargie, où
  elle n'occupait que la largeur d'une section, elle prend désormais toute la
  place. Une taille réglée à la main dans l'onglet « Mise en page » de la carte
  est conservée. Avec `multi_columns: false`, la carte demande, comme avant, la
  largeur d'une section (12 colonnes de la grille).
- **Graphique de neige fraîche moins haut** quand il tombe peu ou pas de neige
  (moins de 10 cm chaque jour) : l'espace vide au-dessus des barres disparaît. La
  taille des barres ne change pas.

- **Bulletin périmé sans avis de fort risque** : dès que le bulletin est périmé
  (validité dépassée, ou `bulletin_expire`), la carte n'affiche plus l'avis de
  fort risque, qui restait jusque-là sous le bandeau. Le bandeau « Bulletin
  périmé » et le niveau grisé ne changent pas, et sur un bulletin valable l'avis
  reste en tête (`warning` dans `sections`).

### Intégration

- La carte demande la dernière version de faizpuru/ha-meteofrance-montagne,
  4.0.1 à la date de la 0.2.0 : c'est la seule prise en charge.
- Le message affiché quand l'intégration est absente ou trop ancienne demande
  désormais la 4.0.1.
- **Bulletin périmé** : la carte tient aussi compte de l'attribut
  `bulletin_expire` (4.0.1), pour qu'un appareil dont l'horloge retarde ne montre
  pas comme valable un bulletin périmé.
- Les états devenus des codes dans la 4.0.0 (stabilité, météo) ne changent rien à
  l'affichage : la carte lit les attributs. La pluie (`pluie_mm`) n'est pas
  affichée.

### Corrigé

- Dans les textes du bulletin, un intertitre précédé d'un tiret ou d'une puce
  reste sur la même ligne que sa marque.

## 0.1.1 — 2026-12-01

### Corrigé

- **Mer de nuages** : le tableau météo indique désormais l'altitude du
  sommet de la mer de nuages, échéance par échéance (par exemple « 1300 m »
  sous le temps « Mer de nuages » de midi), comme le bulletin officiel. La valeur
  vient de l'attribut `echeances` du capteur météo du massif, que la carte lisait
  déjà : aucune entité à ajouter. Une altitude absente, nulle ou négative (−1) ne
  montre rien. Une altitude donnée pour une échéance dont le temps n'est pas
  « Mer de nuages » est affichée aussi, repérée par un petit nuage.

## 0.1.0 — 2026-12-01

Première version de la carte « avalanche et neige (BERA) », alimentée par
l'intégration
[faizpuru/ha-meteofrance-montagne](https://github.com/faizpuru/ha-meteofrance-montagne)
(3.3.2 ou plus récente). La carte ne demande aucune clé d'API.

### Fonctionnalités

- **Le bulletin d'un massif** des Alpes, des Pyrénées ou de la Corse : niveau de
  risque et zones, rose des pentes, situations avalancheuses typiques, tendance,
  activité avalancheuse, enneigement par altitude et versant, neige fraîche
  observée et prévue, météo et vent, stabilité et qualité de la neige.
- **Le danger sans ambiguïté** : jour de validité, mention « Hors des pistes
  balisées et ouvertes », mention « max. » quand une partie du massif ou de la
  journée n'est pas au niveau affiché, évolution en cours de journée, bulletin
  périmé signalé et grisé dès la fin de sa validité, pastille « Rectifié »,
  dates et heures de Paris quel que soit le fuseau du navigateur.
- **Lecture prudente des données** : entités retrouvées par l'appareil du massif,
  même renommées ; une valeur inconnue n'est jamais devinée ; la carte découpe
  elle-même la neige fraîche entre jours observés et prévus.
- **États expliqués** : pas de bulletin, bulletin indisponible, données
  manquantes, mauvaise entité, intégration absente ou trop ancienne.
- **Plusieurs massifs dans une carte** : un onglet par massif avec la pastille de
  son niveau, ou une liste déroulante au-delà de six massifs et sur une carte de
  moins de 300 px ; le dernier massif choisi est retenu sur chaque appareil.
- **Éditeur graphique**, thèmes clair et sombre, sections à afficher au choix,
  images officielles du bulletin en option.
- **Sept langues** : français, anglais, italien, allemand, espagnol, catalan et
  portugais.

### Corrections

Faites pendant la mise au point de cette première version :

- en carte étroite, le tableau météo ne déborde plus en allemand, en espagnol et
  en portugais ;
- le « h » de « cm en 24 h » ne reste plus seul sur une ligne ;
- la situation avalancheuse 5 s'appelle en français « Avalanches de
  glissement », comme dans le bulletin officiel (et non « Avalanches de fond ») ;
- en français, les deux-points de « Pentes les plus exposées » ne passent plus
  seuls à la ligne.

Nécessite Home Assistant 2026.6 ou plus récent. Les limites connues sont listées
dans le [README](README.md#limites-connues).
