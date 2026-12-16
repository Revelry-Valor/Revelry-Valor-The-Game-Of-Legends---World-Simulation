import { readRanges, type Ranges } from './habitat';
/**
 * The library (REDESIGN.md, 8.2–8.3 and SPECIES.md): the data the simulation reads, made in the
 * creators: traits, resources, sentient species and their races, and beasts. One shared library
 * lives on the device; each world starts with a copy of it and may change its copy freely.
 */

/** The race stat block, as in the author's sheet (Human is the yardstick). */
export const STAT_KEYS = ['health', 'armor', 'strength', 'agility', 'constitution', 'willpower', 'intelligence', 'wisdom', 'mana', 'stamina', 'speed', 'flying', 'climbing', 'leaping', 'swimming'] as const;
export type StatKey = (typeof STAT_KEYS)[number];
export const STAT_NAMES: Record<StatKey, string> = {
  health: 'Health',
  armor: 'Natural armour',
  strength: 'Strength',
  agility: 'Agility',
  constitution: 'Constitution',
  willpower: 'Willpower',
  intelligence: 'Intelligence',
  wisdom: 'Wisdom',
  mana: 'Mana',
  stamina: 'Stamina',
  speed: 'Speed',
  flying: 'Flying',
  climbing: 'Climbing',
  leaping: 'Leaping',
  swimming: 'Swimming',
};
/** What each stat becomes in the simulation (SPECIES.md, "How the stats translate"). */
export const STAT_HINTS: Partial<Record<StatKey, string>> = {
  health: 'Toughness: how much harm it takes to bring one down.',
  armor: 'Hide, scales, bark or stone.',
  willpower: 'Morale: how long troops hold before breaking.',
  intelligence: 'Learning and technology speed.',
  wisdom: 'Leadership, judgement, diplomacy.',
  mana: 'Power level of hero mages.',
  stamina: 'How long they can march or work before resting.',
  speed: 'Marching speed: 30 (Human) is an ordinary day’s march.',
  flying: 'Flying speed (0 = cannot fly). Flyers cross layers and impassable ground.',
  climbing: 'Climbing (0 = cannot). Helps in mountains and trees.',
  leaping: 'Leaping.',
  swimming: 'Swimming (0 = cannot).',
};
export type Stats = Record<StatKey, number | null>;
export const SIZES = ['Tiny', 'Small', 'Medium', 'Large', 'Giant'] as const;
/** What one of a size eats, in rations (a medium-sized person's yearly food is 1): a race's food need starts here, and can be set apart. */
export const SIZE_FOOD: Record<string, number> = { Tiny: 0.3, Small: 0.6, Medium: 1, Large: 1.6, Giant: 3 };
export type Size = (typeof SIZES)[number];

export const emptyStats = (): Stats => Object.fromEntries(STAT_KEYS.map((k) => [k, null])) as Stats;
/** The sum of the stats (as the sheet's Total), or null while any is missing. */
export function statTotal(s: Stats): number | null {
  let t = 0;
  for (const k of STAT_KEYS) {
    if (s[k] === null || s[k] === undefined) return null;
    t += s[k]!;
  }
  return t;
}

/** What a trait can change, for the simulation to read. */
export const EFFECT_TARGETS = [
  ...STAT_KEYS.map((k) => STAT_NAMES[k]),
  'Lifespan (%)',
  'Offspring (%)',
  'Food needs (%)',
  'Learning speed (%)',
  'Heat tolerance',
  'Cold tolerance',
  'Altitude tolerance',
  'Mana sensitivity',
  'Digs tunnels',
  'Crosses high mountains',
  'Flies between layers',
  'Lives in trees',
  'Breathes water',
  'Sees in the dark',
  'Herds animals',
  'Seafaring',
] as const;

export interface Trait {
  id: string;
  name: string;
  description: string;
  /** Who can have it. */
  for: ('sentient' | 'beast')[];
  /** What it changes: a target and an amount (points, percent, or 1 for yes). */
  effects: { target: string; amount: number }[];
}

export const RESOURCE_CATEGORIES = ['Food', 'Plant', 'Animal product', 'Wood', 'Stone', 'Metal', 'Gem', 'Mineral', 'Luxury', 'Rift and mana'] as const;
export const RESOURCE_SOURCES = ['Farmed', 'Gathered', 'Hunted', 'Herded', 'Fished', 'Mined', 'Quarried', 'Logged', 'Crafted', 'Rift'] as const;
export const RARITIES = ['Common', 'Uncommon', 'Rare', 'Very rare'] as const;
export const TERRAINS = ['Lowland', 'Hills', 'Mountains', 'Coast', 'Sea', 'Rivers and lakes', 'Volcanic', 'Underdark', 'Rift'] as const;

export interface Resource {
  id: string;
  name: string;
  category: string;
  source: string;
  rarity: string;
  description: string;
  /** Where it is found: climate zones (indices into ZONE_INFO), ground covers and kinds of terrain. */
  climates: number[];
  covers: string[];
  terrain: string[];
}

export const LIMBS = ['Arms', 'Legs', 'Wings', 'Tail', 'Hands', 'Claws', 'Talons', 'Hooves', 'Tentacles', 'Fins', 'Roots'] as const;
export const SENSES = ['Night vision', 'Keen sight', 'Keen smell', 'Keen hearing', 'Tremor sense', 'Echolocation', 'Mana sense'] as const;
export const MOVES = ['Walks', 'Climbs', 'Digs', 'Swims', 'Flies', 'Glides', 'Mountain-adapted', 'Tree-dwelling'] as const;
export const DIETS = ['Plants', 'Meat', 'Both', 'Special'] as const;
export const ACTIVE = ['Day', 'Night', 'Dusk and dawn', 'Any time'] as const;
export const LAYERS_PREF = ['Surface', 'Underdark', 'Trees', 'Sky'] as const;
export const ATTITUDES = ['Wary', 'Indifferent', 'Welcoming'] as const;
export const SOCIAL = ['Solitary', 'Family', 'Pack', 'Clan', 'Hive'] as const;
export const LIFESTYLES = ['Settled', 'Semi-nomadic', 'Nomadic'] as const;
export const BUILDING = ['Ground', 'Tunnel', 'Tree', 'Cliff', 'Sky', 'Water'] as const;
export const BEAST_USES = ['Food', 'Labour', 'Riding', 'Hunting help', 'Guarding', 'Hauling'] as const;
export const HERDING = ['Solitary', 'Pairs', 'Small groups', 'Herds', 'Swarms'] as const;

/** A creature's biology and where it lives: shared by a species' races, and by beasts. */
export interface Profile {
  build: string;
  limbs: string[];
  senses: string[];
  naturalWeapons: string;
  movement: string[];
  adulthood: number | null;
  /**
   * Children an average family raises to grow up (2 just replaces the parents; 2.5 grows slowly;
   * 5 or more grows fast). Null: by its size.
   */
  children: number | null;
  /** (Older libraries: young per birth, and years between births; read when children isn't set.) */
  offspring: number | null;
  birthEveryYears: number | null;
  diet: string;
  dietSpecial: string;
  active: string;
  /** Preferred climate zones (indices into ZONE_INFO), ground covers and mountain zones (0 lowland to 4 peaks). */
  climates: number[];
  covers: string[];
  mountainZones: number[];
  /** Tolerances, 1 (poor) to 5 (excellent). */
  heat: number | null;
  cold: number | null;
  wet: number | null;
  dry: number | null;
  altitude: number | null;
  layers: string[];
  /** Where it can live, drawn on the habitat sliders (core/habitat.ts): what isn't drawn comes from the tolerances above. */
  ranges: Partial<Ranges>;
  needs: string;
  attitude: string;
  /** Per-species exceptions to the general attitude, and who they can have children with. */
  attitudes: { species: string; attitude: string }[];
  interbreeds: { species: string; result: string }[];
}

export interface Race {
  id: string;
  name: string;
  size: Size | null;
  stats: Stats;
  fightingAge: number | null;
  lifespan: number | null;
  /** Food each of its people eats, in rations (a medium-sized person 1); null: by its size (SIZE_FOOD). */
  food?: number | null;
  affinity: string;
  affinity2: string;
  specialty: string;
  notes: string;
  /** Traits on top of the species', and species traits this race lacks. */
  addTraits: string[];
  removeTraits: string[];
  /** Overrides of the species' lifestyle and preferred climates (empty: as the species). */
  lifestyle: string;
  climates: number[];
  /** Where it lives (REDESIGN.md, "Where peoples live"): its requirements and what draws it. */
  living: RaceLiving;
  /** A sub-race the world made (subraces.ts): the race it grew from, the country it grew up in (climate zone, altitude band), and the year. */
  origin?: { parent: string; zone: number; band: number; year: number };
}

/** How much fresh water a people needs: High (right by it), Normal (a short walk), Low (a long walk; light rain will do), None (it doesn't drink). */
export const WATER_NEEDS = ['High', 'Normal', 'Low', 'None'] as const;
/** What draws a people most: each counts from 0 (not at all) to 2 (twice as much); 1 is usual. */
export const PRIORITIES = ['food', 'water', 'resources', 'trade'] as const;
export type Priority = (typeof PRIORITIES)[number];

/** A race's own requirements and what draws it (nulls and empties: as its species, or the usual). */
export interface RaceLiving {
  /** Tolerances, 1 (poor) to 5 (excellent); null as the species. */
  heat: number | null;
  cold: number | null;
  wet: number | null;
  dry: number | null;
  altitude: number | null;
  /** Its own habitat ranges, drawn on the sliders (missing: as the species). */
  ranges: Partial<Ranges>;
  /** Its own preferred ground covers and mountain zones (empty: as the species). */
  covers: string[];
  heights: number[];
  /** Its own preferred layers (empty: as the species), and special needs or benefits ('' as the species). */
  layers: string[];
  needs: string;
  /** How much fresh water it needs ('' Normal). */
  water: string;
  /** What draws it most (1 usual). */
  priorities: Record<Priority, number>;
  /** Adapts quickly to new lands: Yes, No, or '' (from its traits: Adaptable). */
  adaptable: string;
  /** Traditions every culture of this race always keeps, in every town (a race made for war is always warlike). */
  always: string[];
}

export const emptyLiving = (): RaceLiving => ({ heat: null, cold: null, wet: null, dry: null, altitude: null, ranges: {}, covers: [], heights: [], layers: [], needs: '', water: '', priorities: { food: 1, water: 1, resources: 1, trade: 1 }, adaptable: '', always: [] });

export function readLiving(v: unknown): RaceLiving {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const pr = (o.priorities && typeof o.priorities === 'object' ? o.priorities : {}) as Record<string, unknown>;
  const tol = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? Math.max(1, Math.min(5, Math.round(x))) : null);
  const pri = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? Math.max(0, Math.min(2, x)) : 1);
  return {
    heat: tol(o.heat),
    cold: tol(o.cold),
    wet: tol(o.wet),
    dry: tol(o.dry),
    altitude: tol(o.altitude),
    ranges: readRanges(o.ranges),
    covers: Array.isArray(o.covers) ? o.covers.filter((x): x is string => typeof x === 'string') : [],
    heights: Array.isArray(o.heights) ? o.heights.filter((x): x is number => typeof x === 'number') : [],
    layers: Array.isArray(o.layers) ? o.layers.filter((x): x is string => typeof x === 'string') : [],
    needs: typeof o.needs === 'string' ? o.needs : '',
    water: typeof o.water === 'string' && (WATER_NEEDS as readonly string[]).includes(o.water) ? o.water : '',
    priorities: { food: pri(pr.food), water: pri(pr.water), resources: pri(pr.resources), trade: pri(pr.trade) },
    adaptable: o.adaptable === 'Yes' || o.adaptable === 'No' ? o.adaptable : '',
    always: Array.isArray(o.always) ? o.always.filter((x): x is string => typeof x === 'string') : [],
  };
}

export interface Species {
  id: string;
  name: string;
  /** Broad kind (Humanoid, Mammalian, Avian...). */
  kind: string;
  /** Set aside for later: kept, but not used by the simulation yet. */
  setAside: boolean;
  traits: string[];
  notes: string;
  profile: Profile;
  social: string;
  lifestyle: string;
  temperament: string;
  building: string[];
  /** Racial troop types (for specialized troops). */
  troops: string;
  races: Race[];
}

export interface Beast {
  id: string;
  name: string;
  kind: string;
  size: Size | null;
  stats: Stats;
  lifespan: number | null;
  traits: string[];
  notes: string;
  profile: Profile;
  uses: string[];
  resources: string[];
  herding: string;
  /** 1 (easy) to 5 (very hard). */
  hunting: number | null;
  domestication: number | null;
}

// ---- Technology (REDESIGN.md 8.4f): fields of levelled lines, not eras ----

export const TECH_FIELDS = ['Food and land', 'Materials and crafts', 'Building', 'Travel', 'Knowledge', 'Commerce', 'War', 'Rift and mana lore', 'Steam', 'Mana tech'] as const;
export const PLACES = ['Sea or lake', 'Rivers', 'Forest', 'Giant trees', 'Grassland', 'Hills', 'Mountains', 'Desert', 'Cold lands', 'Volcanic', 'Underdark', 'Rift', 'Sky'] as const;

export interface Tech {
  id: string;
  name: string;
  field: string;
  description: string;
  /** Known by every people from the start. */
  start: boolean;
  /** Technologies needed first. */
  requires: string[];
  /** Resources it needs to hand (bronze needs copper and tin), and places (sailing needs water). */
  resources: string[];
  places: string[];
  /** What drives its discovery: the practice that leads to it, and the need that pushes it. */
  practice: string;
  need: string;
  /** 1 (easy) to 5 (very hard). */
  difficulty: number | null;
  /** What it makes possible: buildings, goods, troops, abilities. */
  unlocks: string;
}

// ---- Culture (REDESIGN.md 8.4e): pillars, traditions with severity, specialties, learned behaviours ----

export const ETHOS = ['Warlike', 'Communal', 'Mystic', 'Commercial', 'Spiritual', 'Stoic', 'Egalitarian', 'Courtly', 'Inventive'] as const;
export const MARTIAL = ['Men fight', 'Women fight', 'Everyone fights', 'A warrior caste', 'None (others fight for them)'] as const;
export const CULTURE_LIFESTYLES = ['Settled', 'Nomadic', 'Seafaring', 'Tree-dwelling', 'Underground', 'Sky-dwelling'] as const;
export const TRADITION_CATEGORIES = ['Land and living', 'Outsiders', 'War', 'Work and trade', 'Society', 'Belief and lore'] as const;
export const BEHAVIOUR_CATEGORIES = ['Law and rule', 'Land and food', 'Work and trade', 'War', 'Building and travel', 'Society and lore'] as const;
export const HOLD = ['', 'Encouraged', 'Locked'] as const;

/** A tradition: earned by living a certain way long enough, held at a severity. */
export interface Tradition {
  id: string;
  name: string;
  category: string;
  description: string;
  /** Its degrees, mildest first, each with what it means. */
  levels: { name: string; description: string }[];
  /** What it takes to earn it: in words, and the places or beasts it needs. */
  conditions: string;
  places: string[];
  beasts: string[];
  effects: string;
}

/** A learned behaviour (the culture tree): spreads by practice, need and contact. */
export interface Behaviour {
  id: string;
  name: string;
  category: string;
  description: string;
  requires: string[];
  /** Technologies it needs, and technologies it pushes forward. */
  needsTech: string[];
  pushesTech: string[];
  unlocks: string;
}

export interface Culture {
  id: string;
  name: string;
  /** Pillars: heritage (species and races, and the ancestral group), language, ethos, martial custom, lifestyles. */
  species: string[];
  races: string[];
  ancestry: string;
  language: string;
  /** The language's sounds: word parts and example names, for naming places later. */
  sounds: string;
  ethos: string;
  martial: string;
  lifestyles: string[];
  /** About six traditions, each at a level; story cultures can lock or encourage them. */
  traditions: { id: string; level: number; hold: string }[];
  /** Shared memories and their customs: flavour outside the six. */
  specialties: { name: string; description: string }[];
  /** Learned behaviours it starts with. */
  behaviours: string[];
  /** The government it prefers (the government creator comes later), and how firmly. */
  government: string;
  governmentHold: string;
  notes: string;
}

// ---- Government (REDESIGN.md 8.4b): built from parts ----

export const GOV_HEAD = ['Chief', 'Council of elders', 'King or queen', 'Emperor', 'Khan', 'High priest', 'Archmage', 'Elected leader', 'Assembly', 'None (a council rules)'] as const;
export const GOV_RULING = ['Same as the head', 'Military ruler (shogun-like)', 'High princes', 'Nobility (great lords and lesser nobles)', 'Chancellor or vizier', 'Clergy', 'Mage council', 'Merchant houses'] as const;
export const GOV_LAND = ['Clans and tribes', 'Great lords with vassals (feudal)', 'Appointed governors', 'Free cities', 'Temples', 'The state directly'] as const;
export const GOV_SUCCESSION = ['Elders choose', 'Hereditary: eldest', 'Hereditary: any child', 'Hereditary: strongest claimant', 'Challenge or combat', 'Chosen by the gods or temple', 'Merit (such as the strongest mage)', 'Election by lords', 'Election by the people'] as const;
export const GOV_LEGITIMACY = ['True line / sacred blood', 'Divine right', 'Strength', 'Wealth', 'Magic power', 'Consent of the people'] as const;
export const GOV_ARMY = ['Clan warbands', 'Levies', 'Lords’ retainers (samurai-like)', 'Standing army', 'Specialized troops', 'Mercenaries', 'Militia', 'Religious or magic orders'] as const;
export const GOV_LAW = ['Custom', 'Lords’ justice', 'Written law', 'Religious law', 'Magical oaths'] as const;

export interface Government {
  id: string;
  name: string;
  /** One of the preloaded types the AI uses under its conditions (rather than one made for chosen cultures). */
  builtIn: boolean;
  description: string;
  head: string;
  /** Who is set up in the government as its rulers (not merely who has influence). */
  ruling: string[];
  land: string;
  succession: string;
  legitimacy: string;
  army: string[];
  law: string;
  /** When the AI turns to it (built-in types). */
  conditions: string;
  /** Learned behaviours a people needs before it can have this government. */
  needs: string[];
  notes: string;
}

// ---- Religion (REDESIGN.md 8.4g): faiths, tenets and gods ----

export const BELIEF_NATURE = ['Animism', 'Ancestor worship', 'Polytheism', 'Monotheism', 'Nature or world-tree worship', 'Mana or rift reverence', 'Philosophy'] as const;
export const FAITH_LEADERS = ['No leader (local shamans)', 'Council of priests', 'High priest', 'The ruler', 'A living god', 'Prophets'] as const;
export const FAITH_CLERGY = ['Anyone', 'Men only', 'Women only', 'A priestly caste', 'Mages only', 'Chosen by the gods'] as const;
export const FAITH_TOLERANCE = ['Tolerant', 'Accepting', 'Wary', 'Intolerant', 'Hostile'] as const;
export const FAITH_MARRIAGE = ['One partner', 'Many partners allowed', 'Within the faith only', 'Arranged by the clergy', 'No rules'] as const;
export const FAITH_MANA = ['Revered', 'Accepted', 'Feared', 'Forbidden'] as const;
export const FAITH_ORGANIZATION = ['Loose (local shamans)', 'Gathering (shrines and wise ones)', 'Organized (temples and priesthood)', 'Hierarchy (a head of faith)'] as const;
export const HOLY_SITE_KINDS = ['Temple city', 'Giant tree', 'Volcano', 'Rift', 'World tree root crossing', 'Mountain', 'Lake or spring', 'Grove', 'Battlefield', 'Other'] as const;
export const GOD_DOMAINS = ['War', 'Harvest', 'Sea', 'Sky and storms', 'Sun', 'Moon', 'Death', 'Life and healing', 'Forge and craft', 'Love', 'Trickery', 'Wisdom', 'Nature and beasts', 'Mana', 'Rifts', 'Fate', 'Hearth and home', 'Trade', 'Night', 'Earth and stone', 'Fire', 'Chaos', 'Order', 'Justice'] as const;
export const GOD_POWERS = ['Miracles', 'Blessings', 'Raising heroes', 'Omens and visions', 'Prophecies that come true', 'Choosing champions', 'Appearing in person', 'Proxy wars through followers'] as const;
export const GOD_PERSONALITY = ['Kind', 'Stern', 'Proud', 'Jealous', 'Playful', 'Cruel', 'Distant', 'Curious', 'Wrathful', 'Patient'] as const;

/** A tenet: a core belief a faith holds, at a severity. */
export interface Tenet {
  id: string;
  name: string;
  description: string;
  levels: { name: string; description: string }[];
  effects: string;
}

export interface Faith {
  id: string;
  name: string;
  symbols: string;
  /** Who follows it. */
  cultures: string[];
  species: string[];
  nature: string[];
  /** About three core beliefs, each at a degree. */
  tenets: { id: string; level: number }[];
  leader: string;
  clergy: string;
  otherFaiths: string;
  marriage: string;
  otherSpecies: string;
  mana: string;
  organization: string;
  holySites: { name: string; kind: string; description: string }[];
  gods: string[];
  /** Story faiths can be locked or heavily encouraged for their followers. */
  hold: string;
  notes: string;
}

/** A god: a real actor in the world, with its own personality, goals, favourites and rivals. */
export interface God {
  id: string;
  name: string;
  titles: string;
  symbol: string;
  domains: string[];
  personality: string;
  goals: string;
  favouredSpecies: string[];
  favouredCultures: string[];
  rivals: string[];
  allies: string[];
  /** How often it acts, 1 (rarely) to 5 (often). */
  activity: number | null;
  powers: string[];
  notes: string;
}

export interface Library {
  format: number;
  traits: Trait[];
  resources: Resource[];
  species: Species[];
  beasts: Beast[];
  techs: Tech[];
  behaviours: Behaviour[];
  traditions: Tradition[];
  cultures: Culture[];
  governments: Government[];
  tenets: Tenet[];
  faiths: Faith[];
  gods: God[];
  /** One-time upgrades already made to this library (so a value the author changed is never put back). */
  applied?: string[];
}

export const LIBRARY_FORMAT = 1;

export const emptyProfile = (): Profile => ({
  build: '',
  limbs: [],
  senses: [],
  naturalWeapons: '',
  movement: [],
  adulthood: null,
  children: null,
  offspring: null,
  birthEveryYears: null,
  diet: '',
  dietSpecial: '',
  active: '',
  climates: [],
  covers: [],
  mountainZones: [],
  heat: null,
  cold: null,
  wet: null,
  dry: null,
  altitude: null,
  layers: [],
  ranges: {},
  needs: '',
  attitude: '',
  attitudes: [],
  interbreeds: [],
});

export const newRace = (id: string, name: string): Race => ({ id, name, size: null, stats: emptyStats(), fightingAge: null, lifespan: null, food: null, affinity: '', affinity2: '', specialty: '', notes: '', addTraits: [], removeTraits: [], lifestyle: '', climates: [], living: emptyLiving() });
export const newSpecies = (id: string, name: string, kind = ''): Species => ({ id, name, kind, setAside: false, traits: [], notes: '', profile: emptyProfile(), social: '', lifestyle: '', temperament: '', building: [], troops: '', races: [newRace(`${id}.1`, name)] });
export const newBeast = (id: string, name: string): Beast => ({ id, name, kind: '', size: null, stats: emptyStats(), lifespan: null, traits: [], notes: '', profile: emptyProfile(), uses: [], resources: [], herding: '', hunting: null, domestication: null });
export const newTrait = (id: string, name: string): Trait => ({ id, name, description: '', for: ['sentient', 'beast'], effects: [] });
export const newResource = (id: string, name: string): Resource => ({ id, name, category: '', source: '', rarity: 'Common', description: '', climates: [], covers: [], terrain: [] });
export const newTech = (id: string, name: string, field = ''): Tech => ({ id, name, field, description: '', start: false, requires: [], resources: [], places: [], practice: '', need: '', difficulty: null, unlocks: '' });
export const newTradition = (id: string, name: string): Tradition => ({ id, name, category: '', description: '', levels: [{ name: 'Mild', description: '' }, { name: 'Strong', description: '' }, { name: 'Extreme', description: '' }], conditions: '', places: [], beasts: [], effects: '' });
export const newBehaviour = (id: string, name: string): Behaviour => ({ id, name, category: '', description: '', requires: [], needsTech: [], pushesTech: [], unlocks: '' });
export const newCulture = (id: string, name: string): Culture => ({ id, name, species: [], races: [], ancestry: '', language: '', sounds: '', ethos: '', martial: '', lifestyles: [], traditions: [], specialties: [], behaviours: [], government: '', governmentHold: '', notes: '' });

export const newGovernment = (id: string, name: string): Government => ({ id, name, builtIn: false, description: '', head: '', ruling: [], land: '', succession: '', legitimacy: '', army: [], law: '', conditions: '', needs: [], notes: '' });
export const newTenet = (id: string, name: string): Tenet => ({ id, name, description: '', levels: [{ name: 'Held', description: '' }, { name: 'Zealous', description: '' }], effects: '' });
export const newFaith = (id: string, name: string): Faith => ({ id, name, symbols: '', cultures: [], species: [], nature: [], tenets: [], leader: '', clergy: '', otherFaiths: '', marriage: '', otherSpecies: '', mana: '', organization: '', holySites: [], gods: [], hold: '', notes: '' });
export const newGod = (id: string, name: string): God => ({ id, name, titles: '', symbol: '', domains: [], personality: '', goals: '', favouredSpecies: [], favouredCultures: [], rivals: [], allies: [], activity: 3, powers: [], notes: '' });

/** How deep a technology sits in its tree: 0 for those needing nothing, then one more than its deepest requirement. */
export function techTiers(techs: Tech[]): Map<string, number> {
  const byId = new Map(techs.map((t) => [t.id, t]));
  const tier = new Map<string, number>();
  const visit = (id: string, seen: Set<string>): number => {
    if (tier.has(id)) return tier.get(id)!;
    const t = byId.get(id);
    if (!t || seen.has(id)) return 0;
    seen.add(id);
    const v = t.requires.length ? 1 + Math.max(...t.requires.map((r) => visit(r, seen))) : 0;
    seen.delete(id);
    tier.set(id, v);
    return v;
  };
  for (const t of techs) visit(t.id, new Set());
  return tier;
}

/** What a race still lacks before the simulation can use it (empty when complete). */
export function raceMissing(r: Race): string[] {
  const out: string[] = [];
  if (!r.size) out.push('size');
  const stats = STAT_KEYS.filter((k) => r.stats[k] === null || r.stats[k] === undefined);
  if (stats.length) out.push(stats.length === STAT_KEYS.length ? 'all stats' : stats.map((k) => STAT_NAMES[k].toLowerCase()).join(', '));
  if (r.fightingAge === null) out.push('fighting age');
  if (r.lifespan === null) out.push('lifespan');
  return out;
}

/** A unique id from a name. */
export function makeId(name: string, taken: Set<string>): string {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'item';
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  return id;
}

// ---- Keeping data whole: anything missing or damaged in a saved library falls back to defaults ----

const arr = <T>(v: unknown, f: (x: unknown) => T | null): T[] => (Array.isArray(v) ? v.map(f).filter((x): x is T => x !== null) : []);
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const strs = (v: unknown) => arr(v, (x) => (typeof x === 'string' ? x : null));
const nums = (v: unknown) => arr(v, (x) => (typeof x === 'number' ? x : null));

function readStats(v: unknown): Stats {
  const o = (v ?? {}) as Record<string, unknown>;
  return Object.fromEntries(STAT_KEYS.map((k) => [k, num(o[k])])) as Stats;
}
function readProfile(v: unknown): Profile {
  const o = (v ?? {}) as Record<string, unknown>;
  const p = emptyProfile();
  for (const k of ['build', 'naturalWeapons', 'diet', 'dietSpecial', 'active', 'needs', 'attitude'] as const) p[k] = str(o[k]);
  for (const k of ['limbs', 'senses', 'movement', 'covers', 'layers'] as const) p[k] = strs(o[k]);
  for (const k of ['climates', 'mountainZones'] as const) p[k] = nums(o[k]);
  for (const k of ['adulthood', 'children', 'offspring', 'birthEveryYears', 'heat', 'cold', 'wet', 'dry', 'altitude'] as const) p[k] = num(o[k]);
  p.ranges = readRanges(o.ranges);
  p.attitudes = arr(o.attitudes, (x) => (x && typeof x === 'object' ? { species: str((x as Record<string, unknown>).species), attitude: str((x as Record<string, unknown>).attitude) } : null));
  p.interbreeds = arr(o.interbreeds, (x) => (x && typeof x === 'object' ? { species: str((x as Record<string, unknown>).species), result: str((x as Record<string, unknown>).result) } : null));
  return p;
}
const sizeOf = (v: unknown): Size | null => ((SIZES as readonly string[]).includes(v as string) ? (v as Size) : null);

/** A library from saved data, keeping what is whole. */
export function readLibrary(raw: unknown): Library {
  const o = (raw ?? {}) as Record<string, unknown>;
  const hasId = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && typeof (x as Record<string, unknown>).id === 'string';
  return {
    format: LIBRARY_FORMAT,
    ...(Array.isArray(o.applied) ? { applied: strs(o.applied) } : {}),
    traits: arr(o.traits, (x) => (hasId(x) ? { id: x.id as string, name: str(x.name), description: str(x.description), for: strs(x.for).filter((f) => f === 'sentient' || f === 'beast') as Trait['for'], effects: arr(x.effects, (e) => (e && typeof e === 'object' ? { target: str((e as Record<string, unknown>).target), amount: num((e as Record<string, unknown>).amount) ?? 0 } : null)) } : null)),
    resources: arr(o.resources, (x) => (hasId(x) ? { id: x.id as string, name: str(x.name), category: str(x.category), source: str(x.source), rarity: str(x.rarity) || 'Common', description: str(x.description), climates: nums(x.climates), covers: strs(x.covers), terrain: strs(x.terrain) } : null)),
    species: arr(o.species, (x) => {
      if (!hasId(x)) return null;
      return {
        id: x.id as string,
        name: str(x.name),
        kind: str(x.kind),
        setAside: x.setAside === true,
        traits: strs(x.traits),
        notes: str(x.notes),
        profile: readProfile(x.profile),
        social: str(x.social),
        lifestyle: str(x.lifestyle),
        temperament: str(x.temperament),
        building: strs(x.building),
        troops: str(x.troops),
        races: arr(x.races, (r) => (hasId(r) ? { id: r.id as string, name: str(r.name), size: sizeOf(r.size), stats: readStats(r.stats), fightingAge: num(r.fightingAge), lifespan: num(r.lifespan), food: num(r.food), affinity: str(r.affinity), affinity2: str(r.affinity2), specialty: str(r.specialty), notes: str(r.notes), addTraits: strs(r.addTraits), removeTraits: strs(r.removeTraits), lifestyle: str(r.lifestyle), climates: nums(r.climates), living: readLiving(r.living), ...(r.origin && typeof r.origin === 'object' && typeof (r.origin as Record<string, unknown>).parent === 'string' ? { origin: { parent: (r.origin as Record<string, unknown>).parent as string, zone: Number((r.origin as Record<string, unknown>).zone) || 0, band: Number((r.origin as Record<string, unknown>).band) || 0, year: Number((r.origin as Record<string, unknown>).year) || 0 } } : {}) } : null)),
      };
    }),
    beasts: arr(o.beasts, (x) => (hasId(x) ? { id: x.id as string, name: str(x.name), kind: str(x.kind), size: sizeOf(x.size), stats: readStats(x.stats), lifespan: num(x.lifespan), traits: strs(x.traits), notes: str(x.notes), profile: readProfile(x.profile), uses: strs(x.uses), resources: strs(x.resources), herding: str(x.herding), hunting: num(x.hunting), domestication: num(x.domestication) } : null)),
    techs: arr(o.techs, (x) => (hasId(x) ? { id: x.id as string, name: str(x.name), field: str(x.field), description: str(x.description), start: x.start === true, requires: strs(x.requires), resources: strs(x.resources), places: strs(x.places), practice: str(x.practice), need: str(x.need), difficulty: num(x.difficulty), unlocks: str(x.unlocks) } : null)),
    behaviours: arr(o.behaviours, (x) => (hasId(x) ? { id: x.id as string, name: str(x.name), category: str(x.category), description: str(x.description), requires: strs(x.requires), needsTech: strs(x.needsTech), pushesTech: strs(x.pushesTech), unlocks: str(x.unlocks) } : null)),
    traditions: arr(o.traditions, (x) => (hasId(x) ? { id: x.id as string, name: str(x.name), category: str(x.category), description: str(x.description), levels: arr(x.levels, (l) => (l && typeof l === 'object' ? { name: str((l as Record<string, unknown>).name), description: str((l as Record<string, unknown>).description) } : null)), conditions: str(x.conditions), places: strs(x.places), beasts: strs(x.beasts), effects: str(x.effects) } : null)),
    governments: arr(o.governments, (x) => (hasId(x) ? { id: x.id as string, name: str(x.name), builtIn: x.builtIn === true, description: str(x.description), head: str(x.head), ruling: strs(x.ruling), land: str(x.land), succession: str(x.succession), legitimacy: str(x.legitimacy), army: strs(x.army), law: str(x.law), conditions: str(x.conditions), needs: strs(x.needs), notes: str(x.notes) } : null)),
    tenets: arr(o.tenets, (x) => (hasId(x) ? { id: x.id as string, name: str(x.name), description: str(x.description), levels: arr(x.levels, (l) => (l && typeof l === 'object' ? { name: str((l as Record<string, unknown>).name), description: str((l as Record<string, unknown>).description) } : null)), effects: str(x.effects) } : null)),
    faiths: arr(o.faiths, (x) => (hasId(x) ? { id: x.id as string, name: str(x.name), symbols: str(x.symbols), cultures: strs(x.cultures), species: strs(x.species), nature: strs(x.nature), tenets: arr(x.tenets, (t) => (t && typeof t === 'object' && typeof (t as Record<string, unknown>).id === 'string' ? { id: (t as Record<string, unknown>).id as string, level: num((t as Record<string, unknown>).level) ?? 0 } : null)), leader: str(x.leader), clergy: str(x.clergy), otherFaiths: str(x.otherFaiths), marriage: str(x.marriage), otherSpecies: str(x.otherSpecies), mana: str(x.mana), organization: str(x.organization), holySites: arr(x.holySites, (t) => (t && typeof t === 'object' ? { name: str((t as Record<string, unknown>).name), kind: str((t as Record<string, unknown>).kind), description: str((t as Record<string, unknown>).description) } : null)), gods: strs(x.gods), hold: str(x.hold), notes: str(x.notes) } : null)),
    gods: arr(o.gods, (x) => (hasId(x) ? { id: x.id as string, name: str(x.name), titles: str(x.titles), symbol: str(x.symbol), domains: strs(x.domains), personality: str(x.personality), goals: str(x.goals), favouredSpecies: strs(x.favouredSpecies), favouredCultures: strs(x.favouredCultures), rivals: strs(x.rivals), allies: strs(x.allies), activity: num(x.activity), powers: strs(x.powers), notes: str(x.notes) } : null)),
    cultures: arr(o.cultures, (x) => (hasId(x) ? { id: x.id as string, name: str(x.name), species: strs(x.species), races: strs(x.races), ancestry: str(x.ancestry), language: str(x.language), sounds: str(x.sounds), ethos: str(x.ethos), martial: str(x.martial), lifestyles: strs(x.lifestyles), traditions: arr(x.traditions, (t) => (t && typeof t === 'object' && typeof (t as Record<string, unknown>).id === 'string' ? { id: (t as Record<string, unknown>).id as string, level: num((t as Record<string, unknown>).level) ?? 0, hold: str((t as Record<string, unknown>).hold) } : null)), specialties: arr(x.specialties, (t) => (t && typeof t === 'object' ? { name: str((t as Record<string, unknown>).name), description: str((t as Record<string, unknown>).description) } : null)), behaviours: strs(x.behaviours), government: str(x.government), governmentHold: str(x.governmentHold), notes: str(x.notes) } : null)),
  };
}

export const cloneLibrary = (l: Library): Library => readLibrary(JSON.parse(JSON.stringify(l)));
