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
| <img src="images/hero-light.png" alt="La carte du massif du Mont-Blanc, thème clair : risque maximal 4 pour le dimanche 22 novembre, 4 au-dessus de 2200 m et 3 en dessous, résumé du bulletin, tendance, neige et météo" width="380"> | <img src="images/hero-dark.png" alt="La même carte du massif du Mont-Blanc, thème sombre" width="380"> |

| Plusieurs massifs dans une carte |
|:---:|
| <img src="images/massifs.png" alt="Le haut de deux cartes à plusieurs massifs : à gauche, des onglets portant chacun la pastille de son niveau, dont une grise pour un bulletin périmé ; à droite, la liste déroulante d'une carte de sept massifs" width="780"> |

<sub>Captures de la [page de démonstration](docs/demo/index.html), hors Home
Assistant, à partir de bulletins réels de novembre 2026. Source :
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
  automatisation, avec le niveau en toutes lettres en attribut, et la tendance
  dans son propre capteur.
- **L'avis de fort risque d'avalanche** en capteur binaire.
- **L'enneigement, la neige fraîche et la météo de montagne** en capteurs
  numériques, avec historique et statistiques.
- **Carte Lovelace embarquée**, pour un ou plusieurs massifs, avec son éditeur
  graphique : servie et chargée par le composant, sans dépendance ni étape de
  compilation.
- **Images officielles du bulletin** en entités `image`, en option, gardées en
  mémoire : rien n'est écrit dans `www/`.
- **Action `refresh`**, mises à jour de rattrapage autour de l'heure de parution,
  diagnostics téléchargeables (clé masquée) et signalement dans **Paramètres →
  Réparations** des valeurs de bulletin inconnues.
- **Sept langues** : français, anglais, italien, allemand, espagnol, catalan,
  portugais (européen et brésilien). La carte et son éditeur suivent la langue du
  profil de l'utilisateur, les noms d'entités celle du serveur Home Assistant
  ([détail](#langue)). Les textes rédigés par les prévisionnistes restent en
  français.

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

Aucune ressource Lovelace à déclarer : le composant charge lui-même sa carte, à
partir de la première entrée configurée
([détail](#chargement-de-la-carte)).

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

Un massif :

```yaml
type: custom:meteo-france-montagne-card
entity: sensor.mont_blanc_risque
```

Plusieurs massifs, dans l'ordre des onglets :

```yaml
type: custom:meteo-france-montagne-card
entities:
  - sensor.mont_blanc_risque
  - sensor.chartreuse_risque
  - sensor.haute_tarentaise_risque
```

La carte n'a besoin que du capteur de risque de chaque massif. Elle se règle
aussi dans l'éditeur graphique, qui propose les capteurs de risque et les écrit
dans `entities`. `entity` reste accepté.

### Plusieurs massifs

À partir de deux massifs, une rangée d'onglets surmonte la carte. Chaque onglet
porte le nom du massif et une pastille de son niveau, pour les comparer sans
toucher à rien. La pastille est grise (« — ») quand il n'y a pas de niveau à
comparer : bulletin périmé, hors saison, non publié ou indisponible, entité
introuvable. La rangée défile quand elle est trop longue. Au-delà de six
massifs, ou sur une carte de moins de 300 px, une liste déroulante la remplace,
avec les mêmes pastilles. La carte retient sur chaque appareil le dernier massif
choisi. Au clavier : flèches, Début et Fin ; dans la liste, Entrée choisit et
Échap referme.

### Ce que montre la carte

- **En-tête** : le massif, le jour pour lequel vaut le risque (« Risque pour
  dimanche 22 nov. »), la pastille « Rectifié » si le bulletin a été modifié,
  l'avis de fort risque et le niveau. La mention « max. » signale qu'une partie
  du massif, ou de la journée, n'est pas au niveau affiché. Un clic sur
  l'en-tête ouvre la fiche du capteur.
- **Bulletin périmé** : dès la fin de sa validité, sans attendre la mise à jour
  suivante, un bandeau « Bulletin périmé depuis… » le dit et la tendance est
  masquée. Le badge du niveau, les niveaux écrits en pastille et les
  pictogrammes (risque et rose des pentes, ou les images officielles qui les
  remplacent) passent en gris, et l'avis de fort risque perd son rouge. Les
  graphiques de neige restent en couleur.
- **Résumé du bulletin** : le titre que Météo-France donne à son texte de
  stabilité, sous l'en-tête.
- **Répartition du risque** : par altitude, ou ouest/est et nord/sud, avec son
  évolution « en cours de journée », et les pentes les plus exposées.
- **Situations avalancheuses typiques**, puis **tendance** : le niveau du
  lendemain du jour de validité et le commentaire de Météo-France, replié quand
  il est long.
- **Activité avalancheuse** : départs spontanés et déclenchements par skieur.
- **Neige** : l'enneigement des versants nord et sud par altitude, la limite de
  la neige continue, puis la neige fraîche sur six jours, observée et prévue.
- **Météo** : le commentaire de Météo-France et le tableau des échéances (temps,
  isotherme 0 °C, limite pluie-neige sauf journée entièrement sèche, vents).
- **Stabilité du manteau neigeux** et **qualité de la neige**, repliées.
- **Pied** : la date d'émission du bulletin et la source.

Une section sans donnée n'est pas dessinée. Quand l'interface n'est pas en
français, une mention « FR » prévient que les textes du bulletin le sont.

La carte suit le thème clair ou sombre de Home Assistant ; les couleurs des
niveaux sont celles de
[l'échelle européenne](https://www.avalanches.org/standards/avalanche-danger-scale/)
et ne changent pas, sauf le gris d'un bulletin périmé.

### Options

| Option | Défaut | Rôle |
|---|---|---|
| `entities` | — | Les capteurs de risque des massifs, dans l'ordre des onglets. **Obligatoire**, sauf avec `entity` |
| `entity` | — | Le capteur de risque d'un seul massif. Avec `entities`, il vient en premier, sans doublon |
| `title` | nom du massif | Titre de la carte, le même pour tous les massifs ; les onglets gardent leurs noms |
| `official_images` | `false` | Remplace les dessins par les images officielles là où elles existent (risque, pentes, enneigement, neige fraîche, météo). Demande l'option « images officielles » de l'intégration |
| `expand_texts` | `false` | Déplie la stabilité et la qualité de la neige |
| `show_warning` | `true` | Avis de fort risque, dans l'en-tête |
| `show_risk` | `true` | Pictogramme du risque, son évolution et les pentes |
| `show_problems` | `true` | Situations avalancheuses typiques **et tendance** |
| `show_activity` | `true` | Activité avalancheuse |
| `show_snow_cover` | `true` | Enneigement, dans la section « Neige » |
| `show_fresh_snow` | `true` | Neige fraîche, dans la section « Neige » |
| `show_weather` | `true` | Météo |
| `show_stability` | `true` | Stabilité du manteau neigeux **et résumé du bulletin** sous l'en-tête |
| `show_quality` | `true` | Qualité de la neige |
| `show_footer` | `true` | Date d'émission et source |

La section « Neige » disparaît quand `show_snow_cover` et `show_fresh_snow`
valent tous deux `false`. Les options d'affichage valent pour tous les massifs ;
les images officielles sont celles de chaque massif. Dans une vue « sections »,
la carte prend toute la largeur par défaut, accepte au minimum neuf colonnes, et
sa hauteur suit son contenu.

> Si vous réutilisez ou republiez les données, la licence demande d'en indiquer
> la source **et** la date de dernière mise à jour. Le pied de carte porte les
> deux : gardez-le (`show_footer`) sur un affichage partagé.

### Langue

La carte et son éditeur suivent la langue du **profil** de l'utilisateur dans
Home Assistant : français, anglais, italien, allemand, espagnol, catalan,
portugais, et anglais pour toute autre langue. Pour le portugais, la carte n'a
qu'un jeu de textes, en portugais européen ; l'intégration en a deux (`pt` et
`pt-BR`). Les noms d'entités suivent la langue du **serveur** Home Assistant :
les deux peuvent donc différer. Dans le sélecteur de cartes, le nom et la
description de la carte suivent la langue du navigateur. Pour ajouter une langue :
[note aux traducteurs](docs/translations.md) *(en anglais)*.

### Chargement de la carte

L'intégration sert la carte à
`/meteo_france_montagne_frontend/meteo-france-montagne-card.js` et la charge
elle-même, que Lovelace soit en mode « storage » ou en mode YAML. En mode
« storage », elle la déclare aussi dans les ressources Lovelace.

- **Il faut une entrée configurée** : une intégration seulement copiée ou
  téléchargée ne sert rien.
- Une page déjà ouverte doit être rechargée. **Après une mise à jour**,
  redémarrer Home Assistant, puis recharger la page avec **Ctrl+F5** (dans
  l'application mobile, la fermer et la rouvrir).

Si Home Assistant affiche « Custom element doesn't exist:
meteo-france-montagne-card », ou si la carte semble ancienne :

1. Ouvrir
   `http://<adresse-de-home-assistant>:8123/meteo_france_montagne_frontend/meteo-france-montagne-card.js` :
   le code JavaScript doit s'afficher, et non une erreur 404.
2. Dans la console du navigateur (F12), chercher le bandeau
   `MÉTÉO-FRANCE-MONTAGNE-CARD`. La ligne « chargée, lang … » (ou « loaded,
   lang … ») donne la langue du navigateur. Au premier affichage de la carte, une
   ligne « lang … (hass.locale.language=…, …) » donne la langue retenue et ce que
   la carte a reçu.
3. Chercher `meteo_france_montagne` dans les journaux de Home Assistant : un
   échec du chargement y laisse un avertissement avec l'adresse à déclarer.
4. **En dernier recours**, déclarer à la main une ressource de type « module
   JavaScript », avec l'adresse donnée par l'avertissement ou, à défaut, le
   chemin ci-dessus.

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

- **Contenu des attributs** : Home Assistant ne traduit pas le contenu d'une
  liste ou d'un dictionnaire en attribut. La direction de chaque élément de
  `forecasts` reste un code (`sw`, `nw`, `variable`…), alors que l'attribut
  `direction` d'un capteur de vent est traduit ; il en va de même des codes de
  `problems`, `slopes` et `anomalies`. La carte traduit elle-même ce qu'elle
  affiche.
- **Codes de `last_error`** : seul l'affichage de l'attribut par Home Assistant
  est traduit. Les modèles et les automatisations lisent le code (`timeout`,
  `connection`, `http`, `malformed`, `unexpected_document`, `too_large`,
  `unknown`). Le détail technique, en anglais, n'est que dans les diagnostics.
- **Erreur de mise à jour** : quand aucun massif ne peut être mis à jour, la
  liste des massifs et de leurs échecs (le `{errors}` du message) est écrite dans
  la langue du serveur, Home Assistant ne traduisant pas les valeurs insérées
  dans un message. L'attribut `level_name` est lui aussi dans la langue du
  serveur.
- **Premier démarrage sous Home Assistant 2026.6** : l'écran d'erreur de
  l'intégration n'a pas été vérifié sur cette version. D'après la lecture de son
  code, il pourrait ne pas afficher le message traduit.
- **Dernier bulletin en mémoire seulement** : c'est un choix. Hors saison, aucun
  niveau n'est affiché et le dernier bulletin n'est pas conservé au redémarrage de
  Home Assistant : les attributs du bulletin et le capteur « Émission » restent
  alors vides jusqu'au prochain bulletin.
- **Pas d'altitude avant le premier bulletin** : un massif ajouté hors saison n'a
  pas encore de capteurs d'enneigement par altitude ; ils apparaissent avec le
  premier bulletin.
- **Toute réponse 404** à la demande d'un bulletin est présentée comme « hors
  saison ».
- **Textes du bulletin en français** : le résumé, les commentaires, l'activité
  avalancheuse, la stabilité, la qualité de la neige et le texte de l'avis de
  risque sont ceux des prévisionnistes, quelle que soit la langue de Home
  Assistant. La carte traduit seulement l'intitulé des avis de fort et de très
  fort risque.
- **Pictogrammes** : les pictogrammes EAWS des situations avalancheuses typiques
  ne sont pas encore intégrés ; la carte les nomme en toutes lettres.
- **Safari et iOS** : le correctif de la liste déroulante des massifs (la
  refermer en touchant son bouton) n'a pas été essayé sur un vrai appareil.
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
