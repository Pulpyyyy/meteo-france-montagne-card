# Carte avalanche et neige (BERA)

**Français** · [English](README.en.md)

Une carte pour les tableaux de bord de Home Assistant. Elle dessine le bulletin
d'estimation du risque d'avalanche (BERA) de Météo-France, massif par massif
(Alpes, Pyrénées, Corse) : niveau de risque et zones concernées, rose des pentes,
situations avalancheuses typiques, tendance, enneigement, neige fraîche, météo
de montagne et vent.

Version **0.2.0** · [journal des changements](CHANGELOG.md)

> ⚠️ **Cette carte ne remplace pas la lecture du bulletin officiel.** Avant une
> sortie, lisez-le sur
> [meteofrance.com](https://meteofrance.com/meteo-montagne). Un affichage peut
> être en retard, incomplet ou erroné. Le risque donné par le bulletin vaut hors
> des pistes balisées et ouvertes : le hors-piste se pratique sous la
> responsabilité de chacun.

---

## Prérequis : l'intégration qui fournit les données

**Installez d'abord
[faizpuru/ha-meteofrance-montagne](https://github.com/faizpuru/ha-meteofrance-montagne),
version 3.3.2 ou plus récente** (carte essayée avec les 3.3.2, 3.4.0 et
4.0.1). C'est elle qui interroge Météo-France et crée
les entités que la carte affiche. Merci à son auteur,
[faizpuru](https://github.com/faizpuru), et à ses contributeurs.

1. Installez l'intégration en suivant
   [son README](https://github.com/faizpuru/ha-meteofrance-montagne#readme),
   puis redémarrez Home Assistant.
2. Configurez-la et ajoutez au moins un massif. Elle a besoin d'une clé d'API
   Météo-France gratuite ; son README explique comment l'obtenir.

**La carte, elle, ne demande aucune clé.** Elle n'interroge pas l'API de
Météo-France : elle lit les entités de l'intégration dans votre Home Assistant.
Sans l'intégration, elle n'affiche aucun bulletin.

Il faut aussi Home Assistant **2026.6** ou plus récent. HACS et la Marketplace
ne gèrent pas la dépendance d'une carte envers une intégration : ils ne
l'installeront pas à votre place.

---

## Aperçu

| Thème clair | Thème sombre | Carte étroite |
|:---:|:---:|:---:|
| <img src="images/card-light.png" alt="La carte d'un massif, thème clair" width="300"> | <img src="images/card-dark.png" alt="La carte d'un massif, thème sombre" width="300"> | <img src="images/card-narrow.png" alt="La carte d'un massif dans une colonne étroite" width="200"> |

| Plusieurs massifs dans une carte |
|:---:|
| <img src="images/card-massifs.png" alt="Une carte de plusieurs massifs" width="780"> |

<sub>Ces quatre vues viennent de la page de démonstration
([docs/demo](docs/demo/index.html)), qui dessine la carte à partir d'états
enregistrés et d'exemples construits : les « massifs fictifs » sont inventés.
Source des bulletins : Météo-France.</sub>

---

## Installation

[![Ouvrir le dépôt dans Home Assistant](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=Pulpyyyy&repository=meteo-france-montagne-card&category=plugin)

La carte s'installe comme **dépôt personnalisé**. Le bouton ci-dessus ouvre le
dépôt dans Home Assistant.

### Home Assistant avant 2026.11 : HACS

1. HACS → menu **⋮** → **Dépôts personnalisés**.
2. Dépôt : `https://github.com/Pulpyyyy/meteo-france-montagne-card`, type
   **Tableau de bord** (*Dashboard*).
3. Cherchez **Carte avalanche et neige (BERA)**, puis téléchargez-la.
4. Rechargez la page du navigateur.

Ressource déclarée, de type **module JavaScript** :
`/hacsfiles/meteo-france-montagne-card/meteo-france-montagne-card.js`.

### Home Assistant 2026.11 et plus récent : Marketplace

À partir de cette version, HACS est intégré à Home Assistant sous le nom de
[Marketplace](https://www.home-assistant.io/integrations/marketplace/). Pour y
ajouter un dépôt personnalisé, il faut être **administrateur** et avoir **relié un
compte GitHub** ; sinon, la Marketplace le demande au moment de l'ajout.

1. **Paramètres → Marketplace**, puis, en haut à droite, **Ajouter grâce à un
   lien** (*Add from link*). À la première visite, la Marketplace demande
   d'abord d'accepter son avertissement sur les risques.
2. Collez `https://github.com/Pulpyyyy/meteo-france-montagne-card` et validez. Si
   un type est demandé, choisissez **Dashboard** (tableau de bord).
3. Ouvrez le dépôt dans la liste et installez-le.
4. Rechargez la page du navigateur. Si le dossier `www` n'existait pas au
   démarrage de Home Assistant, une réparation demande d'abord un redémarrage.

Ressource déclarée, de type **module JavaScript** :
`/local/community/meteo-france-montagne-card/meteo-france-montagne-card.js`,
suivie d'un paramètre de version (`?v=…`). Les anciennes adresses `/hacsfiles/…`
continuent de fonctionner.

Dans les deux cas, le fichier est placé dans
`config/www/community/meteo-france-montagne-card/`, et la ressource est ajoutée
pour vous quand les ressources sont gérées par l'interface.

### Installation manuelle

1. Téléchargez
   [`dist/meteo-france-montagne-card.js`](dist/meteo-france-montagne-card.js).
2. Copiez-le dans le dossier `www/` de votre configuration. Si vous venez de
   créer ce dossier, redémarrez Home Assistant.
3. **Paramètres → Tableaux de bord** → menu **⋮** → **Ressources** → ajoutez
   `/local/meteo-france-montagne-card.js`, de type **module JavaScript**. Il
   faut être administrateur. Sur une version ancienne, si le menu « Ressources »
   n'apparaît pas, activez le mode avancé dans votre profil, lorsque ce réglage
   existe (la 2026.12 affiche le menu sans lui).
4. Rechargez la page du navigateur.

À chaque mise à jour du fichier, changez l'adresse de la ressource (par exemple
`/local/meteo-france-montagne-card.js?v=2`) pour que le navigateur ne garde pas
l'ancienne version.

### Mode YAML

Si les ressources sont gérées en YAML, ni HACS ni la Marketplace ne peuvent les
ajouter. Déclarez-la dans `configuration.yaml`, avec **une seule** des adresses
ci-dessous (laissez les autres en commentaire), puis redémarrez Home Assistant :

```yaml
lovelace:
  resource_mode: yaml
  resources:
    # HACS (avant 2026.11)
    - url: /hacsfiles/meteo-france-montagne-card/meteo-france-montagne-card.js
      type: module
    # Marketplace (2026.11 et plus récent) : copiez de préférence l'entrée que
    # propose sa fenêtre d'installation.
    # - url: /local/community/meteo-france-montagne-card/meteo-france-montagne-card.js
    #   type: module
    # Installation manuelle
    # - url: /local/meteo-france-montagne-card.js
    #   type: module
```

- Si `configuration.yaml` contient déjà une section `lovelace:`, **complétez-la** :
  n'en créez pas une seconde.
- Avec `resource_mode: yaml`, déclarez aussi sous `resources:` **toutes vos autres
  ressources**, y compris celles ajoutées jusque-là par l'interface.

Si vous désinstallez la carte, retirez son entrée.

---

## Configuration

Dans un tableau de bord, choisissez **Ajouter une carte**, puis cherchez
**Carte avalanche et neige (BERA)**. La carte propose d'emblée les massifs que
suit l'intégration.

La carte ne demande que le **capteur de risque d'avalanche** de chaque massif.
Elle retrouve elle-même les autres entités du même appareil, même renommées.
L'identifiant d'une entité dépend de la langue du serveur au moment de sa
création, par exemple `sensor.mont_blanc_risque_avalanche` en français et
`sensor.mont_blanc_avalanche_risk` en anglais. Reprenez ceux de votre
installation.

Un massif :

```yaml
type: custom:meteo-france-montagne-card
entity: sensor.mont_blanc_risque_avalanche
```

Plusieurs massifs, dans l'ordre des onglets, avec quelques options :

```yaml
type: custom:meteo-france-montagne-card
entities:
  - sensor.mont_blanc_risque_avalanche
  - sensor.chartreuse_risque_avalanche
  - sensor.haute_tarentaise_risque_avalanche
sections: [risk, problems, activity, snow, weather]
expand_texts: true
```

### Éditeur graphique

Tout se règle sans YAML : le choix et l'ordre des massifs (la liste ne propose
que les capteurs de risque), le titre, les images officielles, les textes
dépliés, les colonnes d'une carte large, les blocs affichés et leur ordre. Quand aucun massif n'est trouvé, l'éditeur
dit pourquoi et donne le lien de l'intégration.

<img src="images/card-editor.png" alt="L'éditeur graphique de la carte dans Home Assistant : les massifs à ordonner, les options et l'aperçu" width="780">

<sub>Capture prise dans Home Assistant 2026.12 (version bêta). Les noms des
entités sont ceux d'un serveur en anglais. Source des bulletins :
Météo-France.</sub>

### Options

| Option | Défaut | Rôle |
|---|---|---|
| `entities` | — | Les capteurs de risque des massifs, dans l'ordre des onglets. **Obligatoire**, sauf avec `entity` |
| `entity` | — | Le capteur de risque d'un seul massif. Avec `entities`, il vient en premier, sans doublon |
| `title` | nom du massif | Titre de la carte, le même pour tous les massifs ; les onglets gardent leurs noms |
| `official_images` | `false` | Remplace les dessins par les images du bulletin que fournit l'intégration (risque, pentes, enneigement, neige fraîche, météo). Un dessin reste là où une image manque. Elles n'existent qu'en version claire |
| `expand_texts` | `false` | Déplie la stabilité et la qualité de la neige |
| `multi_columns` | `true` | Blocs en colonnes quand la carte est large (voir ci-dessous). `false` : toujours une seule colonne |
| `sections` | tous les blocs | Les blocs affichés, dans l'ordre voulu : ce qui n'est pas listé est masqué (voir ci-dessous) |
| `show_warning` | `true` | Avis de fort risque, dans l'en-tête (jamais sur un bulletin périmé) |
| `show_snow_cover` | `true` | Enneigement, dans le bloc « Neige » |
| `show_fresh_snow` | `true` | Neige fraîche, dans le bloc « Neige » |
| `show_footer` | `true` | Date d'émission et source |

Le bloc « Neige » disparaît aussi quand `show_snow_cover` et `show_fresh_snow`
valent tous deux `false`. Les options d'affichage valent pour tous les massifs.
Dans une vue « sections », la carte prend toute la largeur de sa section par
défaut, demande au moins neuf colonnes de la grille de Home Assistant (une
section en compte douze), et sa hauteur suit son contenu.

### Carte large : les blocs en colonnes

Quand la carte est large, ses blocs se rangent en colonnes et elle est nettement
moins haute : **deux colonnes à partir de 640 px, trois à partir de 1000 px**.
C'est la largeur de la carte qui compte, pas celle de la fenêtre, et c'est
automatique (`multi_columns`, activé par défaut). On lit **colonne après
colonne**, de haut en bas, dans l'ordre habituel ou celui de `sections` ;
les blocs sont répartis pour égaliser les hauteurs. L'en-tête, les bandeaux et le résumé restent en haut sur
toute la largeur, la date d'émission et la source en bas.

<img src="images/card-wide.png" alt="Une carte large de plusieurs massifs, en trois colonnes sous les onglets et l'en-tête" width="780">

<sub>Capture prise dans Home Assistant 2026.12 (version bêta). Source des
bulletins : Météo-France.</sub>

**Vue « sections ».** Une carte ne dépasse pas sa section : c'est la **section**
qu'il faut élargir.

1. Modifiez le tableau de bord, puis la section qui contient la carte : menu
   **⋮** de la section → **Modifier**.
2. Réglez **Largeur** sur deux sections ou plus (dans la 2026.12 bêta :
   **Double** ou **Full width**), puis enregistrez. La vue doit permettre au moins autant de sections côte à côte (réglage de la vue
   **Nombre maximal de sections côte à côte**).
3. La carte occupe alors toute la section. Si vous aviez réglé sa taille à la
   main (onglet **Mise en page** de la carte), activez-y **Pleine largeur**.

Une section « large » n'a la place de l'être que si l'écran est assez grand :
sur un téléphone ou une fenêtre étroite, Home Assistant la ramène à une section
et la carte repasse sur une colonne.

**Vue « panneau ».** Une vue de type **Panneau (carte unique)** donne toute la
largeur de l'écran à la carte, qui passe en colonnes selon cette largeur.

**Rester sur une colonne.** Avec `multi_columns: false` (dans l'éditeur,
l'interrupteur « Plusieurs colonnes quand la carte est large »), la carte garde
une seule colonne quelle que soit sa largeur, et dans une section élargie elle
n'occupe que la largeur d'une section, comme avant :

```yaml
type: custom:meteo-france-montagne-card
entity: sensor.mont_blanc_risque_avalanche
multi_columns: false
```

### Blocs affichés et leur ordre

Une seule liste, `sections`, dit quels blocs montrer et dans quel ordre. Pour ne
voir que la neige, la météo et le risque, dans cet ordre :

```yaml
type: custom:meteo-france-montagne-card
entity: sensor.mont_blanc_risque_avalanche
sections: [snow, weather, risk]
```

| Clé | Bloc |
|---|---|
| `risk` | Pictogramme du risque, son évolution et les pentes |
| `problems` | Situations avalancheuses typiques et tendance |
| `activity` | Activité avalancheuse |
| `snow` | Neige : enneigement et neige fraîche, qui restent ensemble |
| `weather` | Météo |
| `stability` | Stabilité du manteau neigeux (le texte replié) **et résumé du bulletin** sous l'en-tête |
| `quality` | Qualité de la neige |

- **Sans l'option**, tous les blocs sont affichés, dans l'ordre du tableau.
- **Avec elle**, un bloc non listé est masqué. Retirer `stability` masque aussi
  le résumé du bulletin.
- Une liste vide (`sections: []`) ne montre aucun bloc : il reste l'en-tête, les
  bandeaux et le pied.
- Une clé inconnue ou répétée est ignorée ; une valeur qui n'est pas une liste
  l'est aussi, et tous les blocs sont alors affichés.

**Le niveau et les alertes ne se déplacent pas** et la liste ne les masque pas.
L'en-tête (massif, jour, mention « Hors des pistes balisées et ouvertes »,
niveau, « max. », pastille « Rectifié », avis de fort risque d'un bulletin
valable), le bandeau
« Bulletin périmé » et la ligne « Certaines données manquent » restent en haut,
suivis du résumé du bulletin ; la date d'émission et la source, en bas.

Dans l'éditeur graphique, le champ « Blocs affichés » est rempli d'avance :
faites glisser un bloc pour le ranger, retirez-le avec **×** pour le masquer,
remettez-le avec **Ajouter**. Tant que la liste contient tous les blocs dans
l'ordre habituel, l'éditeur n'écrit rien dans le YAML.

> **Depuis la 0.1.x** : `show_risk`, `show_problems`, `show_activity`,
> `show_weather`, `show_stability` et `show_quality` n'existent plus et ne sont
> plus lues. Un bloc que vous masquiez ainsi **réapparaît** : retirez-le de la
> liste des blocs affichés.

> Si vous republiez les données, la Licence Ouverte demande d'en indiquer la
> source **et** la date de dernière mise à jour. Le pied de carte porte les
> deux : gardez-le (`show_footer`) sur un affichage partagé.

### Plusieurs massifs

À partir de deux massifs, une rangée d'onglets surmonte la carte. Chaque onglet
porte le nom du massif et une pastille de son niveau, pour les comparer d'un coup
d'œil. La pastille est grise (« — ») quand il n'y a pas de niveau à comparer :
bulletin périmé, absent ou indisponible, entité introuvable ou non reconnue.
Au-delà de six massifs, ou sur une carte de moins de 300 px, une liste
déroulante remplace les onglets, avec les mêmes pastilles. La carte retient sur
chaque appareil le dernier massif choisi. Au clavier : flèches, Début et Fin ;
dans la liste, Entrée choisit et Échap referme.

---

## Ce que montre la carte

- **En-tête** : le massif, le jour pour lequel vaut le risque, la mention « Hors
  des pistes balisées et ouvertes », la pastille « Rectifié » si le bulletin a
  été modifié, l'avis de fort risque (tant que le bulletin est valable) et le niveau. La mention « max. » signale
  qu'une partie du massif, ou de la journée, n'est pas au niveau affiché. Un clic
  sur l'en-tête ouvre la fiche du capteur.
- **Bulletin périmé** : dès la fin de sa validité, ou quand l'intégration le
  signale (`bulletin_expire`, 4.0.1), un bandeau le dit, le niveau et les
  pictogrammes passent en gris, et la tendance comme l'avis de fort risque sont
  masqués.
- **Résumé du bulletin**, sous l'en-tête.
- **Répartition du risque** : par altitude, ou ouest/est et nord/sud, avec son
  évolution en cours de journée, et la rose des pentes les plus exposées.
- **Situations avalancheuses typiques**, puis **tendance**.
- **Activité avalancheuse** : départs spontanés et déclenchements par skieur.
- **Neige** : l'enneigement des versants nord et sud par altitude, la limite de
  la neige continue, puis la neige fraîche sur six jours, observée et prévue.
- **Météo** : le commentaire de Météo-France et le tableau des échéances (temps,
  isotherme 0 °C, limite pluie-neige, vents). Les dates et les heures sont
  celles de Paris, quel que soit le fuseau du navigateur.
- **Stabilité du manteau neigeux** et **qualité de la neige**, repliées.
- **Pied** : la date d'émission du bulletin et la source.

Une section sans donnée n'est pas dessinée, et une valeur inconnue n'est jamais
devinée. La carte suit le thème clair ou sombre ; les couleurs des niveaux sont
celles de
[l'échelle européenne](https://www.avalanches.org/standards/avalanche-danger-scale/)
et ne changent pas avec lui. Seul un bulletin périmé passe en gris.

---

## Langues

La carte et son éditeur parlent **sept langues** : français, anglais, italien,
allemand, espagnol, catalan et portugais (une seule version, en portugais
européen, pour toutes les variantes). Ils suivent la langue du **profil** de
l'utilisateur ; toute autre langue donne l'anglais. Dans le sélecteur de cartes,
le nom et la description suivent la langue du navigateur.

**Les textes du bulletin restent en français** : Météo-France ne les publie que
dans cette langue. Quand l'interface est dans une autre langue, la carte le
signale par une mention « FR ». Les noms des entités et les écrans de
l'intégration dépendent de l'intégration, pas de la carte.

Pour corriger ou ajouter une traduction :
[note aux traducteurs](docs/translations.md) *(en anglais)*.

---

## Limites connues

Les premières viennent des données que publie l'intégration.

- **Une partie des retours à la ligne est perdue** (avant la 3.4.0) dans le texte
  de stabilité, les textes d'activité avalancheuse et les commentaires du risque
  et de la tendance. La carte rétablit les puces et les intertitres qu'elle
  reconnaît ; d'autres paragraphes restent collés. Depuis la 3.4.0, les textes
  arrivent avec leurs lignes et leurs listes.
- **Neige fraîche** (avant la 3.4.0) : des six valeurs du bulletin, les quatre
  premières sont observées, mais l'intégration compte la quatrième parmi les
  prévisions. La carte découpe elle-même la liste brute des mesures : l'état et
  l'attribut `previsions` du capteur peuvent alors différer de ce qu'elle montre.
  Depuis la 3.4.0, les deux découpages s'accordent.
- **« Hors saison » et « non publié »** : quand Météo-France n'a aucun bulletin à
  donner, l'intégration signale les deux de la même façon, et la carte affiche
  une phrase qui couvre les deux cas, suivie du message de Météo-France quand il
  y en a un. Un jour sans nouvelle publication, c'est en général le dernier
  bulletin qui reste servi : la carte le montre périmé, et la 4.0.1 le signale
  aussi (`bulletin_expire`, risque sans valeur).
- **Échec de mise à jour** : quand les entités deviennent indisponibles, la carte
  affiche « Bulletin indisponible pour le moment » ; elle ne garde pas de copie
  dans le navigateur. D'après son code, l'intégration garde depuis la 3.4.0 le
  dernier bulletin jusqu'à la fin de sa validité.

Autres limites :

- Le découpage géographique du risque, son évolution en cours de journée, un
  bulletin rectifié, les niveaux 3 à 5 et l'absence de bulletin hors saison ne
  figuraient pas dans les données enregistrées de l'intégration, pas plus qu'un
  bulletin périmé tel que la 4.0.1 le publie. Les tests les couvrent avec des cas
  construits.
- Ne sont pas affichés : les capteurs des stations, l'image « Sept derniers
  jours » et la pluie (`pluie_mm`) du capteur de neige fraîche.
- Les situations avalancheuses typiques sont écrites en toutes lettres, sans
  pictogramme.
- Les images officielles sont des images toutes faites, en version claire
  seulement : les corrections et les traductions de la carte ne s'y appliquent
  pas.
- Une version de l'intégration plus récente que 4.0.1 peut changer la forme de
  ses données. Un bloc de la carte peut alors disparaître ou afficher « — » :
  signalez-le.

---

## Dépannage

Quand la configuration désigne un mauvais capteur, ou une entité qui n'existe
plus, la carte le dit :

<img src="images/card-fallback.png" alt="Deux messages de la carte : choisir le capteur de risque d'avalanche, et entité introuvable" width="560">

### La carte demande l'intégration, ou ne trouve aucun massif

- Vérifiez que l'intégration est installée en version **3.3.2 ou plus récente**,
  configurée, et qu'au moins un massif est ajouté.
- « Choisissez le capteur de risque d'avalanche… » : la configuration désigne une
  autre entité. Choisissez le massif dans l'éditeur.
- « Entité introuvable » : le capteur de risque a été renommé, désactivé ou
  supprimé. Réactivez-le ou choisissez-le de nouveau dans l'éditeur.

### « Certaines données manquent » : une entité est désactivée

En plus du capteur de risque, la carte lit sept capteurs par massif : prévision
du risque, stabilité, qualité de la neige, enneigement nord, enneigement sud,
neige fraîche et météo. Si l'un d'eux est désactivé ou indisponible, ses données
manquent et une ligne le signale, quand la section concernée est affichée. Dans
**Paramètres → Appareils et services**, ouvrez l'appareil du massif, réactivez
les entités désactivées, puis attendez leur retour. Les images ne servent
qu'avec `official_images`.

### « Custom element doesn't exist » : la ressource

1. Dans **Paramètres → Tableaux de bord** → **⋮** → **Ressources** (ou dans votre
   YAML), vérifiez qu'une ressource de type **module JavaScript** désigne la
   carte, et qu'il n'y en a qu'une.
2. Ouvrez son adresse dans le navigateur, précédée de celle de Home Assistant :
   le code JavaScript doit s'afficher, et non une erreur 404.

### La carte semble ancienne : le cache du navigateur

- Rechargez la page sans le cache (**Ctrl+F5**, ou **Cmd+Maj+R** sur Mac). Dans
  l'application mobile, fermez-la et rouvrez-la ; au besoin, videz son cache.
- Dans la console du navigateur (F12), le bandeau
  `MÉTÉO-FRANCE-MONTAGNE-CARD`, suivi du numéro de version (`0.2.0`), confirme
  que le fichier est chargé et indique la langue retenue.

---

## Où signaler un problème

- **Les données** (valeur absente ou fausse dans les attributs des entités, clé
  d'API, ajout d'un massif, entités indisponibles) : le dépôt de
  [l'intégration](https://github.com/faizpuru/ha-meteofrance-montagne/issues).
- **L'affichage** (mise en page, traduction, éditeur, ou valeur juste dans les
  entités mais fausse à l'écran) : le dépôt de
  [la carte](https://github.com/Pulpyyyy/meteo-france-montagne-card/issues).

Pour trancher, comparez avec les attributs de l'entité dans **Outils de
développement → États** (avant la 3.4.0, la neige fraîche fait exception, voir
[plus haut](#limites-connues)). N'envoyez jamais votre clé d'API.

---

## Développement

La carte tient dans un seul fichier JavaScript, sans étape de compilation ni
dépendance. Les tests, les traductions et les règles de commit sont décrits dans
[docs/contributing.md](docs/contributing.md) *(en anglais)*. Les changements sont
notés dans le [CHANGELOG](CHANGELOG.md).

---

## Mentions, données et licence

- Cette carte n'est **ni éditée ni approuvée par Météo-France**, ni **par
  l'auteur de l'intégration** faizpuru/ha-meteofrance-montagne. C'est un projet
  indépendant.
- Données : **Météo-France**, sous
  [Licence Ouverte / Open Licence 2.0](https://www.etalab.gouv.fr/wp-content/uploads/2017/04/ETALAB-Licence-Ouverte-v2.0.pdf)
  (Etalab).
- Code de la carte : [MIT](LICENSE), © 2026 Pulpyyyy. La licence ne couvre pas
  les données, qui restent celles de Météo-France.
- **Aucun code de l'intégration n'est repris** dans la carte, et **ses
  pictogrammes ne sont pas utilisés** : la carte dessine les siens. Avec
  `official_images`, elle affiche les images du bulletin que l'intégration expose
  en entités `image`.
