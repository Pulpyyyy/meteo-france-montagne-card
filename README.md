<p align="center">
  <img src="images/logo.svg" width="128" alt="Logo provisoire de Météo-France Montagne : deux sommets, le premier coupé en deux niveaux de risque">
</p>

# Météo-France Montagne

Le bulletin d'estimation du risque d'avalanche (BERA) de Météo-France dans Home
Assistant, **massif par massif** (Alpes, Pyrénées, Corse), avec sa carte
Lovelace livrée dans le composant.

Construite sur le même principe que
[Vigilance Météo France](https://github.com/hacf-fr/meteo_france_vigilance) :
configuration graphique, un appareil par massif, carte servie par
l'intégration. Les données viennent de l'API officielle de Météo-France
(`DonneesPubliquesBRA`), avec une clé gratuite.

| Thème clair | Thème sombre |
|:---:|:---:|
| <img src="images/hero-light.png" alt="La carte du massif du Mont-Blanc, thème clair : risque 3 puis 4 au-dessus de 2200 m, enneigement, neige fraîche et météo" width="380"> | <img src="images/hero-dark.png" alt="La carte du massif du Mont-Blanc, thème sombre" width="380"> |

<sub>Captures de la [page de démonstration](docs/demo/index.html), hors Home
Assistant, à partir du bulletin du Mont-Blanc du 21/11/2026. Source :
Météo-France.</sub>

> ⚠️ Cette intégration n'est ni éditée ni approuvée par Météo-France. Avant une
> sortie, lisez le bulletin officiel sur
> [meteofrance.com](https://meteofrance.com/meteo-montagne) : ni la carte ni les
> capteurs ne le remplacent.

---

## ✨ Fonctionnalités

- **Configuration entièrement graphique** : clé d'API, massifs, images
  officielles et intervalle de mise à jour, sans rien écrire en YAML.
- **35 massifs**, chacun avec son appareil.
- **Le risque en capteur numérique** de 1 à 5, comparable dans une
  automatisation, avec le niveau en toutes lettres en attribut et la tendance à
  J+2.
- **L'avis de fort risque d'avalanche** en capteur binaire.
- **L'enneigement, la neige fraîche et la météo de montagne** en capteurs
  numériques, avec historique et statistiques.
- **Carte Lovelace embarquée**, avec son éditeur graphique : servie et chargée
  par le composant, sans dépendance ni étape de compilation.
- **Images officielles du bulletin** en entités `image`, en option, gardées en
  mémoire : rien n'est écrit dans `www/`.
- **Action `refresh`**, mises à jour de rattrapage autour de l'heure de parution,
  diagnostics téléchargeables (clé masquée) et signalement dans **Paramètres →
  Réparations** des valeurs de bulletin inconnues.
- **Français et anglais** : intégration, carte et éditeur suivent la langue de
  Home Assistant, avec l'anglais pour une langue sans traduction. Les textes
  rédigés par les prévisionnistes restent en français. Pour ajouter une langue :
  [note aux traducteurs](docs/translations.md) *(en anglais)*.

---

## 📦 Installation

Nécessite Home Assistant **2026.6** ou plus récent.

### Via HACS

> Le dépôt n'est pas encore publié : l'adresse ci-dessous est celle que déclare
> le composant. En attendant sa publication, utilisez l'installation manuelle.

1. HACS → menu **⋮** → **Dépôts personnalisés**.
2. Dépôt : `https://github.com/hacf-fr/meteo_france_montagne`, type
   **Intégration**.
3. Rechercher **Météo-France Montagne**, télécharger, puis redémarrer Home
   Assistant.

### Manuelle

1. Copier `custom_components/meteo_france_montagne/` dans le dossier
   `custom_components/` de votre configuration.
2. Redémarrer Home Assistant.

---

## 🔑 Obtenir la clé d'API (gratuite)

La procédure suit la
[FAQ du portail](https://portail-api.meteofrance.fr/web/fr/faq).

1. **Créer un compte** : sur
   [portail-api.meteofrance.fr](https://portail-api.meteofrance.fr/web/),
   cliquer l'icône de connexion en haut à droite, puis **« Créer un compte »**.
   Une adresse e-mail valide est nécessaire, et le nom d'utilisateur ne doit
   contenir ni caractère spécial ni adresse e-mail (`prenom.nom` convient).
2. **Activer le compte** avec le lien reçu par e-mail, puis se connecter.
3. **S'abonner** : ouvrir l'API
   [**DonneesPubliquesBRA**](https://portail-api.meteofrance.fr/web/fr/api/DonneesPubliquesBRA)
   (« L'API Bulletin Avalanche de Météo France ») et cliquer
   **« Souscrire à l'API gratuitement »**.
4. **Générer la clé** : sur la page de l'API, cliquer **« Configurer l'api »**,
   choisir le type **API Key**, indiquer la durée de validité souhaitée (en
   secondes), puis cliquer **« Générer Token »**.
5. **Copier la clé** et la garder en lieu sûr. Elle est strictement
   personnelle : ne la publiez pas.

> **Abonnez-vous avant de générer la clé** : une clé générée avant un abonnement
> ne couvre pas cette API. Il faut alors en générer une nouvelle.

> **API Key, pas OAuth2** : le jeton OAuth2 expire au bout d'une heure.
> L'intégration envoie la clé dans l'en-tête `apikey` ; les exemples de la
> [page de l'API bulletin avalanche](https://confluence-meteofrance.atlassian.net/wiki/spaces/OpenDataMeteoFrance/pages/854196230/API+Bulletin+Avalanche)
> ne montrent que la forme OAuth2. Si la clé est collée avec son préfixe
> `Bearer`, l'intégration le retire.

---

## ⚙️ Configuration

1. **Paramètres → Appareils et services → Ajouter une intégration →
   « Météo-France Montagne »**.
2. Saisir la clé d'API et choisir au moins un massif. La clé est vérifiée tout de
   suite auprès de Météo-France, y compris hors saison.

Une seule entrée de configuration existe : les massifs suivis s'ajoutent et se
retirent dans ses options.

Aucune ressource Lovelace à déclarer : le composant sert la carte à
`/meteo_france_montagne_frontend/meteo-france-montagne-card.js` et la charge
lui-même, à partir de la première entrée configurée. Si une page était déjà
ouverte, rechargez-la.

### Options

Modifiables via **Configurer** sur l'entrée.

| Option | Défaut | Rôle |
|---|---|---|
| Massifs | — | Un ou plusieurs massifs. Retirer un massif supprime son appareil et ses entités |
| Télécharger les images officielles | désactivé | Les six images du bulletin en entités `image`. Elles n'existent qu'en version claire ; la carte dessine elle-même les mêmes données. Décocher l'option supprime ces entités |
| Intervalle de mise à jour | 60 min | De 15 à 720 min. Le bulletin est rédigé une fois par jour et rarement modifié ensuite |

La clé se change via **Reconfigurer**. Si Météo-France la refuse (clé expirée),
Home Assistant propose de se réauthentifier.

### Massifs

| Montagne | Massifs |
|---|---|
| Alpes du Nord | Chablais, Aravis, Mont-Blanc, Bauges, Beaufortain, Haute-Tarentaise, Chartreuse, Belledonne, Maurienne, Vanoise, Haute-Maurienne, Grandes-Rousses, Vercors, Oisans |
| Alpes du Sud | Thabor, Pelvoux, Queyras, Dévoluy, Champsaur, Embrunais-Parpaillon, Ubaye, Haut-Var-Haut-Verdon, Mercantour |
| Corse | Cinto-Rotondo, Renoso-Incudine |
| Pyrénées | Pays-Basque, Aspe-Ossau, Haute-Bigorre, Aure-Louron, Luchonnais, Couserans, Haute-Ariège, Orlu-St-Barthélemy, Capcir-Puymorens, Cerdagne-Canigou |

L'Andorre n'est pas proposée : pour elle, l'API ne renvoie pas de bulletin mais
un message qui renvoie vers le service météorologique andorran.

---

## 🧰 Entités

Un appareil par massif, rattaché à l'appareil de l'intégration. Les identifiants
sont les mêmes dans toutes les langues (`mont_blanc` pour le Mont-Blanc) ; les
noms affichés sont traduits.

### Risque et bulletin

| Entité | Nom affiché | État | Attributs principaux |
|---|---|---|---|
| `sensor.<massif>_risque` | Risque d'avalanche | Niveau de 1 à 5 | `level_name`, `status`, `massif`, `last_bulletin`, et le détail du bulletin (ci-dessous) |
| `sensor.<massif>_risque_j2` | Risque d'avalanche à J+2 | Niveau de 1 à 5 | `date`, `level_name`, `label`, `comment` |
| `binary_sensor.<massif>_avis_fort_risque` | Avis de fort risque d'avalanche | Actif tant que le bulletin en vigueur porte un avis | `warning` : le texte de Météo-France (fort ou très fort risque) |
| `sensor.<massif>_bulletin` *(diagnostic)* | Bulletin | `valid` (en vigueur), `expired` (périmé), `off_season` (hors saison), `not_published` (non publié) | `issued`, `valid_until`, `amended`, `anomalies`, `last_success`, `last_error` |
| `sensor.<massif>_emission` *(diagnostic)* | Émission | Date de publication du dernier bulletin | — |

Les cinq niveaux : 1 Faible, 2 Limité, 3 Marqué, 4 Fort, 5 Très fort. Un niveau
que le bulletin ne donne pas, ou donne hors de l'échelle, est `unknown` : jamais
un chiffre deviné.

Le capteur de risque porte tout ce que la carte dessine : `issued`, `published`,
`valid_until`, `amended`, `warning`, `risk` (niveaux, découpage, altitude),
`outlook`, `slopes` (pentes dangereuses), `problems` (situations avalancheuses
typiques), `activity`, `stability`, `quality`, `snow_cover`, `fresh_snow`,
`weather`. Les attributs volumineux, de `risk` à `weather` dans cette liste, ne
sont pas enregistrés dans l'historique. Quand Météo-France répond par un message
au lieu d'un bulletin, il est dans `message`.

### Neige et météo de montagne

| Entité | État | Attributs |
|---|---|---|
| `sensor.<massif>_enneigement_nord_<altitude>`, `…_sud_<altitude>` | Épaisseur de neige (cm) sur les versants nord / sud, une paire par altitude du bulletin | `altitude`, `aspect`, `date` |
| `sensor.<massif>_limite_enneigement_nord`, `…_sud` | Altitude (m) de l'enneigement continu | `date` |
| `sensor.<massif>_neige_fraiche_24h` | Neige fraîche (cm) des dernières 24 h analysées, borne haute de la fourchette | `date`, `min`, `max`, `precipitation` (mm), `altitude` |
| `sensor.<massif>_neige_fraiche_j1`, `…_j2` | Neige fraîche prévue (cm) les deux jours suivants, borne haute | idem |
| `sensor.<massif>_isotherme_0` | Altitude (m) de l'isotherme 0 °C | `forecast_time`, `forecasts` |
| `sensor.<massif>_limite_pluie_neige` | Limite pluie-neige (m) ; `unknown` par temps sec | `dry`, `forecast_time`, `forecasts` |
| `sensor.<massif>_vent_basse_altitude` | Vitesse du vent (km/h) à la première altitude du bulletin | `altitude`, `direction`, `bearing` (°), `forecast_time`, `forecasts` |
| `sensor.<massif>_vent_haute_altitude` | Idem à la seconde altitude. **Désactivé par défaut** | idem |

- Le nombre d'altitudes d'enneigement et leurs valeurs dépendent du massif
  (1000/1500/2000 m en Chartreuse, 1500/2000/2500 m au Mont-Blanc). Une nouvelle
  altitude dans un bulletin ajoute ses capteurs.
- Les capteurs météo montrent la prévision qui couvre l'heure courante, parmi
  celles de 6 h, 12 h, 18 h et minuit, et passent à la suivante à l'heure
  voulue. Le soir de la parution, les valeurs de 18 h et de minuit de
  l'historique du bulletin couvrent les heures qui précèdent la première
  prévision : `forecast_time` ne figure alors pas dans `forecasts`.
- Une valeur laissée vide, ou le -1 du temps sec, donne `unknown`, jamais 0
  ni -1.
- `direction` (`n` à `nw`, ou `variable`) s'affiche traduite : `sw` se lit
  « SO » en français.

### Images officielles

Seulement si l'option est cochée : six entités `image` par massif,
`image.<massif>_montagne_risques`, `…_rose_pentes`,
`…_montagne_enneigement`, `…_graphe_neige_fraiche`, `…_apercu_meteo` et
`…_sept_derniers_jours`. Elles ne sont retéléchargées que lorsqu'un nouveau
bulletin paraît.

### Mises à jour et action `refresh`

Un nouveau bulletin est reconnu à sa date de publication. Autour de 16 h, heure
à laquelle le suivant est attendu, et à l'expiration d'un bulletin, une mise à
jour supplémentaire est tirée au hasard dans la demi-heure, pour que toutes les
installations n'appellent pas l'API à la même seconde. Un massif dont la requête
échoue garde son dernier bulletin.

L'action `meteo_france_montagne.refresh` récupère tous les bulletins
immédiatement :

```yaml
actions:
  - action: meteo_france_montagne.refresh
```

### Exemple d'automatisation

```yaml
triggers:
  - trigger: numeric_state
    entity_id: sensor.mont_blanc_risque
    above: 2
actions:
  - action: notify.persistent_notification
    data:
      title: >-
        Avalanche : {{ state_attr(trigger.entity_id, 'massif') }}
      message: >-
        Risque {{ states(trigger.entity_id) }}
        ({{ state_attr(trigger.entity_id, 'level_name') }}).
```

---

## 🃏 La carte Lovelace

```yaml
type: custom:meteo-france-montagne-card
entity: sensor.mont_blanc_risque
```

Une même carte peut suivre plusieurs massifs :

```yaml
type: custom:meteo-france-montagne-card
entities:
  - sensor.chartreuse_risque
  - sensor.mont_blanc_risque
```

À partir de deux massifs, une rangée d'onglets surmonte la carte. Chaque onglet
porte le nom du massif et une pastille de son niveau, pour les comparer sans
toucher à rien ; la pastille est grise (« — ») quand il n'y a pas de niveau à
comparer (bulletin périmé, hors saison, non publié ou indisponible, entité
introuvable). La rangée défile quand elle est trop longue. Au-delà de six
massifs, ou sur une carte de moins de 300 px, une liste déroulante la remplace,
avec les mêmes pastilles. La carte retient sur chaque appareil le dernier massif
choisi. Au clavier : flèches, Début et Fin ; dans la liste, Entrée choisit et
Échap referme.

La carte n'a besoin que du capteur de risque de chaque massif. Elle affiche le
niveau et sa répartition (par altitude, ou ouest/est et nord/sud), les pentes
dangereuses, les situations avalancheuses typiques et la tendance à J+2,
l'activité avalancheuse, l'enneigement nord/sud par altitude, la neige fraîche
sur six jours, la météo en montagne, la stabilité du manteau neigeux et la
qualité de la neige. Un clic sur l'en-tête ouvre la fiche du capteur du massif
affiché.

Elle suit le thème clair ou sombre de Home Assistant ; les couleurs des niveaux
sont celles de
[l'échelle européenne](https://www.avalanches.org/standards/avalanche-danger-scale/)
et ne changent pas. Un bulletin périmé est signalé comme tel, dès la fin de sa
validité.

| Option | Défaut | Rôle |
|---|---|---|
| `entities` | — | Les capteurs de risque des massifs, dans l'ordre des onglets. **Obligatoire**, sauf avec `entity` |
| `entity` | — | Le capteur de risque d'un seul massif. Avec `entities`, il vient en premier, sans doublon |
| `title` | nom du massif | Titre de la carte, le même pour tous les massifs ; les onglets gardent leurs noms |
| `official_images` | `false` | Remplace les dessins par les images officielles là où elles existent (risque, pentes, enneigement, neige fraîche, météo). Demande l'option « images officielles » de l'intégration |
| `expand_texts` | `false` | Déplie la stabilité et la qualité de la neige |
| `show_warning` | `true` | Avis de fort risque |
| `show_risk` | `true` | Pictogramme du risque et rose des pentes |
| `show_problems` | `true` | Situations avalancheuses typiques et J+2 |
| `show_activity` | `true` | Activité avalancheuse |
| `show_snow_cover` | `true` | Enneigement |
| `show_fresh_snow` | `true` | Neige fraîche |
| `show_weather` | `true` | Météo |
| `show_stability` | `true` | Stabilité du manteau neigeux |
| `show_quality` | `true` | Qualité de la neige |
| `show_footer` | `true` | Dates du bulletin et source |

Les options d'affichage valent pour tous les massifs ; les images officielles
sont celles de chaque massif. Toutes ces options se règlent dans l'éditeur
graphique. Dans une vue « sections », la carte prend toute la largeur par
défaut, accepte au minimum neuf colonnes, et sa hauteur suit son contenu.

> Si vous réutilisez ou republiez les données, la licence demande d'en indiquer
> la source **et** la date de dernière mise à jour. Le pied de carte porte les
> deux : gardez-le (`show_footer`) sur un affichage partagé.

---

## 🗓️ Saison et hors saison

Météo-France publie le BERA **chaque jour vers 16 h, de début novembre à
mi-juin**
([dossier de presse « Hiver 2025-2026 »](https://meteofrance.fr/sites/meteofrance.fr/files/files/editorial/dp-hiver-2025-2026_web.pdf)).
Les dates exactes dépendent de Météo-France.

Hors saison, l'API répond qu'il n'y a pas de bulletin (erreur 404). Ce n'est pas
une panne :

- les capteurs de niveau, de neige et de météo, ainsi que le capteur binaire,
  sont `unknown` ;
- `status` et le capteur « Bulletin » valent `off_season` ;
- les attributs du capteur de risque et le capteur « Émission » gardent le
  dernier bulletin lu ;
- les capteurs d'enneigement déjà créés restent en place, avec leur historique ;
- la carte affiche le nom du massif et une ligne d'explication.

Les mises à jour continuent : les valeurs reviennent avec le premier bulletin de
la saison.

---

## 🚧 Limites connues

- **Directions du vent dans les listes** : l'attribut `direction` d'un capteur
  de vent est traduit, mais celui de chaque élément de `forecasts` reste en
  codes anglais (`sw`, `nw`, `variable`…) : Home Assistant ne traduit pas le
  contenu d'une liste. La carte, elle, est traduite.
- **Dernier bulletin en mémoire seulement** : c'est un choix. Hors saison, aucun
  niveau n'est affiché et le dernier bulletin n'est pas conservé au redémarrage de
  Home Assistant : les attributs du bulletin et le capteur « Émission » restent
  alors vides jusqu'au prochain bulletin.
- **Pas d'altitude avant le premier bulletin** : un massif ajouté hors saison n'a
  pas encore de capteurs d'enneigement par altitude ; ils apparaissent avec le
  premier bulletin.
- **Toute réponse 404** à la demande d'un bulletin est présentée comme « hors
  saison ».
- **Textes en français** : les commentaires, la stabilité, la qualité de la neige
  et l'avis de risque sont ceux des prévisionnistes, quelle que soit la langue
  de Home Assistant.
- **Cas rares** : le découpage géographique (est/ouest, nord/sud) et un bulletin
  modifié ne figuraient dans aucun bulletin réel enregistré pour les tests ; ils
  ne sont couverts que par des variantes construites à partir de bulletins réels,
  tout comme le niveau 5.
- **Codes météo** : certains codes présents dans les bulletins courants (81 par
  exemple) manquent dans la spécification de Météo-France ; ils sont affichés
  avec le temps le plus proche, sans réparation. Les autres valeurs inconnues
  sont signalées une fois dans **Paramètres → Réparations**.
- **Images officielles** en version claire uniquement. La carte n'utilise pas
  l'image des sept derniers jours.
- **Pas d'archives** : l'intégration lit le bulletin en cours.
- **Logo provisoire**.

---

## 🧪 Tests

```sh
pip install -r requirements_test.txt
python -m pytest
```

- `requirements_test.txt` installe la version de Home Assistant déclarée dans
  `hacs.json` ; la CI utilise Python 3.14.
- **pytest ne démarre pas tel quel sous Windows** (Home Assistant importe
  `fcntl`, un module propre à Unix) : utilisez Linux, WSL ou la CI.
- Les tests qui exécutent la carte demandent Node.js ; sans lui, ils sont
  ignorés.
- Les bulletins enregistrés de `tests/fixtures/` sont décrits dans son
  [README](tests/fixtures/README.md).

La [page de démonstration](docs/demo/index.html) dessine la carte dans un
navigateur, sans Home Assistant. Ses données se régénèrent avec
`python docs/demo/build_demo_data.py`. La maquette de départ est
`docs/maquette/Main.dc.html`.

---

## 📄 Données et attribution

Données : **Météo-France**, réutilisées sous
[Licence Ouverte / Open Licence 2.0](https://www.etalab.gouv.fr/wp-content/uploads/2017/04/ETALAB-Licence-Ouverte-v2.0.pdf)
(Etalab), complétée par la
[licence de l'API Bulletin Avalanche](https://portail-api.meteofrance.fr/web/DonneesPubliquesBRA/licence).
La source à indiquer est « Météo-France », avec la date de dernière mise à jour
des données.

Sources du format et des codes :

- [Description du bulletin au format XML](https://donneespubliques.meteofrance.fr/client/document/descriptif_bulletinrisqueavalanche_formatxml_20231026_309.pdf)
  (Météo-France, 26/10/2023) ;
- [Guide avalanche 2025](https://meteofrance.fr/sites/default/files/files/editorial/guide-avalanche-2025-meteo-france.pdf)
  (Météo-France).

---

## ⚖️ Licence

[MIT](LICENSE) pour le code de l'intégration et de sa carte. Les données restent
celles de [Météo-France](https://meteofrance.com) et suivent les licences citées
ci-dessus.
