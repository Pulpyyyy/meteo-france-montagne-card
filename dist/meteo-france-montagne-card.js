/*!
 * meteo-france-montagne-card — the avalanche and snow bulletin (BERA) of one
 * massif, as Météo-France publishes it: danger level and where it applies,
 * dangerous slopes, avalanche problems, snow depth, fresh snow, mountain
 * weather, snowpack stability and snow quality.
 *
 * The data comes from the faizpuru/ha-meteofrance-montagne integration
 * (domain `meteofrance_montagne`). The card is given the risk sensor of a
 * massif, or several (`entities`), one tab each. The integration spreads a
 * bulletin over several entities of one device: `readMassif` finds them by
 * their translation key, no entity name being guessed, and rebuilds the one
 * model the card draws, official pictures included.
 *
 * Layout, as corrected after the real data:
 *   - avalanche problems named without Météo-France's internal numbers;
 *   - as many snow depth levels as the bulletin gives, on a computed scale,
 *     plus the continuous snow limit north and south;
 *   - wind altitudes read from the bulletin (2000/4000 m at Mont-Blanc);
 *   - an evolution of the danger is "in the course of the day", the bulletin
 *     never says when; a split can be geographic (east/west, north/south) as
 *     well as by altitude.
 *
 * Plain JavaScript on HTMLElement, no build step and no dependency, like the
 * Vigilance card. Installed as a Lovelace resource, by HACS or by hand.
 */

// The tag of the release this file comes from, told in the console.
const CARD_VERSION = "0.2.0";

const CARD_NAME = "meteo-france-montagne-card";
const EDITOR_NAME = "meteo-france-montagne-card-editor";

// Where the integration the card reads is found, the oldest version of it the
// card is made for, and the documentation of the card.
const INTEGRATION_URL = "https://github.com/faizpuru/ha-meteofrance-montagne";
const MIN_INTEGRATION_VERSION = "3.3.2";
const DOCUMENTATION_URL = "https://github.com/Pulpyyyy/meteo-france-montagne-card#readme";

// The bulletin's times are those of Paris: a massif is drawn in its own time,
// whatever the time zone of the browser.
const TIME_ZONE = "Europe/Paris";

// Past this many massifs, or under this width in pixels, the row of tabs
// gives way to a drop-down list.
const MAX_TABS = 6;
const MIN_TABS_WIDTH = 300;
// Past this many characters the comment of the outlook is folded.
const LONG_COMMENT = 140;
// The longest delay `setTimeout` takes.
const MAX_DELAY = 2 ** 31 - 1;

// The blocks `sections` lists to show and order them, in the default order. The
// header, the alerts and the summary of the bulletin always stay above them, the
// footer below: the detail of the danger may go down, never its level nor a
// warning.
const BLOCKS = ["risk", "problems", "activity", "snow", "weather", "stability", "quality"];
// Blocks which share one frame when they follow each other.
const FRAMES = { risk: "where", problems: "where", stability: "texts", quality: "texts" };

// What is shown or hidden in place, each by its `show_…` option: parts of the
// card which never move.
const PARTS = ["warning", "snow_cover", "fresh_snow", "footer"];

/**
 * The blocks to show, in order: those a `sections` list names, unknown keys and
 * repeats left out. Every block when it is not a list.
 */
const shownBlocks = (value) =>
  Array.isArray(value)
    ? [...new Set(value.filter((key) => BLOCKS.includes(key)))]
    : [...BLOCKS];

/**
 * Whether a configuration asks for a block or a part. Both parts of the snow
 * also need their block.
 */
const shows = (config) => {
  const blocks = shownBlocks(config.sections);
  return (key) => {
    if (BLOCKS.includes(key)) return blocks.includes(key);
    const ofSnow = key === "snow_cover" || key === "fresh_snow";
    if (ofSnow && !blocks.includes("snow")) return false;
    return config[`show_${key}`] !== false;
  };
};

// A wide card sets its blocks in columns. Their usual heights, in pixels, only
// tell how to share them out: `snow` is its title, each of its two parts more.
const BLOCK_HEIGHTS = {
  risk: 170, problems: 80, activity: 75, snow: 40, weather: 290, stability: 45, quality: 45,
};
const SNOW_PART_HEIGHT = 180;
// The fresh snow graph: its height, and that of its tallest bar at most.
const FRESH_HEIGHT = 106;
const FRESH_BAR = 84;
// The widths of the card from which two, then three columns are drawn. 320 px
// is the least width of a section of a "sections" view: a card in a single one
// (500 px at most) keeps one column, one in a section two wide (672 px at
// least) gets two.
const TWO_COLUMNS = 640;
const THREE_COLUMNS = 1000;

/** Columns on a wide card unless `multi_columns` is false, and only false. */
const multiColumns = (config) => config.multi_columns !== false;

/**
 * Where to cut a list of two heights or more into columns as even as possible,
 * keeping its order: `two`, the cut of two columns, and `cuts`, those of the
 * groups drawn (up to three), one of which is `two`.
 */
const columnCuts = (heights) => {
  const tallest = (cuts) => Math.max(...[0, ...cuts].map((from, at) =>
    heights.slice(from, cuts[at] ?? heights.length).reduce((sum, height) => sum + height, 0)));
  const best = (list) => list.reduce((a, b) => (tallest(b) < tallest(a) ? b : a));
  const places = heights.slice(1).map((_, index) => index + 1);
  const [two] = best(places.map((cut) => [cut]));
  if (places.length < 2) return { two, cuts: [two] };
  const cuts = best(places
    .filter((cut) => cut !== two)
    .map((cut) => [two, cut].sort((a, b) => a - b)));
  return { two, cuts };
};

const DEFAULTS = {
  title: "",
  // The six pictures of the bulletin replace the drawings where one exists.
  // They only come in a light version, hence off by default.
  official_images: false,
  // Stability and quality are long texts: folded unless asked otherwise.
  expand_texts: false,
  ...Object.fromEntries(PARTS.map((part) => [`show_${part}`, true])),
};

/* Colours of the European avalanche danger scale (EAWS,
 * https://www.avalanches.org/standards/avalanche-danger-scale/): they do not
 * follow the theme, a level 3 is orange for everyone. Level 5 is the red and
 * black chequerboard of the EAWS icons. */
const LEVEL_COLORS = {
  1: "#CCFF66",
  2: "#FFFF00",
  3: "#FF9900",
  4: "#FF0000",
  5: "#FF0000",
};
// Black reads on all four colours at any text size: 5.25 to 1 on red, the
// worst of them (WCAG AA asks 4.5; white only gives 4.0, #1A1A1A 4.35).
const LEVEL_INK = "#000000";
const WARNING_COLOR = "#990000";

// Aspects of `slopes.aspects`, clockwise from north, with the sectors of the
// rose (viewBox 100 × 100, radius 44).
const ASPECTS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const ROSE_SECTORS = [
  "M50 50 L33.16 9.35 A44 44 0 0 1 66.84 9.35 Z",
  "M50 50 L66.84 9.35 A44 44 0 0 1 90.65 33.16 Z",
  "M50 50 L90.65 33.16 A44 44 0 0 1 90.65 66.84 Z",
  "M50 50 L90.65 66.84 A44 44 0 0 1 66.84 90.65 Z",
  "M50 50 L66.84 90.65 A44 44 0 0 1 33.16 90.65 Z",
  "M50 50 L33.16 90.65 A44 44 0 0 1 9.35 66.84 Z",
  "M50 50 L9.35 66.84 A44 44 0 0 1 9.35 33.16 Z",
  "M50 50 L9.35 33.16 A44 44 0 0 1 33.16 9.35 Z",
];
// Where a wind comes from, in degrees; the arrow points where it blows to.
const WIND_ANGLES = { N: 0, NE: 45, E: 90, SE: 135, S: 180, SW: 225, W: 270, NW: 315 };

// The official pictures (translation key of the image entities), by section.
const IMAGE_KEYS = {
  risk: "montagne_risques",
  slopes: "rose_pentes",
  snow_cover: "montagne_enneigement",
  fresh_snow: "graphe_neige_fraiche",
  weather: "apercu_meteo",
};

// Météo-France's numbers of the avalanche problems, by key of `problems`: for a
// problem the sensor gives by its number alone.
const PROBLEM_CODES = {
  1: "new_snow",
  2: "wind_slab",
  3: "persistent_weak_layers",
  4: "wet_snow",
  5: "gliding_snow",
  6: "no_distinct_avalanche_problem",
};

/* Every text of the card, by language. English is the reference: a key that
 * another language lacks takes its English value, and an empty block is a
 * language the card does not speak yet. A block which is not empty must have
 * every key of `en` (the tests check it). docs/translations.md tells a
 * translator the rest. The comments around each block stay as they are: they
 * keep translations written side by side from conflicting when merged. */
const WORDS = {
  fr: {
    cardName: "Carte avalanche et neige (BERA)",
    cardDescription:
      "Bulletin d'estimation du risque d'avalanche (BERA) d'un massif : risque, "
      + "pentes, situations avalancheuses typiques, enneigement, neige fraîche et météo.",
    loaded: "chargée",
    // Typography: a space before a colon in French, none in English.
    colon: " : ",
    // The day of the month in a date: "1er" in French, "1." in German.
    dayOfMonth: "%s",
    firstOfMonth: "1er",
    weekdaySeparator: " ",
    noEntity: "Indiquez le capteur de risque d'au moins un massif dans la configuration de la carte.",
    massifs: "Massifs",
    massif: "Massif",
    tabLabel: "%s, risque %s, %s",
    tabMaxLabel: "%s, risque maximal %s, %s",
    tabNotes: {
      missing: "entité introuvable",
      unavailable: "bulletin indisponible",
      off_season: "pas de bulletin",
      unrecognized: "capteur non reconnu",
      expired: "bulletin périmé",
    },
    missing:
      "Entité introuvable : %s. Renommée ou désactivée ? Choisissez-la de nouveau dans "
      + "l'éditeur de la carte.",
    unavailable: "Bulletin indisponible pour le moment.",
    missingData:
      "Certaines données manquent : vérifiez que les entités du massif sont activées et "
      + "disponibles.",
    integrationMissing:
      "L'intégration Météo-France Montagne (faizpuru), qui fournit les données, n'est pas "
      + "installée ou pas configurée. La carte demande la version %s ou plus récente.",
    integrationOutdated:
      "L'intégration Météo-France Montagne est trop ancienne : la carte demande la version "
      + "%s ou plus récente.",
    noRiskSensor:
      "Aucun massif trouvé : ajoutez-en un dans l'intégration Météo-France Montagne et "
      + "vérifiez que son capteur de risque d'avalanche est activé.",
    wrongSensor:
      "Choisissez le capteur de risque d'avalanche d'un massif de l'intégration Météo-France "
      + "Montagne.",
    integrationLink: "Voir l'intégration et son installation",
    offSeason:
      "Pas de bulletin pour ce massif en ce moment. Météo-France publie le BERA de début "
      + "novembre à mi-juin, et pas pour tous les massifs.",
    expiredSince: "Bulletin périmé depuis %s : dernières données reçues",
    expiredNoDate: "Bulletin périmé : dernières données reçues",
    amended: "Rectifié",
    riskFor: "Risque pour %s",
    max: "max.",
    levels: { 1: "Faible", 2: "Limité", 3: "Marqué", 4: "Fort", 5: "Très fort" },
    riskLabel: "Risque d'avalanche %s",
    riskMaxLabel: "Risque d'avalanche maximal %s",
    scope: "Hors des pistes balisées et ouvertes",
    warningHigh: "Avis de fort risque d'avalanche",
    warningVeryHigh: "Avis de très fort risque d'avalanche",
    problems: {
      new_snow: "Neige fraîche",
      wind_slab: "Neige ventée",
      persistent_weak_layers: "Couche fragile persistante",
      wet_snow: "Neige humide",
      gliding_snow: "Avalanches de glissement",
      no_distinct_avalanche_problem: "Aucune situation prédominante",
    },
    problem: "Situation %s",
    problemsLabel: "Situations avalancheuses typiques",
    trend: "Tendance %s",
    trendLevel: "Risque maximal %s",
    trendMore: "Lire la suite",
    trendLess: "Réduire",
    frenchText: "Texte du bulletin en français (Météo-France)",
    quote: "« %s »",
    duringDay: "en cours de journée",
    evolvingTo: "évoluant en %s",
    above: "au-dessus de %s m",
    below: "en dessous de %s m",
    zones: { east: "à l'est", west: "à l'ouest", north: "au nord", south: "au sud", all: "" },
    zoneLetters: { east: "E", west: "O", north: "N", south: "S" },
    // A zone the specification does not list, as Météo-France published it.
    zoneRaw: "zone « %s »",
    riskIn: "Risque %s",
    aspects: {
      N: "nord", NE: "nord-est", E: "est", SE: "sud-est",
      S: "sud", SW: "sud-ouest", W: "ouest", NW: "nord-ouest",
    },
    aspectLetters: { N: "N", NE: "NE", E: "E", SE: "SE", S: "S", SW: "SO", W: "O", NW: "NO" },
    slopes: "Pentes les plus exposées\u00a0: %s",
    allSlopes: "toutes les orientations",
    allShort: "toutes",
    noSlopes: "Pas d'orientation particulière",
    natural: "Départs spontanés",
    accidental: "Déclenchements par skieur",
    snow: "Neige",
    snowCover: "Enneigement",
    cm: "cm",
    north: "Versant nord",
    south: "Versant sud",
    limitBoth: "Neige continue dès %s (nord) et %s (sud)",
    limitNorth: "Neige continue dès %s (nord)",
    limitSouth: "Neige continue dès %s (sud)",
    snowAt: "%s m : versant nord %s, versant sud %s",
    freshSnow: "Neige fraîche",
    freshSnowAt: "Neige fraîche à %s m",
    freshUnit: "cm en 24 h",
    observed: "observée",
    forecast: "prévue",
    weather: "Météo",
    sky: "Temps",
    freezing: "Iso 0 °C",
    rainSnow: "Pluie-neige",
    wind: "Vent %s m",
    windLow: "Vent bas",
    windHigh: "Vent haut",
    speedUnit: "km/h",
    variable: "variable",
    arrowNote: "flèche : sens du vent",
    // The whole phrase per direction: "vent d'est", "vent du nord".
    windFrom: {
      N: "vent du nord", NE: "vent de nord-est", E: "vent d'est", SE: "vent de sud-est",
      S: "vent du sud", SW: "vent de sud-ouest", W: "vent d'ouest", NW: "vent de nord-ouest",
    },
    windSpeed: "%s, %s km/h",
    windVariable: "vent variable, %s km/h",
    stability: "Stabilité du manteau neigeux",
    quality: "Qualité de la neige",
    issued: "Émis %s",
    source: "Météo-France",
    officialImage: "Image officielle du bulletin : %s",
    weatherKeys: {
      clear: "Clair", few_clouds: "Peu nuageux", partly_cloudy: "Nuageux",
      mostly_cloudy: "Très nuageux", overcast: "Couvert", hazy: "Voilé",
      sea_of_clouds: "Mer de nuages", fog: "Brouillard", freezing_fog: "Brouillard givrant",
      light_rain: "Pluie faible", heavy_rain: "Pluie forte", rain_and_snow: "Pluie et neige mêlées",
      freezing_rain: "Pluie verglaçante", light_snow: "Neige faible", heavy_snow: "Neige forte",
      showers: "Averses", few_showers: "Rares averses", rain_and_snow_showers: "Averses de pluie et neige mêlées",
      snow_showers: "Averses de neige", hail_showers: "Averses de grêle",
      thunderstorms: "Orages", severe_thunderstorms: "Orages violents",
      variable: "Variable", mist_or_fog: "Brume / brouillard", mist: "Brume",
      dense_fog: "Brouillard dense", dense_freezing_fog: "Brouillard givrant dense",
      drizzle: "Bruine", freezing_drizzle: "Bruine verglaçante", rain: "Pluie",
      moderate_rain: "Pluie modérée", snow: "Neige", moderate_snow: "Neige modérée",
      few_showers_overcast: "Rares averses avec ciel couvert",
      showers_overcast: "Averses avec ciel couvert",
      rain_and_snow_showers_overcast: "Averses de pluie et neige mêlées avec ciel couvert",
      few_snow_showers: "Rares averses de neige",
      few_snow_showers_overcast: "Rares averses de neige avec ciel couvert",
      snow_showers_overcast: "Averses de neige avec ciel couvert",
      ice_pellet_showers: "Averses de grésil", possible_thunderstorms: "Orages possibles",
      thundery_showers: "Averses orageuses", thunderstorms_with_rain: "Orages avec pluie",
      thunderstorms_with_snow: "Orages avec neige",
      thunderstorms_with_hail: "Orages avec grêle",
      unknown: "—",
    },
    // Editor
    entities: "Capteurs de risque des massifs",
    entitiesHelper: "Avec plusieurs massifs, la carte les présente en onglets, dans cet ordre.",
    title: "Titre (le nom du massif par défaut)",
    officialImages: "Images officielles à la place des dessins",
    officialImagesHelper:
      "Les images du massif fournies par l'intégration ; un dessin reste là où l'image "
      + "manque.",
    expandTexts: "Stabilité et qualité dépliées",
    multiColumns: "Plusieurs colonnes quand la carte est large",
    blocks: "Blocs affichés",
    blocksHelper:
      "Glisser pour ranger, × pour masquer, « Ajouter » pour remettre. "
      + "L'en-tête et les alertes restent en haut, l'émission et la source en bas.",
    partsLegend: "Autres éléments",
    sectionNames: {
      warning: "Avis de fort risque",
      risk: "Pictogramme et pentes",
      problems: "Situations avalancheuses typiques et tendance",
      activity: "Activité avalancheuse",
      snow_cover: "Enneigement",
      fresh_snow: "Neige fraîche",
      weather: "Météo",
      stability: "Stabilité",
      quality: "Qualité de la neige",
      footer: "Émission et source",
    },
  },
  en: {
    cardName: "Avalanche and snow card (BERA)",
    cardDescription:
      "Météo-France avalanche bulletin (BERA) of one massif: danger, slopes, "
      + "avalanche problems, snow depth, fresh snow and weather.",
    loaded: "loaded",
    colon: ": ",
    dayOfMonth: "%s",
    firstOfMonth: "1",
    weekdaySeparator: " ",
    noEntity: "Set the danger sensor of at least one massif in the card configuration.",
    massifs: "Massifs",
    massif: "Massif",
    tabLabel: "%s, danger %s, %s",
    tabMaxLabel: "%s, maximum danger %s, %s",
    tabNotes: {
      missing: "entity not found",
      unavailable: "bulletin unavailable",
      off_season: "no bulletin",
      unrecognized: "sensor not recognised",
      expired: "bulletin expired",
    },
    missing: "Entity not found: %s. Renamed or disabled? Pick it again in the card editor.",
    unavailable: "Bulletin unavailable for now.",
    missingData:
      "Some data is missing: check that the entities of the massif are enabled and available.",
    integrationMissing:
      "The Météo-France Montagne integration (faizpuru), which provides the data, is not "
      + "installed or not set up. The card needs version %s or later.",
    integrationOutdated:
      "The Météo-France Montagne integration is too old: the card needs version %s or later.",
    noRiskSensor:
      "No massif found: add one in the Météo-France Montagne integration and check that its "
      + "avalanche danger sensor is enabled.",
    wrongSensor:
      "Choose the avalanche danger sensor of a massif of the Météo-France Montagne "
      + "integration.",
    integrationLink: "See the integration and how to install it",
    offSeason:
      "No bulletin for this massif at the moment. Météo-France publishes the avalanche "
      + "bulletin from early November to mid-June, and not for every massif.",
    expiredSince: "Bulletin expired since %s: last data received",
    expiredNoDate: "Bulletin expired: last data received",
    amended: "Amended",
    riskFor: "Danger for %s",
    max: "max.",
    levels: { 1: "Low", 2: "Moderate", 3: "Considerable", 4: "High", 5: "Very high" },
    riskLabel: "Avalanche danger %s",
    riskMaxLabel: "Maximum avalanche danger %s",
    scope: "Outside marked and open pistes",
    warningHigh: "High avalanche danger warning",
    warningVeryHigh: "Very high avalanche danger warning",
    problems: {
      new_snow: "New snow",
      wind_slab: "Wind slab",
      persistent_weak_layers: "Persistent weak layers",
      wet_snow: "Wet snow",
      gliding_snow: "Gliding snow",
      no_distinct_avalanche_problem: "No distinct avalanche problem",
    },
    problem: "Problem %s",
    problemsLabel: "Avalanche problems",
    trend: "Outlook %s",
    trendLevel: "Maximum danger %s",
    trendMore: "Read more",
    trendLess: "Show less",
    frenchText: "Bulletin text in French (Météo-France)",
    quote: "“%s”",
    duringDay: "in the course of the day",
    evolvingTo: "becoming %s",
    above: "above %s m",
    below: "below %s m",
    zones: { east: "in the east", west: "in the west", north: "in the north", south: "in the south", all: "" },
    zoneLetters: { east: "E", west: "W", north: "N", south: "S" },
    zoneRaw: "zone “%s”",
    riskIn: "Danger %s",
    aspects: {
      N: "north", NE: "north-east", E: "east", SE: "south-east",
      S: "south", SW: "south-west", W: "west", NW: "north-west",
    },
    aspectLetters: { N: "N", NE: "NE", E: "E", SE: "SE", S: "S", SW: "SW", W: "W", NW: "NW" },
    slopes: "Most exposed slopes: %s",
    allSlopes: "all aspects",
    allShort: "all",
    noSlopes: "No particular aspect",
    natural: "Natural avalanches",
    accidental: "Skier-triggered",
    snow: "Snow",
    snowCover: "Snow depth",
    cm: "cm",
    north: "North-facing",
    south: "South-facing",
    limitBoth: "Continuous snow from %s (north) and %s (south)",
    limitNorth: "Continuous snow from %s (north)",
    limitSouth: "Continuous snow from %s (south)",
    snowAt: "%s m: north-facing %s, south-facing %s",
    freshSnow: "Fresh snow",
    freshSnowAt: "Fresh snow at %s m",
    freshUnit: "cm in 24 h",
    observed: "observed",
    forecast: "forecast",
    weather: "Weather",
    sky: "Sky",
    freezing: "Freezing level",
    rainSnow: "Rain-snow",
    wind: "Wind %s m",
    windLow: "Wind, low",
    windHigh: "Wind, high",
    speedUnit: "km/h",
    variable: "variable",
    arrowNote: "arrow: where the wind blows to",
    windFrom: {
      N: "north wind", NE: "north-east wind", E: "east wind", SE: "south-east wind",
      S: "south wind", SW: "south-west wind", W: "west wind", NW: "north-west wind",
    },
    windSpeed: "%s, %s km/h",
    windVariable: "variable wind, %s km/h",
    stability: "Snowpack stability",
    quality: "Snow quality",
    issued: "Issued %s",
    source: "Météo-France",
    officialImage: "Official bulletin picture: %s",
    weatherKeys: {
      clear: "Clear", few_clouds: "Few clouds", partly_cloudy: "Cloudy",
      mostly_cloudy: "Mostly cloudy", overcast: "Overcast", hazy: "Hazy",
      sea_of_clouds: "Sea of clouds", fog: "Fog", freezing_fog: "Freezing fog",
      light_rain: "Light rain", heavy_rain: "Heavy rain", rain_and_snow: "Rain and snow",
      freezing_rain: "Freezing rain", light_snow: "Light snow", heavy_snow: "Heavy snow",
      showers: "Showers", few_showers: "Few showers", rain_and_snow_showers: "Mixed showers",
      snow_showers: "Snow showers", hail_showers: "Hail showers",
      thunderstorms: "Thunderstorms", severe_thunderstorms: "Severe storms",
      variable: "Variable", mist_or_fog: "Mist or fog", mist: "Mist",
      dense_fog: "Dense fog", dense_freezing_fog: "Dense freezing fog", drizzle: "Drizzle",
      freezing_drizzle: "Freezing drizzle", rain: "Rain", moderate_rain: "Moderate rain",
      snow: "Snow", moderate_snow: "Moderate snow",
      few_showers_overcast: "Few showers, overcast", showers_overcast: "Showers, overcast",
      rain_and_snow_showers_overcast: "Mixed showers, overcast",
      few_snow_showers: "Few snow showers",
      few_snow_showers_overcast: "Few snow showers, overcast",
      snow_showers_overcast: "Snow showers, overcast",
      ice_pellet_showers: "Ice pellet showers",
      possible_thunderstorms: "Possible thunderstorms",
      thundery_showers: "Thundery showers",
      thunderstorms_with_rain: "Thunderstorms with rain",
      thunderstorms_with_snow: "Thunderstorms with snow",
      thunderstorms_with_hail: "Thunderstorms with hail",
      unknown: "—",
    },
    entities: "Danger sensors of the massifs",
    entitiesHelper: "With several massifs, the card shows one tab each, in this order.",
    title: "Title (the massif's name by default)",
    officialImages: "Official pictures instead of drawings",
    officialImagesHelper:
      "The pictures of the massif given by the integration; a drawing stays where a picture "
      + "is missing.",
    expandTexts: "Stability and quality unfolded",
    multiColumns: "Several columns when the card is wide",
    blocks: "Blocks shown",
    blocksHelper:
      "Drag to order, × to hide, “Add” to bring back. "
      + "The header and the alerts stay at the top, the issue time and source at the bottom.",
    partsLegend: "Other elements",
    sectionNames: {
      warning: "Danger warning",
      risk: "Pictogram and slopes",
      problems: "Avalanche problems and outlook",
      activity: "Avalanche activity",
      snow_cover: "Snow depth",
      fresh_snow: "Fresh snow",
      weather: "Weather",
      stability: "Stability",
      quality: "Snow quality",
      footer: "Issue time and source",
    },
  },

  /* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ it: Italiano
   * Only the translation into Italian writes between these comments.
   */
  it: {
    cardName: "Scheda valanghe e neve (BERA)",
    cardDescription:
      "Bollettino valanghe di Météo-France (BERA) di un massiccio: pericolo, pendii, "
      + "problemi valanghivi, altezza neve, neve fresca e meteo.",
    loaded: "caricata",
    colon: ": ",
    dayOfMonth: "%s",
    firstOfMonth: "1º",
    weekdaySeparator: " ",
    noEntity: "Imposta il sensore di pericolo di almeno un massiccio nella configurazione della scheda.",
    massifs: "Massicci",
    massif: "Massiccio",
    tabLabel: "%s, pericolo %s, %s",
    tabMaxLabel: "%s, pericolo massimo %s, %s",
    tabNotes: {
      missing: "entità non trovata",
      unavailable: "bollettino non disponibile",
      off_season: "nessun bollettino",
      unrecognized: "sensore non riconosciuto",
      expired: "bollettino scaduto",
    },
    missing:
      "Entità non trovata: %s. Rinominata o disattivata? Selezionala di nuovo nell'editor "
      + "della scheda.",
    unavailable: "Bollettino non disponibile al momento.",
    missingData:
      "Mancano alcuni dati: verifica che le entità del massiccio siano attivate e "
      + "disponibili.",
    integrationMissing:
      "L'integrazione Météo-France Montagne (faizpuru), che fornisce i dati, non è "
      + "installata o non è configurata. La scheda richiede la versione %s o successiva.",
    integrationOutdated:
      "L'integrazione Météo-France Montagne è troppo vecchia: la scheda richiede la versione "
      + "%s o successiva.",
    noRiskSensor:
      "Nessun massiccio trovato: aggiungine uno nell'integrazione Météo-France Montagne e "
      + "verifica che il suo sensore di pericolo valanghe sia attivato.",
    wrongSensor:
      "Scegli il sensore di pericolo valanghe di un massiccio dell'integrazione Météo-France "
      + "Montagne.",
    integrationLink: "Vedi l'integrazione e la sua installazione",
    offSeason:
      "Nessun bollettino per questo massiccio al momento. Météo-France pubblica il "
      + "bollettino valanghe da inizio novembre a metà giugno, e non per tutti i massicci.",
    expiredSince: "Bollettino scaduto da %s: ultimi dati ricevuti",
    expiredNoDate: "Bollettino scaduto: ultimi dati ricevuti",
    amended: "Rettificato",
    riskFor: "Pericolo per %s",
    max: "max",
    levels: { 1: "Debole", 2: "Moderato", 3: "Marcato", 4: "Forte", 5: "Molto forte" },
    riskLabel: "Pericolo valanghe %s",
    riskMaxLabel: "Pericolo valanghe massimo %s",
    scope: "Fuori dalle piste segnalate e aperte",
    warningHigh: "Avviso di forte pericolo valanghe",
    warningVeryHigh: "Avviso di pericolo valanghe molto forte",
    problems: {
      new_snow: "Neve fresca",
      wind_slab: "Lastroni da vento",
      persistent_weak_layers: "Strati deboli persistenti",
      wet_snow: "Neve bagnata",
      gliding_snow: "Valanghe di slittamento",
      no_distinct_avalanche_problem: "Nessun problema valanghivo evidente",
    },
    problem: "Problema %s",
    problemsLabel: "Problemi tipici valanghivi",
    trend: "Tendenza %s",
    trendLevel: "Pericolo massimo %s",
    trendMore: "Leggi tutto",
    trendLess: "Mostra meno",
    frenchText: "Testo del bollettino in francese (Météo-France)",
    quote: "«%s»",
    duringDay: "nel corso della giornata",
    evolvingTo: "in evoluzione verso %s",
    above: "sopra %s m",
    below: "sotto %s m",
    zones: { east: "a est", west: "a ovest", north: "a nord", south: "a sud", all: "" },
    zoneLetters: { east: "E", west: "O", north: "N", south: "S" },
    zoneRaw: "zona «%s»",
    riskIn: "Pericolo %s",
    aspects: {
      N: "nord", NE: "nord-est", E: "est", SE: "sud-est",
      S: "sud", SW: "sud-ovest", W: "ovest", NW: "nord-ovest",
    },
    aspectLetters: { N: "N", NE: "NE", E: "E", SE: "SE", S: "S", SW: "SO", W: "O", NW: "NO" },
    slopes: "Pendii più esposti: %s",
    allSlopes: "tutte le esposizioni",
    allShort: "tutti",
    noSlopes: "Nessuna esposizione particolare",
    natural: "Valanghe spontanee",
    accidental: "Provocate da sciatori",
    snow: "Neve",
    snowCover: "Altezza neve",
    cm: "cm",
    north: "Versante nord",
    south: "Versante sud",
    limitBoth: "Neve continua da %s (nord) e %s (sud)",
    limitNorth: "Neve continua da %s (nord)",
    limitSouth: "Neve continua da %s (sud)",
    snowAt: "%s m: versante nord %s, versante sud %s",
    freshSnow: "Neve fresca",
    freshSnowAt: "Neve fresca a %s m",
    freshUnit: "cm in 24 h",
    observed: "osservata",
    forecast: "prevista",
    weather: "Meteo",
    sky: "Cielo",
    freezing: "Zero termico",
    rainSnow: "Pioggia-neve",
    wind: "Vento %s m",
    windLow: "Vento in basso",
    windHigh: "Vento in alto",
    speedUnit: "km/h",
    variable: "variabile",
    arrowNote: "freccia: direzione in cui soffia il vento",
    windFrom: {
      N: "vento da nord", NE: "vento da nord-est", E: "vento da est", SE: "vento da sud-est",
      S: "vento da sud", SW: "vento da sud-ovest", W: "vento da ovest", NW: "vento da nord-ovest",
    },
    windSpeed: "%s, %s km/h",
    windVariable: "vento variabile, %s km/h",
    stability: "Stabilità del manto nevoso",
    quality: "Qualità della neve",
    issued: "Emesso %s",
    source: "Météo-France",
    officialImage: "Immagine ufficiale del bollettino: %s",
    weatherKeys: {
      clear: "Sereno", few_clouds: "Poco nuvoloso", partly_cloudy: "Nuvoloso",
      mostly_cloudy: "Molto nuvoloso", overcast: "Coperto", hazy: "Velato",
      sea_of_clouds: "Mare di nubi", fog: "Nebbia", freezing_fog: "Nebbia gelata",
      light_rain: "Pioggia debole", heavy_rain: "Pioggia forte", rain_and_snow: "Pioggia e neve",
      freezing_rain: "Pioggia gelata", light_snow: "Neve debole", heavy_snow: "Neve forte",
      showers: "Rovesci", few_showers: "Rari rovesci", rain_and_snow_showers: "Rovesci misti",
      snow_showers: "Rovesci di neve", hail_showers: "Rovesci di grandine",
      thunderstorms: "Temporali", severe_thunderstorms: "Temporali forti",
      variable: "Variabile", mist_or_fog: "Foschia o nebbia", mist: "Foschia",
      dense_fog: "Nebbia fitta", dense_freezing_fog: "Nebbia gelata fitta",
      drizzle: "Pioviggine", freezing_drizzle: "Pioviggine gelata", rain: "Pioggia",
      moderate_rain: "Pioggia moderata", snow: "Neve", moderate_snow: "Neve moderata",
      few_showers_overcast: "Rari rovesci, cielo coperto",
      showers_overcast: "Rovesci, cielo coperto",
      rain_and_snow_showers_overcast: "Rovesci misti, cielo coperto",
      few_snow_showers: "Rari rovesci di neve",
      few_snow_showers_overcast: "Rari rovesci di neve, cielo coperto",
      snow_showers_overcast: "Rovesci di neve, cielo coperto",
      ice_pellet_showers: "Rovesci di graupel",
      possible_thunderstorms: "Possibili temporali",
      thundery_showers: "Rovesci temporaleschi",
      thunderstorms_with_rain: "Temporali con pioggia",
      thunderstorms_with_snow: "Temporali con neve",
      thunderstorms_with_hail: "Temporali con grandine",
      unknown: "—",
    },
    entities: "Sensori di pericolo dei massicci",
    entitiesHelper: "Con più massicci, la scheda mostra una linguetta per ciascuno, in questo ordine.",
    title: "Titolo (di default il nome del massiccio)",
    officialImages: "Immagini ufficiali al posto dei disegni",
    officialImagesHelper:
      "Le immagini del massiccio fornite dall'integrazione; resta il disegno dove manca "
      + "l'immagine.",
    expandTexts: "Stabilità e qualità espanse",
    multiColumns: "Più colonne quando la scheda è larga",
    blocks: "Blocchi mostrati",
    blocksHelper:
      "Trascinare per ordinare, × per nascondere, «Aggiungi» per ripristinare. "
      + "L'intestazione e gli avvisi restano in alto, l'emissione e la fonte in basso.",
    partsLegend: "Altri elementi",
    sectionNames: {
      warning: "Avviso di pericolo",
      risk: "Pittogramma e pendii",
      problems: "Problemi valanghivi e tendenza",
      activity: "Attività valanghiva",
      snow_cover: "Altezza neve",
      fresh_snow: "Neve fresca",
      weather: "Meteo",
      stability: "Stabilità",
      quality: "Qualità della neve",
      footer: "Ora di emissione e fonte",
    },
  },
  /* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ end of it */

  /* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ de: Deutsch
   * Only the translation into German writes between these comments.
   */
  de: {
    // Home Assistant has a single "de": standard spelling with "ß", not the Swiss "ss".
    cardName: "Karte Lawinen und Schnee (BERA)",
    cardDescription:
      "Lawinenbulletin (BERA) von Météo-France für ein Massiv: Gefahr, Hänge, "
      + "Lawinenprobleme, Schneehöhe, Neuschnee und Wetter.",
    loaded: "geladen",
    colon: ": ",
    dayOfMonth: "%s.",
    firstOfMonth: "1.",
    weekdaySeparator: ", ",
    noEntity: "Gib in der Kartenkonfiguration den Gefahrensensor mindestens eines Massivs an.",
    massifs: "Massive",
    massif: "Massiv",
    tabLabel: "%s, Gefahr %s, %s",
    tabMaxLabel: "%s, maximale Gefahr %s, %s",
    tabNotes: {
      missing: "Entität nicht gefunden",
      unavailable: "Bulletin nicht verfügbar",
      off_season: "kein Bulletin",
      unrecognized: "Sensor nicht erkannt",
      expired: "Bulletin abgelaufen",
    },
    missing:
      "Entität nicht gefunden: %s. Umbenannt oder deaktiviert? Wähle sie im Karteneditor "
      + "erneut aus.",
    unavailable: "Bulletin zurzeit nicht verfügbar.",
    missingData:
      "Einige Daten fehlen: Prüfe, ob die Entitäten des Massivs aktiviert und verfügbar sind.",
    integrationMissing:
      "Die Integration Météo-France Montagne (faizpuru), die die Daten liefert, ist nicht "
      + "installiert oder nicht eingerichtet. Die Karte benötigt Version %s oder neuer.",
    integrationOutdated:
      "Die Integration Météo-France Montagne ist zu alt: Die Karte benötigt Version %s oder "
      + "neuer.",
    noRiskSensor:
      "Kein Massiv gefunden: Füge eines in der Integration Météo-France Montagne hinzu und "
      + "prüfe, ob sein Lawinengefahrensensor aktiviert ist.",
    wrongSensor:
      "Wähle den Lawinengefahrensensor eines Massivs der Integration Météo-France Montagne.",
    integrationLink: "Zur Integration und ihrer Installation",
    offSeason:
      "Zurzeit kein Bulletin für dieses Massiv. Météo-France veröffentlicht das "
      + "Lawinenbulletin von Anfang November bis Mitte Juni, und nicht für jedes Massiv.",
    expiredSince: "Bulletin abgelaufen seit %s: zuletzt empfangene Daten",
    expiredNoDate: "Bulletin abgelaufen: zuletzt empfangene Daten",
    amended: "Geändert",
    riskFor: "Gefahr für %s",
    max: "max.",
    levels: { 1: "Gering", 2: "Mäßig", 3: "Erheblich", 4: "Groß", 5: "Sehr groß" },
    riskLabel: "Lawinengefahr %s",
    riskMaxLabel: "Maximale Lawinengefahr %s",
    scope: "Außerhalb markierter und geöffneter Pisten",
    warningHigh: "Warnung vor großer Lawinengefahr",
    warningVeryHigh: "Warnung vor sehr großer Lawinengefahr",
    problems: {
      new_snow: "Neuschnee",
      wind_slab: "Triebschnee",
      persistent_weak_layers: "Altschnee",
      wet_snow: "Nassschnee",
      gliding_snow: "Gleitschnee",
      no_distinct_avalanche_problem: "Kein ausgeprägtes Lawinenproblem",
    },
    problem: "Problem %s",
    problemsLabel: "Lawinenprobleme",
    trend: "Tendenz %s",
    trendLevel: "Maximale Gefahr %s",
    trendMore: "Weiterlesen",
    trendLess: "Weniger anzeigen",
    frenchText: "Bulletintext auf Französisch (Météo-France)",
    quote: "„%s“",
    duringDay: "im Tagesverlauf",
    evolvingTo: "wechselnd auf %s",
    above: "oberhalb von %s m",
    below: "unterhalb von %s m",
    zones: { east: "im Osten", west: "im Westen", north: "im Norden", south: "im Süden", all: "" },
    zoneLetters: { east: "O", west: "W", north: "N", south: "S" },
    zoneRaw: "Zone „%s“",
    riskIn: "Gefahr %s",
    aspects: {
      N: "Nord", NE: "Nordost", E: "Ost", SE: "Südost",
      S: "Süd", SW: "Südwest", W: "West", NW: "Nordwest",
    },
    aspectLetters: { N: "N", NE: "NO", E: "O", SE: "SO", S: "S", SW: "SW", W: "W", NW: "NW" },
    slopes: "Am stärksten gefährdete Hänge: %s",
    allSlopes: "alle Expositionen",
    allShort: "alle",
    noSlopes: "Keine besondere Exposition",
    natural: "Spontane Lawinen",
    accidental: "Auslösung durch Skifahrer",
    snow: "Schnee",
    snowCover: "Schneehöhe",
    cm: "cm",
    north: "Nordhang",
    south: "Südhang",
    limitBoth: "Geschlossene Schneedecke ab %s (Nord) und %s (Süd)",
    limitNorth: "Geschlossene Schneedecke ab %s (Nord)",
    limitSouth: "Geschlossene Schneedecke ab %s (Süd)",
    snowAt: "%s m: Nordhang %s, Südhang %s",
    freshSnow: "Neuschnee",
    freshSnowAt: "Neuschnee auf %s m",
    freshUnit: "cm in 24 h",
    observed: "beobachtet",
    forecast: "Prognose",
    weather: "Wetter",
    sky: "Himmel",
    freezing: "Nullgradgrenze",
    rainSnow: "Schneefallgrenze",
    wind: "Wind %s m",
    windLow: "Wind unten",
    windHigh: "Wind oben",
    speedUnit: "km/h",
    variable: "wechselnd",
    arrowNote: "Pfeil: wohin der Wind weht",
    windFrom: {
      N: "Nordwind", NE: "Nordostwind", E: "Ostwind", SE: "Südostwind",
      S: "Südwind", SW: "Südwestwind", W: "Westwind", NW: "Nordwestwind",
    },
    windSpeed: "%s, %s km/h",
    windVariable: "wechselnder Wind, %s km/h",
    stability: "Stabilität der Schneedecke",
    quality: "Schneequalität",
    issued: "Erstellt: %s",
    source: "Météo-France",
    officialImage: "Offizielles Bild des Bulletins: %s",
    // Soft hyphens: where a compound may break in a narrow column of the table.
    weatherKeys: {
      clear: "Klar", few_clouds: "Leicht bewölkt", partly_cloudy: "Bewölkt",
      mostly_cloudy: "Stark bewölkt", overcast: "Bedeckt", hazy: "Dunstig",
      sea_of_clouds: "Wolken­meer", fog: "Nebel", freezing_fog: "Gefrie­render Nebel",
      light_rain: "Leichter Regen", heavy_rain: "Starker Regen", rain_and_snow: "Schnee­regen",
      freezing_rain: "Gefrie­render Regen", light_snow: "Leichter Schnee­fall",
      heavy_snow: "Starker Schnee­fall",
      showers: "Schauer", few_showers: "Verein­zelte Schauer",
      rain_and_snow_showers: "Schnee­regen­schauer",
      snow_showers: "Schnee­schauer", hail_showers: "Hagel­schauer",
      thunderstorms: "Gewitter", severe_thunderstorms: "Schwere Gewitter",
      variable: "Wechsel­haft", mist_or_fog: "Dunst oder Nebel", mist: "Dunst",
      dense_fog: "Dichter Nebel", dense_freezing_fog: "Dichter gefrie­render Nebel",
      drizzle: "Niesel­regen", freezing_drizzle: "Gefrie­render Niesel­regen",
      rain: "Regen", moderate_rain: "Mäßiger Regen", snow: "Schnee­fall",
      moderate_snow: "Mäßiger Schnee­fall",
      few_showers_overcast: "Verein­zelte Schauer, bedeckt",
      showers_overcast: "Schauer, bedeckt",
      rain_and_snow_showers_overcast: "Schnee­regen­schauer, bedeckt",
      few_snow_showers: "Verein­zelte Schnee­schauer",
      few_snow_showers_overcast: "Verein­zelte Schnee­schauer, bedeckt",
      snow_showers_overcast: "Schnee­schauer, bedeckt",
      ice_pellet_showers: "Graupel­schauer", possible_thunderstorms: "Gewitter möglich",
      thundery_showers: "Gewitter­schauer", thunderstorms_with_rain: "Gewitter mit Regen",
      thunderstorms_with_snow: "Gewitter mit Schnee­fall",
      thunderstorms_with_hail: "Gewitter mit Hagel",
      unknown: "—",
    },
    entities: "Gefahrensensoren der Massive",
    entitiesHelper: "Bei mehreren Massiven zeigt die Karte für jedes einen Reiter, in dieser Reihenfolge.",
    title: "Titel (standardmäßig der Name des Massivs)",
    officialImages: "Offizielle Bilder statt Zeichnungen",
    officialImagesHelper:
      "Die Bilder des Massivs aus der Integration; fehlt ein Bild, bleibt die Zeichnung.",
    expandTexts: "Stabilität und Qualität aufgeklappt",
    multiColumns: "Mehrere Spalten, wenn die Karte breit ist",
    blocks: "Angezeigte Blöcke",
    blocksHelper:
      "Zum Ordnen ziehen, mit × ausblenden, mit „Hinzufügen“ zurückholen. "
      + "Kopfzeile und Warnungen bleiben oben, Ausgabezeit und Quelle unten.",
    partsLegend: "Weitere Elemente",
    sectionNames: {
      warning: "Gefahrenwarnung",
      risk: "Piktogramm und Hänge",
      problems: "Lawinenprobleme und Tendenz",
      activity: "Lawinenaktivität",
      snow_cover: "Schneehöhe",
      fresh_snow: "Neuschnee",
      weather: "Wetter",
      stability: "Stabilität",
      quality: "Schneequalität",
      footer: "Erstellung und Quelle",
    },
  },
  /* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ end of de */

  /* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ es: Español
   * Only the translation into Spanish writes between these comments.
   */
  es: {
    cardName: "Tarjeta de aludes y nieve (BERA)",
    cardDescription:
      "Boletín de peligro de aludes de Météo-France (BERA) de un macizo: peligro, laderas, "
      + "problemas de aludes, espesor de nieve, nieve reciente y tiempo.",
    loaded: "cargada",
    colon: ": ",
    dayOfMonth: "%s",
    firstOfMonth: "1",
    weekdaySeparator: " ",
    noEntity: "Indica el sensor de peligro de al menos un macizo en la configuración de la tarjeta.",
    massifs: "Macizos",
    massif: "Macizo",
    tabLabel: "%s, peligro %s, %s",
    tabMaxLabel: "%s, peligro máximo %s, %s",
    tabNotes: {
      missing: "entidad no encontrada",
      unavailable: "boletín no disponible",
      off_season: "sin boletín",
      unrecognized: "sensor no reconocido",
      expired: "boletín caducado",
    },
    missing:
      "Entidad no encontrada: %s. ¿Se ha renombrado o desactivado? Vuelve a elegirla en el "
      + "editor de la tarjeta.",
    unavailable: "Boletín no disponible por ahora.",
    missingData:
      "Faltan algunos datos: comprueba que las entidades del macizo estén activadas y "
      + "disponibles.",
    integrationMissing:
      "La integración Météo-France Montagne (faizpuru), que proporciona los datos, no está "
      + "instalada o no está configurada. La tarjeta necesita la versión %s o posterior.",
    integrationOutdated:
      "La integración Météo-France Montagne es demasiado antigua: la tarjeta necesita la "
      + "versión %s o posterior.",
    noRiskSensor:
      "No se ha encontrado ningún macizo: añade uno en la integración Météo-France Montagne "
      + "y comprueba que su sensor de peligro de aludes esté activado.",
    wrongSensor:
      "Elige el sensor de peligro de aludes de un macizo de la integración Météo-France "
      + "Montagne.",
    integrationLink: "Ver la integración y su instalación",
    offSeason:
      "No hay boletín para este macizo en este momento. Météo-France publica el boletín de "
      + "aludes desde principios de noviembre hasta mediados de junio, y no para todos los "
      + "macizos.",
    expiredSince: "Boletín caducado desde el %s: últimos datos recibidos",
    expiredNoDate: "Boletín caducado: últimos datos recibidos",
    amended: "Corregido",
    riskFor: "Peligro para el %s",
    max: "máx.",
    levels: { 1: "Débil", 2: "Limitado", 3: "Notable", 4: "Fuerte", 5: "Muy fuerte" },
    riskLabel: "Peligro de aludes %s",
    riskMaxLabel: "Peligro de aludes máximo %s",
    scope: "Fuera de las pistas balizadas y abiertas",
    warningHigh: "Aviso de peligro de aludes fuerte",
    warningVeryHigh: "Aviso de peligro de aludes muy fuerte",
    problems: {
      new_snow: "Nieve reciente",
      wind_slab: "Placas de viento",
      persistent_weak_layers: "Capas débiles persistentes",
      wet_snow: "Nieve húmeda",
      gliding_snow: "Deslizamientos basales",
      no_distinct_avalanche_problem: "Problema de alud no diferenciado",
    },
    problem: "Problema %s",
    problemsLabel: "Problemas de aludes",
    trend: "Evolución %s",
    trendLevel: "Peligro máximo %s",
    trendMore: "Leer más",
    trendLess: "Mostrar menos",
    frenchText: "Texto del boletín en francés (Météo-France)",
    quote: "«%s»",
    duringDay: "a lo largo del día",
    evolvingTo: "pasando a %s",
    above: "por encima de %s m",
    below: "por debajo de %s m",
    zones: { east: "en el este", west: "en el oeste", north: "en el norte", south: "en el sur", all: "" },
    zoneLetters: { east: "E", west: "O", north: "N", south: "S" },
    zoneRaw: "zona «%s»",
    riskIn: "Peligro %s",
    aspects: {
      N: "norte", NE: "noreste", E: "este", SE: "sureste",
      S: "sur", SW: "suroeste", W: "oeste", NW: "noroeste",
    },
    aspectLetters: { N: "N", NE: "NE", E: "E", SE: "SE", S: "S", SW: "SO", W: "O", NW: "NO" },
    slopes: "Laderas más expuestas: %s",
    allSlopes: "todas las orientaciones",
    allShort: "todas",
    noSlopes: "Ninguna orientación en particular",
    natural: "Aludes naturales",
    accidental: "Provocados por esquiadores",
    snow: "Nieve",
    snowCover: "Espesor de nieve",
    cm: "cm",
    north: "Vertiente norte",
    south: "Vertiente sur",
    limitBoth: "Nieve continua desde %s (norte) y %s (sur)",
    limitNorth: "Nieve continua desde %s (norte)",
    limitSouth: "Nieve continua desde %s (sur)",
    snowAt: "%s m: vertiente norte %s, vertiente sur %s",
    freshSnow: "Nieve reciente",
    freshSnowAt: "Nieve reciente a %s m",
    freshUnit: "cm en 24 h",
    observed: "observada",
    forecast: "prevista",
    weather: "Tiempo",
    sky: "Cielo",
    freezing: "Iso 0 °C",
    rainSnow: "Cota de nieve",
    wind: "Viento %s m",
    windLow: "Viento abajo",
    windHigh: "Viento arriba",
    speedUnit: "km/h",
    variable: "variable",
    arrowNote: "flecha: hacia dónde sopla el viento",
    windFrom: {
      N: "viento del norte", NE: "viento del noreste", E: "viento del este", SE: "viento del sureste",
      S: "viento del sur", SW: "viento del suroeste", W: "viento del oeste", NW: "viento del noroeste",
    },
    windSpeed: "%s, %s km/h",
    windVariable: "viento variable, %s km/h",
    stability: "Estabilidad del manto nivoso",
    quality: "Calidad de la nieve",
    issued: "Emitido: %s",
    source: "Météo-France",
    officialImage: "Imagen oficial del boletín: %s",
    weatherKeys: {
      clear: "Raso", few_clouds: "Poco nuboso", partly_cloudy: "Nuboso",
      mostly_cloudy: "Muy nuboso", overcast: "Cubierto", hazy: "Nubes altas",
      sea_of_clouds: "Mar de nubes", fog: "Niebla", freezing_fog: "Niebla engelante",
      light_rain: "Lluvia débil", heavy_rain: "Lluvia fuerte", rain_and_snow: "Lluvia y nieve",
      freezing_rain: "Lluvia engelante", light_snow: "Nevada débil", heavy_snow: "Nevada fuerte",
      showers: "Chubascos", few_showers: "Chubascos aislados", rain_and_snow_showers: "Chubascos mixtos",
      snow_showers: "Chubascos de nieve", hail_showers: "Chubascos de granizo",
      thunderstorms: "Tormentas", severe_thunderstorms: "Tormentas fuertes",
      variable: "Variable", mist_or_fog: "Neblina o niebla", mist: "Neblina",
      dense_fog: "Niebla densa", dense_freezing_fog: "Niebla engelante densa",
      drizzle: "Llovizna", freezing_drizzle: "Llovizna engelante", rain: "Lluvia",
      moderate_rain: "Lluvia moderada", snow: "Nevada", moderate_snow: "Nevada moderada",
      few_showers_overcast: "Chubascos aislados, cielo cubierto",
      showers_overcast: "Chubascos, cielo cubierto",
      rain_and_snow_showers_overcast: "Chubascos mixtos, cielo cubierto",
      few_snow_showers: "Chubascos de nieve aislados",
      few_snow_showers_overcast: "Chubascos de nieve aislados, cielo cubierto",
      snow_showers_overcast: "Chubascos de nieve, cielo cubierto",
      ice_pellet_showers: "Chubascos de granizo menudo",
      possible_thunderstorms: "Posibles tormentas",
      thundery_showers: "Chubascos tormentosos",
      thunderstorms_with_rain: "Tormentas con lluvia",
      thunderstorms_with_snow: "Tormentas con nieve",
      thunderstorms_with_hail: "Tormentas con granizo",
      unknown: "—",
    },
    entities: "Sensores de peligro de los macizos",
    entitiesHelper: "Con varios macizos, la tarjeta muestra una pestaña para cada uno, en este orden.",
    title: "Título (por defecto, el nombre del macizo)",
    officialImages: "Imágenes oficiales en lugar de los dibujos",
    officialImagesHelper:
      "Las imágenes del macizo que ofrece la integración; donde falte una imagen, se "
      + "mantiene el dibujo.",
    expandTexts: "Estabilidad y calidad desplegadas",
    multiColumns: "Varias columnas cuando la tarjeta es ancha",
    blocks: "Bloques mostrados",
    blocksHelper:
      "Arrastrar para ordenar, × para ocultar, «Añadir» para recuperar. "
      + "La cabecera y los avisos quedan arriba; la emisión y la fuente, abajo.",
    partsLegend: "Otros elementos",
    sectionNames: {
      warning: "Aviso de peligro",
      risk: "Pictograma y laderas",
      problems: "Problemas de aludes y evolución",
      activity: "Actividad de aludes",
      snow_cover: "Espesor de nieve",
      fresh_snow: "Nieve reciente",
      weather: "Tiempo",
      stability: "Estabilidad",
      quality: "Calidad de la nieve",
      footer: "Hora de emisión y fuente",
    },
  },
  /* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ end of es */

  /* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ ca: Català
   * Only the translation into Catalan writes between these comments.
   */
  ca: {
    cardName: "Targeta d'allaus i neu (BERA)",
    cardDescription:
      "Butlletí de perill d'allaus (BERA) d'un massís, de Météo-France: perill, vessants, "
      + "problemes d'allaus, gruix de neu, neu recent i temps.",
    loaded: "carregada",
    colon: ": ",
    dayOfMonth: "%s",
    firstOfMonth: "1",
    weekdaySeparator: " ",
    noEntity: "Indica el sensor de perill d'almenys un massís a la configuració de la targeta.",
    massifs: "Massissos",
    massif: "Massís",
    tabLabel: "%s, perill %s, %s",
    tabMaxLabel: "%s, perill màxim %s, %s",
    tabNotes: {
      missing: "entitat no trobada",
      unavailable: "butlletí no disponible",
      off_season: "sense butlletí",
      unrecognized: "sensor no reconegut",
      expired: "butlletí caducat",
    },
    missing:
      "No s'ha trobat l'entitat: %s. S'ha reanomenat o desactivat? Torna-la a triar a "
      + "l'editor de la targeta.",
    unavailable: "Butlletí no disponible de moment.",
    missingData:
      "Falten algunes dades: comprova que les entitats del massís estiguin activades i "
      + "disponibles.",
    integrationMissing:
      "La integració Météo-France Montagne (faizpuru), que proporciona les dades, no està "
      + "instal·lada o no està configurada. La targeta necessita la versió %s o posterior.",
    integrationOutdated:
      "La integració Météo-France Montagne és massa antiga: la targeta necessita la versió "
      + "%s o posterior.",
    noRiskSensor:
      "No s'ha trobat cap massís: afegeix-ne un a la integració Météo-France Montagne i "
      + "comprova que el seu sensor de perill d'allaus estigui activat.",
    wrongSensor:
      "Tria el sensor de perill d'allaus d'un massís de la integració Météo-France Montagne.",
    integrationLink: "Mostra la integració i com instal·lar-la",
    offSeason:
      "Ara mateix no hi ha butlletí per a aquest massís. Météo-France publica el butlletí "
      + "d'allaus des de principis de novembre fins a mitjan juny, i no per a tots els "
      + "massissos.",
    expiredSince: "Butlletí caducat des de %s: últimes dades rebudes",
    expiredNoDate: "Butlletí caducat: últimes dades rebudes",
    amended: "Rectificat",
    riskFor: "Perill per a %s",
    max: "màx.",
    levels: { 1: "Feble", 2: "Moderat", 3: "Marcat", 4: "Fort", 5: "Molt fort" },
    riskLabel: "Perill d'allaus %s",
    riskMaxLabel: "Perill d'allaus màxim %s",
    scope: "Fora de les pistes abalisades i obertes",
    warningHigh: "Avís de fort perill d'allaus",
    warningVeryHigh: "Avís de perill d'allaus molt fort",
    problems: {
      new_snow: "Neu recent",
      wind_slab: "Plaques de vent",
      persistent_weak_layers: "Capes febles persistents",
      wet_snow: "Neu humida",
      gliding_snow: "Lliscaments basals",
      no_distinct_avalanche_problem: "Problema d'allau no identificat",
    },
    problem: "Problema %s",
    problemsLabel: "Problemes típics d'allaus",
    trend: "Tendència %s",
    trendLevel: "Perill màxim %s",
    trendMore: "Llegeix-ne més",
    trendLess: "Mostra'n menys",
    frenchText: "Text del butlletí en francès (Météo-France)",
    quote: "«%s»",
    duringDay: "en el transcurs del dia",
    evolvingTo: "evolucionant a %s",
    above: "per sobre de %s m",
    below: "per sota de %s m",
    zones: { east: "a l'est", west: "a l'oest", north: "al nord", south: "al sud", all: "" },
    zoneLetters: { east: "E", west: "O", north: "N", south: "S" },
    zoneRaw: "zona «%s»",
    riskIn: "Perill %s",
    aspects: {
      N: "nord", NE: "nord-est", E: "est", SE: "sud-est",
      S: "sud", SW: "sud-oest", W: "oest", NW: "nord-oest",
    },
    aspectLetters: { N: "N", NE: "NE", E: "E", SE: "SE", S: "S", SW: "SO", W: "O", NW: "NO" },
    slopes: "Vessants més exposats: %s",
    allSlopes: "totes les orientacions",
    allShort: "tots",
    noSlopes: "Cap orientació en particular",
    natural: "Allaus naturals",
    accidental: "Allaus accidentals",
    snow: "Neu",
    snowCover: "Gruix de neu",
    cm: "cm",
    north: "Vessant nord",
    south: "Vessant sud",
    limitBoth: "Neu contínua a partir de %s (nord) i %s (sud)",
    limitNorth: "Neu contínua a partir de %s (nord)",
    limitSouth: "Neu contínua a partir de %s (sud)",
    snowAt: "%s m: vessant nord %s, vessant sud %s",
    freshSnow: "Neu recent",
    freshSnowAt: "Neu recent a %s m",
    freshUnit: "cm en 24 h",
    observed: "observada",
    forecast: "prevista",
    weather: "Temps",
    sky: "Cel",
    freezing: "Iso 0 °C",
    rainSnow: "Cota de neu",
    wind: "Vent %s m",
    windLow: "Vent baix",
    windHigh: "Vent alt",
    speedUnit: "km/h",
    variable: "variable",
    arrowNote: "fletxa: cap on bufa el vent",
    windFrom: {
      N: "vent del nord", NE: "vent del nord-est", E: "vent de l'est", SE: "vent del sud-est",
      S: "vent del sud", SW: "vent del sud-oest", W: "vent de l'oest", NW: "vent del nord-oest",
    },
    windSpeed: "%s, %s km/h",
    windVariable: "vent variable, %s km/h",
    stability: "Estabilitat del mantell nival",
    quality: "Qualitat de la neu",
    issued: "Emès %s",
    source: "Météo-France",
    officialImage: "Imatge oficial del butlletí: %s",
    weatherKeys: {
      clear: "Serè", few_clouds: "Poc ennuvolat", partly_cloudy: "Ennuvolat",
      mostly_cloudy: "Molt ennuvolat", overcast: "Cobert", hazy: "Cel velat",
      sea_of_clouds: "Mar de núvols", fog: "Boira", freezing_fog: "Boira gebradora",
      light_rain: "Pluja feble", heavy_rain: "Pluja forta", rain_and_snow: "Pluja i neu",
      freezing_rain: "Pluja gelant", light_snow: "Nevada feble", heavy_snow: "Nevada forta",
      showers: "Ruixats", few_showers: "Ruixats aïllats", rain_and_snow_showers: "Ruixats mixtos",
      snow_showers: "Ruixats de neu", hail_showers: "Ruixats de calamarsa",
      thunderstorms: "Tempestes", severe_thunderstorms: "Tempestes fortes",
      variable: "Variable", mist_or_fog: "Boirina o boira", mist: "Boirina",
      dense_fog: "Boira densa", dense_freezing_fog: "Boira gebradora densa",
      drizzle: "Plugim", freezing_drizzle: "Plugim gelant", rain: "Pluja",
      moderate_rain: "Pluja moderada", snow: "Nevada", moderate_snow: "Nevada moderada",
      few_showers_overcast: "Ruixats aïllats, cel cobert",
      showers_overcast: "Ruixats, cel cobert",
      rain_and_snow_showers_overcast: "Ruixats mixtos, cel cobert",
      few_snow_showers: "Ruixats de neu aïllats",
      few_snow_showers_overcast: "Ruixats de neu aïllats, cel cobert",
      snow_showers_overcast: "Ruixats de neu, cel cobert",
      ice_pellet_showers: "Ruixats de calamarsa petita",
      possible_thunderstorms: "Possibles tempestes",
      thundery_showers: "Ruixats amb tempesta",
      thunderstorms_with_rain: "Tempestes amb pluja",
      thunderstorms_with_snow: "Tempestes amb neu",
      thunderstorms_with_hail: "Tempestes amb calamarsa",
      unknown: "—",
    },
    entities: "Sensors de perill dels massissos",
    entitiesHelper: "Amb diversos massissos, la targeta mostra una pestanya per a cadascun, en aquest ordre.",
    title: "Títol (per defecte, el nom del massís)",
    officialImages: "Imatges oficials en lloc dels dibuixos",
    officialImagesHelper:
      "Les imatges del massís que ofereix la integració; on falti una imatge, es manté el "
      + "dibuix.",
    expandTexts: "Estabilitat i qualitat desplegades",
    multiColumns: "Diverses columnes quan la targeta és ampla",
    blocks: "Blocs mostrats",
    blocksHelper:
      "Arrossegueu per ordenar, × per amagar, «Afegeix» per recuperar. "
      + "La capçalera i els avisos queden a dalt; l'emissió i la font, a baix.",
    partsLegend: "Altres elements",
    sectionNames: {
      warning: "Avís de perill",
      risk: "Pictograma i vessants",
      problems: "Problemes d'allaus i tendència",
      activity: "Activitat d'allaus",
      snow_cover: "Gruix de neu",
      fresh_snow: "Neu recent",
      weather: "Temps",
      stability: "Estabilitat",
      quality: "Qualitat de la neu",
      footer: "Emissió i font",
    },
  },
  /* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ end of ca */

  /* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ pt: Português
   * Only the translation into Portuguese writes between these comments.
   */
  pt: {
    cardName: "Cartão de avalanches e neve (BERA)",
    cardDescription:
      "Boletim de avalanches (BERA) da Météo-France de um maciço: perigo, vertentes, "
      + "problemas de avalanche, altura da neve, neve recente e meteorologia.",
    loaded: "carregado",
    colon: ": ",
    dayOfMonth: "%s",
    firstOfMonth: "1",
    weekdaySeparator: " ",
    noEntity: "Indique o sensor de perigo de pelo menos um maciço na configuração do cartão.",
    massifs: "Maciços",
    massif: "Maciço",
    tabLabel: "%s, perigo %s, %s",
    tabMaxLabel: "%s, perigo máximo %s, %s",
    tabNotes: {
      missing: "entidade não encontrada",
      unavailable: "boletim indisponível",
      off_season: "sem boletim",
      unrecognized: "sensor não reconhecido",
      expired: "boletim expirado",
    },
    missing:
      "Entidade não encontrada: %s. Foi renomeada ou desativada? Volte a escolhê-la no "
      + "editor do cartão.",
    unavailable: "Boletim indisponível de momento.",
    missingData:
      "Faltam alguns dados: verifique se as entidades do maciço estão ativadas e disponíveis.",
    integrationMissing:
      "A integração Météo-France Montagne (faizpuru), que fornece os dados, não está "
      + "instalada ou não está configurada. O cartão requer a versão %s ou posterior.",
    integrationOutdated:
      "A integração Météo-France Montagne é demasiado antiga: o cartão requer a versão %s ou "
      + "posterior.",
    noRiskSensor:
      "Nenhum maciço encontrado: adicione um na integração Météo-France Montagne e verifique "
      + "se o respetivo sensor de perigo de avalanche está ativado.",
    wrongSensor:
      "Escolha o sensor de perigo de avalanche de um maciço da integração Météo-France "
      + "Montagne.",
    integrationLink: "Ver a integração e a sua instalação",
    offSeason:
      "De momento não há boletim para este maciço. A Météo-France publica o boletim de "
      + "avalanches do início de novembro a meados de junho, e não para todos os maciços.",
    expiredSince: "Boletim expirado desde %s: últimos dados recebidos",
    expiredNoDate: "Boletim expirado: últimos dados recebidos",
    amended: "Alterado",
    riskFor: "Perigo para %s",
    max: "máx.",
    levels: { 1: "Fraco", 2: "Moderado", 3: "Considerável", 4: "Forte", 5: "Muito forte" },
    riskLabel: "Perigo de avalanche %s",
    riskMaxLabel: "Perigo máximo de avalanche %s",
    scope: "Fora das pistas balizadas e abertas",
    warningHigh: "Aviso de forte perigo de avalanche",
    warningVeryHigh: "Aviso de perigo muito forte de avalanche",
    problems: {
      new_snow: "Neve recente",
      wind_slab: "Placas de vento",
      persistent_weak_layers: "Camadas frágeis persistentes",
      wet_snow: "Neve húmida",
      gliding_snow: "Deslizamento basal",
      no_distinct_avalanche_problem: "Sem problema de avalanche distinto",
    },
    problem: "Problema %s",
    problemsLabel: "Problemas de avalanche",
    trend: "Tendência %s",
    trendLevel: "Perigo máximo %s",
    trendMore: "Ler mais",
    trendLess: "Mostrar menos",
    frenchText: "Texto do boletim em francês (Météo-France)",
    quote: "«%s»",
    duringDay: "ao longo do dia",
    evolvingTo: "a evoluir para %s",
    above: "acima de %s m",
    below: "abaixo de %s m",
    zones: { east: "a este", west: "a oeste", north: "a norte", south: "a sul", all: "" },
    zoneLetters: { east: "E", west: "O", north: "N", south: "S" },
    zoneRaw: "zona «%s»",
    riskIn: "Perigo %s",
    aspects: {
      N: "norte", NE: "nordeste", E: "este", SE: "sudeste",
      S: "sul", SW: "sudoeste", W: "oeste", NW: "noroeste",
    },
    aspectLetters: { N: "N", NE: "NE", E: "E", SE: "SE", S: "S", SW: "SO", W: "O", NW: "NO" },
    slopes: "Vertentes mais expostas: %s",
    allSlopes: "todas as orientações",
    allShort: "todas",
    noSlopes: "Sem orientação específica",
    natural: "Avalanches naturais",
    accidental: "Provocadas por esquiadores",
    snow: "Neve",
    snowCover: "Altura da neve",
    cm: "cm",
    north: "Vertente norte",
    south: "Vertente sul",
    limitBoth: "Neve contínua a partir de %s (norte) e %s (sul)",
    limitNorth: "Neve contínua a partir de %s (norte)",
    limitSouth: "Neve contínua a partir de %s (sul)",
    snowAt: "%s m: vertente norte %s, vertente sul %s",
    freshSnow: "Neve recente",
    freshSnowAt: "Neve recente a %s m",
    freshUnit: "cm em 24 h",
    observed: "observada",
    forecast: "prevista",
    weather: "Meteorologia",
    sky: "Tempo",
    freezing: "Iso 0 °C",
    rainSnow: "Chuva-neve",
    wind: "Vento %s m",
    windLow: "Vento baixo",
    windHigh: "Vento alto",
    speedUnit: "km/h",
    variable: "variável",
    arrowNote: "seta: para onde sopra o vento",
    windFrom: {
      N: "vento de norte", NE: "vento de nordeste", E: "vento de este", SE: "vento de sudeste",
      S: "vento de sul", SW: "vento de sudoeste", W: "vento de oeste", NW: "vento de noroeste",
    },
    windSpeed: "%s, %s km/h",
    windVariable: "vento variável, %s km/h",
    stability: "Estabilidade do manto de neve",
    quality: "Qualidade da neve",
    issued: "Emitido %s",
    source: "Météo-France",
    officialImage: "Imagem oficial do boletim: %s",
    weatherKeys: {
      clear: "Limpo", few_clouds: "Pouco nublado", partly_cloudy: "Nublado",
      mostly_cloudy: "Muito nublado", overcast: "Encoberto", hazy: "Céu velado",
      sea_of_clouds: "Mar de nuvens", fog: "Nevoeiro", freezing_fog: "Nevoeiro gelado",
      light_rain: "Chuva fraca", heavy_rain: "Chuva forte", rain_and_snow: "Chuva e neve",
      freezing_rain: "Chuva gelada", light_snow: "Neve fraca", heavy_snow: "Neve forte",
      showers: "Aguaceiros", few_showers: "Aguaceiros raros", rain_and_snow_showers: "Aguaceiros mistos",
      snow_showers: "Aguaceiros de neve", hail_showers: "Aguaceiros de granizo",
      thunderstorms: "Trovoadas", severe_thunderstorms: "Trovoadas fortes",
      variable: "Variável", mist_or_fog: "Neblina ou nevoeiro", mist: "Neblina",
      dense_fog: "Nevoeiro denso", dense_freezing_fog: "Nevoeiro gelado denso",
      drizzle: "Chuvisco", freezing_drizzle: "Chuvisco gelado", rain: "Chuva",
      moderate_rain: "Chuva moderada", snow: "Neve", moderate_snow: "Neve moderada",
      few_showers_overcast: "Aguaceiros raros, céu encoberto",
      showers_overcast: "Aguaceiros, céu encoberto",
      rain_and_snow_showers_overcast: "Aguaceiros mistos, céu encoberto",
      few_snow_showers: "Aguaceiros de neve raros",
      few_snow_showers_overcast: "Aguaceiros de neve raros, céu encoberto",
      snow_showers_overcast: "Aguaceiros de neve, céu encoberto",
      ice_pellet_showers: "Aguaceiros de granizo miúdo",
      possible_thunderstorms: "Trovoadas possíveis",
      thundery_showers: "Aguaceiros com trovoada",
      thunderstorms_with_rain: "Trovoadas com chuva",
      thunderstorms_with_snow: "Trovoadas com neve",
      thunderstorms_with_hail: "Trovoadas com granizo",
      unknown: "—",
    },
    entities: "Sensores de perigo dos maciços",
    entitiesHelper: "Com vários maciços, o cartão mostra um separador para cada um, por esta ordem.",
    title: "Título (por omissão, o nome do maciço)",
    officialImages: "Imagens oficiais em vez dos desenhos",
    officialImagesHelper:
      "As imagens do maciço fornecidas pela integração; onde faltar uma imagem, mantém-se o "
      + "desenho.",
    expandTexts: "Estabilidade e qualidade expandidas",
    multiColumns: "Várias colunas quando o cartão é largo",
    blocks: "Blocos apresentados",
    blocksHelper:
      "Arrastar para ordenar, × para ocultar, «Adicionar» para repor. "
      + "O cabeçalho e os avisos ficam em cima; a emissão e a fonte, em baixo.",
    partsLegend: "Outros elementos",
    sectionNames: {
      warning: "Aviso de perigo",
      risk: "Pictograma e vertentes",
      problems: "Problemas de avalanche e tendência",
      activity: "Atividade de avalanches",
      snow_cover: "Altura da neve",
      fresh_snow: "Neve recente",
      weather: "Meteorologia",
      stability: "Estabilidade",
      quality: "Qualidade da neve",
      footer: "Emissão e fonte",
    },
  },
  /* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ end of pt */
};

/** Where the language is looked for, in order: Home Assistant's, then the
 * browser's, which alone exists before `hass` (the card picker speaks before
 * any state is known). */
const languageSources = (hass) => [
  ["hass.locale.language", hass?.locale?.language],
  ["hass.language", hass?.language],
  ["hass.selectedLanguage", hass?.selectedLanguage],
  ["navigator.language", navigator.language],
];

/** The language of the texts and dates: the first one found, without its
 * region ("fr-CA" is "fr"); English when the card does not speak it. */
const language = (hass) => {
  const found = languageSources(hass).find(([, value]) => value)?.[1];
  const code = String(found || "").split("-")[0].toLowerCase();
  return Object.hasOwn(WORDS, code) && Object.keys(WORDS[code]).length ? code : "en";
};

/** The words of `reference`, each replaced by that of `own` where it has one,
 * down to the last nested key. */
const withFallback = (own, reference) =>
  Object.fromEntries(
    Object.entries(reference).map(([key, value]) => [
      key,
      typeof value === "object" ? withFallback(own?.[key], value) : own?.[key] ?? value,
    ])
  );

const words = (hass) => withFallback(WORDS[language(hass)], WORDS.en);

const consoleBadge = (message) =>
  console.info(
    `%c MÉTÉO-FRANCE-MONTAGNE-CARD ${CARD_VERSION} %c ${message} `,
    "color:#1A1A1A;background:#FF9900;font-weight:700",
    "color:#FF9900;background:transparent"
  );

// The languages already told in the console, once each.
const toldLanguages = new Set();

/** The language chosen and what it was chosen from, to check in the console
 * why a card speaks one language or another. */
const tellLanguage = (hass) => {
  const chosen = language(hass);
  if (toldLanguages.has(chosen)) return;
  toldLanguages.add(chosen);
  const received = languageSources(hass)
    .map(([source, value]) => `${source}=${value || "-"}`)
    .join(", ");
  consoleBadge(`lang ${chosen} (${received})`);
};

/** `%s` placeholders, in order. */
const fill = (template, ...values) => {
  let index = 0;
  return template.replace(/%s/g, () => String(values[index++] ?? ""));
};

const escapeHtml = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]
  );

/** A finite number, or null: attributes are data, never trusted as markup. */
const num = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

/** A danger level of the scale, or null. */
const level = (value) => {
  const number = num(value);
  return number !== null && number >= 1 && number <= 5 ? Math.round(number) : null;
};

const fireEvent = (node, type, detail = {}) => {
  const event = new Event(type, { bubbles: true, cancelable: false, composed: true });
  event.detail = detail;
  node.dispatchEvent(event);
};

const toDate = (value) => {
  if (!value) return null;
  const moment = new Date(value);
  return Number.isNaN(moment.getTime()) ? null : moment;
};

/** Parts of a moment in Paris time, in the language of the interface. */
const parts = (hass, value, options) => {
  const moment = toDate(value);
  if (!moment) return null;
  const formatter = new Intl.DateTimeFormat(language(hass), {
    timeZone: TIME_ZONE,
    ...options,
  });
  return Object.fromEntries(formatter.formatToParts(moment).map((p) => [p.type, p.value]));
};

const capitalize = (text) => (text ? text[0].toUpperCase() + text.slice(1) : "");
// "lun." → "lun": the mockup's day labels carry no full stop.
const bare = (text) => String(text || "").replace(/\.$/, "");

/** The day of the month as written in a date. */
const dayNumber = (hass, day) => {
  const t = words(hass);
  return day === "1" ? t.firstOfMonth : fill(t.dayOfMonth, day);
};

/** "lun 16" / "Mon 16". */
const shortDay = (hass, value) => {
  const p = parts(hass, value, { weekday: "short", day: "numeric" });
  return p ? `${bare(p.weekday)} ${dayNumber(hass, p.day)}` : "—";
};

/** "mardi 1er déc." / "Tuesday 1 Dec", or "" without a date. */
const longDay = (hass, value) => {
  const p = parts(hass, value, { weekday: "long", day: "numeric", month: "short" });
  // No-break space: the day never leaves its month.
  if (!p) return "";
  const { weekdaySeparator } = words(hass);
  return `${p.weekday}${weekdaySeparator}${dayNumber(hass, p.day)}\u00a0${p.month}`;
};

/** "06 h" / "06:00". */
const hourLabel = (hass, value) => {
  const p = parts(hass, value, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  if (!p) return "—";
  return language(hass) === "fr" ? `${p.hour} h` : `${p.hour}:${p.minute}`;
};

/** "jeu. 19 nov. 16 h" / "Thu 19 Nov 16:00". */
const moment = (hass, value) => {
  const p = parts(hass, value, {
    weekday: "short", day: "numeric", month: "short",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  });
  if (!p) return "—";
  if (language(hass) === "fr") {
    const day = dayNumber(hass, p.day);
    const minutes = p.minute === "00" ? "" : ` ${p.minute}`;
    // No-break spaces: "16 h" and "21 nov." never split over two lines.
    return `${p.weekday} ${day}\u00a0${p.month} ${Number(p.hour)}\u00a0h${minutes}`;
  }
  return `${p.weekday} ${dayNumber(hass, p.day)}\u00a0${p.month} ${p.hour}:${p.minute}`;
};

/** "sam. 21, 16 h" / "Sat 21, 15:00": when the bulletin was issued. */
const issueMoment = (hass, value) => {
  const p = parts(hass, value, {
    weekday: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  });
  if (!p) return "—";
  if (language(hass) === "fr") {
    const minutes = p.minute === "00" ? "" : ` ${p.minute}`;
    return `${p.weekday} ${dayNumber(hass, p.day)}, ${Number(p.hour)}\u00a0h${minutes}`;
  }
  return `${p.weekday} ${dayNumber(hass, p.day)}, ${p.hour}:${p.minute}`;
};

/**
 * Whether the bulletin is past. The sensor only turns "expired" at the
 * integration's next update, some time after the end of validity (or never,
 * offline): the card does not wait for it.
 */
const isExpired = (attrs) => {
  const validUntil = toDate(attrs.valid_until);
  return attrs.status === "expired" || (validUntil !== null && validUntil < new Date());
};

/** Whether the danger of a band changes in the course of the day. */
const evolves = (band) => {
  const from = level(band.level);
  const to = level(band.evolution);
  return from !== null && to !== null && from !== to;
};

/** Whether part of the massif, or of the day, is not at the level `shown`. */
const isMaximumOnly = (bands, shown) =>
  (Array.isArray(bands) ? bands : [])
    .flatMap((band) => [level(band.level), level(band.evolution)])
    .some((value) => value !== null && value !== shown);

const lines = (text) => escapeHtml(text).replace(/\n/g, "<br>");

/**
 * An element holding a text of Météo-France, always in French: `lang` has it
 * read with a French voice. `html` is already escaped.
 */
const french = (tag, html, className = "") =>
  `<${tag}${className ? ` class="${className}"` : ""} lang="fr">${html}</${tag}>`;

/** The text escaped, its `https` addresses (and no other) as links. */
const linked = (text) =>
  String(text)
    // The captured addresses are the odd pieces. The punctuation which ends a
    // sentence is not part of them.
    .split(/(https:\/\/[^\s<>"']*[^\s<>"'.,;:!?()])/)
    .map((piece, index) =>
      index % 2
        ? `<a href="${escapeHtml(piece)}" target="_blank" rel="noopener noreferrer">${
            escapeHtml(piece)}</a>`
        : escapeHtml(piece)
    )
    .join("");

/** A title all in capitals, as some of Météo-France's are. */
const inCapitals = (text) => /\p{Lu}/u.test(text) && !/\p{Ll}/u.test(text);

// ── Reader of the faizpuru/ha-meteofrance-montagne entities ─────────────────
//
// Everything the integration publishes is turned here into the model the card
// draws. Its values are never trusted: a missing or unexpected one hides its
// block or reads "—", and an unknown one is never guessed.

const SOURCE_PLATFORM = "meteofrance_montagne";
const RISK_KEY = "risque_max";
// The sensors read besides the risk sensor, by translation key.
const SISTER_KEYS = [
  "risque_prevision",
  "stabilite",
  "qualite_neige",
  "enneigement_nord",
  "enneigement_sud",
  "neige_fraiche",
  "meteo",
];
// The sections of the card each of these sensors feeds.
const SISTER_SECTIONS = {
  risque_prevision: ["problems"],
  stabilite: ["problems", "stability"],
  qualite_neige: ["quality"],
  enneigement_nord: ["snow_cover"],
  enneigement_sud: ["snow_cover"],
  neige_fraiche: ["fresh_snow"],
  meteo: ["weather"],
};

// The bulletin gives 6 values of fresh snow: 4 analyses, then the forecasts.
// The integration's own split (`previsions`, its state) is not used: before
// 3.4.0 it counts the last analysis as a forecast. Since, it is the same one.
const FRESH_SNOW_ANALYSES = 4;

// Geographic halves of a split, as the bulletin names them (O for ouest).
const GEOGRAPHIC_ZONES = { E: "east", O: "west", S: "south", N: "north" };

// Wind directions are French in the bulletin; the specification writes "_" for
// a variable wind, real bulletins "Vrb". The English ones are taken as well.
const WIND_DIRECTIONS = {
  N: "N", NE: "NE", E: "E", SE: "SE", S: "S",
  SO: "SW", O: "W", NO: "NW", SW: "SW", W: "W", NW: "NW",
  Vrb: "variable", _: "variable", variable: "variable",
};

// The 45 sensible weather codes (TEMPSSENSIBLE) of Météo-France's XML
// specification of the avalanche bulletin, published on data.gouv.fr on
// 2026-08-05 (see docs/translations.md).
const WEATHER_CODES = {
  0: "clear", 1: "few_clouds", 2: "partly_cloudy", 3: "mostly_cloudy",
  4: "overcast", 5: "variable", 6: "hazy", 7: "sea_of_clouds",
  30: "mist_or_fog", 31: "mist", 32: "fog", 33: "dense_fog",
  38: "freezing_fog", 39: "dense_freezing_fog",
  40: "drizzle", 49: "freezing_drizzle",
  50: "rain", 51: "light_rain", 52: "moderate_rain", 53: "heavy_rain",
  58: "rain_and_snow", 59: "freezing_rain",
  60: "snow", 61: "light_snow", 62: "moderate_snow", 63: "heavy_snow",
  70: "showers", 71: "few_showers", 72: "few_showers_overcast",
  73: "showers_overcast", 77: "rain_and_snow_showers",
  78: "rain_and_snow_showers_overcast",
  80: "snow_showers", 81: "few_snow_showers", 82: "few_snow_showers_overcast",
  83: "snow_showers_overcast", 84: "ice_pellet_showers", 85: "hail_showers",
  90: "thunderstorms", 91: "possible_thunderstorms", 92: "thundery_showers",
  93: "thunderstorms_with_rain", 97: "thunderstorms_with_snow",
  98: "thunderstorms_with_hail", 99: "severe_thunderstorms",
};
// For a code the table lacks, the plainest key of its tens: the first code past
// each group, and its key. The codes under 30 describe the sky.
const WEATHER_GROUPS = [
  [30, "partly_cloudy"], [40, "fog"], [50, "drizzle"], [60, "rain"], [70, "snow"],
  [80, "showers"], [90, "snow_showers"], [100, "thunderstorms"],
];

/** A number given as a number or a non-blank string, or null. */
const reading = (value) =>
  typeof value === "number" || (typeof value === "string" && value.trim())
    ? num(value)
    : null;

/** An altitude, a speed or an amount: -1 and any negative one is no measure. */
const measure = (value) => {
  const number = reading(value);
  return number !== null && number >= 0 ? number : null;
};

const dangerLevel = (value) => level(reading(value));

const trimmed = (value) => (typeof value === "string" ? value.trim() : "");

const objects = (value) =>
  (Array.isArray(value) ? value : []).filter((item) => item && typeof item === "object");

// Section headings Météo-France glues to the previous sentence ("lourde.Départs
// spontanés :"), or which an integration before 3.4.0 leaves on one line.
// Capitalised on purpose: the same words also appear inside sentences. Not after
// the dash or the bullet which starts a line: that item is the heading.
const HEADINGS = new RegExp(
  "(?<!(?:^|\\n)[ \\t]*[-–•][ \\t]*)\\s*(?=(?:D[ée]parts spontan[ée]s|DEPARTS SPONTANES" +
    "|D[ée]clenchements (?:provoqu[ée]s|skieurs)" +
    "|DECLENCHEMENTS (?:PROVOQUES|SKIEURS)" +
    "|Observables|Indices de terrain|Facteur aggravant|Autres|Enneigement" +
    "|Qualification de l'enneigement|Limites?(?: de l'enneigement)? skiables?" +
    "|Qualit[ée] de la neige|[ÉE]tat de la neige)" +
    "[^:.\\n]{0,40}:)",
  "g"
);
// A sentence glued to the previous one ("semaine.Limite"): add the space. Not
// after a lone capital, to leave abbreviations alone ("versants N.O.").
const GLUED = /(?<!(?<![\p{L}\p{N}_])[A-ZÀ-ÖØ-Þ])([.!?])(?=[A-ZÀ-ÖØ-Þ])/gu;

/**
 * A text of the bulletin tidied: one line per section or list item, items
 * starting with "• ". Null for an empty text.
 */
const cleanText = (value) => {
  if (typeof value !== "string") return null;
  const tidy = value
    .replace(GLUED, "$1 ")
    .replace(HEADINGS, "\n")
    // List items are marked with a star.
    .replace(/\s*\*\s*/g, "\n• ")
    .split(/\r\n|\r|\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
  return tidy || null;
};

/** "2026-12-02" from a date or a moment of the bulletin: the day as written. */
const calendarDay = (value) => /^\d{4}-\d\d-\d\d/.exec(trimmed(value))?.[0] ?? null;

let parisClock = null;

/** How far Paris is ahead of UTC at `instant`, in milliseconds. */
const parisOffset = (instant) => {
  parisClock ||= new Intl.DateTimeFormat("en-US", {
    timeZone: TIME_ZONE, hourCycle: "h23",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  });
  const p = Object.fromEntries(
    parisClock.formatToParts(new Date(instant)).map((part) => [part.type, Number(part.value)])
  );
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - instant;
};

/**
 * A moment of the bulletin as an ISO instant, or null. The integration gives
 * them without a time zone, in Paris time: read as such, whatever the time zone
 * of the browser. A moment with its time zone is taken as it is.
 */
const parisInstant = (value) => {
  const match = /^(\d{4}-\d\d-\d\d)[T ](\d\d:\d\d)(:\d\d)?(?:\.\d+)?(Z|[+-]\d\d:?\d\d)?$/i
    .exec(trimmed(value));
  if (!match) return null;
  const [, day, time, seconds = ":00", zone] = match;
  const clock = Date.parse(`${day}T${time}${seconds}${zone || "Z"}`);
  if (Number.isNaN(clock)) return null;
  if (zone) return new Date(clock).toISOString();
  // The offsets on both sides of a change of time. In the hour written twice,
  // in autumn, the first one is kept: a bulletin never lasts longer than it
  // says. The hour skipped in spring is read with the offset before it.
  const offsets = [-1, 1].map((side) => parisOffset(clock + side * 86400000));
  const real = offsets
    .map((offset) => clock - offset)
    .filter((instant) => parisOffset(instant) === clock - instant);
  return new Date(real.length ? Math.min(...real) : clock - offsets[0]).toISOString();
};

/** One entry of `zones`: where it applies and its danger. */
const readZone = (item) => {
  // `localisation` may hold an altitude ("<2200") when the XML gave none apart.
  const where = trimmed(item.altitude) || trimmed(item.localisation);
  const split = /^([<>])\s*(\d+)\s*m?$/.exec(where);
  return {
    zone: split
      ? split[1] === "<" ? "below" : "above"
      : GEOGRAPHIC_ZONES[where.toUpperCase()] || where || "all",
    altitude: split ? Number(split[2]) : null,
    level: dangerLevel(item.valeur),
    evolution: dangerLevel(item.evolution),
  };
};

/** Where the danger applies, or null without any level. */
const readRisk = (attrs, maximum) => {
  const zones = objects(attrs.zones).map(readZone);
  if (!zones.length && maximum === null) return null;
  // A single zone is the whole massif, even when it names an altitude (the
  // second level of the bulletin is empty).
  const whole = zones.length < 2;
  const bands = zones.length
    ? zones.map((zone) => ({
        zone: whole ? "all" : zone.zone,
        level: whole ? zone.level ?? maximum : zone.level,
        evolution: zone.evolution,
      }))
    : [{ zone: "all", level: maximum, evolution: null }];
  // Anything but one zone below and one above is for the card to place as a
  // geographic split, or to list as published.
  const byAltitude = bands.map((band) => band.zone).sort().join("|") === "above|below";
  return {
    max_level: maximum,
    split: whole ? null : byAltitude ? "altitude" : "geographic",
    altitude: whole
      ? null
      : measure(attrs.altitude_limite_m) ??
        zones.find((zone) => zone.altitude !== null)?.altitude ?? null,
    bands,
    comment: cleanText(attrs.commentaire),
  };
};

/**
 * The dangerous aspects, from one boolean each. Null when they are not known:
 * "no dangerous slope" is only said when all eight are false.
 */
const readSlopes = (attrs) => {
  const values = ASPECTS.map((aspect) => attrs[`pentes_dangereuses_${aspect}`]);
  const aspects = ASPECTS.filter((aspect, index) => values[index] === true);
  if (!aspects.length && !values.every((value) => value === false)) return null;
  return { aspects, comment: cleanText(attrs.pentes_commentaire) };
};

/** The avalanche problems, each once, by their number alone: the card has the
 * words of every language for it (`PROBLEM_CODES`). */
const readProblems = (attrs) =>
  [...new Set(objects(attrs.situations).map((item) => reading(item.code)))]
    .filter((code) => Number.isInteger(code) && code > 0)
    .map((code) => ({ code }));

const readActivity = (attrs) => {
  const activity = {
    natural: cleanText(attrs.departs_spontanes),
    accidental: cleanText(attrs.declenchements_skieurs),
    // Drawn only without the two others.
    summary: cleanText(attrs.resume),
  };
  return Object.values(activity).some(Boolean) ? activity : null;
};

const readOutlook = (stateObj, attrs) => {
  // A sensor with nothing to read has no state to read either.
  if (!Object.keys(attrs).length) return null;
  const outlook = {
    level: dangerLevel(attrs.risque_max_valeur) ?? dangerLevel(stateObj?.state),
    date: calendarDay(attrs.date_prevision),
    comment: cleanText(attrs.commentaire),
  };
  return outlook.level === null && !outlook.comment ? null : outlook;
};

/** Both sides gathered by altitude. */
const readSnowCover = (north, south) => {
  const levels = new Map();
  for (const [side, attrs] of [["north", north], ["south", south]]) {
    for (const item of objects(attrs.niveaux)) {
      const altitude = measure(item.altitude_m);
      if (altitude === null) continue;
      const row = levels.get(altitude) || { altitude, north: null, south: null };
      row[side] = measure(item.enneigement_cm);
      levels.set(altitude, row);
    }
  }
  // A limit of 0 or less means there is none to give.
  const limit = (value) => measure(value) || null;
  const cover = {
    limit_north: limit(north.limite_nord_m),
    limit_south: limit(south.limite_sud_m),
    levels: [...levels.values()].sort((a, b) => a.altitude - b.altitude),
  };
  return cover.levels.length || cover.limit_north || cover.limit_south ? cover : null;
};

/** Split here from `mesures`, by position: see `FRESH_SNOW_ANALYSES`. */
const readFreshSnow = (attrs) => {
  // No entry is dropped: it would move the ones after it.
  const days = (Array.isArray(attrs.mesures) ? attrs.mesures : []).map((item, index) => ({
    date: calendarDay(item?.date),
    min: measure(item?.min_cm),
    max: measure(item?.max_cm),
    forecast: index >= FRESH_SNOW_ANALYSES,
  }));
  return days.length ? { altitude: measure(attrs.altitude_mesure_m), days } : null;
};

const weatherKey = (value) => {
  const code = measure(value);
  if (code === null) return "unknown";
  return WEATHER_CODES[code] ?? WEATHER_GROUPS.find(([end]) => code < end)?.[1] ?? "unknown";
};

/** The integration does not clean nested values: -1 reaches the wind. */
const readWind = (direction, speed) => {
  const name = trimmed(direction);
  return {
    direction: Object.hasOwn(WIND_DIRECTIONS, name) ? WIND_DIRECTIONS[name] : null,
    speed: measure(speed),
  };
};

/** The top of a sea of clouds: -1, 0 and any non-number mean there is none. */
const cloudTop = (value) => {
  const altitude = measure(value);
  return altitude !== null && altitude > 0 ? altitude : null;
};

const readWeather = (attrs) => {
  const forecasts = objects(attrs.echeances).map((item) => ({
    time: parisInstant(item.date),
    weather: weatherKey(item.temps_sensible),
    freezing_level: measure(item.iso_0),
    sea_of_clouds: cloudTop(item.mer_nuages),
    rain_snow_limit: measure(item.pluie_neige),
    // -1 is a dry time, which the integration publishes as null.
    dry: item.pluie_neige === null || reading(item.pluie_neige) === -1,
    wind_low: readWind(item.vent?.direction_1, item.vent?.force_1),
    wind_high: readWind(item.vent?.direction_2, item.vent?.force_2),
  }));
  const comment = cleanText(attrs.commentaire);
  if (!forecasts.length && !comment) return null;
  return {
    wind_altitude_low: measure(attrs.altitude_vent_1_m),
    wind_altitude_high: measure(attrs.altitude_vent_2_m),
    comment,
    forecasts,
  };
};

// The entities of each device, by registry: Home Assistant makes a new
// `hass.entities` object when the registry changes.
const registryIndexes = new WeakMap();

/** `domain.translation_key` → entity id, for the entities of one device. */
const deviceEntities = (registry, deviceId) => {
  let index = registryIndexes.get(registry);
  if (!index) {
    index = new Map();
    for (const [id, entry] of Object.entries(registry)) {
      if (entry.platform !== SOURCE_PLATFORM) continue;
      if (!entry.device_id || !entry.translation_key) continue;
      if (!index.has(entry.device_id)) index.set(entry.device_id, new Map());
      index.get(entry.device_id).set(`${id.split(".")[0]}.${entry.translation_key}`, id);
    }
    registryIndexes.set(registry, index);
  }
  return index.get(deviceId) || new Map();
};

/** The device and its entities when `id` is the risk sensor of a massif of the
 * integration, else null. */
const massifDevice = (hass, id) => {
  const entry = hass.entities?.[id];
  if (!id.startsWith("sensor.") || entry?.platform !== SOURCE_PLATFORM) return null;
  if (entry.translation_key !== RISK_KEY) return null;
  return { id: entry.device_id, sisters: deviceEntities(hass.entities, entry.device_id) };
};

/** The entities whose changes change what is drawn of a massif. */
const watchedEntities = (hass, id) => [
  ...new Set([id, ...(massifDevice(hass, id)?.sisters.values() || [])]),
];

/**
 * The bulletin, as the card draws it. Empty, the card says it is unavailable.
 * Out of season is what the integration says it is. On a day without bulletin,
 * Météo-France keeps serving the last one: it reads as expired, from its end of
 * validity or from `bulletin_expire` (4.0.1), whose clock is not the browser's.
 */
const bulletinModel = (stateObj, sensorOf) => {
  const own = stateObj.attributes || {};
  if (own.hors_saison === true) {
    return { status: "off_season", message: trimmed(own.message) || null };
  }
  // None without attributes (unavailable), nor without an end of validity: it
  // could not be told from today's.
  const validUntil = parisInstant(own.date_validite);
  const maximum = dangerLevel(own.risque_max_valeur) ?? dangerLevel(stateObj.state);
  const risk = validUntil && readRisk(own, maximum);
  if (!risk) return {};

  const attributesOf = (key) => {
    const sister = sensorOf(key);
    const attrs = sister?.attributes;
    return !attrs || sister.state === "unavailable" || attrs.hors_saison ? {} : attrs;
  };
  const stability = attributesOf("stabilite");
  const title = cleanText(stability.titre);
  const text = cleanText(stability.texte);
  return {
    status: own.bulletin_expire === true || new Date(validUntil) < new Date()
      ? "expired"
      : "valid",
    issued: parisInstant(own.last_update),
    valid_until: validUntil,
    amended: own.amendement === true,
    warning: trimmed(own.avis) || null,
    risk,
    slopes: readSlopes(own),
    activity: readActivity(own),
    outlook: readOutlook(sensorOf("risque_prevision"), attributesOf("risque_prevision")),
    problems: readProblems(stability),
    stability: title || text ? { title, text } : null,
    quality: cleanText(attributesOf("qualite_neige").texte_complet),
    snow_cover: readSnowCover(
      attributesOf("enneigement_nord"), attributesOf("enneigement_sud")),
    fresh_snow: readFreshSnow(attributesOf("neige_fraiche")),
    weather: readWeather(attributesOf("meteo")),
  };
};

/** The official pictures which can be shown, by section. */
const readImages = (hass, sisters) =>
  Object.fromEntries(
    Object.entries(IMAGE_KEYS).flatMap(([section, key]) => {
      const stateObj = hass.states[sisters.get(`image.${key}`)];
      // A picture not published keeps an address which serves nothing.
      if (!stateObj || ["unavailable", "unknown"].includes(stateObj.state)) return [];
      const { entity_picture: src, friendly_name: name } = stateObj.attributes || {};
      return src ? [[section, { src, name }]] : [];
    })
  );

/**
 * Everything the card needs of one massif, or null when the entity `id` does
 * not exist:
 *   - `state` and `attributes`: the model the card draws;
 *   - `images`: the official pictures, by section;
 *   - `recognized`: false when `id` is not the risk sensor of a massif of the
 *     integration; nothing is then read from it;
 *   - `missing`: the translation keys of the sensors it needs and cannot read:
 *     not found (disabled, most of the time) or unavailable.
 */
const readMassif = (hass, id) => {
  const stateObj = hass.states[id];
  if (!stateObj) return null;
  const device = massifDevice(hass, id);
  const named = hass.devices?.[device?.id];
  const massif =
    named?.name_by_user || named?.name || stateObj.attributes?.friendly_name || id;
  if (!device) {
    return {
      state: stateObj.state, attributes: { massif }, images: {},
      recognized: false, missing: [],
    };
  }
  const sensorOf = (key) => hass.states[device.sisters.get(`sensor.${key}`)];
  return {
    state: stateObj.state,
    attributes: { massif, ...bulletinModel(stateObj, sensorOf) },
    images: readImages(hass, device.sisters),
    recognized: true,
    missing: SISTER_KEYS.filter((key) => {
      const sister = sensorOf(key);
      return !sister || sister.state === "unavailable";
    }),
  };
};

/**
 * What keeps the integration from giving any massif, or null:
 *   - "absent": not installed, or not set up;
 *   - "outdated": its entities have no translation key (version 2), by which
 *     alone they are told apart;
 *   - "empty": set up, without any entity.
 * Null as well without the registry, when nothing can be told.
 */
const integrationProblem = (hass) => {
  if (!hass.entities) return null;
  const own = Object.values(hass.entities).filter(
    (entry) => entry.platform === SOURCE_PLATFORM
  );
  if (own.length) return own.some((entry) => entry.translation_key) ? null : "outdated";
  return hass.config?.components?.includes(SOURCE_PLATFORM) ? "empty" : "absent";
};

/**
 * Where the card gets its data from, and the only way it does: the tests of
 * the drawing put a source of their own here.
 */
const massifSource = { read: readMassif, watched: watchedEntities };

/** Whether `id` is the risk sensor of a massif, the only entity the card
 * takes. The registry tells it, so also while it is unavailable. */
const isRiskSensor = (hass, id) => massifDevice(hass, id) !== null;

/** The risk sensors of every massif which has a state. */
const riskSensors = (hass) => Object.keys(hass.states).filter((id) => isRiskSensor(hass, id));

// The words of each reason why the integration gives no massif.
const PROBLEM_WORDS = {
  absent: "integrationMissing",
  outdated: "integrationOutdated",
  empty: "noRiskSensor",
};

/** The text of a problem of the integration, and the link to it. */
const integrationNotice = (problem, t) =>
  `${escapeHtml(fill(t[PROBLEM_WORDS[problem]], MIN_INTEGRATION_VERSION))}<br>` +
  `<a href="${INTEGRATION_URL}" target="_blank" rel="noopener noreferrer">${
    escapeHtml(t.integrationLink)}</a>`;

/** The massifs of a configuration: `entity` first, then `entities`. */
const massifIds = (config) => [
  ...new Set(
    [config?.entity, ...(Array.isArray(config?.entities) ? config.entities : [])]
      .filter((id) => typeof id === "string" && id)
  ),
];

/** The same massifs in another order are the same card. */
const storageKey = (ids) => `${CARD_NAME}:massif:${[...ids].sort().join(",")}`;

// A browser may refuse the storage (private browsing, blocked site data): the
// card then starts on its first massif.
const recall = (ids) => {
  try {
    return window.localStorage.getItem(storageKey(ids));
  } catch {
    return null;
  }
};
const remember = (ids, id) => {
  try {
    window.localStorage.setItem(storageKey(ids), id);
  } catch {
    // Nothing to remember it with.
  }
};

/**
 * What the tab of a massif says: its name and its level, or why there is no
 * level to compare (`note`, a key of `tabNotes`).
 */
const summary = (hass, id) => {
  const massif = massifSource.read(hass, id);
  const attrs = massif?.attributes || {};
  const name = attrs.massif || attrs.friendly_name || id;
  const none = (note) => ({ name, level: null, note });
  if (!massif) return none("missing");
  if (massif.recognized === false) return none("unrecognized");
  if (attrs.status === "off_season") return none("off_season");
  if (isExpired(attrs)) return none("expired");
  if (massif.state === "unavailable" || !attrs.risk) return none("unavailable");
  const current = level(massif.state) ?? level(attrs.risk.max_level);
  if (current === null) return none("unavailable");
  return { name, level: current, maximumOnly: isMaximumOnly(attrs.risk.bands, current) };
};

/** "Mont-Blanc, risque 3, marqué": what a screen reader says for a massif. */
const spokenSummary = (massif, t) =>
  massif.level === null
    ? `${massif.name}, ${t.tabNotes[massif.note]}`
    : fill(
        massif.maximumOnly ? t.tabMaxLabel : t.tabLabel,
        massif.name,
        massif.level,
        t.levels[massif.level].toLowerCase()
      );

/** The name of a massif and the dot of its level, "—" in grey without one. */
const massifContent = (massif) => {
  const dot = massif.level === null
    ? `<span class="dot none" aria-hidden="true">—</span>`
    : `<span class="dot${massif.level === 5 ? " five" : ""}" aria-hidden="true"${
        massif.level === 5 ? "" : ` style="--level:${LEVEL_COLORS[massif.level]}"`
      }>${massif.level}</span>`;
  return `<span class="massif-name">${escapeHtml(massif.name)}</span>${dot}`;
};

let svgCount = 0;

class MeteoFranceMontagneCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._config = { ...DEFAULTS };
    this._hass = null;
    // The folded texts keep the state chosen by hand across redraws.
    this._open = new Set();
    // The official pictures of the massif shown, by section.
    this._images = {};
    // The first moment a bulletin drawn as current stops being so, or null,
    // and the timer that redraws then.
    this._expiresAt = null;
    this._timer = null;
    this._detached = false;
    // The massifs of the configuration, and the one shown.
    this._massifs = [];
    this._selected = null;
    this._configured = false;
    // For the drop-down list: a card too narrow for tabs, and the list open.
    this._narrow = false;
    this._listOpen = false;
    // Whether the list was open when its button was pressed, or null.
    this._pressedOpen = null;
    this._observer = null;
  }

  connectedCallback() {
    if (typeof ResizeObserver !== "undefined") {
      // Applied at the next frame: a redraw changes the height of the very
      // element observed.
      this._observer = new ResizeObserver((entries) => {
        const width = entries[entries.length - 1].contentRect.width;
        requestAnimationFrame(() => this._setWidth(width));
      });
      this._observer.observe(this);
    }
    // Back on the page: bulletins may have expired in the meantime.
    if (this._detached) {
      this._detached = false;
      this._render();
    }
  }

  disconnectedCallback() {
    this._detached = true;
    this._clearTimer();
    this._observer?.disconnect();
    this._observer = null;
  }

  static getConfigElement() {
    return document.createElement(EDITOR_NAME);
  }

  /**
   * The configuration offered when the card is added: the risk sensors of
   * every massif followed, the one picked in the card picker first. Empty
   * without any, and the card then says why.
   */
  static getStubConfig(hass, entities, entitiesFallback) {
    const ours = (id) => isRiskSensor(hass, id);
    const chosen = [...(entities || []), ...(entitiesFallback || [])].find(ours);
    const followed = riskSensors(hass);
    return {
      type: `custom:${CARD_NAME}`,
      entities: massifIds({ entity: chosen, entities: followed }),
    };
  }

  setConfig(config) {
    const massifs = massifIds(config);
    // An empty list is the card just added where no massif was found: it is
    // drawn, to say why.
    const emptyList = Array.isArray(config?.entities) && !config.entities.length;
    if (!massifs.length && !emptyList) {
      throw new Error(words(this._hass).noEntity);
    }
    this._clearTimer();
    this._config = { ...DEFAULTS, ...config };
    this._massifs = massifs;
    this._configured = true;
    const last = massifs.length > 1 ? recall(massifs) : null;
    this._selected = massifs.includes(last) ? last : massifs[0] ?? null;
    this._listOpen = false;
    this._open = new Set(this._config.expand_texts ? ["stability", "quality"] : []);
    this._images = {};
    if (this._hass) this._render();
  }

  set hass(hass) {
    const previous = this._hass;
    this._hass = hass;
    // `hass` is set again at every state change of the house: redraw only
    // when one of our entities, the language or the theme changed.
    if (previous && !this._touched(previous, hass)) return;
    this._render();
  }

  _touched(previous, next) {
    if (previous.locale !== next.locale || language(previous) !== language(next)) return true;
    if (previous.themes?.darkMode !== next.themes?.darkMode) return true;
    if (this._expiresAt !== null && this._expiresAt < new Date()) return true;
    // An entity added, disabled or renamed, or a device renamed.
    if (previous.entities !== next.entities || previous.devices !== next.devices) return true;
    // Without a massif, an integration set up in the meantime changes the reason.
    if (!this._massifs.length && previous.config !== next.config) return true;
    return this._massifs.some((massif) =>
      massifSource
        .watched(next, massif)
        .some((id) => previous.states[id] !== next.states[id])
    );
  }

  getCardSize() {
    const sizes = {
      warning: 1, risk: 3, problems: 1, activity: 2, snow_cover: 3,
      fresh_snow: 3, weather: 4, stability: 1, quality: 1, footer: 1,
    };
    const tabs = this._massifs.length > 1 ? 1 : 0;
    const show = shows(this._config);
    return Object.entries(sizes).reduce(
      (total, [key, size]) => total + (show(key) ? size : 0),
      1 + tabs
    );
  }

  /**
   * "Sections" views: the whole width of the section by default, also of one
   * several wide (`columns: 12` would keep the width of one section there), and
   * the height follows the content. With `multi_columns: false`, 12 columns.
   * Three quarters of the narrowest section (about 230 px) is the least the
   * weather table and the six days of fresh snow are drawn in whole. With
   * `rows: "auto"` the row of tabs is counted with the rest of the content.
   */
  getGridOptions() {
    const columns = multiColumns(this._config) ? "full" : 12;
    return { columns, min_columns: 9, rows: "auto" };
  }

  // ── Official pictures ───────────────────────────────────────────────────

  /** An <img> of the official picture of `section`, or "" to draw instead. */
  _image(section, t) {
    const picture = this._config.official_images && this._images[section];
    if (!picture) return "";
    return `<img class="official" src="${escapeHtml(picture.src)}" alt="${escapeHtml(
      fill(t.officialImage, picture.name || section)
    )}" loading="lazy">`;
  }

  // ── Rendering ───────────────────────────────────────────────────────────

  /** `focus`: what to focus afterwards, rather than what had the focus. */
  _render(focus = null) {
    if (!this._hass || !this._configured) return;
    tellLanguage(this._hass);
    const t = words(this._hass);
    const dark = Boolean(this._hass.themes?.darkMode);
    const several = this._massifs.length > 1;
    const view = this._view(t);
    const classes = [dark && "dark", view.expired && "expired"].filter(Boolean).join(" ");
    const content = several
      ? `<div class="massifs">${this._nav(t)}</div>
        <div class="panel" id="mfm-panel" ${Object.entries(this._panelAttributes())
          .map(([name, value]) => `${name}="${escapeHtml(value)}"`)
          .join(" ")}>${view.body}</div>`
      : view.body;

    // A redraw replaces every element: where the focus, the row of tabs and
    // the open list were is read first.
    const focused = focus ?? this._focusedSelector();
    const scrolled = this.shadowRoot.querySelector(".tabs")?.scrollLeft;
    const listScrolled = this._listOpen
      ? this.shadowRoot.querySelector(".options")?.scrollTop
      : 0;
    this._drawing = true;
    this.shadowRoot.innerHTML = `
      <style>${MeteoFranceMontagneCard.styles}</style>
      <ha-card class="${classes}" data-lang="${language(this._hass)}">${content}</ha-card>`;
    this._drawing = false;

    this._bindPanel();
    if (several) {
      this._bindNav();
      const tabs = this.shadowRoot.querySelector(".tabs");
      if (tabs && scrolled) tabs.scrollLeft = scrolled;
      this._revealTab();
    }
    const options = this.shadowRoot.querySelector(".options");
    if (options && listScrolled) options.scrollTop = listScrolled;
    if (focused) this.shadowRoot.querySelector(focused)?.focus({ preventScroll: true });
    this._schedule();
  }

  /** The massif shown: its body, and whether its bulletin is past. */
  _view(t) {
    const id = this._selected;
    if (id === null) return { body: this._setup(t), expired: false };
    const massif = massifSource.read(this._hass, id);
    if (!massif) {
      const problem = integrationProblem(this._hass);
      return {
        body: `<div class="notice error">${
          problem ? integrationNotice(problem, t) : escapeHtml(fill(t.missing, id))}</div>`,
        expired: false,
      };
    }
    const attrs = massif.attributes || {};
    this._images = massif.images || {};
    const expired = isExpired(attrs);
    return { body: this._body(massif, attrs, expired, t), expired };
  }

  /** A card without any massif: why none was found, or how to choose one. */
  _setup(t) {
    const problem =
      integrationProblem(this._hass) ?? (riskSensors(this._hass).length ? null : "empty");
    return `<div class="notice setup">${
      problem ? integrationNotice(problem, t) : escapeHtml(t.noEntity)}</div>`;
  }

  _bindPanel() {
    for (const details of this.shadowRoot.querySelectorAll("details[data-key]")) {
      details.addEventListener("toggle", () => {
        if (details.open) this._open.add(details.dataset.key);
        else this._open.delete(details.dataset.key);
      });
    }
    const entityId = this._selected;
    const head = this.shadowRoot.querySelector(".head");
    if (head && this._hass.states[entityId]) {
      head.addEventListener("click", () =>
        fireEvent(this, "hass-more-info", { entityId })
      );
      head.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          fireEvent(this, "hass-more-info", { entityId });
        }
      });
    }
  }

  // ── Expiry ──────────────────────────────────────────────────────────────

  _clearTimer() {
    if (this._timer !== null) clearTimeout(this._timer);
    this._timer = null;
  }

  /**
   * No state changes when a bulletin reaches the end of its validity: a timer
   * redraws then, for the massif shown and for the dots of the others.
   */
  _schedule() {
    this._clearTimer();
    const ends = this._massifs
      .map((id) => massifSource.read(this._hass, id)?.attributes)
      .filter((attrs) => attrs && !isExpired(attrs))
      .map((attrs) => toDate(attrs.valid_until))
      .filter(Boolean);
    this._expiresAt = ends.length ? new Date(Math.min(...ends)) : null;
    if (this._expiresAt === null || this._detached) return;
    // A second late rather than early: expired means strictly past.
    const delay = Math.min(this._expiresAt - Date.now() + 1000, MAX_DELAY);
    this._timer = setTimeout(() => {
      this._timer = null;
      this._render();
    }, delay);
  }

  // ── Several massifs: the tabs, or the drop-down list ────────────────────

  _isList() {
    return this._massifs.length > MAX_TABS || this._narrow;
  }

  _setWidth(width) {
    // No width: the card is hidden, nothing to conclude.
    if (!width || this._detached) return;
    const wasList = this._isList();
    this._narrow = width < MIN_TABS_WIDTH;
    if (this._massifs.length > 1 && wasList !== this._isList()) {
      // The focus of a tab goes to the button of the list; that of the button
      // or of an option goes to the tab of the massif shown.
      const active = this.shadowRoot.activeElement;
      const inNav = active?.dataset?.index !== undefined || active?.matches?.(".picker");
      const equivalent = this._isList()
        ? ".picker"
        : `[data-index="${this._massifs.indexOf(this._selected)}"]`;
      this._listOpen = false;
      this._pressedOpen = null;
      this._render(inNav ? equivalent : null);
    } else {
      this._revealTab();
    }
  }

  _nav(t) {
    return this._isList() ? this._list(t) : this._tabs(t);
  }

  _tabs(t) {
    const tabs = this._massifs
      .map((id, index) => {
        const massif = summary(this._hass, id);
        const selected = id === this._selected;
        return `<button type="button" class="tab" role="tab" id="mfm-tab-${index}"
            data-index="${index}" aria-selected="${selected}" aria-controls="mfm-panel"
            tabindex="${selected ? 0 : -1}"
            aria-label="${escapeHtml(spokenSummary(massif, t))}">${massifContent(massif)}</button>`;
      })
      .join("");
    return `<div class="tabs" role="tablist" aria-label="${escapeHtml(t.massifs)}">${tabs}</div>`;
  }

  /** A list of our own: the options of a native one cannot hold the dots. */
  _list(t) {
    const shown = summary(this._hass, this._selected);
    const options = this._massifs
      .map((id, index) => {
        const massif = summary(this._hass, id);
        return `<li class="option" role="option" data-index="${index}" tabindex="-1"
            aria-selected="${id === this._selected}"
            aria-label="${escapeHtml(spokenSummary(massif, t))}">${massifContent(massif)}</li>`;
      })
      .join("");
    return `<button type="button" class="picker" aria-haspopup="listbox"
          aria-expanded="${this._listOpen}" aria-controls="mfm-list"
          aria-label="${escapeHtml(this._pickerLabel(shown, t))}">${this._pickerContent(shown)}</button>
        <ul class="options" id="mfm-list" role="listbox" aria-label="${escapeHtml(t.massifs)}"${
          this._listOpen ? "" : " hidden"}>${options}</ul>`;
  }

  _pickerLabel(massif, t) {
    return `${t.massif}${t.colon}${spokenSummary(massif, t)}`;
  }

  _pickerContent(massif) {
    return `${massifContent(massif)}
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M6 9 L12 15 L18 9"></path></svg>`;
  }

  /** The panel belongs to its tab; without tabs it is a named region. */
  _panelAttributes() {
    return this._isList()
      ? { role: "region", "aria-label": summary(this._hass, this._selected).name }
      : { role: "tabpanel", "aria-labelledby": `mfm-tab-${this._massifs.indexOf(this._selected)}` };
  }

  _bindNav() {
    const nav = this.shadowRoot.querySelector(".massifs");
    if (!nav) return;
    nav.addEventListener("click", (event) => this._onNavClick(event));
    nav.addEventListener("keydown", (event) => this._onNavKey(event));
    // Safari does not focus a button pressed: the focus leaves the list, which
    // closes before the click. What the click toggles is read before that.
    nav.addEventListener("pointerdown", (event) => {
      this._pressedOpen = event.target.closest(".picker") ? this._listOpen : null;
    });
    nav.addEventListener("focusout", (event) => {
      // The list closes when the focus leaves it, not when a redraw drops it.
      if (this._listOpen && !this._drawing && !nav.contains(event.relatedTarget)) {
        this._toggleList(false);
      }
    });
  }

  _onNavClick(event) {
    const item = event.target.closest("[data-index]");
    if (item) {
      const index = Number(item.dataset.index);
      this._select(index);
      // Safari does not focus a button clicked: the arrows need it.
      if (this._isList()) this._toggleList(false, true);
      else this._focusItem(index);
    } else if (event.target.closest(".picker")) {
      const open = !(this._pressedOpen ?? this._listOpen);
      this._toggleList(open, !open);
      if (open) this._focusItem(this._massifs.indexOf(this._selected));
    }
    this._pressedOpen = null;
  }

  /**
   * Tabs: the arrows, Home and End move and show the massif at once. List:
   * they only move; Enter or Space chooses, Escape gives up.
   */
  _onNavKey(event) {
    this._pressedOpen = null;
    // With a modifier the key belongs to the browser: Alt+Left goes back.
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const list = this._isList();
    const item = event.target.closest("[data-index]");
    const count = this._massifs.length;
    const steps = list ? { ArrowUp: -1, ArrowDown: 1 } : { ArrowLeft: -1, ArrowRight: 1 };
    const step = Object.hasOwn(steps, event.key) ? steps[event.key] : null;
    if (list && event.key === "Escape" && this._listOpen) {
      event.preventDefault();
      this._toggleList(false, true);
      return;
    }
    if (!item) {
      // On the button of the list: the arrows open it.
      if (list && step !== null) {
        event.preventDefault();
        this._toggleList(true);
        this._focusItem(this._massifs.indexOf(this._selected));
      }
      return;
    }
    const index = Number(item.dataset.index);
    let target = null;
    if (step !== null) target = (index + step + count) % count;
    else if (event.key === "Home") target = 0;
    else if (event.key === "End") target = count - 1;
    if (target !== null) {
      event.preventDefault();
      if (!list) this._select(target);
      this._focusItem(target);
    } else if (list && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      this._select(index);
      this._toggleList(false, true);
    }
  }

  _toggleList(open, focusButton = false) {
    this._listOpen = open;
    const button = this.shadowRoot.querySelector(".picker");
    const options = this.shadowRoot.querySelector(".options");
    button?.setAttribute("aria-expanded", String(open));
    if (options) options.hidden = !open;
    if (focusButton) button?.focus();
  }

  _focusItem(index) {
    this.shadowRoot.querySelector(`[data-index="${index}"]`)?.focus();
    this._revealTab(index);
  }

  /** Scrolls the row of tabs, and nothing else, until a tab is in sight. */
  _revealTab(index = this._massifs.indexOf(this._selected)) {
    const row = this.shadowRoot.querySelector(".tabs");
    const tab = row?.querySelector(`[data-index="${index}"]`);
    if (!tab) return;
    // Room for a glimpse of the neighbour.
    const margin = 16;
    const left = tab.offsetLeft - margin;
    const right = tab.offsetLeft + tab.offsetWidth + margin;
    if (left < row.scrollLeft) row.scrollLeft = left;
    else if (right > row.scrollLeft + row.clientWidth) row.scrollLeft = right - row.clientWidth;
  }

  /** How to find the focused element again after a redraw, or null. */
  _focusedSelector() {
    const active = this.shadowRoot.activeElement;
    if (!active) return null;
    const index = active.dataset?.index;
    if (index !== undefined) return `[data-index="${Number(index)}"]`;
    const fold = active.matches?.("summary") && active.parentElement?.dataset?.key;
    if (fold) return `details[data-key="${fold}"] > summary`;
    return [".picker", ".head"].find((selector) => active.matches?.(selector)) || null;
  }

  /**
   * Shows another massif. Only the panel is drawn again: the tabs stay, and
   * the focus with them.
   */
  _select(index) {
    const id = this._massifs[index];
    if (id === undefined || id === this._selected) return;
    this._selected = id;
    remember(this._massifs, id);
    if (!this._hass) return;
    const panel = this.shadowRoot.querySelector(".panel");
    if (!panel) {
      this._render();
      return;
    }
    const t = words(this._hass);
    const view = this._view(t);
    panel.innerHTML = view.body;
    for (const [name, value] of Object.entries(this._panelAttributes())) {
      panel.setAttribute(name, value);
    }
    this.shadowRoot.querySelector("ha-card")?.classList.toggle("expired", view.expired);
    const list = this._isList();
    for (const item of this.shadowRoot.querySelectorAll("[data-index]")) {
      const selected = Number(item.dataset.index) === index;
      item.setAttribute("aria-selected", String(selected));
      if (!list) item.setAttribute("tabindex", selected ? "0" : "-1");
    }
    const button = this.shadowRoot.querySelector(".picker");
    if (button) {
      const massif = summary(this._hass, id);
      button.innerHTML = this._pickerContent(massif);
      button.setAttribute("aria-label", this._pickerLabel(massif, t));
    }
    this._bindPanel();
  }

  _body(massif, attrs, expired, t) {
    const show = shows(this._config);
    const status = attrs.status;
    const name = this._config.title || attrs.massif || attrs.friendly_name || "";

    if (massif.recognized === false) {
      const problem = integrationProblem(this._hass);
      return `${this._head(name, null, t)}
        <div class="notice">${
          problem ? integrationNotice(problem, t) : escapeHtml(t.wrongSensor)}</div>`;
    }
    if (status === "off_season") {
      // The card's own words, then those of Météo-France when it gives some.
      const message = attrs.message
        ? french("div", linked(attrs.message).replace(/\n/g, "<br>"), "notice") +
          this._frenchNote(t)
        : "";
      return `${this._head(name, null, t)}
        <div class="notice">${escapeHtml(t.offSeason)}</div>${message}`;
    }
    if (massif.state === "unavailable" || !attrs.risk) {
      return `${this._head(name, null, t)}
        <div class="notice">${escapeHtml(t.unavailable)}</div>`;
    }

    // The sensor of an expired bulletin may have no state left.
    const current = expired
      ? level(attrs.risk.max_level)
      : level(massif.state) ?? level(attrs.risk.max_level);

    const blocks = [
      this._head(name, {
        level: current,
        maximumOnly: isMaximumOnly(attrs.risk.bands, current),
        validUntil: attrs.valid_until,
        amended: Boolean(attrs.amended),
        // A warning of a past bulletin is no warning of today: it goes.
        warning: !expired && show("warning") ? attrs.warning : null,
      }, t),
    ];
    if (expired) blocks.push(this._expiredBanner(attrs, t));
    // One line, whatever is missing, and only for a section asked for.
    if ((massif.missing || []).some((key) => SISTER_SECTIONS[key].some(show))) {
      blocks.push(`<div class="missing-data">${escapeHtml(t.missingData)}</div>`);
    }
    // The title of the stability text is the bulletin's own summary.
    if (show("stability")) blocks.push(this._headline(attrs.stability?.title));
    const noteAt = blocks.length;
    blocks.push(...this._movable(attrs, expired, show, t));
    if (show("footer")) blocks.push(this._footer(attrs, t));
    // Once, under the headline, and only with a French text on the card.
    // Quotes are escaped in every text: only the card writes this attribute.
    if (blocks.some((block) => block.includes(' lang="fr"'))) {
      blocks.splice(noteAt, 0, this._frenchNote(t));
    }
    return blocks.join("");
  }

  /**
   * The blocks between the summary and the footer, those asked for in their
   * order: the order of the document is the order on screen. An empty block is left
   * out, so that its two neighbours may share a frame. Several of them are
   * grouped for the columns of a wide card.
   */
  _movable(attrs, expired, show, t) {
    const draw = {
      risk: () => this._figures(attrs, t),
      problems: () => this._problems(attrs, t) + this._outlook(attrs, expired, t),
      activity: () => this._activity(attrs.activity, t),
      snow: () => this._snow(
        show("snow_cover") ? this._snowCover(attrs.snow_cover, t) : "",
        show("fresh_snow") ? this._freshSnow(attrs.fresh_snow, t) : "",
        t,
      ),
      weather: () => this._weather(attrs.weather, t),
      stability: () => this._stability(attrs.stability, t),
      quality: () => this._fold(
        "quality", t.quality, attrs.quality ? french("p", lines(attrs.quality)) : ""),
    };
    const drawn = [];
    for (const key of shownBlocks(this._config.sections)) {
      const html = draw[key]();
      if (!html) continue;
      const frame = FRAMES[key];
      const height = this._blockHeight(key, html);
      const last = drawn[drawn.length - 1];
      if (frame && last?.frame === frame) {
        last.html += html;
        last.height += height;
      } else {
        drawn.push({ frame, html, height });
      }
    }
    return this._columns(drawn.map(({ frame, html, height }) =>
      ({ html: frame ? `<div class="${frame}">${html}</div>` : html, height })));
  }

  /**
   * An estimate, from the configuration and what is drawn alone: a text
   * unfolded by hand never moves a block to another column.
   */
  _blockHeight(key, html) {
    let height = BLOCK_HEIGHTS[key];
    if (key === "snow") {
      height += SNOW_PART_HEIGHT * (html.split('class="snow-part"').length - 1);
      // A graph of little fresh snow is lower.
      const low = /--mfm-fresh-height:(\d+)px/.exec(html);
      if (low) height -= FRESH_HEIGHT - Number(low[1]);
    }
    if (this._config.expand_texts && FRAMES[key] === "texts") {
      // Some 55 characters a line of 19 px.
      height += Math.ceil(html.replace(/<[^>]*>/g, "").trim().length / 55) * 19;
    }
    return height;
  }

  /**
   * The blocks in two or three groups, read column after column. Without room
   * for columns the groups have no box: the card is one column, as without
   * them. A single block is left as it is, over the whole width, and so are all
   * of them with `multi_columns: false`.
   */
  _columns(blocks) {
    if (blocks.length < 2 || !multiColumns(this._config)) {
      return blocks.map((block) => block.html);
    }
    const { two, cuts } = columnCuts(blocks.map((block) => block.height));
    const groups = [0, ...cuts].map((from, at) =>
      `<div class="column">${
        blocks.slice(from, cuts[at]).map((block) => block.html).join("")}</div>`);
    // `first-n`: how many groups two columns stack in their first one.
    return [`<div class="columns groups-${groups.length} first-${cuts.indexOf(two) + 1}">${
      groups.join("")}</div>`];
  }

  /** Tells an interface in another language that the bulletin is in French. */
  _frenchNote(t) {
    if (language(this._hass) === "fr") return "";
    return `<div class="french-note"><span class="french-pill" aria-hidden="true">FR</span>${
      escapeHtml(t.frenchText)}</div>`;
  }

  _headline(title) {
    if (!title) return "";
    return french("p", escapeHtml(title), `headline${inCapitals(title) ? " capitals" : ""}`);
  }

  /**
   * Which massif, for which day, how bad. `bulletin` is null when there is
   * none to show: the header then only names the massif.
   */
  _head(name, bulletin, t) {
    const day = bulletin ? longDay(this._hass, bulletin.validUntil) : "";
    const when = [
      day ? `<span class="day">${escapeHtml(fill(t.riskFor, day))}</span>` : "",
      bulletin?.amended ? `<span class="pill amended">${escapeHtml(t.amended)}</span>` : "",
    ].join("");
    return `<div class="head" role="button" tabindex="0">
        <div class="who"><div class="name">${escapeHtml(name)}</div>${
          when ? `<div class="when">${when}</div>` : ""}${
          bulletin ? `<div class="scope">${escapeHtml(t.scope)}</div>` : ""}${
          bulletin?.warning ? this._warning(bulletin.warning, t) : ""}</div>${
          bulletin ? this._badge(bulletin.level, bulletin.maximumOnly, t) : ""}</div>`;
  }

  _badge(current, maximumOnly, t) {
    if (current === null) return "";
    const label = t.levels[current];
    const spoken = fill(maximumOnly ? t.riskMaxLabel : t.riskLabel, `${current}, ${label}`);
    return `<div class="level${current === 5 ? " level-5" : ""}"
        style="--level:${LEVEL_COLORS[current]}"
        role="img" aria-label="${escapeHtml(spoken)}">${
        maximumOnly ? `<span class="level-max">${escapeHtml(t.max)}</span>` : ""}
        <span class="level-number">${current}</span>
        <span class="level-label">${escapeHtml(label)}</span></div>`;
  }

  /** Written in full on the card: a tooltip cannot be opened by touch. */
  _expiredBanner(attrs, t) {
    const until = toDate(attrs.valid_until);
    // "Since" only for a moment that is past.
    const text = until && until < new Date()
      ? fill(t.expiredSince, moment(this._hass, attrs.valid_until))
      : t.expiredNoDate;
    return `<div class="expired-banner">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="9"></circle><path d="M12 7 V12 L15 14"></path>
        </svg><span>${escapeHtml(text)}</span></div>`;
  }

  /**
   * The warning, a line of the header. Without `role="alert"`: the card is
   * written again at every update, which would announce it each time.
   */
  _warning(text, t) {
    const upper = String(text).toUpperCase();
    const known = /TR[EÈ]S FORT/.test(upper)
      ? t.warningVeryHigh
      : /FORT/.test(upper)
        ? t.warningHigh
        : null;
    // Another warning is shown in the words of Météo-France.
    const label = known
      ? `<span>${escapeHtml(known)}</span>`
      : french("span", escapeHtml(capitalize(String(text).toLowerCase())));
    return `<div class="warning">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M12 3 L22 20 H2 Z"></path><path d="M12 10 V14"></path><path d="M12 17 V17.5"></path>
        </svg>${label}</div>`;
  }

  // ── Where: the pictogram and the rose ────────────────────────────────────

  _figures(attrs, t) {
    const risk = attrs.risk || {};
    const bands = Array.isArray(risk.bands) ? risk.bands : [];
    const picto = this._image("risk", t) || this._pictogram(risk, bands, t);
    const slopes = this._slopes(attrs.slopes, t);
    const evolutions = bands
      .filter((band) => level(band.evolution) !== null && level(band.level) !== null)
      .map((band) => {
        const where = this._zoneWords(band.zone, risk.altitude, t);
        const text = `${level(band.level)} → ${level(band.evolution)} ${t.duringDay}`;
        return where ? `${capitalize(where)}${t.colon}${text}` : capitalize(text);
      });
    const caption = evolutions.length
      ? `<div class="evolution">${evolutions.map(escapeHtml).join("<br>")}</div>`
      : "";
    // The comment on the danger says again what the pictogram shows: it is
    // only given to screen readers.
    const comment = risk.comment ? french("p", escapeHtml(risk.comment), "sr-only") : "";
    return `<div class="figures">
        <div class="picto">${picto}</div>
        ${slopes}
      </div>${comment}${caption}`;
  }

  _zoneWords(zone, altitude, t) {
    if (zone === "above") return fill(t.above, num(altitude) ?? "?");
    if (zone === "below") return fill(t.below, num(altitude) ?? "?");
    if (!zone || zone === "all") return "";
    return t.zones[zone] || fill(t.zoneRaw, zone);
  }

  /** The sentence a screen reader says for the pictogram. */
  _riskSentence(risk, bands, t) {
    return bands
      .map((band) => {
        const value = level(band.level);
        let text = fill(t.riskIn, value ?? "?");
        const where = this._zoneWords(band.zone, risk.altitude, t);
        if (where) text += ` ${where}`;
        const evolution = level(band.evolution);
        if (evolution !== null) text += `, ${fill(t.evolvingTo, evolution)} ${t.duringDay}`;
        return text;
      })
      .join(" ; ");
  }

  _pictogram(risk, bands, t) {
    const id = `mfm-chk-${++svgCount}`;
    const fillOf = (value) =>
      value === null ? "var(--mfm-rose-off)" : value === 5 ? `url(#${id})` : LEVEL_COLORS[value];
    const defs = `<defs><pattern id="${id}" width="10" height="10" patternUnits="userSpaceOnUse">
        <rect width="10" height="10" fill="#FF0000"></rect>
        <rect width="5" height="5" fill="#000"></rect><rect x="5" y="5" width="5" height="5" fill="#000"></rect>
      </pattern></defs>`;
    // A band that evolves is drawn in its two colours, cut at `middle`: the
    // level on the left, what it becomes on the right.
    let clips = 0;
    const paint = (d, band, middle) => {
      if (!evolves(band)) return `<path d="${d}" fill="${fillOf(level(band.level))}"></path>`;
      const clip = `${id}-clip-${++clips}`;
      return `<clipPath id="${clip}"><path d="${d}"></path></clipPath>
        <g class="evolving" clip-path="url(#${clip})">
          <rect x="0" y="0" width="${middle}" height="112" fill="${fillOf(level(band.level))}"></rect>
          <rect x="${middle}" y="0" width="${176 - middle}" height="112"
            fill="${fillOf(level(band.evolution))}"></rect></g>`;
    };
    // Every figure sits on a white plate: read on any colour, on the
    // chequerboard of a level 5 and in the greys of an expired bulletin.
    const plate = (x, y, band, size = 15) => {
      const value = level(band.level);
      const change = evolves(band);
      const text = change ? `${value}→${level(band.evolution)}` : `${value ?? "?"}`;
      const width = change ? 40 : 22;
      return `<rect x="${x - width / 2}" y="${y - 14}" width="${width}" height="19" rx="4"
          fill="#fff" stroke="${LEVEL_INK}" stroke-width="0.8"></rect>
        <text class="figure" x="${x}" y="${y}" font-size="${change ? 14 : size}" font-weight="700"
          text-anchor="middle" fill="${LEVEL_INK}">${text}</text>`;
    };
    const label = escapeHtml(this._riskSentence(risk, bands, t));
    const open = `<svg viewBox="0 0 176 112" role="img" aria-label="${label}">${defs}`;
    const outline = `<polyline points="64,8 124,108 4,108 64,8" fill="none"
        stroke="var(--mfm-text)" stroke-width="1.2" stroke-linejoin="round"></polyline>`;

    if (risk.split === "altitude" && bands.length === 2) {
      const above = bands.find((band) => band.zone === "above") || bands[1];
      const below = bands.find((band) => band.zone === "below") || bands[0];
      const altitude = num(risk.altitude);
      return `${open}
        ${paint("M64 8 L94 58 H34 Z", above, 64)}
        ${paint("M34 58 H94 L124 108 H4 Z", below, 64)}
        ${outline}
        <line x1="94" y1="58" x2="174" y2="58" stroke="var(--mfm-muted)" stroke-width="1"
          stroke-dasharray="3 3"></line>
        <text x="128" y="52" font-size="12" font-weight="600" fill="var(--mfm-text)">${
          altitude ?? "?"} m</text>
        ${plate(64, 48, above)}
        ${plate(64, 92, below)}
      </svg>`;
    }

    if (risk.split === "geographic") {
      const zones = bands.map((band) => band.zone).sort().join("|");
      // Only the two halves the specification lists can be drawn; any other
      // zone is shown as published, never placed on the map by guess.
      if (bands.length !== 2 || (zones !== "east|west" && zones !== "north|south")) {
        return this._bandList(risk, bands, t);
      }
      // Seen from above: the massif as a disc, north up, cut along the axis of
      // the split. An altitude split is a mountain seen from the side; a
      // geographic one is a map, so it is drawn as one.
      const vertical = zones === "east|west";
      const first = bands.find((band) => band.zone === (vertical ? "west" : "north"));
      const second = bands.find((band) => band !== first);
      const cx = 60;
      const cy = 56;
      const r = 48;
      const halves = vertical
        ? [
            `M${cx} ${cy - r} A${r} ${r} 0 0 0 ${cx} ${cy + r} Z`,
            `M${cx} ${cy - r} A${r} ${r} 0 0 1 ${cx} ${cy + r} Z`,
          ]
        : [
            `M${cx - r} ${cy} A${r} ${r} 0 0 1 ${cx + r} ${cy} Z`,
            `M${cx - r} ${cy} A${r} ${r} 0 0 0 ${cx + r} ${cy} Z`,
          ];
      const spots = vertical
        ? [[cx - 24, cy], [cx + 24, cy]]
        : [[cx, cy - 24], [cx, cy + 22]];
      // The middle of each half, where an evolving one changes colour.
      const middles = vertical ? [cx - r / 2, cx + r / 2] : [cx, cx];
      // Above the number in a half disc, beside it in a half moon, where
      // there is room. A white outline keeps it read on any fill.
      const letter = (band, [x, y]) =>
        `<text x="${vertical ? x : x - 28}" y="${vertical ? y - 17 : y + 4}" font-size="12"
          font-weight="700" text-anchor="middle" fill="${LEVEL_INK}" stroke="#fff"
          stroke-width="3" stroke-linejoin="round" paint-order="stroke">${escapeHtml(
            t.zoneLetters[band.zone]
          )}</text>`;
      return `${open}
        ${paint(halves[0], first, middles[0])}
        ${paint(halves[1], second, middles[1])}
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="var(--mfm-text)" stroke-width="1.2"></circle>
        ${vertical
          ? `<line x1="${cx}" y1="${cy - r}" x2="${cx}" y2="${cy + r}" stroke="var(--mfm-text)" stroke-width="1.2"></line>`
          : `<line x1="${cx - r}" y1="${cy}" x2="${cx + r}" y2="${cy}" stroke="var(--mfm-text)" stroke-width="1.2"></line>`}
        ${letter(first, spots[0])}${letter(second, spots[1])}
        ${plate(spots[0][0], spots[0][1] + 5, first)}
        ${plate(spots[1][0], spots[1][1] + 5, second)}
        <path d="M118 24 L124 8 L130 24 L124 20 Z" fill="var(--mfm-text)"></path>
        <text x="124" y="37" font-size="12" font-weight="700" text-anchor="middle"
          fill="var(--mfm-text)">N</text>
      </svg>`;
    }

    // No split: the whole mountain at one level. The badge already says it:
    // the triangle is only a landmark, smaller and lighter.
    const band = bands[0] || { level: risk.max_level, evolution: null };
    const triangle = "M64 20 L112 102 H16 Z";
    return `<svg class="single" viewBox="0 0 128 112" role="img" aria-label="${label}">${defs}
      ${paint(triangle, band, 64)}
      <path d="${triangle}" fill="none" stroke="var(--mfm-muted)" stroke-width="1"
        stroke-linejoin="round"></path>
      ${plate(64, 85, band)}
    </svg>`;
  }

  /** The levels as text, each with its zone as published: for a split the
   * pictogram cannot place. */
  _bandList(risk, bands, t) {
    const mini = (value) =>
      `<span class="mini-level${value === 5 ? " level-5" : ""}"${
        value !== null ? ` style="--level:${LEVEL_COLORS[value]}"` : ""}>${value ?? "?"}</span>`;
    const items = bands
      .map((band) => {
        const where = this._zoneWords(band.zone, risk.altitude, t);
        const after = evolves(band) ? `→${mini(level(band.evolution))}` : "";
        return `<li>${mini(level(band.level))}${after}${escapeHtml(capitalize(where))}</li>`;
      })
      .join("");
    return `<ul class="band-list" role="img"
        aria-label="${escapeHtml(this._riskSentence(risk, bands, t))}">${items}</ul>`;
  }

  /**
   * The rose and what its dark sectors mean, with Météo-France's comment.
   * Without a dangerous aspect, words: an all grey rose looks like a failure.
   */
  _slopes(slopes, t) {
    const image = this._image("slopes", t);
    if (!slopes && !image) return "";
    const aspects = new Set(Array.isArray(slopes?.aspects) ? slopes.aspects : []);
    const listed = ASPECTS.filter((aspect) => aspects.has(aspect));
    const comment = slopes?.comment
      ? `<div class="slopes-comment">${fill(
          escapeHtml(t.quote), french("span", escapeHtml(slopes.comment)))}</div>`
      : "";
    if (!listed.length) {
      const text = image || `<div class="no-slopes">${escapeHtml(t.noSlopes)}</div>`;
      return `<div class="rose">${text}${comment}</div>`;
    }
    const short = listed.length === ASPECTS.length
      ? t.allShort
      : listed.map((aspect) => t.aspectLetters[aspect]).join(", ");
    // Cut at the placeholder to set the aspects apart.
    const [before, after] = t.slopes.split("%s");
    // Screen readers get the aspects in full from the drawing: abbreviations
    // read badly. A picture says nothing of them.
    const legend = `<div class="slopes-legend"${image ? "" : ' aria-hidden="true"'}>${
      escapeHtml(before)}<strong>${escapeHtml(short)}</strong>${escapeHtml(after)}</div>`;
    return `<div class="rose">${image || this._rose(listed, t)}${legend}${comment}</div>`;
  }

  _rose(listed, t) {
    const described = listed.length === ASPECTS.length
      ? t.allSlopes
      : listed.map((aspect) => t.aspects[aspect]).join(", ");
    const sectors = ASPECTS.map(
      (aspect, index) =>
        `<path d="${ROSE_SECTORS[index]}" fill="${
          listed.includes(aspect) ? "var(--mfm-rose-on)" : "var(--mfm-rose-off)"
        }" stroke="var(--mfm-soft)" stroke-width="2"></path>`
    ).join("");
    return `<svg viewBox="0 0 100 100" role="img"
        aria-label="${escapeHtml(fill(t.slopes, described))}">
        ${sectors}
        <circle cx="50" cy="50" r="13" fill="var(--mfm-soft)"></circle>
        <text x="50" y="54" font-size="11" font-weight="700" text-anchor="middle"
          fill="var(--mfm-text)">N</text>
      </svg>`;
  }

  // ── Avalanche problems and the outlook ───────────────────────────────────

  _problems(attrs, t) {
    const problems = Array.isArray(attrs.problems) ? attrs.problems : [];
    const chips = problems
      .map((problem) => {
        const code = num(problem.code);
        const key = problem.known === false ? null : problem.key || PROBLEM_CODES[code];
        const label = t.problems[key] || fill(t.problem, code ?? "?");
        return `<li class="chip">${escapeHtml(label)}</li>`;
      })
      .join("");
    if (!chips) return "";
    return `<ul class="problems" aria-label="${escapeHtml(t.problemsLabel)}">${chips}</ul>`;
  }

  /** The day after the one of the bulletin: its level and its comment. */
  _outlook(attrs, expired, t) {
    // The day an expired bulletin looks ahead to is today, or already past.
    const outlook = (!expired && attrs.outlook) || {};
    const next = level(outlook.level);
    if (next === null && !outlook.comment) return "";
    const p = parts(this._hass, outlook.date, { weekday: "short", day: "numeric" });
    // A no-break space: the day never leaves its number.
    const day = p ? `${p.weekday}\u00a0${dayNumber(this._hass, p.day)}` : "";
    const badge = next === null
      ? ""
      : `<span class="mini-level${next === 5 ? " level-5" : ""}" role="img"
          aria-label="${escapeHtml(fill(t.trendLevel, `${next}, ${t.levels[next]}`))}"
          style="--level:${LEVEL_COLORS[next]}">${next}</span>`;
    return `<div class="outlook">
        <div class="trend"><span>${escapeHtml(fill(t.trend, day).trim())}</span>${badge}</div>${
        outlook.comment ? this._trendComment(String(outlook.comment), t) : ""}</div>`;
  }

  /** In full when short; else three lines, and the rest on demand. */
  _trendComment(comment, t) {
    const text = french("span", lines(comment), "trend-text");
    if (comment.length <= LONG_COMMENT) return `<div class="trend-comment">${text}</div>`;
    return `<details class="trend-comment" data-key="outlook"${
        this._open.has("outlook") ? " open" : ""}>
        <summary>${text}<span class="more">${escapeHtml(t.trendMore)}</span><span
          class="less">${escapeHtml(t.trendLess)}</span></summary></details>`;
  }

  // ── Avalanche activity ──────────────────────────────────────────────────

  _activity(activity, t) {
    if (!activity) return "";
    const rows = [];
    if (activity.natural) rows.push([t.natural, activity.natural]);
    if (activity.accidental) rows.push([t.accidental, activity.accidental]);
    if (!rows.length && activity.summary) {
      return `<section class="activity">${
        french("p", lines(activity.summary), "muted")}</section>`;
    }
    if (!rows.length) return "";
    return `<section class="activity">${rows
      .map(
        ([label, text]) =>
          `<p><span class="strong">${escapeHtml(label)} · </span>${
            french("span", lines(text), "muted")}</p>`
      )
      .join("")}</section>`;
  }

  // ── Snow: on the ground, then fresh ─────────────────────────────────────

  /** Both parts under one title. */
  _snow(cover, fresh, t) {
    if (!cover && !fresh) return "";
    return `<section><h3>${escapeHtml(t.snow)}</h3>${cover}${fresh}</section>`;
  }

  _subtitle(title, unit) {
    return `<h4>${escapeHtml(title)} <span class="unit">· ${escapeHtml(unit)}</span></h4>`;
  }

  /** Swatches and their labels: each entry is a swatch class and a label. */
  _legend(entries) {
    return `<div class="legend" aria-hidden="true">${entries
      .map(([swatch, label]) =>
        `<span><i class="${swatch}"></i>${escapeHtml(label)}</span>`)
      .join("")}</div>`;
  }

  _snowCover(cover, t) {
    const image = this._image("snow_cover", t);
    const levels = (Array.isArray(cover?.levels) ? cover.levels : [])
      .filter((row) => num(row.altitude) !== null)
      .sort((a, b) => num(b.altitude) - num(a.altitude));
    if (!image && !levels.length) return "";
    const title = this._subtitle(t.snowCover, t.cm);
    const north = num(cover?.limit_north);
    const south = num(cover?.limit_south);
    const metres = [north, south]
      .filter((value) => value !== null)
      .map((value) => `${value}\u00a0m`);
    const sentence = metres.length === 2
      ? t.limitBoth
      : north !== null ? t.limitNorth : t.limitSouth;
    const limit = metres.length
      ? `<div class="limit">${escapeHtml(fill(sentence, ...metres))}</div>`
      : "";
    if (image) return `<div class="snow-part">${title}${image}${limit}</div>`;

    // The scale is the deepest value of the bulletin: three levels at
    // 1000-2000 m in Chartreuse and at 1500-2500 m at Mont-Blanc are both
    // drawn on the full width.
    const scale = Math.max(
      10,
      ...levels.flatMap((row) => [num(row.north) ?? 0, num(row.south) ?? 0])
    );
    const bar = (value, side) =>
      value === null || value <= 0
        ? ""
        : `<div class="bar bar-${side}" style="width:calc((100% - 40px) * ${(value / scale).toFixed(3)})"></div>`;
    const spoken = levels
      .map((row) =>
        fill(t.snowAt, num(row.altitude), cm(num(row.north)), cm(num(row.south)))
      )
      .join(" ; ");
    const rows = levels
      .map((row) => {
        const n = num(row.north);
        const s = num(row.south);
        return `<div class="snow-row">
            <div class="side side-north"><span class="value">${n ?? "—"}</span>${bar(n, "north")}</div>
            <div class="alt">${num(row.altitude)}\u00a0m</div>
            <div class="side side-south">${bar(s, "south")}<span class="value">${s ?? "—"}</span></div>
          </div>`;
      })
      .join("");
    return `<div class="snow-part">${title}
        ${this._legend([["north", t.north], ["south", t.south]])}
        <div class="snow" role="img" aria-label="${escapeHtml(`${t.snowCover}${t.colon}${spoken}`)}">
          <div aria-hidden="true">${rows}</div></div>
        ${limit}</div>`;
  }

  // ── Fresh snow ──────────────────────────────────────────────────────────

  _freshSnow(fresh, t) {
    const image = this._image("fresh_snow", t);
    const days = Array.isArray(fresh?.days) ? fresh.days : [];
    if (!image && !days.length) return "";
    const altitude = num(fresh?.altitude);
    const name = altitude !== null
      // A no-break space: "1800 m" never splits over two lines.
      ? fill(t.freshSnowAt, altitude).replace(/ m$/, "\u00a0m")
      : t.freshSnow;
    // A no-break space: "h" never stands alone on a second line.
    const title = this._subtitle(name, t.freshUnit.replace(/ h$/, "\u00a0h"));
    if (image) return `<div class="snow-part">${title}${image}</div>`;

    // One bar per day, up to the most expected: its label gives the range.
    const most = (day) => num(day.max) ?? num(day.min) ?? 0;
    const peak = Math.max(0, ...days.map(most));
    const scale = Math.max(10, peak);
    const height = (value) => Math.round((value / scale) * FRESH_BAR);
    // Under the least scale the bars keep their size, and the room above the
    // tallest one goes.
    const box = peak < scale
      ? ` style="--mfm-fresh-height:${height(peak) + FRESH_HEIGHT - FRESH_BAR}px"`
      : "";
    const amount = (day) => {
      const min = num(day.min);
      const max = num(day.max);
      if (max === null && min === null) return "—";
      if (!max) return String(max ?? min);
      return min === null || min === max ? String(max) : `${min}–${max}`;
    };
    const spoken = days
      .map(
        (day) =>
          `${shortDay(this._hass, day.date)} ${amount(day)} ${t.cm} (${
            day.forecast ? t.forecast : t.observed})`
      )
      .join(", ");
    const columns = days
      .map((day) => {
        const value = most(day);
        const bar = value > 0
          ? `<div class="fresh-bar" style="height:${height(value)}px"></div>`
          : "";
        return `<div class="fresh-col${day.forecast ? " forecast" : ""}">
            <div class="fresh-label${value > 0 ? "" : " none"}">${
              escapeHtml(amount(day))}</div>${bar}</div>`;
      })
      .join("");
    // The day stands alone under its weekday, as in the grid of a calendar:
    // the bare number, without the ordinal mark of a written date ("1.", "1er").
    const labels = days
      .map((day) => {
        const p = parts(this._hass, day.date, { weekday: "short", day: "numeric" });
        const text = p
          ? `<span>${escapeHtml(bare(p.weekday))}</span> <span>${escapeHtml(p.day)}</span>`
          : "—";
        return `<div class="fresh-day${day.forecast ? " forecast" : ""}">${text}</div>`;
      })
      .join("");
    return `<div class="snow-part">${title}
        <div role="img" aria-label="${escapeHtml(`${name}, ${t.freshUnit}${t.colon}${spoken}`)}">
          <div class="fresh" aria-hidden="true"${box}>${columns}</div>
          <div class="fresh-days" aria-hidden="true">${labels}</div>
        </div>
        ${this._legend([["observed", t.observed], ["forecast", t.forecast]])}</div>`;
  }

  // ── Weather ─────────────────────────────────────────────────────────────

  _weather(weather, t) {
    const image = this._image("weather", t);
    const forecasts = Array.isArray(weather?.forecasts) ? weather.forecasts : [];
    if (!image && !forecasts.length && !weather?.comment) return "";
    const first = forecasts.find((forecast) => toDate(forecast.time));
    const p = first ? parts(this._hass, first.time, { weekday: "long" }) : null;
    const title = `<h3>${escapeHtml(t.weather)}${
      p ? ` <span class="unit">· ${escapeHtml(p.weekday)}</span>` : ""}</h3>`;
    const comment = weather?.comment
      ? french("p", lines(weather.comment), "weather-comment")
      : "";
    if (image) return `<section>${title}${comment}${image}</section>`;
    // No forecast to tabulate: the comment of Météo-France stands alone.
    if (!forecasts.length) return `<section>${title}${comment}</section>`;

    const metres = (value) => (num(value) !== null ? `${num(value)}\u00a0m` : "—");
    // The top of the sea of clouds under the sky of its time, as the official
    // bulletin draws it. It is given for the time whatever the sky is called,
    // so a small cloud marks it where the sky does not say it.
    const seaTop = (f) => {
      const altitude = num(f.sea_of_clouds);
      if (altitude === null || altitude <= 0) return "";
      const spoken = `${t.weatherKeys.sea_of_clouds}${t.colon}${metres(altitude)}`;
      return `<span class="sea-top" role="img" aria-label="${escapeHtml(spoken)}" title="${
        escapeHtml(spoken)}"><svg width="11" height="11" viewBox="0 0 12 12" aria-hidden="true">
        <path d="M3.5 9.5a2.5 2.5 0 0 1-.3-4.98A3.2 3.2 0 0 1 9.4 4.9 2.3 2.3 0 0 1 9 9.5Z"
        fill="currentColor"></path></svg>${metres(altitude)}</span>`;
    };
    const arrow = (angle) => `<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"
        style="transform:rotate(${angle}deg)">
        <path d="M6 1 L10 10 L6 8 L2 10 Z" fill="currentColor"></path></svg>`;
    let arrows = false;
    const wind = (value) => {
      const speed = num(value?.speed);
      const direction = value?.direction;
      if (speed === null && !direction) return "<span>—</span>";
      const shown = speed ?? "—";
      if (direction === "variable") {
        return `<span class="wind variable"><span>${escapeHtml(t.variable)}</span> <span>${
          shown}</span></span>`;
      }
      if (!Object.hasOwn(WIND_ANGLES, direction)) return `<span class="wind">${shown}</span>`;
      arrows = true;
      const spoken = fill(t.windSpeed, t.windFrom[direction], shown);
      return `<span class="wind" role="img" aria-label="${escapeHtml(spoken)}" title="${escapeHtml(spoken)}">
          ${arrow((WIND_ANGLES[direction] + 180) % 360)}${shown}</span>`;
    };
    const low = num(weather.wind_altitude_low);
    const high = num(weather.wind_altitude_high);
    // The unit of the speeds is in the header of their rows. A no-break space:
    // "2000 m" never splits over two lines.
    const windHeader = (altitude, fallback) => `${escapeHtml(
      altitude !== null ? fill(t.wind, altitude).replace(/ m$/, "\u00a0m") : fallback
    )} <small>${escapeHtml(t.speedUnit)}</small>`;
    // Without rain nor snow all day, the limit between them says nothing.
    const dry = forecasts.every((f) => f.dry);
    const rows = [
      [
        escapeHtml(t.sky),
        (f) => escapeHtml(t.weatherKeys[f.weather] || t.weatherKeys.unknown) + seaTop(f),
        "sky",
      ],
      [escapeHtml(t.freezing), (f) => metres(f.freezing_level)],
      ...(dry
        ? []
        : [[escapeHtml(t.rainSnow), (f) => (f.dry ? "—" : metres(f.rain_snow_limit))]]),
      [windHeader(low, t.windLow), (f) => wind(f.wind_low)],
      [windHeader(high, t.windHigh), (f) => wind(f.wind_high)],
    ];
    // An hour of another day than the first one (midnight) says which.
    const dayOf = (value) => parts(this._hass, value, { weekday: "short", day: "numeric" });
    const firstDay = first ? dayOf(first.time).day : null;
    const head = `<tr><th scope="col"></th>${forecasts
      .map((f) => {
        const own = dayOf(f.time);
        const other = own && own.day !== firstDay
          ? ` <small>${escapeHtml(bare(own.weekday))}</small>`
          : "";
        return `<th scope="col">${escapeHtml(hourLabel(this._hass, f.time))}${other}</th>`;
      })
      .join("")}</tr>`;
    const body = rows
      .map(
        ([label, cell, kind]) =>
          `<tr><th scope="row">${label}</th>${forecasts
            .map((f) => `<td${kind ? ` class="${kind}"` : ""}>${cell(f)}</td>`)
            .join("")}</tr>`
      )
      .join("");
    // `arrows` is only known once the cells are written.
    const note = arrows
      ? `<div class="arrow-note">${arrow(0)}${escapeHtml(t.arrowNote)}</div>`
      : "";
    return `<section>${title}${comment}
        <div class="weather-wrap"><table class="weather" style="--mfm-cols:${forecasts.length}">
          <thead>${head}</thead><tbody>${body}</tbody></table></div>
        ${note}</section>`;
  }

  // ── Long texts ──────────────────────────────────────────────────────────

  _stability(stability, t) {
    if (!stability || (!stability.title && !stability.text)) return "";
    const content =
      (stability.title ? french("p", lines(stability.title), "lead") : "") +
      (stability.text ? french("p", lines(stability.text)) : "");
    return this._fold("stability", t.stability, content);
  }

  _fold(key, title, content) {
    if (!content) return "";
    return `<details data-key="${key}"${this._open.has(key) ? " open" : ""}>
        <summary>${escapeHtml(title)}
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M6 15 L12 9 L18 15"></path></svg></summary>
        <div class="fold">${content}</div></details>`;
  }

  /** The day the bulletin is for is in the header: only its issue here. */
  _footer(attrs, t) {
    const issued = toDate(attrs.issued)
      ? fill(t.issued, issueMoment(this._hass, attrs.issued))
      : "";
    return `<footer>${escapeHtml([issued, t.source].filter(Boolean).join(" · "))}</footer>`;
  }

  static get styles() {
    return `
      :host { display: block; }
      ha-card {
        overflow: hidden;
        /* The layout follows the card's width, not the window's: "mfm" is also
         * each column of a wide card, "mfm-whole" the card alone. */
        container: mfm mfm-whole / inline-size;
        display: flex; flex-direction: column;
        color: var(--primary-text-color);
        /* The neutrals come from the theme, the accents from the mockup. */
        --mfm-text: var(--primary-text-color);
        --mfm-muted: var(--secondary-text-color);
        --mfm-line: var(--divider-color);
        --mfm-card: var(--ha-card-background, var(--card-background-color, #fff));
        --mfm-soft: color-mix(in srgb, var(--mfm-text) 5%, var(--mfm-card));
        --mfm-rose-on: var(--mfm-text);
        --mfm-rose-off: color-mix(in srgb, var(--mfm-text) 13%, var(--mfm-card));
        /* The blue is kept for the north side and the fresh snow. */
        --mfm-north: #2F6FA8;
        --mfm-fresh: #2F6FA8;
        --mfm-south: #C98432;
        --mfm-alert: #B3261E;
        --mfm-amended: #8A5A00;
      }
      ha-card.dark {
        --mfm-north: #7FB2E5;
        --mfm-fresh: #7FB2E5;
        --mfm-south: #D9954A;
        --mfm-alert: #FF8A80;
        --mfm-amended: #F2B84B;
      }
      p { margin: 0; }
      h3 { margin: 0; font-size: 15px; font-weight: 700; }
      .unit { font-size: 12px; font-weight: 400; color: var(--mfm-muted); }
      .muted { color: var(--mfm-muted); }
      .strong { font-weight: 600; }
      h4 { margin: 0; font-size: 13px; font-weight: 600; }
      /* Heard, not seen. */
      .sr-only {
        position: absolute; width: 1px; height: 1px; overflow: hidden;
        clip-path: inset(50%); white-space: nowrap;
      }

      /* Météo-France's own summary of the bulletin, on two lines at most (the
       * stability fold has it in full). */
      .headline {
        margin: 0 16px 12px;
        font-size: 14px; font-weight: 600; line-height: 1.35; overflow-wrap: break-word;
        display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden;
      }
      /* Some come all in capitals: they shout less in a normal weight. */
      .headline.capitals { font-weight: 400; }
      .french-note {
        display: flex; align-items: center; gap: 6px; margin: -6px 16px 12px;
        font-size: 11px; color: var(--mfm-muted);
      }
      .french-pill {
        flex: none; font-size: 10px; font-weight: 700; padding: 0 4px;
        border: 1px solid var(--mfm-line); border-radius: 4px;
      }

      /* Several massifs: one tab each, in a row that scrolls when too long. */
      .tabs {
        position: relative; display: flex; gap: 6px; overflow-x: auto;
        padding: 12px 16px 8px; scrollbar-width: thin;
        border-bottom: 1px solid var(--mfm-line);
      }
      .tab, .picker, .option {
        display: flex; align-items: center; gap: 8px; cursor: pointer;
        font: inherit; font-size: 13px; color: var(--mfm-text);
      }
      .tab, .picker {
        background: transparent; border: 1px solid var(--mfm-line); border-radius: 8px;
        padding: 6px 6px 6px 10px; min-height: 36px;
      }
      .tab { flex: none; white-space: nowrap; }
      .tab[aria-selected="true"] {
        background: var(--mfm-soft); border-color: var(--mfm-text); font-weight: 700;
        box-shadow: inset 0 0 0 1px var(--mfm-text);
      }
      /* Inside the row, which would clip an outline drawn outside. */
      .tab:focus-visible, .picker:focus-visible, .option:focus-visible {
        outline: 2px solid var(--primary-color); outline-offset: -4px;
      }
      /* The colours of the scale, kept when the massif shown is greyed. */
      .dot {
        flex: none; min-width: 22px; height: 22px; border-radius: 6px;
        display: flex; align-items: center; justify-content: center;
        background: var(--level); color: ${LEVEL_INK}; font-size: 13px; font-weight: 700;
        box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.25);
      }
      .dot.five { background: #D50000; color: #fff; }
      .dot.none { background: var(--mfm-rose-off); color: var(--mfm-text); box-shadow: none; }
      .massifs > .picker {
        box-sizing: border-box; width: calc(100% - 24px); margin: 12px 12px 8px;
        font-weight: 700; text-align: left;
      }
      .picker .massif-name, .option .massif-name { flex: 1; min-width: 0; overflow-wrap: break-word; }
      .picker svg { flex: none; color: var(--mfm-muted); }
      .picker[aria-expanded="true"] svg { transform: rotate(180deg); }
      /* In the flow of the card, which would clip a floating list. */
      .options {
        list-style: none; margin: 0 12px 8px; padding: 4px;
        border: 1px solid var(--mfm-line); border-radius: 8px;
        max-height: 264px; overflow-y: auto;
      }
      .options[hidden] { display: none; }
      .option { padding: 6px 6px 6px 8px; border-radius: 6px; }
      .option:hover, .option[aria-selected="true"] { background: var(--mfm-soft); }
      .option[aria-selected="true"] { font-weight: 700; }
      .panel { display: flex; flex-direction: column; }

      .head {
        display: flex; align-items: flex-start; gap: 12px; padding: 16px 16px 12px;
        cursor: pointer; border-radius: var(--ha-card-border-radius, 12px);
      }
      .head:focus-visible { outline: 2px solid var(--primary-color); outline-offset: -2px; }
      .who { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
      .name { font-size: 18px; font-weight: 700; overflow-wrap: break-word; }
      .when {
        display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px;
        font-size: 13px; color: var(--mfm-muted);
      }
      .pill {
        font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.03em;
        border: 1px solid currentColor; border-radius: 999px; padding: 1px 8px; white-space: nowrap;
      }
      .amended { color: var(--mfm-amended); }
      .level {
        flex: none; min-width: 64px; overflow: hidden;
        background: var(--level); color: ${LEVEL_INK};
        border-radius: 10px; padding: 6px 10px;
        display: flex; flex-direction: column; align-items: center;
        font-weight: 700; line-height: 1.15; white-space: nowrap;
      }
      .level-max { font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; }
      .level-number { font-size: 28px; line-height: 1.05; }
      .level-label { font-size: 14px; }
      /* Level 5: text on a plain dark red (white on it: 5.48 to 1); the EAWS
       * chequerboard is only a frieze under the text. */
      .level-5, .mini-level.level-5 { background: #D50000; color: #fff; }
      .level-5 { padding-bottom: 0; }
      .level-5::after {
        content: ""; align-self: stretch; height: 7px; margin: 4px -10px 0;
        background: repeating-conic-gradient(#000 0 25%, #FF0000 0 50%) 0 0 / 7px 7px;
      }
      .expired-banner {
        margin: 0 16px 12px; padding: 8px 10px; border-radius: 8px;
        background: color-mix(in srgb, var(--mfm-text) 10%, var(--mfm-card));
        font-size: 13px; font-weight: 600; line-height: 1.35;
        display: flex; align-items: center; gap: 8px;
      }
      .expired-banner svg { flex: none; }
      .notice { padding: 0 16px 16px; font-size: 13px; line-height: 1.45; color: var(--mfm-muted); }
      .notice a { color: var(--primary-color); overflow-wrap: anywhere; }
      .notice + .french-note { margin-top: -8px; }
      .notice.error { color: var(--error-color); padding-top: 16px; }
      .notice.setup { padding-top: 16px; }
      .missing-data { margin: -4px 16px 12px; font-size: 12px; color: var(--mfm-muted); }
      .scope { font-size: 11px; color: var(--mfm-muted); }

      .warning {
        display: flex; align-items: flex-start; gap: 6px;
        font-size: 13px; font-weight: 700; line-height: 1.3; color: var(--mfm-alert);
      }
      .warning svg { flex: none; }

      /* The groups of the columns of a wide card have no box on a narrower one. */
      .columns, .column { display: contents; }

      .where { padding: 0 16px 16px; display: flex; flex-direction: column; gap: 12px; }
      /* Moved below another block, it takes the separator the others carry,
       * and an outlook which comes first there needs none of its own. The
       * block above may be the last one of the previous group. */
      :is(section, .activity, .texts, .where) + .where,
      .column + .column > .where:first-child {
        border-top: 1px solid var(--mfm-line); padding-top: 14px;
      }
      :is(section, .activity, .texts, .where) + .where > .outlook:first-child,
      .column + .column > .where:first-child > .outlook:first-child {
        border-top: 0; padding-top: 0;
      }
      .figures {
        display: flex; gap: 12px; align-items: center;
        background: var(--mfm-soft); border-radius: 10px; padding: 12px;
      }
      .picto { flex: 1 1 176px; max-width: 176px; min-width: 0; }
      .picto svg { display: block; width: 100%; height: auto; overflow: visible; }
      .picto svg.single { width: 128px; max-width: 100%; margin: 0 auto; }
      .rose {
        /* Wide enough for the longest word of its texts, "particulière". */
        flex: 1 1 96px; min-width: 72px;
        display: flex; flex-direction: column; align-items: center; gap: 4px; text-align: center;
      }
      .rose svg { display: block; width: 96px; max-width: 100%; height: auto; }
      .slopes-legend, .slopes-comment {
        max-width: 100%; font-size: 12px; line-height: 1.3; color: var(--mfm-muted);
        overflow-wrap: break-word;
      }
      .slopes-legend strong { display: block; color: var(--mfm-text); font-weight: 600; }
      .no-slopes { font-size: 13px; font-weight: 600; line-height: 1.3; }
      .figures img.official { max-width: 100%; }
      .evolution { font-size: 12px; color: var(--mfm-muted); margin-top: -4px; }
      .problems {
        display: flex; gap: 6px; flex-wrap: wrap;
        list-style: none; margin: 0; padding: 0;
      }
      .chip { font-size: 13px; border: 1px solid var(--mfm-line); border-radius: 8px; padding: 4px 10px; }
      /* The outlook: its day and level, then the comment, beside them on a wide
       * card. */
      .outlook {
        display: flex; align-items: flex-start; gap: 4px 10px;
        border-top: 1px dashed var(--mfm-line); padding-top: 10px;
      }
      .trend {
        flex: none; display: flex; align-items: center; gap: 8px;
        font-size: 13px; font-weight: 600; white-space: nowrap;
      }
      .trend-comment {
        flex: 1; min-width: 0; font-size: 12px; line-height: 1.45; color: var(--mfm-muted);
      }
      .trend-text { display: block; overflow-wrap: break-word; }
      /* A fold of its own: not the look of the long texts. */
      .trend-comment summary { display: block; padding: 0; font-size: inherit; font-weight: 400; }
      .trend-comment:not([open]) summary .trend-text {
        display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; overflow: hidden;
      }
      .trend-comment .more, .trend-comment .less {
        display: inline-block; padding: 2px 0; font-weight: 600; color: var(--mfm-text);
        text-decoration: underline;
      }
      .trend-comment:not([open]) .less, .trend-comment[open] .more { display: none; }
      .mini-level {
        background: var(--level, var(--mfm-rose-off)); color: ${LEVEL_INK};
        border-radius: 6px; padding: 1px 7px; font-weight: 700;
      }
      .band-list {
        list-style: none; margin: 0; padding: 0;
        display: flex; flex-direction: column; gap: 8px; font-size: 13px;
      }
      .band-list li { display: flex; align-items: center; gap: 8px; }

      /* An expired bulletin loses its colours. The badge and the levels written
       * as text take a neutral background rather than a filter, which would turn
       * red into a grey too dark for black text. */
      .expired .level, .expired .mini-level {
        background: var(--mfm-rose-off); color: var(--mfm-text);
      }
      .expired .level-5 { padding-bottom: 6px; }
      .expired .level-5::after { display: none; }
      .expired .figures > * { filter: grayscale(1); }

      section, .activity {
        border-top: 1px solid var(--mfm-line); padding: 14px 16px;
        display: flex; flex-direction: column; gap: 8px;
      }
      .activity { font-size: 13px; line-height: 1.45; }

      .snow-part { display: flex; flex-direction: column; gap: 8px; }
      .snow-part + .snow-part { margin-top: 8px; }
      .legend {
        display: flex; flex-wrap: wrap; gap: 4px 12px; font-size: 12px; color: var(--mfm-muted);
      }
      .legend span { display: inline-flex; align-items: center; gap: 4px; }
      .legend i { box-sizing: border-box; width: 12px; height: 12px; border-radius: 2px; }
      .legend .north { background: var(--mfm-north); }
      .legend .south { background: var(--mfm-south); }
      .legend .observed { background: var(--mfm-fresh); }
      /* A forecast is hatched, on a bar as in the legend. Full colour and
       * outline: the stripes read on a dark card too. */
      .legend .forecast, .fresh-col.forecast .fresh-bar {
        background: repeating-linear-gradient(135deg, var(--mfm-fresh) 0 2.5px, transparent 2.5px 5px);
        border: 1.5px solid var(--mfm-fresh);
      }
      .alt {
        width: 56px; flex: none; text-align: center; white-space: nowrap;
        font-size: 12px; font-weight: 600; font-variant-numeric: tabular-nums;
      }
      .snow > div { display: flex; flex-direction: column; gap: 4px; }
      .snow-row { display: flex; align-items: center; height: 22px; }
      .side { flex: 1; display: flex; align-items: center; gap: 6px; min-width: 0; }
      .side-north { justify-content: flex-end; }
      .value {
        font-size: 12px; color: var(--mfm-muted);
        font-variant-numeric: tabular-nums; min-width: 0;
      }
      .bar { height: 14px; }
      .bar-north { background: var(--mfm-north); border-radius: 3px 0 0 3px; }
      .bar-south { background: var(--mfm-south); border-radius: 0 3px 3px 0; }
      .limit { font-size: 12px; color: var(--mfm-muted); }

      .fresh {
        display: flex; gap: 8px; align-items: flex-end;
        height: var(--mfm-fresh-height, ${FRESH_HEIGHT}px);
      }
      .fresh-col {
        flex: 1; min-width: 0; height: 100%;
        display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: 4px;
      }
      .fresh-label {
        font-size: 12px; font-weight: 700; font-variant-numeric: tabular-nums; white-space: nowrap;
      }
      .fresh-label.none { font-weight: 400; color: var(--mfm-muted); }
      .fresh-bar {
        box-sizing: border-box; width: 100%; flex: none; border-radius: 4px 4px 0 0;
        background: var(--mfm-fresh);
      }
      .fresh-col.forecast .fresh-bar { border-bottom: 0; }
      .fresh-days { display: flex; gap: 8px; border-top: 1px solid var(--mfm-line); padding-top: 6px; }
      .fresh-day {
        flex: 1; min-width: 0; text-align: center; font-size: 11px;
        color: var(--mfm-muted); white-space: nowrap;
      }
      .fresh-day span { white-space: nowrap; }
      .fresh-day.forecast { color: var(--mfm-text); font-weight: 600; }

      .weather-comment { font-size: 12px; line-height: 1.45; color: var(--mfm-muted); }
      .arrow-note {
        display: flex; align-items: center; gap: 4px; font-size: 11px; color: var(--mfm-muted);
      }

      /* Too narrow a card scrolls the table rather than cutting a value. */
      .weather-wrap { overflow-x: auto; }
      table.weather {
        width: 100%; border-collapse: separate; border-spacing: 0; font-size: 12px;
      }
      .weather th, .weather td { padding: 5px 2px; text-align: center; font-weight: 400; }
      .weather thead th { color: var(--mfm-muted); font-weight: 600; padding-bottom: 2px; white-space: nowrap; }
      .weather thead th { vertical-align: top; }
      .weather thead small { display: block; font-size: 10px; font-weight: 400; }
      .weather tbody th {
        width: 92px; text-align: left; padding-left: 8px; color: var(--mfm-text);
      }
      /* The unit in the colour of its label: the secondary one is too pale on
       * the shaded rows. */
      .weather tbody small { font-size: 11px; white-space: nowrap; }
      .weather thead th:first-child { width: 92px; }
      .weather tbody tr:nth-child(odd) > * { background: var(--mfm-soft); }
      .weather tbody tr:nth-child(odd) > :first-child { border-radius: 6px 0 0 6px; }
      .weather tbody tr:nth-child(odd) > :last-child { border-radius: 0 6px 6px 0; }
      /* Numbers never wrap; words wrap between them, never inside. */
      .weather td { font-variant-numeric: tabular-nums; white-space: nowrap; }
      .weather td.sky { white-space: normal; overflow-wrap: normal; hyphens: manual; }
      /* Under the sky, on a line of its own: a number never splits. */
      .sea-top {
        display: flex; align-items: center; justify-content: center; gap: 2px;
        margin-top: 1px; font-size: 11px; white-space: nowrap; color: var(--mfm-muted);
      }
      .wind { display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; }
      /* "variable" over its speed where they do not fit side by side. */
      .wind.variable { flex-wrap: wrap; justify-content: center; row-gap: 0; }

      .texts { border-top: 1px solid var(--mfm-line); display: flex; flex-direction: column; }
      details + details { border-top: 1px solid var(--mfm-line); }
      summary {
        padding: 12px 16px; font-size: 14px; font-weight: 600;
        display: flex; justify-content: space-between; align-items: center;
        cursor: pointer; list-style: none;
      }
      summary::-webkit-details-marker { display: none; }
      summary:focus-visible { outline: 2px solid var(--primary-color); outline-offset: -2px; }
      summary svg { color: var(--mfm-muted); transform: rotate(180deg); transition: transform 0.15s; flex: none; }
      details[open] summary svg { transform: none; }
      .fold {
        padding: 0 16px 14px; font-size: 13px; line-height: 1.45; color: var(--mfm-muted);
        display: flex; flex-direction: column; gap: 6px;
      }
      .fold .lead { color: var(--mfm-text); font-weight: 600; }

      img.official {
        display: block; max-width: 100%; height: auto; margin: 0 auto;
        /* The pictures only exist in a light version. */
        background: #fff; border-radius: 6px;
      }

      footer {
        padding: 10px 16px; font-size: 12px; color: var(--mfm-muted);
        background: var(--mfm-soft); border-top: 1px solid var(--mfm-line);
      }

      /* A wide card (a section several wide, a panel view): the blocks in
       * columns, read one column after the other, between the summary and the
       * footer. Each column is a container of its own: a narrow one is drawn as
       * a narrow card is. */
      @container mfm-whole (min-width: ${TWO_COLUMNS}px) {
        .columns {
          display: grid; grid-template-columns: repeat(2, minmax(0, 1fr));
          grid-template-rows: auto 1fr; border-top: 1px solid var(--mfm-line);
        }
        .columns > .column {
          display: flex; flex-direction: column; min-width: 0;
          container: mfm / inline-size;
        }
        /* One line above all the columns: none above the first block of each. */
        .columns > .column > :is(section, .activity, .texts, .where):first-child {
          border-top: 0;
        }
        .columns > .column > :is(section, .activity, .where):first-child { padding-top: 14px; }
        .columns > .column > .where:first-child > .outlook:first-child {
          border-top: 0; padding-top: 0;
        }

        /* Two groups side by side. */
        .columns.groups-2 > .column:nth-child(1) { grid-area: 1 / 1 / 3 / 2; }
        .columns.groups-2 > .column:nth-child(2) {
          grid-area: 1 / 2 / 3 / 3; border-left: 1px solid var(--mfm-line);
        }
        /* Three groups: two of them stacked, beside the third. */
        .columns.first-1.groups-3 > .column:nth-child(1) {
          grid-area: 1 / 1 / 3 / 2; border-right: 1px solid var(--mfm-line);
        }
        .columns.first-1.groups-3 > .column:nth-child(2) { grid-area: 1 / 2; }
        .columns.first-1.groups-3 > .column:nth-child(3) {
          grid-area: 2 / 2; border-top: 1px solid var(--mfm-line);
        }
        .columns.first-2.groups-3 > .column:nth-child(1) { grid-area: 1 / 1; }
        .columns.first-2.groups-3 > .column:nth-child(2) {
          grid-area: 2 / 1; border-top: 1px solid var(--mfm-line);
        }
        .columns.first-2.groups-3 > .column:nth-child(3) {
          grid-area: 1 / 2 / 3 / 3; border-left: 1px solid var(--mfm-line);
        }
      }

      /* The class twice: above the rules of two columns. */
      @container mfm-whole (min-width: ${THREE_COLUMNS}px) {
        .columns.groups-3.groups-3 {
          grid-template-columns: repeat(3, minmax(0, 1fr)); grid-template-rows: auto;
        }
        .columns.groups-3.groups-3 > .column:nth-child(1) { grid-area: 1 / 1; border: 0; }
        .columns.groups-3.groups-3 > .column:nth-child(2) {
          grid-area: 1 / 2; border: 0; border-left: 1px solid var(--mfm-line);
        }
        .columns.groups-3.groups-3 > .column:nth-child(3) {
          grid-area: 1 / 3; border: 0; border-left: 1px solid var(--mfm-line);
        }
      }

      /* A narrow card (a column of a "sections" view, a phone): the weather
       * labels go above their row, so the four values get the whole width,
       * and the days of fresh snow go on two lines. */
      @container mfm (max-width: 379px) {
        .where, .notice { padding-left: 12px; padding-right: 12px; }
        .head { padding: 12px; gap: 8px; }
        .name { font-size: 16px; }
        .level { min-width: 52px; padding-left: 8px; padding-right: 8px; }
        .level-label { font-size: 13px; }
        .level-5::after { margin-left: -8px; margin-right: -8px; }
        .expired-banner, .headline, .french-note, .missing-data {
          margin-left: 12px; margin-right: 12px;
        }
        /* The comment of the outlook goes under its label. */
        .outlook { flex-direction: column; }
        .trend-comment { flex: none; align-self: stretch; }
        .tabs { padding-left: 12px; padding-right: 12px; }
        section, .activity { padding-left: 12px; padding-right: 12px; }
        summary { padding-left: 12px; padding-right: 12px; }
        .fold { padding-left: 12px; padding-right: 12px; }
        footer { padding-left: 12px; padding-right: 12px; }

        table.weather {
          display: grid;
          grid-template-columns: repeat(var(--mfm-cols, 4), minmax(min-content, 1fr));
          row-gap: 0;
        }
        .weather thead, .weather tbody, .weather tr { display: contents; }
        .weather thead th:first-child { display: none; }
        .weather tbody th {
          grid-column: 1 / -1; width: auto; padding: 6px 2px 2px;
          font-size: 11px; background: none !important; border-radius: 0 !important;
        }
        /* On one line there, the unit is set apart from the altitude. */
        .weather tbody small::before { content: "· "; }
        .weather td { padding: 4px 3px; }
        .weather tbody tr:nth-child(odd) > td:nth-child(2) { border-radius: 6px 0 0 6px; }
        .weather td.sky { font-size: 11px; }
        .no-slopes { font-size: 12px; }
        .wind.variable { font-size: 11px; }

        .fresh, .fresh-days { gap: 4px; }
        .fresh-label { font-size: 10px; }
        .fresh-day span { display: block; }
      }

      /* The narrowest cards: four columns of the weather only fit with less
       * room around the cells and smaller words, for the longest ones
       * ("wechselnd" over its speed, "cubierto", "encoberto"). */
      @container mfm (max-width: 259px) {
        .weather td { padding-left: 1px; padding-right: 1px; }
        .weather td.sky, .wind.variable { font-size: 10px; }
        .sea-top { font-size: 10px; gap: 1px; }
      }
    `;
  }
}

/** "40 cm", or "—" when not given. */
function cm(value) {
  return value === null ? "—" : `${value} cm`;
}

class MeteoFranceMontagneCardEditor extends HTMLElement {
  setConfig(config) {
    this._config = { ...DEFAULTS, ...config };
    this._render();
  }

  set hass(hass) {
    const previous = this._hass;
    this._hass = hass;
    // Once built, only pass `hass` on: rewriting the form's data at every
    // state change would disturb a title being typed. A new language redraws,
    // and so do massifs appearing or going.
    if (
      this._form && language(previous) === language(hass) &&
      this._found === this._massifsFound(hass)
    ) {
      this._form.hass = hass;
      return;
    }
    this._render();
  }

  /** What the picker of massifs and its warning depend on, to be compared. */
  _massifsFound(hass) {
    return `${integrationProblem(hass)}|${riskSensors(hass).join()}`;
  }

  _schema(t) {
    // A selector cannot filter on a translation key: the risk sensors are
    // listed. Without any there is no picker: the editor says why instead.
    const risks = riskSensors(this._hass);
    const massifs = {
      name: "entities",
      required: true,
      selector: {
        entity: {
          multiple: true,
          reorder: true,
          integration: SOURCE_PLATFORM,
          domain: "sensor",
          include_entities: risks,
        },
      },
    };
    return [
      ...(risks.length ? [massifs] : []),
      { name: "title", selector: { text: {} } },
      { name: "official_images", selector: { boolean: {} } },
      { name: "expand_texts", selector: { boolean: {} } },
      { name: "multi_columns", selector: { boolean: {} } },
      {
        name: "sections",
        selector: {
          select: {
            multiple: true,
            reorder: true,
            options: BLOCKS.map((value) => ({
              value,
              label: value === "snow" ? t.snow : t.sectionNames[value],
            })),
          },
        },
      },
      {
        type: "expandable",
        name: "",
        title: t.partsLegend,
        flatten: true,
        schema: [
          {
            type: "grid",
            schema: PARTS.map((part) => ({
              name: `show_${part}`,
              selector: { boolean: {} },
            })),
          },
        ],
      },
    ];
  }

  /**
   * The form only knows the list of massifs: a lone `entity` is written back in
   * it. The list of blocks is filled with those the card shows.
   */
  _data() {
    const { entity, ...config } = this._config;
    return {
      ...config,
      entities: massifIds(this._config),
      multi_columns: multiColumns(config),
      sections: shownBlocks(config.sections),
    };
  }

  _changed(value) {
    this._config = { ...this._data(), ...value };
    // The form may give nothing once every block is removed: the empty list is
    // written, or they would all come back. Every block in the default order is
    // what no option says: nothing is left in the YAML.
    const sections = shownBlocks(value.sections ?? []);
    if (sections.join() === BLOCKS.join()) delete this._config.sections;
    else this._config.sections = sections;
    // On by default: only `false` is written.
    if (multiColumns(this._config)) delete this._config.multi_columns;
    fireEvent(this, "config-changed", { config: this._config });
  }

  _render() {
    if (!this._hass || !this._config) return;
    const t = words(this._hass);
    if (!this._form) {
      this._alert = document.createElement("ha-alert");
      this._alert.setAttribute("alert-type", "warning");
      this.appendChild(this._alert);
      this._form = document.createElement("ha-form");
      this._form.addEventListener("value-changed", (event) =>
        this._changed(event.detail.value)
      );
      this.appendChild(this._form);
    }
    this._form.computeLabel = (schema) => {
      if (schema.name?.startsWith("show_")) {
        return t.sectionNames[schema.name.slice(5)] || schema.name;
      }
      return (
        {
          entities: t.entities,
          title: t.title,
          official_images: t.officialImages,
          expand_texts: t.expandTexts,
          multi_columns: t.multiColumns,
          sections: t.blocks,
        }[schema.name] || schema.name
      );
    };
    this._form.computeHelper = (schema) =>
      ({
        entities: t.entitiesHelper,
        official_images: t.officialImagesHelper,
        sections: t.blocksHelper,
      })[schema.name];
    this._found = this._massifsFound(this._hass);
    const none = !riskSensors(this._hass).length;
    this._alert.hidden = !none;
    this._alert.innerHTML = none
      ? integrationNotice(integrationProblem(this._hass) ?? "empty", t)
      : "";
    this._form.hass = this._hass;
    this._form.schema = this._schema(t);
    this._form.data = this._data();
  }
}

if (!customElements.get(CARD_NAME)) {
  customElements.define(CARD_NAME, MeteoFranceMontagneCard);
}
if (!customElements.get(EDITOR_NAME)) {
  customElements.define(EDITOR_NAME, MeteoFranceMontagneCardEditor);
}

// The card picker: without this entry the card exists but can only be added
// by typing its type. `hass` does not exist yet: the browser's language decides.
const loadWords = words(null);
window.customCards = window.customCards || [];
if (!window.customCards.some((card) => card.type === CARD_NAME)) {
  window.customCards.push({
    type: CARD_NAME,
    name: loadWords.cardName,
    description: loadWords.cardDescription,
    preview: true,
    documentationURL: DOCUMENTATION_URL,
  });
}

// No `hass` yet: this is the browser's language. The first card drawn tells
// the one it takes from Home Assistant.
consoleBadge(`${loadWords.loaded}, lang ${language(null)}`);
