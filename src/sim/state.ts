import type { Pop } from './pops';
import type { History } from './history';
import type { VillageSite } from './rural';
import type { Imports } from './catchment';
import type { Horde, Tide } from './monsters';
import type { Rift } from './rifts';

/**
 * The simulation's state (Phase 6: first peoples). Tribes are the groups that move on the map;
 * each carries its bands and its warband (the fighters) inside it. Clans hold tribes. Land is
 * claimed by walking and hunting it, and the claim never fades on its own; another clan can
 * take it by using it. Beasts live as density maps, thinned by hunting and growing back.
 *
 * Fields over the land (claims, beast densities) live on the climate's points.
 */

/** The calendar: 12 months of 30 days. */
export const DAYS_PER_MONTH = 30;
export const MONTHS_PER_YEAR = 12;
export const DAYS_PER_YEAR = DAYS_PER_MONTH * MONTHS_PER_YEAR;

export interface Point {
  x: number;
  y: number;
}

export interface Tribe {
  id: number;
  name: string;
  clan: number;
  /** Species and race ids in the library, and the culture (if any). */
  species: string;
  race: string;
  culture: string;
  /** Where it is now (km). */
  x: number;
  y: number;
  /** Where it is heading, and its summer and winter grounds. */
  /** The way it walks to its target (march.ts): its points, how far along, where it ends, the day it was worked out. */
  way?: number[];
  wayAt?: number;
  wayTo?: [number, number];
  wayDay?: number;
  target: Point | null;
  summer: Point;
  winter: Point;
  pop: number;
  /** Food last month, as a share of what it needed (1 = enough). */
  fed: number;
  /** The warband: the tribe's fighters. Away (with a sortie) or with the tribe. */
  warband: number;
  away: number;
  founded: number;
  /** Its faith (a live faith id). */
  faith?: string;
  /** Who its people are (pops.ts); their sum is `pop`. */
  pops?: Pop[];
}

export interface Clan {
  id: number;
  name: string;
  colour: string;
  species: string;
  race: string;
  culture: string;
  founded: number;
  /** The clan it split from, if any (kin are slower to fight). */
  parent: number;
  /** What its tribes know beyond survival (library tech ids). */
  techs?: string[];
  /** Years it has lived far from its culture's heartland with no ties back (toward a culture of its own). */
  drift?: number;
  /** How it is ruled (Phase 9): every clan is a realm, from a band under its chief to an empire. */
  realm?: Realm;
}

/** A ruler: a name, a house (the ruling line), and when they were born and came to rule. */
export interface Ruler {
  name: string;
  house: string;
  female: boolean;
  born: number;
  since: number;
}

/**
 * How a clan is ruled (REDESIGN.md 8.4a–c): its government (a Library government id), its capital,
 * its ruler, and how centralized it is (0–1: its real ability to make its orders felt).
 */
export interface Realm {
  gov: string;
  since: number;
  /** The capital (a settlement id), or −1 for a realm with no settlements. */
  capital: number;
  centralization: number;
  ruler: Ruler;
  /** Rulers so far of this realm (for the list of its reigns). */
  reigns: number;
  /** The ruler's children (the royal family), heirs where rule is handed down. */
  family?: Royal[];
  /** Those pressing a claim to the throne, with how much of the realm backs them (0–1). */
  claimants?: Claimant[];
  /** Treaties it broke without cause (remembered by everyone; fades slowly). */
  betrayals?: number;
  /** Its heroes and generals at home (they go out with its armies). */
  heroes?: Hero[];
  /** Houses of realms it conquered that rule their old lands for it as high princes. */
  highPrinces?: { house: string; name: string; since: number; was: string }[];
  /** Cultures it counts as its own besides its culture (identity.ts): those it holds close. */
  accepted?: string[];
  /**
   * Its laws on its land: races whose families may not settle there (they don't spread into its
   * provinces; those already there stay), with the day each was passed and whether the author set it.
   */
  closedTo?: { race: string; since: number; byHand?: boolean }[];
  /** Races the author has opened its land to by hand (it won't close it to them on its own). */
  openTo?: string[];
  /** The ruler's rate on those below (court.ts; 10% unless set by hand), what it took in taxes last year, and all it has taken. */
  rate?: number;
  taxed?: number;
  treasury?: number;
  /** What the crown spent this year on works and scholars. */
  spent?: number;
}

/** A lord of the court (court.ts): holds titles in a realm, taxes those below, gives orders. */
export interface Lord {
  id: number;
  name: string;
  house: string;
  female: boolean;
  born: number;
  since: number;
  clan: number;
  /** Their nature (court.ts NATURES): it sets their rate and their orders. */
  nature: string;
  /** Their rate on those below them (0.1–0.6). */
  rate: number;
  wealth: number;
  /** Last year: what they took in, and what they paid their liege. */
  income?: number;
  paid?: number;
  /** This year: what they spent on works (roads, bridges) and scholars. */
  spent?: number;
  /** Their standing order to their county's seat: the good it is to work. */
  order?: { settlement: number; good: string; since: number; byHand?: boolean };
  /** A general given land for taking it. */
  general?: boolean;
  /** Kept by the author's hand: never dies, never loses their land to the court's own workings. */
  kept?: boolean;
}

/** A title of land (court.ts), keyed "d:clan:province id" (duchy), "p:province id", "c:county key", "t:settlement id". */
export interface Title {
  /** Its holder: a lord's id, or −1 the ruler. */
  holder: number;
  clan: number;
  /** The title above it ('' the realm itself). */
  liege: string;
  since: number;
  /** Its seat (a settlement id), and a place name for a town's holding. */
  seat?: number;
  place?: string;
}

/** Fighters by kind. */
export interface Units {
  foot?: number;
  archers?: number;
  riders?: number;
  specialists?: number;
}

/** A notable individual of war: a general, a god's champion, or a hero risen in battle. */
export interface Hero {
  name: string;
  kind: 'general' | 'champion' | 'hero';
  /** 1 (able) … 5 (legendary). */
  power: number;
  born: number;
  /** Battles won and duels. */
  deeds: number;
  female: boolean;
  god?: string;
}

/** A battle's full report (Phase 10 step 2). */
export interface BattleReport {
  ground: string;
  sides: { label: string; clan: number; units: Units; heroes: string[]; specialists: string }[];
  phases: { name: string; text: string; lost: [Units, Units] }[];
  notes: string[];
  outcome: string;
}

/** A member of a ruling family. */
export interface Royal {
  name: string;
  house: string;
  female: boolean;
  born: number;
  /** Raised as a ward at another realm's court (its clan id): they hold it dear. */
  fondOf?: number;
}

/** A noble child held at another court as a guarantee of a treaty (REDESIGN.md 8.5, hostage and ward exchange). */
export interface Ward extends Royal {
  /** The realm it comes from, and since when it has been held. */
  from: number;
  since: number;
}

/** A claimant to a throne: a rival heir, or the true line put aside. */
export interface Claimant extends Royal {
  /** Why they claim it: a passed-over child, the old line, by marriage, or a ruler driven out (in exile with another realm). */
  why: 'heir' | 'true line' | 'marriage' | 'exile';
  hostedBy?: number;
  backing: number;
  since: number;
}

/** A treaty between two realms (REDESIGN.md 8.5). */
export interface Pact {
  kind: 'peace' | 'defence' | 'trade' | 'marriage' | 'vassal' | 'tributary' | 'knowledge';
  /** For vassalage and tribute: the overlord (the other is its vassal or tributary). */
  overlord?: number;
  /** Tribute: the share of what the payer can spare it pays each year (it starts at a tenth and follows the overlord's mood), and what it paid last year (worth). */
  rate?: number;
  paid?: number;
  /** A noble child of one side raised at the other's court, as a guarantee. */
  ward?: Ward;
  since: number;
  /** Shared roads and bridges between the capitals, as a term (trade and defence pacts). */
  roads?: boolean;
}

/** How two realms stand: opinion (−1 … 1), remembered deeds, their treaties. */
export interface RealmRelation {
  opinion: number;
  /** Remembered wars, betrayals, gifts and help (fades slowly; grudges slower). */
  memory: number;
  pacts: Pact[];
  /** A defender's ally takes up its quarrel until this day. */
  hostileUntil?: number;
  /** Who last attacked whom, and when (for telling a justified break from a betrayal). */
  lastAttack?: { by: number; day: number };
  /** Attacks this year (only the first few sour memory further). */
  hits?: number;
  /** No war between them until this day (a truce after a war). */
  truceUntil?: number;
  /** Trade cut off between them (REDESIGN.md 8.5, embargo): by which realm(s), and since when. */
  embargo?: { by: number[]; since: number };
  /** They know each other only by report (word of mouth through realms both know): no dealings of their own. */
  heard?: boolean;
  /** The last gift between them: who gave it, when, and its worth. */
  lastGift?: { by: number; day: number; worth: number };
}

/** Why a war is fought (REDESIGN.md 8.5, reasons for war). */
export type WarReason = 'claim' | 'throne' | 'holy' | 'revenge' | 'liberate' | 'conquest' | 'independence';

/** A war between realms (Phase 10). Score is from the attackers' side (−100 … 100). */
export interface War {
  id: number;
  name: string;
  reason: WarReason;
  /** The realms that began it and that it was begun against (each side's leader first). */
  attackers: number[];
  defenders: number[];
  /** What the attackers want: a town (claim, holy site, kin to free), or a claimant's throne. */
  goalTown?: number;
  goalHouse?: string;
  started: number;
  score: number;
  /** War weariness by realm (0 … 1, at 1 it must make peace). */
  weariness: Record<number, number>;
  battles: number;
  /** Fighters each side has lost. */
  losses: { attackers: number; defenders: number };
  ended?: number;
  outcome?: string;
}

/** A named army in the field. */
export interface Army {
  id: number;
  name: string;
  clan: number;
  war: number;
  x: number;
  y: number;
  /** Fighters, and how many it set out with. */
  men: number;
  raised: number;
  /** 0 … 1.2: breaks below about 0.3. */
  morale: number;
  /** Food carried, in units (one feeds one fighter a month). */
  supply: number;
  /** Where its fighters came from (settlement id → men), to send them home. */
  from: Record<number, number>;
  /** What it is doing: marching on a town (attack or relieve), hunting an enemy army, or going home. */
  goal: 'attack' | 'defend' | 'home';
  target: number;
  general: string;
  /** Days spent investing a town before the assault, and the day it last fought. */
  siege?: { town: number; days: number; breach?: number };
  lastFight?: number;
  /** Its fighters by kind (sums to men), what its specialists are, and its heroes. */
  units?: Units;
  specialists?: string;
  heroes?: Hero[];
  /** Fighting a battle until this day (it holds where it is). */
  engagedUntil?: number;
  /** The way it marches (march.ts): its points, how far along, where it ends, the day it was worked out. */
  way?: number[];
  wayAt?: number;
  wayTo?: [number, number];
  wayDay?: number;
}

/** A battle, for the map and the war's record (the full phased report comes with step 2). */
export interface Battle {
  id: number;
  war: number;
  name: string;
  x: number;
  y: number;
  day: number;
  /** The armies' realms and fighters before and after. */
  a: { clan: number; army: string; men: number; lost: number };
  b: { clan: number; army: string; men: number; lost: number };
  winner: number;
  /** A town assaulted (its garrison fought). */
  town?: number;
  /** The fighting goes on until this day; then the full report is known. */
  until?: number;
  report?: BattleReport;
}

/** A spy: a notable individual travelling town to town to reach a target. */
export interface Spy {
  id: number;
  name: string;
  from: number;
  /** The realm and town targeted. */
  against: number;
  target: number;
  mission: 'steal' | 'unrest' | 'sabotage' | 'watch';
  x: number;
  y: number;
  leg: 'out' | 'home';
}

/**
 * A settlement: people who stay in one place. A dawn city is where a race first woke, holy to all
 * of that race wherever they are; it grows, sends out tribes and founds villages, and can fall to
 * ruin (still holy) and be rebuilt. Villages are the settlements it (or another) founds.
 */
export interface Settlement {
  id: number;
  name: string;
  kind: 'dawn' | 'village';
  clan: number;
  species: string;
  race: string;
  culture: string;
  x: number;
  y: number;
  pop: number;
  fed: number;
  /** Its fighters, who stay to guard it. */
  warband: number;
  /** The races it is holy to (a dawn city: the race that woke there, for good). */
  holyTo: string[];
  ruined: boolean;
  founded: number;
  ruinedOn: number;
  /** A mage tower raised here (the day it was built): a ley line node (mana.ts). */
  tower?: number;
  /** The seat of its province: the one settlement there that can grow into a town or city (the rest stay villages). */
  seat?: boolean;
  /** A village joined to a town (REDESIGN.md 8.0): its people work and eat with the town's, its goods go to the town's stores. */
  partOf?: number;
  /** Built on another layer (Phase 12): the Underdark, the canopy or a sky layer; on the surface if unset. */
  layer?: 'underdark' | 'canopy' | 'sky1' | 'sky2' | 'sky3';
  /** On a sky layer: the island it stands on (it moves with it). */
  island?: number;
  /** Its economy (Phase 7): what it has in store and how its workers are split (both in units). */
  economy?: Economy;
  /** Technologies it knows beyond those every people starts with (library ids). */
  techs?: string[];
  /** Its archive (with Libraries and archives) keeps what it knows from being forgotten; burned in a raid, it is lost until this day. */
  archiveBurnedUntil?: number;
  /** Fights and famines lately (for the need that drives discovery). */
  hardship?: { famine: number; war: number };
  /**
   * Its own version of its culture (culture.ts): traditions it has added to the culture's, or
   * dropped from them, by where it is and what it lives through. A joined village shares its town's.
   * 'add' entries have a level (−1 while taking root); progress runs toward the next change.
   */
  local?: { id: string; change: 'add' | 'drop'; level: number; progress: number; from?: string }[];
  /** The culture it had last year (to see when it takes on another, keeping its old ways for a while). */
  lastCulture?: string;
  /** Who its people are: groups by race, culture, language, faith and class (pops.ts); their sum is `pop`. */
  pops?: Pop[];
  /** Years this town has lived far from its culture's own ways (two or more local changes of its own), toward a sister culture (REDESIGN.md, regional cultures step 3). */
  apart?: number;
  /** Drawn toward another culture (a big neighbour's, or the many small ones round it): how far along (0–1). */
  cultureShift?: { to: string; progress: number };
  /** The strongest outside culture pressing on it, and its share of all the pressure there (the culture tick, culturetick.ts). */
  pull?: { to: string; share: number };
  /** Cohesion (asabiya, 0–1): high on frontiers facing very different peoples or war, low in safe crowded heartlands (drift.ts). */
  cohesion?: number;
  /** Which clan holds it, and since when (for its people's time inside the realm, identity.ts). */
  heldBy?: { clan: number; since: number };
  /** Its tier (tiers.ts: 0 hamlet … 5 great city), kept so it doesn't flicker at a threshold. */
  tier?: number;
  /** The year-day it began as a village site, if it grew from one (tiers.ts). */
  villageSince?: number;
  /** Years it has been too small for a town on farmed land (it goes back to a village site after three). */
  smallYears?: number;
  /** Food it draws from the surplus of the provinces it reaches this year (catchment.ts). */
  imports?: Imports;
  /** Its food shortfall this year so far (the sum over months of how far short it ate, 0–1 a month); a town short of food sends people back to the land (sim.ts). */
  hungry?: number;
  /** How firmly its realm's orders reach it (0–1; the capital 1), from distance, ways and centralization. */
  control?: number;
  /** Its loyalty to its realm (0–1), and the years it has been discontented. */
  loyalty?: number;
  unrest?: number;
  /** Its faith (a live faith id), and whether it is being drawn to another. */
  faith?: string;
  faithShift?: { to: string; progress: number };
  /** Held by an enemy in a war: who, for which war, since when, and the men left to hold it. */
  occupied?: { by: number; war: number; since: number; garrison: number };
  /** Realms that once held it (a claim to take it back). */
  claimedBy?: number[];
  /** Under siege by an army (its id), since a day. */
  besieged?: { by: number; since: number };
  /** Scholars kept at it by a patron (court.ts: a lord's id, −1 the crown) until this day: it learns half as fast again. */
  patron?: { by: number; until: number };
  /** Ruled for its realm by a high prince of this house (once its own ruling line). */
  prince?: string;
}

/**
 * A settlement's economy, counted in units: one unit of a food feeds one (Medium) person for a
 * month; one unit of anything else meets one person's need of it for a month.
 */
export interface Economy {
  /** What is kept, by resource id. */
  stores: Record<string, number>;
  /** Workers by job: 'farm:<crop>', 'fish:<id>', 'herd:<id>', 'gather', 'hunt', or a resource id for the rest. */
  jobs: Record<string, number>;
  /** What was made last month, by resource id. */
  made: Record<string, number>;
  /** The crop growing this season (units, harvested at summer's end) and what it is. */
  crop: number;
  cropId: string;
  /** Farmers set at sowing for the year (they stay in the fields all season). */
  farmers?: number;
  /** The last harvest: units brought in, and how good the year was (1 = usual). */
  harvest: { units: number; year: number; day: number } | null;
  /** How well its needs beyond food (fuel, shelter, clothing, salt) were met last month, 0–1. */
  comfort: number;
  /** Its market (step 2): what each good is worth here now, in the one currency (a unit of staple food at ease is about 1). */
  prices?: Record<string, number>;
  /** Materials kept back for building and keeping up ways next year, by kind ('wood', 'stone' or a resource id); not traded away. */
  reserve?: Record<string, number>;
  /** People away with a caravan (not working at home). */
  away?: number;
  /** Trade over the last year, in worth: sent out and brought in. */
  traded?: { out: number; in: number; caravans: number; since: number };
  /**
   * Its section of the county ledger (REDESIGN.md, "Counties", step 4): what it makes in a month,
   * set once by a scan and kept until its conditions change (`scan`: what they were set for; `rescan`:
   * set them again), a role its county gave it (`focus`: a good), and what it has earned selling to
   * its neighbours.
   */
  rates?: Record<string, number>;
  scan?: { day: number; pop: number; tier: number; techs: number; besieged: boolean };
  rescan?: boolean;
  focus?: string;
  /** Its lord's standing order (court.ts): a good to work besides its needs and its county's role, or 'food' to grow more food. */
  order?: string;
  wealth?: number;
}

/** A caravan: traders (and their pack animals) carrying goods to another settlement, bartering there, and coming home. */
export interface Caravan {
  id: number;
  from: number;
  to: number;
  clan: number;
  x: number;
  y: number;
  leg: 'out' | 'home';
  /** Goods carried, in units. */
  cargo: Record<string, number>;
  people: number;
  animals: number;
  speed: number;
  /** Worth (at home prices) of what it set out with. */
  worth: number;
  started: number;
  /** A train: the whole way is railway (faster, carries far more, burns coal). */
  train?: boolean;
  /** By ship, through the sea provinces (coastal towns that know sailing). */
  ship?: boolean;
  /** By airship, straight through the open-air provinces (towns that know airships). */
  air?: boolean;
  /** On land: the way it walks (grid points from home to there), and how far along it is (roads.ts). */
  path?: number[];
  at?: number;
}

/** A trade road (traders.ts): its stops (county markets, settlement ids, in order), its way (climate points), where each stop is on it and how far along (km). */
export interface TradeRoute {
  id: number;
  name: string;
  stops: number[];
  path: number[];
  at: number[];
  km: number[];
  /** By boat, each step of its way (REDESIGN.md, "River routes"): 0 over land, +1 downstream, −1 upstream (going toward the last stop). Absent with none by boat. */
  boat?: number[];
  since: number;
  /** Worth traded on it lately (fading each quarter). */
  worth: number;
  /** Since when it has had no traders. */
  idleSince?: number;
}

/** A trader on a trade road (traders.ts): its house and home market, its people, beasts and wagons, its wealth, and its round. */
export interface Trader {
  id: number;
  route: number;
  home: number;
  /** Which way along its road it goes out (+1 toward the last stop). */
  dir: 1 | -1;
  house: string;
  porters: number;
  animals: number;
  wagons: boolean;
  wealth: number;
  /** Its round: each stop with what it buys and sells there a trip, and the day of the round it is there. */
  legs: TraderLeg[];
  /** Days a round takes, the day its rounds began, and the stop (index on its road) where it turns back. */
  round: number;
  start: number;
  turn?: number;
  since: number;
  /** Quarters in a row it lost; this quarter's earnings; deals it could not make in full. */
  fails: number;
  earned?: number;
  short?: number;
}
export interface TraderLeg {
  stop: number;
  day: number;
  buy: Record<string, number>;
  sell: Record<string, number>;
}

/** A trade route between two settlements: how often it is used and how much goes along it. */
export interface Route {
  a: number;
  b: number;
  trips: number;
  worth: number;
  last: number;
  /** Trips at the start of this year (so the year's trips are trips − mark). */
  mark?: number;
  /** The way traders take (grid points, from one end to the other), and how many trips have scouted it (roads.ts). */
  path?: number[];
  scouted?: number;
}

/**
 * A culture living in the world (Phase 8 step 2): a Library culture brought to life, or a folk
 * culture grown from its people's homeland and way of life. Its traditions are earned by living
 * a certain way for generations and fade when that life ends; its learned behaviours spread by
 * practice, need and contact.
 */
/** A tongue (languages.ts): a language or a dialect, its sounds, and where it came from. */
export interface LiveLanguage {
  id: string;
  name: string;
  /** Word beginnings and endings, for names ("ka-", "-dor"). */
  sounds: string;
  /** The tongue it grew from ('' none), and both for a creole. */
  parent: string;
  parents?: string[];
  kind: 'language' | 'dialect';
  founded: number;
  /** The day no one spoke it any more. */
  ended?: number;
  /** The culture whose it is. */
  culture?: string;
  /** A dialect's provinces (ids). */
  region?: number[];
}

export interface LiveCulture {
  id: string;
  name: string;
  /** The Library culture it comes from ('' for a folk culture). */
  source: string;
  /** Heritage: the species and races it began with. */
  species: string[];
  races: string[];
  language: string;
  /** Word parts for names ("ka-", "-dor"). */
  sounds: string;
  ethos: string;
  martial: string;
  lifestyles: string[];
  /** Traditions at a level (index into the tradition's levels; −1 while it is only taking root), with progress toward the next change (−1 … 1). */
  traditions: { id: string; level: number; hold: string; progress: number }[];
  specialties: { name: string; description: string }[];
  behaviours: string[];
  founded: number;
  /** The culture it grew from, if any (or the two it blended from). */
  parent: string;
  blend?: string[];
  /** Its traits as its people live now (traits.ts): material culture, its people's main faith, law, kinship. */
  material?: { building: string; dress: string; food: string };
  faith?: string;
  law?: string;
  kinship?: string;
  /** The day its last people became another's or died (history.ts). */
  ended?: number;
  /** A subculture: a region grown apart from its parent (drift.ts). */
  level?: 'subculture';
  /** A sister culture: the changes its region lived by that set it apart from its parent ("+seafaring", "-tillers"). */
  sister?: string[];
  /** Its colour on the map of cultures. */
  colour?: string;
  /** This year's doings, for the traditions they earn. */
  stats?: { fights: number; raids: number; foreignTrade: number; famines: number; lastFight: number };
  /**
   * Tolerance its people have gained by living in hard country over generations (levels, on top
   * of their race's; REDESIGN.md, "Where peoples live", step 3).
   */
  adapt?: { heat: number; cold: number; wet: number; dry: number; altitude: number };
  /** Ways of living in country its race couldn't live in before: dry country (water skins), and the day it learned them. */
  ways?: { dry?: number };
}

/** Bad blood: a race against another (for raiding its holy place), until a day. */
export interface Grudge {
  race: string;
  against: string;
  until: number;
}

/** How a race begins: scattered tribes, a dawn city, or both. */
export type StartKind = 'tribes' | 'dawn' | 'both';

/** A warband away from its tribe: going to fight, or coming home. */
export interface Sortie {
  id: number;
  tribe: number;
  clan: number;
  target: number;
  /** What it is going to fight: a tribe, or a settlement (a raid). */
  targetKind?: 'tribe' | 'settlement';
  strength: number;
  x: number;
  y: number;
  /** 'out' heading to the enemy, 'home' going back. */
  leg: 'out' | 'home';
}

export interface SimEvent {
  day: number;
  text: string;
  x?: number;
  y?: number;
  /** Tagged as it happens (chronicle.ts): its kind, whether it is major, its county (key) and the realm that held the land. */
  kind?: string;
  major?: boolean;
  county?: string;
  clan?: number;
}

/** A holy site of a faith: a place on the map; holding it strengthens the faith, losing it hurts. */
export interface HolySite {
  name: string;
  kind: string;
  x: number;
  y: number;
  held: boolean;
}

/**
 * A faith living in the world (Phase 9 step 3): a Library faith, or the folk belief a people
 * begins with. Organization grows with its followers' towns and learning; fervour rises with holy
 * sites held and the gods' deeds and falls with losses and age.
 */
export interface LiveFaith {
  id: string;
  name: string;
  /** The Library faith it is ('' for a folk belief or one grown during the run). */
  source: string;
  nature: string[];
  tenets: { id: string; level: number }[];
  /** How it sees other faiths (Tolerant … Hostile). */
  tolerance: string;
  leader: string;
  /** 0 loose (local shamans), 1 gathering (shrines), 2 organized (temples, priesthood), 3 hierarchy (a head of faith); and how far it can grow. */
  organization: number;
  maxOrganization: number;
  gods: string[];
  /** Story faiths: Locked (followers never leave it) or Encouraged (they hold to it firmly). */
  hold: string;
  founded: number;
  /** The faith it split from (a heresy or reformation), or the two it blended from. */
  parent: string;
  blend?: string[];
  colour?: string;
  /** Fervour, 0–1. */
  fervour: number;
  holySites: HolySite[];
  /** Where its head of faith sits (a settlement id), once it has one. */
  seat: number;
}

/** A god's champion: a notable individual raised up in a realm, for a time. */
export interface Champion {
  name: string;
  god: string;
  clan: number;
  since: number;
  until: number;
}

/** A prophecy: a god foretold a ruling house's fall; fate (and the god) see to it. */
export interface Prophecy {
  god: string;
  clan: number;
  house: string;
  until: number;
}

export interface SimState {
  /** Days since the simulation began. */
  day: number;
  seed: number;
  /** Set up (tribes being placed) or running. */
  started: boolean;
  tribes: Tribe[];
  settlements: Settlement[];
  /** The cultures alive in the world (clans, tribes and settlements name theirs by id). */
  cultures?: LiveCulture[];
  /** Between each pair of cultures ("a|b", ids in order): acceptance (−1 hostile … 1 close), this year's fights and trade, and years lived side by side. */
  relations?: Record<string, { acc: number; fights: number; trades: number; together: number }>;
  caravans: Caravan[];
  routes: Route[];
  /** How much people, herds and caravans travel over each point (for trails and roads; fades slowly). */
  traffic: Float32Array;
  /** Who first came to each technology, and when. */
  firsts?: Record<string, { day: number; by: string }>;
  /** The way at each point: 0 none, 1 trail, 2 cart track, 3 paved road, 4 railway (ways.ts). */
  way: Uint8Array;
  /** The settlement that built and keeps the way there (−1: none, for trails). */
  wayKeeper: Int32Array;
  /** Bridges (1) over rivers; elsewhere a river is forded (slow). */
  bridge?: Uint8Array;
  /** Between each pair of realms ("a|b", clan ids in order). */
  realmRelations?: Record<string, RealmRelation>;
  spies?: Spy[];
  /** The faiths alive in the world, the gods' champions and prophecies, and when each god last acted. */
  faiths?: LiveFaith[];
  champions?: Champion[];
  prophecies?: Prophecy[];
  godActs?: Record<string, number>;
  /** Wars (going on and past), armies in the field, and battles fought. */
  wars?: War[];
  armies?: Army[];
  battles?: Battle[];
  /** Rifts open in the world (Phase 11 step 2), and the corruption at each point (0–1). */
  rifts?: Rift[];
  /** Monster tides out of broken rifts, and the hordes their alphas lead (monsters.ts). */
  tides?: Tide[];
  hordes?: Horde[];
  /**
   * Rifts held off (the World's switch): no new rift opens, none breaks, the monster tides
   * neither spread nor send out hordes, and hordes already out halt where they are (going on
   * when let go). Rifts open stay, and are worked.
   */
  riftsHeld?: boolean;
  /** Tunnels dug between towns (Phase 12): underground roads. */
  tunnels?: { a: number; b: number; ax: number; ay: number; bx: number; by: number; clan: number; day: number }[];
  /** Ways down dug by tunnelers where there was no cave entrance. */
  dug?: { x: number; y: number; clan: number; day: number }[];
  /** Who holds each province of the other layers (by layer, then province id → clan), worked out each year. */
  layerHold?: Partial<Record<'underdark' | 'canopy' | 'sky1' | 'sky2' | 'sky3', Record<number, number>>>;
  /** How far each drifting sky island has moved (by its first stroke's id), and where it is on its way. */
  drift?: Record<number, { dx: number; dy: number; t: number; dir: number }>;
  corruption?: Float32Array;
  /** The world's setting for the gods (copied in from the world settings before each run). */
  gods?: { active: boolean; activity: number };
  grudges: Grudge[];
  clans: Clan[];
  sorties: Sortie[];
  nextId: number;
  /** The grid the fields live on (the climate's points when they were made). */
  w: number;
  h: number;
  /** The clan claiming each point (−1 for none); a rival clan's use builds up toward taking it. */
  owner: Int32Array;
  rival: Int32Array;
  rivalUse: Float32Array;
  /**
   * Land by province (land.ts): the provinces' ids (in the order of the arrays below), who holds
   * each, and who is using it against its holder and for how long. The points above mirror these.
   */
  provIds?: Int32Array;
  provOwner?: Int32Array;
  provRival?: Int32Array;
  provRivalUse?: Float32Array;
  /** Beast densities, 0–1 of what the land can carry, per beast (library id). */
  beasts: Record<string, Float32Array>;
  /** Wilderness density (REDESIGN.md 8.0): families living out in the wild, people per point, by race. */
  density?: Record<string, Float32Array>;
  /** The wild folk of each province (by its kept id): who the families living in the wild are (pops.ts). */
  country?: Record<string, Pop[]>;
  /** Pioneers holding dry country they don't know how to live in: years held, by race and province id ("race|id"). */
  pioneers?: Record<string, number>;
  /** Each Library race's home country ("zone|band"; subraces.ts), and years its people have lived apart in other country, by race and province id. */
  raceHome?: Record<string, string>;
  subraceYears?: Record<string, number>;
  /** Years sub-races of a species have lived mixed in a province, by species and province id. */
  blendYears?: Record<string, number>;
  /** Provinces the author has locked (by province id): their people stay as they are, neither growing, dying back nor spreading. */
  provLock?: Record<string, boolean>;
  /** The counties' books (ledger.ts), by county key ("province id:county"): the county's market takings, its standing deals, and its shortages. */
  ledger?: Record<string, import('./ledger').CountyBook>;
  /** The court (court.ts): lords, and the titles of land they hold. */
  lords?: Lord[];
  titles?: Record<string, Title>;
  /** Trade roads and their traders (traders.ts). */
  tradeRoutes?: TradeRoute[];
  traders?: Trader[];
  /** Provinces whose capacity the author has set (by province id): how many people, all races together, its land feeds. */
  provCap?: Record<string, number>;
  /** Each farmed province's village sites (by province id; rural.ts). */
  sites?: Record<string, VillageSite[]>;
  /** Every tongue spoken or once spoken (languages.ts). */
  languages?: LiveLanguage[];
  /** Snapshots and lineage events of cultures, languages and races, for the timeline (history.ts). */
  history?: History;
  /** Each region's core distance from its culture's heartland, by culture and province id (drift.ts). */
  coreDist?: Record<string, number>;
  /** Culture ticks two cultures have shared a province as a good part of it each (toward a blend). */
  mixed?: Record<string, number>;
  events: SimEvent[];
  /** The races taking part and how many starting tribes each (for placing again). */
  setup: SetupRow[];
}

/** One race's start: how, how many tribes, and how many people in its dawn city. */
export interface SetupRow {
  race: string;
  tribes: number;
  start?: StartKind;
  cityPop?: number;
  /** What its first tribes and dawn city know beyond survival. */
  techs?: string[];
  /** Where its dawn city was placed by hand (km), kept when the rest is placed again automatically. */
  cityAt?: { x: number; y: number };
  /** Its dawn city's name, kept when it is placed again (or the peoples are started over). */
  cityName?: string;
}

export const yearOf = (day: number) => Math.floor(day / DAYS_PER_YEAR) + 1;
export const monthOf = (day: number) => Math.floor(day / DAYS_PER_MONTH) % MONTHS_PER_YEAR;
/** The date, plainly (the calendar's own names can come with cultures). */
export function dateText(day: number): string {
  return `Day ${(day % DAYS_PER_MONTH) + 1}, month ${monthOf(day) + 1}, year ${yearOf(day)}`;
}
/** Months 4–9 are the northern summer half of the year; the southern hemisphere has it the other way round. */
export const northernSummer = (day: number) => {
  const m = monthOf(day);
  return m >= 3 && m <= 8;
};
