/*!
 * meteo-france-montagne-card — the avalanche and snow bulletin (BERA) of one
 * massif, as Météo-France publishes it: danger level and where it applies,
 * dangerous slopes, avalanche problems, snow depth, fresh snow, mountain
 * weather, snowpack stability and snow quality.
 *
 * The card is given the risk sensor of a massif (`sensor.<massif>_risque`),
 * or several (`entities`), one tab each: everything it draws is in the
 * sensor's attributes, read from the bulletin by the integration. The official
 * pictures of the bulletin, when the integration downloads them, are found by
 * the `entry_id`, `massif_id` and `kind` attributes of the image entities: no
 * entity name is guessed.
 *
 * Layout: docs/maquette/Main.dc.html, corrected after the real data:
 *   - avalanche problems numbered as Météo-France's guide (2 is wind slab);
 *   - as many snow depth levels as the bulletin gives, on a computed scale,
 *     plus the continuous snow limit north and south;
 *   - wind altitudes read from the bulletin (2000/4000 m at Mont-Blanc);
 *   - an evolution of the danger is "in the course of the day", the bulletin
 *     never says when; a split can be geographic (east/west, north/south) as
 *     well as by altitude.
 *
 * Plain JavaScript on HTMLElement, no build step and no dependency, like the
 * Vigilance card. Served by the integration itself from
 * /meteo_france_montagne_frontend/meteo-france-montagne-card.js and declared in
 * the Lovelace resources: nothing to copy into www/.
 */

const CARD_NAME = "meteo-france-montagne-card";
const EDITOR_NAME = "meteo-france-montagne-card-editor";
const INTEGRATION = "meteo_france_montagne";

// The bulletin's times are those of Paris: a massif is drawn in its own time,
// whatever the time zone of the browser.
const TIME_ZONE = "Europe/Paris";

// Past this many massifs, or under this width in pixels, the row of tabs
// gives way to a drop-down list.
const MAX_TABS = 6;
const MIN_TABS_WIDTH = 300;
// The longest delay `setTimeout` takes.
const MAX_DELAY = 2 ** 31 - 1;

// What can be hidden, in the order of the card.
const SECTIONS = [
  "warning",
  "risk",
  "problems",
  "activity",
  "snow_cover",
  "fresh_snow",
  "weather",
  "stability",
  "quality",
  "footer",
];

const DEFAULTS = {
  title: "",
  // The six pictures of the bulletin replace the drawings where one exists.
  // They only come in a light version, hence off by default.
  official_images: false,
  // Stability and quality are long texts: folded unless asked otherwise.
  expand_texts: false,
  ...Object.fromEntries(SECTIONS.map((section) => [`show_${section}`, true])),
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

// The official pictures (`kind` attribute of the image entities), by section.
const IMAGE_KINDS = {
  risk: "montagne-risques",
  slopes: "rose-pentes",
  snow_cover: "montagne-enneigement",
  fresh_snow: "graphe-neige-fraiche",
  weather: "apercu-meteo",
};

const WORDS = {
  fr: {
    cardName: "Météo-France Montagne",
    cardDescription:
      "Bulletin d'estimation du risque d'avalanche (BERA) d'un massif : risque, "
      + "pentes, situations avalancheuses typiques, enneigement, neige fraîche et météo.",
    loaded: "chargée",
    // Typography: a space before a colon in French, none in English.
    colon: " : ",
    noEntity: "Indiquez le capteur de risque d'au moins un massif dans la configuration de la carte.",
    massifs: "Massifs",
    massif: "Massif",
    tabLabel: "%s, risque %s, %s",
    tabMaxLabel: "%s, risque maximal %s, %s",
    tabNotes: {
      missing: "entité introuvable",
      unavailable: "bulletin indisponible",
      off_season: "hors saison",
      not_published: "pas de bulletin publié",
      expired: "bulletin périmé",
    },
    missing: "Entité introuvable : %s",
    unavailable: "Bulletin indisponible pour le moment.",
    offSeason:
      "Pas de bulletin : Météo-France publie le BERA de début novembre à mi-juin.",
    notPublished: "Météo-France ne publie pas de bulletin pour ce massif.",
    expiredSince: "Bulletin périmé depuis %s : dernières données reçues",
    expiredNoDate: "Bulletin périmé : dernières données reçues",
    amended: "Rectifié",
    riskFor: "Risque pour %s",
    max: "max.",
    levels: { 1: "Faible", 2: "Limité", 3: "Marqué", 4: "Fort", 5: "Très fort" },
    riskLabel: "Risque d'avalanche %s",
    riskMaxLabel: "Risque d'avalanche maximal %s",
    warningHigh: "Avis de fort risque d'avalanche",
    warningVeryHigh: "Avis de très fort risque d'avalanche",
    problems: {
      new_snow: "Neige fraîche",
      wind_slab: "Neige ventée",
      persistent_weak_layers: "Couche fragile persistante",
      wet_snow: "Neige humide",
      gliding_snow: "Avalanches de fond",
      no_distinct_avalanche_problem: "Aucune situation prédominante",
    },
    problemCodes: { 1: "new_snow", 2: "wind_slab", 3: "persistent_weak_layers", 4: "wet_snow", 5: "gliding_snow", 6: "no_distinct_avalanche_problem" },
    problem: "Situation %s",
    problemsLabel: "Situations avalancheuses typiques",
    outlook: "Risque maximal %s : %s",
    dayAfter: "J+2",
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
    slopes: "Pentes dangereuses : %s",
    allSlopes: "toutes les orientations",
    noSlopes: "aucune orientation signalée",
    natural: "Départs spontanés",
    accidental: "Déclenchements skieurs",
    snowCover: "Enneigement",
    cm: "cm",
    north: "Nord",
    south: "Sud",
    snowLimit: "Enneigement continu",
    snowAt: "%s m : nord %s, sud %s",
    freshSnow: "Neige fraîche",
    freshUnit: "%s m, cm en 24 h",
    freshUnitNoAlt: "cm en 24 h",
    observed: "observé",
    forecast: "prévu",
    weather: "Météo",
    sky: "Temps",
    freezing: "Iso 0 °C",
    rainSnow: "Pluie-neige",
    wind: "Vent %s m",
    windLow: "Vent bas",
    windHigh: "Vent haut",
    variable: "Var.",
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
    validUntil: "valable jusqu'au %s",
    source: "Météo-France",
    officialImage: "Image officielle du bulletin : %s",
    weatherKeys: {
      clear: "Clair", few_clouds: "Peu nuageux", partly_cloudy: "Nuageux",
      mostly_cloudy: "Très nuageux", overcast: "Couvert", hazy: "Voilé",
      sea_of_clouds: "Mer de nuages", fog: "Brouillard", freezing_fog: "Brouillard givrant",
      light_rain: "Pluie faible", heavy_rain: "Pluie forte", rain_and_snow: "Pluie et neige",
      freezing_rain: "Pluie verglaçante", light_snow: "Neige faible", heavy_snow: "Neige forte",
      showers: "Averses", few_showers: "Rares averses", rain_and_snow_showers: "Averses mêlées",
      snow_showers: "Averses de neige", hail_showers: "Averses de grêle",
      thunderstorms: "Orages", severe_thunderstorms: "Orages violents", unknown: "—",
    },
    // Editor
    entities: "Capteurs de risque des massifs",
    entitiesHelper: "Avec plusieurs massifs, la carte les présente en onglets, dans cet ordre.",
    title: "Titre (le nom du massif par défaut)",
    officialImages: "Images officielles à la place des dessins",
    officialImagesHelper:
      "Demande l'option « images officielles » de l'intégration ; un dessin reste là où l'image manque.",
    expandTexts: "Stabilité et qualité dépliées",
    sectionsLegend: "Sections affichées",
    sectionNames: {
      warning: "Avis de fort risque",
      risk: "Pictogramme et pentes",
      problems: "Situations avalancheuses typiques et J+2",
      activity: "Activité avalancheuse",
      snow_cover: "Enneigement",
      fresh_snow: "Neige fraîche",
      weather: "Météo",
      stability: "Stabilité",
      quality: "Qualité de la neige",
      footer: "Dates du bulletin",
    },
  },
  en: {
    cardName: "Météo-France Montagne",
    cardDescription:
      "Météo-France avalanche bulletin (BERA) of one massif: danger, slopes, "
      + "avalanche problems, snow depth, fresh snow and weather.",
    loaded: "loaded",
    colon: ": ",
    noEntity: "Set the danger sensor of at least one massif in the card configuration.",
    massifs: "Massifs",
    massif: "Massif",
    tabLabel: "%s, danger %s, %s",
    tabMaxLabel: "%s, maximum danger %s, %s",
    tabNotes: {
      missing: "entity not found",
      unavailable: "bulletin unavailable",
      off_season: "off season",
      not_published: "no bulletin published",
      expired: "bulletin expired",
    },
    missing: "Entity not found: %s",
    unavailable: "Bulletin unavailable for now.",
    offSeason:
      "No bulletin: Météo-France publishes the avalanche bulletin from early November to mid-June.",
    notPublished: "Météo-France publishes no bulletin for this massif.",
    expiredSince: "Bulletin expired since %s: last data received",
    expiredNoDate: "Bulletin expired: last data received",
    amended: "Amended",
    riskFor: "Danger for %s",
    max: "max.",
    levels: { 1: "Low", 2: "Moderate", 3: "Considerable", 4: "High", 5: "Very high" },
    riskLabel: "Avalanche danger %s",
    riskMaxLabel: "Maximum avalanche danger %s",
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
    problemCodes: { 1: "new_snow", 2: "wind_slab", 3: "persistent_weak_layers", 4: "wet_snow", 5: "gliding_snow", 6: "no_distinct_avalanche_problem" },
    problem: "Problem %s",
    problemsLabel: "Avalanche problems",
    outlook: "Maximum danger %s: %s",
    dayAfter: "D+2",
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
    slopes: "Dangerous slopes: %s",
    allSlopes: "all aspects",
    noSlopes: "no aspect given",
    natural: "Natural avalanches",
    accidental: "Skier-triggered",
    snowCover: "Snow depth",
    cm: "cm",
    north: "North",
    south: "South",
    snowLimit: "Continuous snow",
    snowAt: "%s m: north %s, south %s",
    freshSnow: "Fresh snow",
    freshUnit: "%s m, cm in 24 h",
    freshUnitNoAlt: "cm in 24 h",
    observed: "observed",
    forecast: "forecast",
    weather: "Weather",
    sky: "Sky",
    freezing: "Freezing level",
    rainSnow: "Rain-snow",
    wind: "Wind %s m",
    windLow: "Wind, low",
    windHigh: "Wind, high",
    variable: "Var.",
    windFrom: {
      N: "north wind", NE: "north-east wind", E: "east wind", SE: "south-east wind",
      S: "south wind", SW: "south-west wind", W: "west wind", NW: "north-west wind",
    },
    windSpeed: "%s, %s km/h",
    windVariable: "variable wind, %s km/h",
    stability: "Snowpack stability",
    quality: "Snow quality",
    issued: "Issued %s",
    validUntil: "valid until %s",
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
      thunderstorms: "Thunderstorms", severe_thunderstorms: "Severe storms", unknown: "—",
    },
    entities: "Danger sensors of the massifs",
    entitiesHelper: "With several massifs, the card shows one tab each, in this order.",
    title: "Title (the massif's name by default)",
    officialImages: "Official pictures instead of drawings",
    officialImagesHelper:
      "Needs the integration's “official pictures” option; a drawing stays where a picture is missing.",
    expandTexts: "Stability and quality unfolded",
    sectionsLegend: "Sections shown",
    sectionNames: {
      warning: "Danger warning",
      risk: "Pictogram and slopes",
      problems: "Avalanche problems and day after",
      activity: "Avalanche activity",
      snow_cover: "Snow depth",
      fresh_snow: "Fresh snow",
      weather: "Weather",
      stability: "Stability",
      quality: "Snow quality",
      footer: "Bulletin dates",
    },
  },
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
  return Object.hasOwn(WORDS, code) ? code : "en";
};
const words = (hass) => WORDS[language(hass)];

const consoleBadge = (message) =>
  console.info(
    `%c MÉTÉO-FRANCE-MONTAGNE-CARD %c ${message} `,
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

/** "lun 16" / "Mon 16". */
const shortDay = (hass, value) => {
  const p = parts(hass, value, { weekday: "short", day: "numeric" });
  return p ? `${bare(p.weekday)} ${p.day}` : "—";
};

/** The day of the month as written in a date: "1er" in French. */
const dayNumber = (hass, day) => (language(hass) === "fr" && day === "1" ? "1er" : day);

/** "mardi 1er déc." / "Tuesday 1 Dec", or "" without a date. */
const longDay = (hass, value) => {
  const p = parts(hass, value, { weekday: "long", day: "numeric", month: "short" });
  // No-break space: the day never leaves its month.
  return p ? `${p.weekday} ${dayNumber(hass, p.day)}\u00a0${p.month}` : "";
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
  return `${p.weekday} ${p.day}\u00a0${p.month} ${p.hour}:${p.minute}`;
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
 * Whether `id` is the risk sensor of a massif, the only entity the card
 * takes. Among the sensors, it alone has the `integration` and `massif_id`
 * attributes; the registry's translation key still tells it apart while it is
 * unavailable, without attributes.
 */
const isRiskSensor = (hass, id) => {
  if (!id.startsWith("sensor.")) return false;
  const attrs = hass.states[id]?.attributes;
  if (attrs?.integration === INTEGRATION && attrs.massif_id !== undefined) return true;
  const entry = hass.entities?.[id];
  return entry?.platform === INTEGRATION && entry.translation_key === "risk";
};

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
  const stateObj = hass.states[id];
  const attrs = stateObj?.attributes || {};
  const name = attrs.massif || attrs.friendly_name || id;
  const none = (note) => ({ name, level: null, note });
  if (!stateObj) return none("missing");
  if (attrs.status === "off_season" || attrs.status === "not_published") {
    return none(attrs.status);
  }
  if (isExpired(attrs)) return none("expired");
  if (stateObj.state === "unavailable" || !attrs.risk) return none("unavailable");
  const current = level(stateObj.state) ?? level(attrs.risk.max_level);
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
    this._images = null;
    // The first moment a bulletin drawn as current stops being so, or null,
    // and the timer that redraws then.
    this._expiresAt = null;
    this._timer = null;
    this._detached = false;
    // The massifs of the configuration, and the one shown.
    this._massifs = [];
    this._selected = null;
    // For the drop-down list: a card too narrow for tabs, and the list open.
    this._narrow = false;
    this._listOpen = false;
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
   * every massif followed, the one picked in the card picker first.
   */
  static getStubConfig(hass, entities, entitiesFallback) {
    const ours = (id) => isRiskSensor(hass, id);
    const chosen = [...(entities || []), ...(entitiesFallback || [])].find(ours);
    const followed = Object.keys(hass.states).filter(ours);
    return {
      type: `custom:${CARD_NAME}`,
      entities: massifIds({ entity: chosen, entities: followed }),
    };
  }

  setConfig(config) {
    const massifs = massifIds(config);
    if (!massifs.length) {
      throw new Error(words(this._hass).noEntity);
    }
    this._clearTimer();
    this._config = { ...DEFAULTS, ...config };
    this._massifs = massifs;
    const last = massifs.length > 1 ? recall(massifs) : null;
    this._selected = massifs.includes(last) ? last : massifs[0];
    this._listOpen = false;
    this._open = new Set(this._config.expand_texts ? ["stability", "quality"] : []);
    this._images = null;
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
    const watched = [...this._massifs, ...Object.values(this._images?.ids || {})];
    if (watched.some((id) => previous.states[id] !== next.states[id])) return true;
    // Image entities created after the card was drawn.
    return (
      this._config.official_images &&
      Object.keys(previous.states).length !== Object.keys(next.states).length
    );
  }

  getCardSize() {
    const sizes = {
      warning: 1, risk: 3, problems: 1, activity: 2, snow_cover: 3,
      fresh_snow: 3, weather: 4, stability: 1, quality: 1, footer: 1,
    };
    const tabs = this._massifs.length > 1 ? 1 : 0;
    return 1 + tabs + SECTIONS.reduce(
      (total, section) => total + (this._config[`show_${section}`] ? sizes[section] : 0),
      0
    );
  }

  /**
   * "Sections" views: full width by default, the height follows the content.
   * Three quarters of the narrowest section (about 230 px) is the least the
   * weather table and the six days of fresh snow are drawn in whole. With
   * `rows: "auto"` the row of tabs is counted with the rest of the content.
   */
  getGridOptions() {
    return { columns: 12, min_columns: 9, rows: "auto" };
  }

  // ── Official pictures ───────────────────────────────────────────────────

  /** The image entities of the same entry and massif, by kind. */
  _resolveImages(attrs) {
    const states = this._hass.states;
    const key = `${attrs.entry_id}|${attrs.massif_id}|${Object.keys(states).length}`;
    if (this._images?.key === key) return this._images;
    const ids = {};
    for (const [id, state] of Object.entries(states)) {
      const other = state.attributes;
      if (
        id.startsWith("image.") &&
        other.integration === INTEGRATION &&
        other.entry_id === attrs.entry_id &&
        String(other.massif_id) === String(attrs.massif_id) &&
        other.kind
      ) {
        ids[other.kind] = id;
      }
    }
    this._images = { key, ids };
    return this._images;
  }

  /** An <img> of the official picture of `section`, or "" to draw instead. */
  _image(section, t) {
    if (!this._config.official_images) return "";
    const kind = IMAGE_KINDS[section];
    const id = this._images?.ids[kind];
    const state = id && this._hass.states[id];
    const src = state?.attributes.entity_picture;
    if (!src || state.state === "unavailable") return "";
    return `<img class="official" src="${escapeHtml(src)}" alt="${escapeHtml(
      fill(t.officialImage, state.attributes.friendly_name || kind)
    )}" loading="lazy">`;
  }

  // ── Rendering ───────────────────────────────────────────────────────────

  _render() {
    if (!this._hass || !this._massifs.length) return;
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

    // A redraw replaces every element: where the focus and the row of tabs
    // were is read first.
    const focused = this._focusedSelector();
    const scrolled = this.shadowRoot.querySelector(".tabs")?.scrollLeft;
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
    if (focused) this.shadowRoot.querySelector(focused)?.focus({ preventScroll: true });
    this._schedule();
  }

  /** The massif shown: its body, and whether its bulletin is past. */
  _view(t) {
    const id = this._selected;
    const stateObj = this._hass.states[id];
    if (!stateObj) {
      return {
        body: `<div class="notice error">${escapeHtml(fill(t.missing, id))}</div>`,
        expired: false,
      };
    }
    const attrs = stateObj.attributes || {};
    this._resolveImages(attrs);
    const expired = isExpired(attrs);
    return { body: this._body(stateObj, attrs, expired, t), expired };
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
      .map((id) => this._hass.states[id]?.attributes)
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
      this._listOpen = false;
      this._render();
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
      this._toggleList(!this._listOpen);
      if (this._listOpen) this._focusItem(this._massifs.indexOf(this._selected));
    }
  }

  /**
   * Tabs: the arrows, Home and End move and show the massif at once. List:
   * they only move; Enter or Space chooses, Escape gives up.
   */
  _onNavKey(event) {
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

  _body(stateObj, attrs, expired, t) {
    const show = (section) => this._config[`show_${section}`] !== false;
    const status = attrs.status;
    const name = this._config.title || attrs.massif || attrs.friendly_name || "";

    if (status === "off_season" || status === "not_published") {
      const text =
        status === "off_season"
          ? t.offSeason
          : attrs.message
            ? attrs.message
            : t.notPublished;
      return `${this._head(name, null, t)}
        <div class="notice">${escapeHtml(text)}</div>`;
    }
    if (stateObj.state === "unavailable" || !attrs.risk) {
      return `${this._head(name, null, t)}
        <div class="notice">${escapeHtml(t.unavailable)}</div>`;
    }

    // The sensor of an expired bulletin may have no state left.
    const current = expired
      ? level(attrs.risk.max_level)
      : level(stateObj.state) ?? level(attrs.risk.max_level);

    const blocks = [
      this._head(name, {
        level: current,
        maximumOnly: isMaximumOnly(attrs.risk.bands, current),
        validUntil: attrs.valid_until,
        amended: Boolean(attrs.amended),
      }, t),
    ];
    if (expired) blocks.push(this._expiredBanner(attrs, t));
    if (show("warning") && attrs.warning) blocks.push(this._warning(attrs.warning, t));
    const where = [];
    if (show("risk")) where.push(this._figures(attrs, t));
    if (show("problems")) where.push(this._chips(attrs, expired, t));
    if (where.join("")) blocks.push(`<div class="where">${where.join("")}</div>`);
    if (show("activity")) blocks.push(this._activity(attrs.activity, t));
    if (show("snow_cover")) blocks.push(this._snowCover(attrs.snow_cover, t));
    if (show("fresh_snow")) blocks.push(this._freshSnow(attrs.fresh_snow, t));
    if (show("weather")) blocks.push(this._weather(attrs.weather, t));
    const texts = [];
    if (show("stability")) texts.push(this._stability(attrs.stability, t));
    if (show("quality")) texts.push(this._fold("quality", t.quality, attrs.quality ? `<p>${lines(attrs.quality)}</p>` : ""));
    if (texts.join("")) blocks.push(`<div class="texts">${texts.join("")}</div>`);
    if (show("footer")) blocks.push(this._footer(attrs, t));
    return blocks.join("");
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
          when ? `<div class="when">${when}</div>` : ""}</div>${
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

  _warning(text, t) {
    const upper = String(text).toUpperCase();
    const label = /TR[EÈ]S FORT/.test(upper)
      ? t.warningVeryHigh
      : /FORT/.test(upper)
        ? t.warningHigh
        : capitalize(String(text).toLowerCase());
    return `<div class="warning" role="alert">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M12 3 L22 20 H2 Z"></path><path d="M12 10 V14"></path><path d="M12 17 V17.5"></path>
        </svg>${escapeHtml(label)}</div>`;
  }

  // ── Where: the pictogram and the rose ────────────────────────────────────

  _figures(attrs, t) {
    const risk = attrs.risk || {};
    const bands = Array.isArray(risk.bands) ? risk.bands : [];
    const picto = this._image("risk", t) || this._pictogram(risk, bands, t);
    const rose = this._image("slopes", t) || this._rose(attrs.slopes, t);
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
    return `<div class="figures">
        <div class="picto">${picto}</div>
        <div class="rose">${rose}</div>
      </div>${caption}`;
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
        `<text x="${vertical ? x : x - 28}" y="${vertical ? y - 17 : y + 4}" font-size="11"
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
        <text x="124" y="37" font-size="11" font-weight="700" text-anchor="middle"
          fill="var(--mfm-text)">N</text>
      </svg>`;
    }

    // No split: the whole mountain at one level.
    const band = bands[0] || { level: risk.max_level, evolution: null };
    return `${open}
      ${paint("M64 8 L124 108 H4 Z", band, 64)}
      ${outline}
      ${plate(64, 88, band, 16)}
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

  _rose(slopes, t) {
    const aspects = new Set(Array.isArray(slopes?.aspects) ? slopes.aspects : []);
    const listed = ASPECTS.filter((aspect) => aspects.has(aspect));
    const described =
      listed.length === ASPECTS.length
        ? t.allSlopes
        : listed.length
          ? listed.map((aspect) => t.aspects[aspect]).join(", ")
          : t.noSlopes;
    const sectors = ASPECTS.map(
      (aspect, index) =>
        `<path d="${ROSE_SECTORS[index]}" fill="${
          aspects.has(aspect) ? "var(--mfm-rose-on)" : "var(--mfm-rose-off)"
        }" stroke="var(--mfm-soft)" stroke-width="2"></path>`
    ).join("");
    return `<svg viewBox="0 0 100 100" role="img"
        aria-label="${escapeHtml(fill(t.slopes, described))}">
        ${slopes?.comment ? `<title>${escapeHtml(slopes.comment)}</title>` : ""}
        ${sectors}
        <circle cx="50" cy="50" r="13" fill="var(--mfm-soft)"></circle>
        <text x="50" y="54" font-size="11" font-weight="700" text-anchor="middle"
          fill="var(--mfm-text)">N</text>
      </svg>`;
  }

  // ── Avalanche problems and the day after ─────────────────────────────────

  _chips(attrs, expired, t) {
    const problems = Array.isArray(attrs.problems) ? attrs.problems : [];
    const chips = problems
      .map((problem) => {
        const code = num(problem.code);
        const key = problem.known === false ? null : problem.key || t.problemCodes[code];
        const label = t.problems[key] || fill(t.problem, code ?? "?");
        return `<li class="chip"><span class="code" aria-hidden="true">${code ?? "?"}</span>${
          escapeHtml(label)}</li>`;
      })
      .join("");
    // The day an expired bulletin looks ahead to is today, or already past.
    const outlook = (!expired && attrs.outlook) || {};
    const next = level(outlook.level);
    let day = "";
    if (next !== null) {
      const p = parts(this._hass, outlook.date, { weekday: "short" });
      const dayName = p ? capitalize(p.weekday) : t.dayAfter;
      const long = parts(this._hass, outlook.date, { weekday: "long", day: "numeric" });
      const spoken = fill(t.outlook, long ? `${long.weekday} ${long.day}` : t.dayAfter, `${next}, ${t.levels[next]}`);
      day = `<div class="outlook" role="img" aria-label="${escapeHtml(spoken)}"
          ${outlook.comment ? `title="${escapeHtml(outlook.comment)}"` : ""}>
          <span aria-hidden="true">${escapeHtml(dayName)}</span>
          <span class="mini-level${next === 5 ? " level-5" : ""}" aria-hidden="true"
            style="--level:${LEVEL_COLORS[next]}">${next}</span></div>`;
    }
    if (!chips && !day) return "";
    return `<div class="chips">
        <ul class="problems" aria-label="${escapeHtml(t.problemsLabel)}">${chips}</ul>
        ${day}</div>`;
  }

  // ── Avalanche activity ──────────────────────────────────────────────────

  _activity(activity, t) {
    if (!activity) return "";
    const rows = [];
    if (activity.natural) rows.push([t.natural, activity.natural]);
    if (activity.accidental) rows.push([t.accidental, activity.accidental]);
    if (!rows.length && activity.summary) {
      return `<section class="activity"><p class="muted">${lines(activity.summary)}</p></section>`;
    }
    if (!rows.length) return "";
    return `<section class="activity">${rows
      .map(
        ([label, text]) =>
          `<p><span class="strong">${escapeHtml(label)} · </span><span class="muted">${lines(text)}</span></p>`
      )
      .join("")}</section>`;
  }

  // ── Snow depth ──────────────────────────────────────────────────────────

  _snowCover(cover, t) {
    const image = this._image("snow_cover", t);
    const levels = (Array.isArray(cover?.levels) ? cover.levels : [])
      .filter((row) => num(row.altitude) !== null)
      .sort((a, b) => num(b.altitude) - num(a.altitude));
    if (!image && !levels.length) return "";
    const title = `<h3>${escapeHtml(t.snowCover)} <span class="unit">· ${t.cm}</span></h3>`;
    const north = num(cover?.limit_north);
    const south = num(cover?.limit_south);
    const limit =
      north !== null || south !== null
        ? `<div class="limit">${escapeHtml(t.snowLimit)} · ${escapeHtml(t.north)} ${
            north !== null ? `${north}\u00a0m` : "—"} · ${escapeHtml(t.south)} ${
            south !== null ? `${south}\u00a0m` : "—"}</div>`
        : "";
    if (image) return `<section>${title}${image}${limit}</section>`;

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
            <div class="alt">${num(row.altitude)}</div>
            <div class="side side-south">${bar(s, "south")}<span class="value">${s ?? "—"}</span></div>
          </div>`;
      })
      .join("");
    return `<section>${title}
        <div class="snow-head" aria-hidden="true"><div class="n">${escapeHtml(t.north)}</div>
          <div class="alt"></div><div class="s">${escapeHtml(t.south)}</div></div>
        <div class="snow" role="img" aria-label="${escapeHtml(`${t.snowCover}${t.colon}${spoken}`)}">
          <div aria-hidden="true">${rows}</div></div>
        ${limit}</section>`;
  }

  // ── Fresh snow ──────────────────────────────────────────────────────────

  _freshSnow(fresh, t) {
    const image = this._image("fresh_snow", t);
    const days = Array.isArray(fresh?.days) ? fresh.days : [];
    if (!image && !days.length) return "";
    const altitude = num(fresh?.altitude);
    const unit = altitude !== null
      ? fill(t.freshUnit, altitude).replace(/^(\d+) m/, "$1\u00a0m")
      : t.freshUnitNoAlt;
    const title = `<h3>${escapeHtml(t.freshSnow)} <span class="unit">· ${escapeHtml(unit)}</span></h3>`;
    if (image) return `<section>${title}${image}</section>`;

    const scale = Math.max(10, ...days.map((day) => num(day.max) ?? 0));
    const height = (value) => Math.round(((value ?? 0) / scale) * 84);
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
        const forecast = Boolean(day.forecast);
        return `<div class="fresh-col${forecast ? " forecast" : ""}">
            <div class="fresh-label">${escapeHtml(amount(day))}</div>
            <div class="fresh-max" style="height:${height(num(day.max))}px">
              <div class="fresh-min" style="height:${height(num(day.min))}px"></div>
            </div></div>`;
      })
      .join("");
    const labels = days
      .map((day) => {
        const p = parts(this._hass, day.date, { weekday: "short", day: "numeric" });
        const text = p
          ? `<span>${escapeHtml(bare(p.weekday))}</span> <span>${escapeHtml(p.day)}</span>`
          : "—";
        return `<div class="fresh-day${day.forecast ? " forecast" : ""}">${text}</div>`;
      })
      .join("");
    return `<section>${title}
        <div role="img" aria-label="${escapeHtml(`${t.freshSnow}, ${unit}${t.colon}${spoken}`)}">
          <div class="fresh" aria-hidden="true">${columns}</div>
          <div class="fresh-days" aria-hidden="true">${labels}</div>
        </div></section>`;
  }

  // ── Weather ─────────────────────────────────────────────────────────────

  _weather(weather, t) {
    const image = this._image("weather", t);
    const forecasts = Array.isArray(weather?.forecasts) ? weather.forecasts : [];
    if (!image && !forecasts.length) return "";
    const first = forecasts.find((forecast) => toDate(forecast.time));
    const p = first ? parts(this._hass, first.time, { weekday: "long" }) : null;
    const title = `<h3>${escapeHtml(t.weather)}${
      p ? ` <span class="unit">· ${escapeHtml(p.weekday)}</span>` : ""}</h3>`;
    if (image) return `<section>${title}${image}</section>`;

    const metres = (value) => (num(value) !== null ? `${num(value)}\u00a0m` : "—");
    const wind = (value) => {
      const speed = num(value?.speed);
      const direction = value?.direction;
      if (speed === null && !direction) return "<span>—</span>";
      const shown = speed ?? "—";
      if (direction === "variable" || !(direction in WIND_ANGLES)) {
        return `<span class="wind" title="${escapeHtml(fill(t.windVariable, shown))}">${
          direction === "variable" ? `${t.variable} ` : ""}${shown}</span>`;
      }
      const spoken = fill(t.windSpeed, t.windFrom[direction], shown);
      return `<span class="wind" role="img" aria-label="${escapeHtml(spoken)}" title="${escapeHtml(spoken)}">
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"
            style="transform:rotate(${(WIND_ANGLES[direction] + 180) % 360}deg)">
            <path d="M6 1 L10 10 L6 8 L2 10 Z" fill="currentColor"></path></svg>${shown}</span>`;
    };
    const low = num(weather.wind_altitude_low);
    const high = num(weather.wind_altitude_high);
    const rows = [
      [t.sky, (f) => escapeHtml(t.weatherKeys[f.weather] || t.weatherKeys.unknown)],
      [t.freezing, (f) => metres(f.freezing_level)],
      [t.rainSnow, (f) => (f.dry ? "—" : metres(f.rain_snow_limit))],
      // A non-breaking space: "2000 m" never splits over two lines.
      [low !== null ? fill(t.wind, low).replace(/ m$/, "\u00a0m") : t.windLow, (f) => wind(f.wind_low)],
      [high !== null ? fill(t.wind, high).replace(/ m$/, "\u00a0m") : t.windHigh, (f) => wind(f.wind_high)],
    ];
    const head = `<tr><th scope="col"></th>${forecasts
      .map((f) => `<th scope="col">${escapeHtml(hourLabel(this._hass, f.time))}</th>`)
      .join("")}</tr>`;
    const body = rows
      .map(
        ([label, cell]) =>
          `<tr><th scope="row">${escapeHtml(label)}</th>${forecasts
            .map((f) => `<td${label === t.sky ? ' class="sky"' : ""}>${cell(f)}</td>`)
            .join("")}</tr>`
      )
      .join("");
    return `<section>${title}
        <div class="weather-wrap"><table class="weather" style="--mfm-cols:${forecasts.length}">
          <thead>${head}</thead><tbody>${body}</tbody></table></div>
      </section>`;
  }

  // ── Long texts ──────────────────────────────────────────────────────────

  _stability(stability, t) {
    if (!stability || (!stability.title && !stability.text)) return "";
    const content =
      (stability.title ? `<p class="lead">${lines(stability.title)}</p>` : "") +
      (stability.text ? `<p>${lines(stability.text)}</p>` : "");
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

  _footer(attrs, t) {
    const issued = toDate(attrs.issued);
    const until = toDate(attrs.valid_until);
    const dates = [
      issued ? fill(t.issued, moment(this._hass, attrs.issued)) : "",
      until ? fill(t.validUntil, moment(this._hass, attrs.valid_until)) : "",
    ].filter(Boolean);
    return `<footer><span class="dates">${escapeHtml(dates.join(" · "))}</span>
        <span class="source">${escapeHtml(t.source)}</span></footer>`;
  }

  static get styles() {
    return `
      :host { display: block; }
      ha-card {
        overflow: hidden;
        /* The layout follows the card's width, not the window's. */
        container: mfm / inline-size;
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
        --mfm-accent: #2F6FA8;
        --mfm-accent-2: #8CB6DC;
        --mfm-accent-soft: #C9DDF0;
        --mfm-north: #2F6FA8;
        --mfm-south: #E0A458;
        --mfm-south-text: #9A5F14;
        --mfm-amended: #8A5A00;
      }
      ha-card.dark {
        --mfm-accent: #7FB2E5;
        --mfm-accent-2: #3E6A93;
        --mfm-accent-soft: #2B4560;
        --mfm-north: #7FB2E5;
        --mfm-south: #D9954A;
        --mfm-south-text: #E0A35E;
        --mfm-amended: #F2B84B;
      }
      p { margin: 0; }
      h3 { margin: 0; font-size: 15px; font-weight: 700; }
      .unit { font-size: 12px; font-weight: 400; color: var(--mfm-muted); }
      .muted { color: var(--mfm-muted); }
      .strong { font-weight: 600; }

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
      .notice.error { color: var(--error-color); padding-top: 16px; }

      .warning {
        margin: 0 16px 12px; padding: 10px 12px; border-radius: 8px;
        background: ${WARNING_COLOR}; color: #fff;
        font-size: 14px; font-weight: 600;
        display: flex; align-items: center; gap: 8px;
      }
      .warning svg { flex: none; }

      .where { padding: 0 16px 16px; display: flex; flex-direction: column; gap: 12px; }
      .figures {
        display: flex; gap: 12px; align-items: center;
        background: var(--mfm-soft); border-radius: 10px; padding: 12px;
      }
      .picto { flex: 1 1 176px; max-width: 176px; min-width: 0; }
      .picto svg { display: block; width: 100%; height: auto; overflow: visible; }
      .rose { flex: 1 1 96px; display: flex; justify-content: center; min-width: 0; }
      .rose svg { display: block; width: 96px; max-width: 100%; height: auto; }
      .figures img.official { max-width: 100%; }
      .evolution { font-size: 12px; color: var(--mfm-muted); margin-top: -4px; }
      .chips { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
      .problems {
        display: flex; gap: 6px; flex-wrap: wrap; flex: 1;
        list-style: none; margin: 0; padding: 0;
      }
      .chip {
        display: flex; align-items: center; gap: 6px; font-size: 12px;
        border: 1px solid var(--mfm-line); border-radius: 999px; padding: 3px 10px 3px 3px;
      }
      .code {
        width: 20px; height: 20px; border-radius: 999px;
        background: var(--mfm-accent); color: var(--mfm-card); font-weight: 700;
        display: flex; align-items: center; justify-content: center; flex: none;
      }
      .outlook { font-size: 12px; color: var(--mfm-muted); display: flex; align-items: center; gap: 6px; }
      .mini-level {
        background: var(--level, var(--mfm-rose-off)); color: ${LEVEL_INK};
        border-radius: 6px; padding: 1px 7px; font-weight: 700;
      }
      .band-list {
        list-style: none; margin: 0; padding: 0;
        display: flex; flex-direction: column; gap: 8px; font-size: 13px;
      }
      .band-list li { display: flex; align-items: center; gap: 8px; }

      /* An expired bulletin loses its colours. The badge, the warning and the
       * levels written as text take a neutral background rather than a filter,
       * which would turn red into a grey too dark for black text. */
      .expired .level, .expired .mini-level, .expired .warning {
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

      .snow-head { display: flex; font-size: 12px; font-weight: 600; }
      .snow-head .n { flex: 1; text-align: right; color: var(--mfm-north); }
      .snow-head .s { flex: 1; color: var(--mfm-south-text); }
      .alt {
        width: 56px; flex: none; text-align: center;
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

      .fresh { display: flex; gap: 8px; align-items: flex-end; height: 112px; }
      .fresh-col {
        flex: 1; min-width: 0; height: 112px;
        display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: 4px;
      }
      .fresh-label {
        font-size: 11px; color: var(--mfm-muted);
        font-variant-numeric: tabular-nums; white-space: nowrap;
      }
      .fresh-max {
        width: 100%; box-sizing: border-box; border-radius: 4px 4px 0 0;
        background: var(--mfm-accent-soft);
        display: flex; align-items: flex-end;
      }
      .fresh-min { width: 100%; background: var(--mfm-accent); }
      .fresh-col.forecast .fresh-max {
        background: transparent; border: 1.5px dashed var(--mfm-accent); border-bottom: 0;
      }
      .fresh-col.forecast .fresh-max[style*="height:0px"] { border: 0; }
      .fresh-col.forecast .fresh-min { background: var(--mfm-accent-2); }
      .fresh-days { display: flex; gap: 8px; border-top: 1px solid var(--mfm-line); padding-top: 6px; }
      .fresh-day {
        flex: 1; min-width: 0; text-align: center; font-size: 11px;
        color: var(--mfm-muted); white-space: nowrap;
      }
      .fresh-day span { white-space: nowrap; }
      .fresh-day.forecast { color: var(--mfm-accent); font-weight: 600; }

      /* Too narrow a card scrolls the table rather than cutting a value. */
      .weather-wrap { overflow-x: auto; }
      table.weather {
        width: 100%; border-collapse: separate; border-spacing: 0; font-size: 12px;
      }
      .weather th, .weather td { padding: 5px 2px; text-align: center; font-weight: 400; }
      .weather thead th { color: var(--mfm-muted); font-weight: 600; padding-bottom: 2px; white-space: nowrap; }
      .weather tbody th {
        width: 92px; text-align: left; padding-left: 8px; color: var(--mfm-muted);
      }
      .weather thead th:first-child { width: 92px; }
      .weather tbody tr:nth-child(odd) > * { background: var(--mfm-soft); }
      .weather tbody tr:nth-child(odd) > :first-child { border-radius: 6px 0 0 6px; }
      .weather tbody tr:nth-child(odd) > :last-child { border-radius: 0 6px 6px 0; }
      /* Numbers never wrap; words wrap between them, never inside. */
      .weather td { font-variant-numeric: tabular-nums; white-space: nowrap; }
      .weather td.sky { white-space: normal; overflow-wrap: normal; hyphens: manual; }
      .wind { display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; }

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
        display: flex; justify-content: space-between; gap: 4px 12px; flex-wrap: wrap;
      }
      footer .dates { flex: 1; min-width: 0; }
      footer .source { white-space: nowrap; }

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
        .warning, .expired-banner { margin-left: 12px; margin-right: 12px; }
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
        .weather td { padding: 4px 3px; }
        .weather tbody tr:nth-child(odd) > td:nth-child(2) { border-radius: 6px 0 0 6px; }
        .weather td.sky { font-size: 11px; }

        .fresh, .fresh-days { gap: 4px; }
        .fresh-label { font-size: 10px; }
        .fresh-day span { display: block; }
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
    // state change would disturb a title being typed. A new language redraws.
    if (this._form && language(previous) === language(hass)) {
      this._form.hass = hass;
      return;
    }
    this._render();
  }

  _schema(t) {
    // A selector cannot filter on an attribute: the risk sensors are listed.
    // With none to list, every sensor of the integration stays offered, rather
    // than an empty picker.
    const risks = Object.keys(this._hass.states).filter((id) => isRiskSensor(this._hass, id));
    return [
      {
        name: "entities",
        required: true,
        selector: {
          entity: {
            multiple: true,
            reorder: true,
            integration: INTEGRATION,
            domain: "sensor",
            ...(risks.length ? { include_entities: risks } : {}),
          },
        },
      },
      { name: "title", selector: { text: {} } },
      { name: "official_images", selector: { boolean: {} } },
      { name: "expand_texts", selector: { boolean: {} } },
      {
        type: "expandable",
        name: "",
        title: t.sectionsLegend,
        flatten: true,
        schema: [
          {
            type: "grid",
            schema: SECTIONS.map((section) => ({
              name: `show_${section}`,
              selector: { boolean: {} },
            })),
          },
        ],
      },
    ];
  }

  /** The form only knows the list: a lone `entity` is written back in it. */
  _data() {
    const { entity, ...config } = this._config;
    return { ...config, entities: massifIds(this._config) };
  }

  _changed(value) {
    this._config = { ...this._data(), ...value };
    fireEvent(this, "config-changed", { config: this._config });
  }

  _render() {
    if (!this._hass || !this._config) return;
    const t = words(this._hass);
    if (!this._form) {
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
        }[schema.name] || schema.name
      );
    };
    this._form.computeHelper = (schema) =>
      ({ entities: t.entitiesHelper, official_images: t.officialImagesHelper })[schema.name];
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
    documentationURL: "https://meteofrance.com/meteo-montagne",
  });
}

// No `hass` yet: this is the browser's language. The first card drawn tells
// the one it takes from Home Assistant.
consoleBadge(`${loadWords.loaded}, lang ${language(null)}`);
