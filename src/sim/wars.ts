import type { Library } from '../core/library';
import { holderOf, provAt, setHolder, transferAll } from './land';
import { nextWaypoint } from './routes';
import { marchDay, stopMarch } from './march';
import { landCell, PLANT_K } from './env';
import { cultureFx, cultureOf } from './culture';
import { acceptance, noteBetween } from './cultureChange';
import { isFood } from './economy';
import { baseWorth, spareAll } from './trade';
import { realmFaith } from './faith';
import { govOf, realmName, rulerTitle, tribalRule, type NationContext } from './nations';
import { hasPact, noteAttack, relationOf, sendWard } from './politics';
import type { Army, Battle, BattleReport, Clan, Hero, RealmRelation, Settlement, SimState, Units, War, WarReason } from './state';
import { fight, kindName, total, UNIT_KINDS, type Ground, type Side } from './battle';
import { DAYS_PER_MONTH, DAYS_PER_YEAR, northernSummer } from './state';
import { armsMight, clanKnows, knows } from './tech';
import { layerWalls } from './layers';
import { FORD_SLOW, WAYS } from './ways';

/**
 * Wars and armies (REDESIGN.md 8.4i and 8.5; Phase 10 step 1).
 *
 * Settled realms go to war for a reason: a claim to towns they once held, a claimant of their own
 * house to a throne, holy war (their faith calls for it, or the other holds their holy site),
 * revenge for old wrongs, freeing their own people under foreign rule, or (warlike peoples only,
 * angering everyone) plain conquest. How readily depends on their culture, the odds, what they
 * think of each other, and treaties (breaking one is a betrayal unless justified). Allies with a
 * defensive pact are called in.
 *
 * Armies are raised by the realm's army custom (warbands, levies, retainers, a standing army…):
 * fighters are taken from its towns (as far as its hold reaches) and fed from their stores, march
 * at their race's pace (faster on roads, slowed by mountains, fords and winter), forage where the
 * land allows, take food from their own towns, and starve, sicken and desert when they cannot.
 * Armies meeting fight a battle (a simple one in this step; phased battles come in step 2); an
 * army reaching an enemy town assaults its guards (walls help) and holds it.
 *
 * Every month war weariness grows with time, losses and occupied towns. A side worn out (or beaten
 * badly) makes peace on the winner's terms: the towns it holds are ceded (they keep a claim to
 * come back), a throne goes to the winner's claimant, or stores are paid; a truce follows.
 * Tribal raids go on as before beside wars.
 */

export interface WarContext extends NationContext {
  /** How strong each fighter of a people is (race and culture), and how far an army of them marches in a day (km). */
  might: (race: string, culture: string) => number;
  speed: (race: string, culture: string) => number;
  /** A race's gifts in war: flying, mountain-born, and its specialty (for its specialist troops). */
  racial?: (race: string) => { flies: boolean; mountains: boolean; specialty: string; digs?: boolean };
}

// ---- Fighters by kind (Phase 10 step 2).

/** An army's fighters by kind (older armies were all foot). */
export const unitsOf = (a: Army): Units => (a.units ??= { foot: a.men, archers: 0, riders: 0, specialists: 0 });
const sync = (a: Army) => {
  a.men = Math.max(0, Math.round(total(unitsOf(a))));
};
/** Every kind shrinks by the same share (hunger, desertion). */
function scaleUnits(a: Army, f: number): void {
  const u = unitsOf(a);
  for (const k of UNIT_KINDS) u[k] = (u[k] ?? 0) * f;
  sync(a);
}
/** Take men out (a garrison): mostly foot, some archers and specialists, few riders. */
function takeMen(a: Army, n: number): void {
  const u = unitsOf(a);
  const weight: Record<(typeof UNIT_KINDS)[number], number> = { foot: 2, archers: 1, riders: 0.3, specialists: 1 };
  const w = UNIT_KINDS.reduce((m, k) => m + (u[k] ?? 0) * weight[k], 0);
  if (w > 0) for (const k of UNIT_KINDS) u[k] = Math.max(0, (u[k] ?? 0) - (n * (u[k] ?? 0) * weight[k]) / w);
  sync(a);
}
const RANGED: [string, number][] = [['firearms', 1.8], ['crossbows', 1.4], ['bows', 1]];
function rangedOf(c: WarContext, clan: Clan | undefined): number {
  const cap = capitalOf(c.sim, clan);
  if (!cap) return 0.5;
  return RANGED.find(([id]) => knows(c.lib, cap, id))?.[1] ?? 0.5;
}
/** How an army of this realm is made up, by its knowledge, its army custom, its way of life and its race. */
function composition(c: WarContext, clan: Clan, men: number): { units: Units; specialists: string } {
  const cap = capitalOf(c.sim, clan);
  const has = (id: string) => (cap ? knows(c.lib, cap, id) : false);
  const g = govOf(c.lib, clan.realm?.gov ?? '');
  const parts = g?.army ?? [];
  const cu = cultureOf(c.sim, clan.culture);
  const race = c.racial?.(clan.race) ?? { flies: false, mountains: false, specialty: '' };
  const archers = has('firearms') ? 0.3 : has('crossbows') ? 0.28 : has('bows') ? 0.22 : 0.08;
  let riders = has('cavalry') ? 0.2 : has('riding') ? 0.1 : 0;
  if (cu?.lifestyles.includes('Nomadic')) riders *= 2;
  if (cu?.traditions.some((t) => t.id === 'horse-lords' && t.level >= 0)) riders *= 1.5;
  riders = Math.min(0.5, riders);
  let spec = 0;
  let name = 'picked warriors';
  if (parts.includes('Lords’ retainers (samurai-like)')) (spec += 0.08), (name = 'retainers');
  if (parts.includes('Specialized troops')) spec += 0.1;
  if (parts.includes('Religious or magic orders')) (spec += 0.05), (name = 'holy orders');
  if (race.flies) (spec += 0.06), (name = 'sky scouts');
  else if (race.mountains) (spec += 0.05), (name = 'mountain troops');
  if (race.specialty && (parts.includes('Specialized troops') || race.flies || race.mountains)) name = race.specialty.length <= 40 ? race.specialty.toLowerCase() : name;
  spec = Math.min(0.3, spec);
  const foot = Math.max(0.2, 1 - archers - riders - spec);
  const sum = foot + archers + riders + spec;
  return { units: { foot: (men * foot) / sum, archers: (men * archers) / sum, riders: (men * riders) / sum, specialists: (men * spec) / sum }, specialists: name };
}

/** The army's heroes: its general (the realm's best at home, or a new one), any god's champion of the realm, and up to two more heroes. */
function gatherHeroes(c: WarContext, clan: Clan): Hero[] {
  const { sim } = c;
  const realm = clan.realm;
  const life = c.lifespan(clan.race);
  const home = (realm?.heroes ?? []).filter((h) => (sim.day - h.born) / DAYS_PER_YEAR < life * 0.75).sort((a, b) => b.power - a.power);
  const out: Hero[] = [];
  const general = home.find((h) => h.kind === 'general') ?? { name: c.name(clan.culture), kind: 'general' as const, power: 1 + Math.floor(c.rand() * 3), born: sim.day - Math.round(life * (0.3 + 0.2 * c.rand()) * DAYS_PER_YEAR), deeds: 0, female: c.rand() < 0.3 };
  out.push(general);
  for (const ch of (sim.champions ?? []).filter((q) => q.clan === clan.id && q.until > sim.day)) {
    if (!home.some((h) => h.name === ch.name)) out.push({ name: ch.name, kind: 'champion', power: 3, born: ch.since - Math.round(25 * DAYS_PER_YEAR), deeds: 0, female: false, god: ch.god });
  }
  for (const h of home) if (h !== general && out.length < 4) out.push(h);
  if (realm) realm.heroes = (realm.heroes ?? []).filter((h) => !out.includes(h));
  return out;
}

/** Share of a town's people raised by each army custom (warbands come from the town's own fighters). */
const LEVY: Record<string, number> = {
  'Clan warbands': 0,
  Levies: 0.08,
  'Lords’ retainers (samurai-like)': 0.02,
  'Standing army': 0.03,
  'Specialized troops': 0.01,
  Mercenaries: 0.02,
  Militia: 0.03,
  'Religious or magic orders': 0.01,
};
const ARMY_WORD: Record<string, string> = { 'Clan warbands': 'Warband', Levies: 'Host', 'Lords’ retainers (samurai-like)': 'Banner', 'Standing army': 'Army', Mercenaries: 'Company', Militia: 'Muster', 'Religious or magic orders': 'Order' };
const ORDINAL = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth'];
const REASON_WEIGHT: Record<WarReason, number> = { claim: 1.3, throne: 1.5, holy: 1.5, revenge: 1.1, liberate: 1.2, conquest: 0.35, independence: 1 };
export const REASON_WORDS: Record<WarReason, string> = { claim: 'to take back towns it once held', throne: 'to put its own claimant on the throne', holy: 'a holy war', revenge: 'for vengeance', liberate: 'to free its own people', conquest: 'for conquest alone', independence: 'to throw off its overlord' };

// ---- Walls (Phase 10 step 3).

/** A town's walls by its size and knowledge: 0 none, 1 a palisade (300 people, or a capital), 2 stone walls (fortification), 3 a fortress (fortification and masonry, at a capital or a city of 1,500). */
export function wallLevel(lib: Library, st: Settlement, capital: boolean): number {
  const has = (id: string) => knows(lib, st, id);
  if (has('fortification') && has('masonry') && (capital || st.pop >= 1500)) return 3;
  if (has('fortification')) return 2;
  // A palisade for a town of 300, and always round a capital.
  return st.pop >= 300 || capital ? 1 : 0;
}
export const WALL_MIGHT = [1, 1.25, 1.6, 2.1];
export const WALL_NAMES = ['no walls', 'a palisade', 'stone walls', 'a fortress'];
const isCapital = (sim: SimState, st: Settlement) => sim.clans.some((q) => q.realm?.capital === st.id);

// ---- Vassals.

/** The overlord a realm answers to, if it is a vassal. */
export function overlordOf(sim: SimState, clan: number): number | undefined {
  for (const [k, rel] of Object.entries(sim.realmRelations ?? {})) {
    const p = rel.pacts.find((q) => q.kind === 'vassal');
    if (!p) continue;
    const [a, b] = k.split('|').map(Number);
    if ((a === clan || b === clan) && p.overlord !== clan) return p.overlord;
  }
  return undefined;
}
/** The overlord a realm pays tribute to as a tributary (free otherwise), if any. */
export function tributeLordOf(sim: SimState, clan: number): number | undefined {
  for (const [k, rel] of Object.entries(sim.realmRelations ?? {})) {
    const p = rel.pacts.find((q) => q.kind === 'tributary');
    if (!p) continue;
    const [a, b] = k.split('|').map(Number);
    if ((a === clan || b === clan) && p.overlord !== clan) return p.overlord;
  }
  return undefined;
}
/** A realm's tributaries. */
export function tributariesOf(sim: SimState, clan: number): number[] {
  const out: number[] = [];
  for (const [k, rel] of Object.entries(sim.realmRelations ?? {})) {
    if (!rel.pacts.some((q) => q.kind === 'tributary' && q.overlord === clan)) continue;
    const [a, b] = k.split('|').map(Number);
    out.push(a === clan ? b : a);
  }
  return out;
}
/** A realm's vassals. */
export function vassalsOf(sim: SimState, clan: number): number[] {
  const out: number[] = [];
  for (const [k, rel] of Object.entries(sim.realmRelations ?? {})) {
    if (!rel.pacts.some((q) => q.kind === 'vassal' && q.overlord === clan)) continue;
    const [a, b] = k.split('|').map(Number);
    out.push(a === clan ? b : a);
  }
  return out;
}

const live = (sim: SimState) => sim.settlements.filter((s) => !s.ruined);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const relKey = (a: number, b: number) => (a < b ? `${a}|${b}` : `${b}|${a}`);
function relation(sim: SimState, a: number, b: number): RealmRelation {
  return ((sim.realmRelations ??= {})[relKey(a, b)] ??= { opinion: 0, memory: 0, pacts: [] });
}

export const activeWars = (sim: SimState) => (sim.wars ?? []).filter((w) => w.ended === undefined);
export const sideOf = (w: War, clan: number): 'attackers' | 'defenders' | null => (w.attackers.includes(clan) ? 'attackers' : w.defenders.includes(clan) ? 'defenders' : null);
/** The war two realms are fighting on opposite sides, if any. */
export function warBetween(sim: SimState, a: number, b: number): War | undefined {
  return activeWars(sim).find((w) => (w.attackers.includes(a) && w.defenders.includes(b)) || (w.attackers.includes(b) && w.defenders.includes(a)));
}
/** Every realm a realm is at war with. */
export function enemiesOf(sim: SimState, clan: number): Set<number> {
  const out = new Set<number>();
  for (const w of activeWars(sim)) {
    const side = sideOf(w, clan);
    if (side) for (const e of side === 'attackers' ? w.defenders : w.attackers) out.add(e);
  }
  return out;
}

const towns = (sim: SimState, clan: number) => live(sim).filter((s) => s.clan === clan);
const capitalOf = (sim: SimState, clan: Clan | undefined) => sim.settlements.find((s) => s.id === clan?.realm?.capital && !s.ruined);

function levyShare(lib: Library, clan: Clan): number {
  const g = govOf(lib, clan.realm?.gov ?? '');
  const parts = g?.army.length ? g.army : ['Clan warbands'];
  return parts.reduce((n, p) => n + (LEVY[p] ?? 0.02), 0);
}
function armsOf(c: WarContext, clan: Clan): number {
  const cap = capitalOf(c.sim, clan);
  return cap ? armsMight((id) => knows(c.lib, cap, id)) : 1;
}
/** What a realm could field: fighters and levies from the towns it holds, by their strength. */
function potential(c: WarContext, clan: Clan): number {
  const share = levyShare(c.lib, clan);
  let men = 0;
  for (const st of towns(c.sim, clan.id)) if (!st.occupied) men += st.warband * 0.7 + st.pop * share * (st.control ?? 1);
  return men * c.might(clan.race, clan.culture) * armsOf(c, clan);
}

// ---------------------------------------------------------------------------------------------
// Going to war

/** Why realm A might go to war with B (the best reason, and the town or house it is for). */
function reasons(c: WarContext, A: Clan, B: Clan): { reason: WarReason; town?: Settlement; house?: string } | null {
  const { sim } = c;
  const theirs = towns(sim, B.id);
  const claim = theirs.find((s) => s.claimedBy?.includes(A.id));
  // A throne: a claimant of our own house, or a ruler driven out who sheltered with us.
  const claimant = (B.realm?.claimants ?? []).find((q) => q.house === A.realm?.ruler.house || q.hostedBy === A.id);
  // A vassal fights its overlord only to throw it off.
  if (overlordOf(sim, A.id) === B.id) {
    const strong = potential(c, A) >= 0.7 * potential(c, B);
    const bitter = (relationOf(sim, A.id, B.id)?.opinion ?? 0) < -0.3;
    return strong || bitter ? { reason: 'independence' } : null;
  }
  if (tributeLordOf(sim, A.id) === B.id) {
    // A tributary fights only to stop paying, when it can or when the tribute has grown past bearing.
    const strong = potential(c, A) >= 0.8 * potential(c, B);
    const bitter = (relationOf(sim, A.id, B.id)?.opinion ?? 0) < -0.4;
    return strong || bitter ? { reason: 'independence' } : null;
  }
  if (overlordOf(sim, B.id) === A.id || tributeLordOf(sim, B.id) === A.id) return null;
  const fa = realmFaith(sim, A);
  const fb = realmFaith(sim, B);
  const holySite = fa && fa !== fb ? theirs.find((s) => fa.holySites.some((h) => c.dist(h.x, h.y, s.x, s.y) < 65)) : undefined;
  const holyWar = !!fa && !!fb && fa !== fb && fa.tenets.some((t) => t.id === 'holy-war' && t.level >= 0);
  const kin = A.culture !== B.culture ? theirs.filter((s) => s.culture === A.culture).sort((a, b) => b.pop - a.pop)[0] : undefined;
  const rel = relationOf(sim, A.id, B.id);
  if (claimant) return { reason: 'throne', house: claimant.house };
  if (holySite) return { reason: 'holy', town: holySite };
  if (claim) return { reason: 'claim', town: claim };
  if (kin && kin.pop >= 300) return { reason: 'liberate', town: kin };
  if (holyWar) return { reason: 'holy' };
  if (rel && rel.memory <= -0.5) return { reason: 'revenge' };
  const fx = cultureFx(sim, A.culture);
  if (cultureOf(sim, A.culture)?.ethos === 'Warlike' || fx.war > 1.2) return { reason: 'conquest' };
  return null;
}

function warName(c: WarContext, A: Clan, B: Clan, r: { reason: WarReason; town?: Settlement; house?: string }): string {
  switch (r.reason) {
    case 'throne':
      return `War of the ${B.name} Succession`;
    case 'holy':
      return `Holy War of ${realmFaith(c.sim, A)?.name ?? A.name}${r.town ? ` for ${r.town.name}` : ''}`;
    case 'claim':
      return `War for ${r.town?.name ?? B.name}`;
    case 'liberate':
      return `War to free the ${cultureOf(c.sim, A.culture)?.name ?? A.name} of ${r.town?.name ?? B.name}`;
    case 'revenge':
      return `War of ${A.name}'s Vengeance`;
    case 'independence':
      return `War of ${A.name}'s Independence`;
    default:
      return `War of ${A.name}'s Conquest`;
  }
}
/** A war's name, numbered if one of that name was fought before. */
function uniqueName(sim: SimState, base: string): string {
  const n = (sim.wars ?? []).filter((w) => w.name === base || w.name.endsWith(` ${base}`)).length;
  return n ? `${ORDINAL[Math.min(n, ORDINAL.length - 1)]} ${base}` : base;
}

function contacts(c: WarContext, A: Clan): Clan[] {
  const { sim } = c;
  const mine = towns(sim, A.id);
  return sim.clans.filter((B) => B !== A && towns(sim, B.id).some((s) => mine.some((m) => c.dist(m.x, m.y, s.x, s.y) < 400)));
}

/** Declare war: allies called in, treaties broken (a betrayal unless justified), neighbours angered by a war without cause. */
export function declareWar(c: WarContext, A: Clan, B: Clan, r: { reason: WarReason; town?: Settlement; house?: string }): War {
  const { sim, lib } = c;
  // Breaking a treaty to do it.
  if (hasPact(sim, A.id, B.id)) noteAttack(sim, lib, c.log, A.id, B.id);
  relation(sim, A.id, B.id).pacts = relation(sim, A.id, B.id).pacts.filter((p) => p.kind === 'marriage');
  const war: War = { id: sim.nextId++, name: uniqueName(sim, warName(c, A, B, r)), reason: r.reason, attackers: [A.id], defenders: [B.id], ...(r.town ? { goalTown: r.town.id } : {}), ...(r.house ? { goalHouse: r.house } : {}), started: sim.day, score: 0, weariness: { [A.id]: 0, [B.id]: 0 }, battles: 0, losses: { attackers: 0, defenders: 0 } };
  (sim.wars ??= []).push(war);
  const cap = capitalOf(sim, A);
  c.log(`${realmName(lib, A)} declared war on ${realmName(lib, B)} ${REASON_WORDS[r.reason]}: the ${war.name}.`, cap?.x, cap?.y);
  // Allies: the defender's defensive allies are called in; the attacker's may join.
  for (const C of sim.clans) {
    if (C === A || C === B || enemiesOf(sim, C.id).size) continue;
    if (hasPact(sim, B.id, C.id, 'defence') && !hasPact(sim, A.id, C.id, 'defence') && c.rand() < 0.85) {
      war.defenders.push(C.id);
      war.weariness[C.id] = 0;
      relation(sim, A.id, C.id).pacts = relation(sim, A.id, C.id).pacts.filter((p) => p.kind === 'marriage');
      c.log(`${realmName(lib, C)} answers its ally's call and joins the ${war.name} against ${realmName(lib, A)}.`);
    } else if (hasPact(sim, A.id, C.id, 'defence') && !hasPact(sim, B.id, C.id) && (relationOf(sim, A.id, C.id)?.opinion ?? 0) > 0.4 && c.rand() < 0.3) {
      war.attackers.push(C.id);
      war.weariness[C.id] = 0;
      c.log(`${realmName(lib, C)} joins its ally ${realmName(lib, A)} in the ${war.name}.`);
    }
  }
  // Vassals follow their overlords; an overlord defends its vassal.
  for (const [side, lead] of [['attackers', A.id], ['defenders', B.id]] as const) {
    for (const v of vassalsOf(sim, lead)) {
      if (war.attackers.includes(v) || war.defenders.includes(v) || r.reason === 'independence') continue;
      war[side].push(v);
      war.weariness[v] = 0;
    }
  }
  const lord = overlordOf(sim, B.id);
  if (lord !== undefined && lord !== A.id && !war.attackers.includes(lord) && !war.defenders.includes(lord)) {
    war.defenders.push(lord);
    war.weariness[lord] = 0;
    const L = sim.clans.find((q) => q.id === lord);
    if (L) c.log(`${realmName(lib, L)} takes up the defence of its vassal ${realmName(lib, B)}.`);
  }
  // A war without cause angers everyone, its own people too.
  if (r.reason === 'conquest') {
    for (const C of sim.clans) if (C !== A) relation(sim, A.id, C.id).memory -= 0.1;
    for (const st of towns(sim, A.id)) st.unrest = (st.unrest ?? 0) + 1;
  }
  return war;
}

/** How likely realm A is to go to war with B this year, and why (null: no reason, or the odds are against it). */
export function warOutlook(c: WarContext, A: Clan, B: Clan): { reason: WarReason; town?: Settlement; house?: string; odds: number; chance: number } | null {
  const { sim } = c;
  const rel = relationOf(sim, A.id, B.id);
  if ((rel?.truceUntil ?? -1) > sim.day) return null;
  const r = reasons(c, A, B);
  if (!r) return null;
  const odds = potential(c, A) / Math.max(1, potential(c, B));
  if (odds < 0.8) return { ...r, odds, chance: 0 };
  let p = 0.03 * cultureFx(sim, A.culture).war * Math.min(2, odds - 0.6) * REASON_WEIGHT[r.reason] * (1 - 0.6 * (rel?.opinion ?? 0));
  if (hasPact(sim, A.id, B.id, 'peace') || hasPact(sim, A.id, B.id, 'defence') || hasPact(sim, A.id, B.id, 'marriage')) p *= 0.15;
  // A child of its own held at their court as a ward: it thinks hard before striking.
  if (rel?.pacts.some((q) => q.ward?.from === A.id)) p *= 0.25;
  const pacifist = realmFaith(sim, A)?.tenets.find((t) => t.id === 'pacifism');
  if (pacifist) p *= pacifist.level >= 1 ? 0.05 : 0.3;
  return { ...r, odds, chance: Math.max(0, p) };
}

/** Each year: settled realms at peace weigh going to war. */
// ---- Tribute (REDESIGN.md 8.5, hierarchy: vassals and tributaries).

/** Tribute starts at a tenth; it goes no lower or higher than these. */
export const TRIBUTE_START = 0.1;
export const TRIBUTE_MIN = 0.03;
export const TRIBUTE_MAX = 0.6;
/** From this share the tribute comes out of the payer's own food, not only what it spares. */
export const TRIBUTE_CRUSHING = 0.25;
/** How hard an overlord's people squeeze, by its culture's ethos. */
const ETHOS_SQUEEZE: Record<string, number> = { Warlike: 1.25, Commercial: 1.15, Stoic: 1, Inventive: 1, Mystic: 0.95, Communal: 0.85, Spiritual: 0.85, Egalitarian: 0.8 };

/**
 * The tribute an overlord wants from a payer: a tenth to begin with; less from a people it thinks
 * well of (its culture near its own, good deeds remembered), down to 3%; more from one that has
 * long been trouble (wars, raids, risings and betrayals remembered, a culture it can't abide), up
 * to three fifths, enough to starve it out; a warlike or grasping people squeezes harder.
 */
export function tributeWanted(sim: SimState, lord: Clan, payer: Clan): number {
  const rel = relationOf(sim, lord.id, payer.id);
  const memory = rel?.memory ?? 0;
  const like = acceptance(sim, lord.culture, payer.culture);
  // Grievance: bad memories count most; a culture it can't abide adds to it.
  const grievance = Math.max(0, -memory) * 1.6 + Math.max(0, -like) * 0.4;
  const goodwill = Math.max(0, memory) + Math.max(0, like - 0.3) * 0.3;
  const squeeze = ETHOS_SQUEEZE[cultureOf(sim, lord.culture)?.ethos ?? ''] ?? 1;
  const want = (TRIBUTE_START + 0.5 * Math.min(1, grievance) ** 1.3 - 0.1 * Math.min(1, goodwill)) * squeeze;
  return clamp(want, TRIBUTE_MIN, TRIBUTE_MAX);
}

/** Once a year: tribute paid, its rate moving with the overlord's mood; tributaries offered, refused, released; the broken swallowed. */
export function tributeYear(c: WarContext): void {
  const { sim, lib } = c;
  const byId = new Map(sim.clans.map((q) => [q.id, q]));
  for (const [k, rel] of Object.entries(sim.realmRelations ?? {})) {
    for (const p of [...rel.pacts]) {
      if (p.kind !== 'vassal' && p.kind !== 'tributary') continue;
      const [a, b] = k.split('|').map(Number);
      const lord = byId.get(p.overlord!);
      const payer = byId.get(p.overlord === a ? b : a);
      if (!lord || !payer || enemiesOf(sim, payer.id).has(lord.id)) continue;
      const before = p.rate ?? TRIBUTE_START;
      const want = tributeWanted(sim, lord, payer);
      p.rate = before + (want - before) * 0.25;
      const what = p.kind === 'vassal' ? 'vassal' : 'tributary';
      const pct = (v: number) => `${Math.round(v * 100)}%`;
      const at = capitalOf(sim, payer);
      if (before < TRIBUTE_CRUSHING && p.rate >= TRIBUTE_CRUSHING) c.log(`${realmName(lib, lord)} has raised the tribute of its ${what} ${realmName(lib, payer)} to a crushing ${pct(p.rate)}: an old enemy, to be bled until it can trouble no one again.`, at?.x, at?.y);
      else if (before >= 0.08 && p.rate < 0.08) c.log(`${realmName(lib, lord)} has eased the tribute of its loyal ${what} ${realmName(lib, payer)} to ${pct(p.rate)}.`, at?.x, at?.y);
      // Paid: a share of what each of its towns can spare (goods and food); past a quarter, out of the food its people need.
      const to = capitalOf(sim, lord);
      let worth = 0;
      if (to?.economy) for (const st of towns(sim, payer.id)) {
        const e = st.economy;
        if (!e || st.occupied) continue;
        const need = Math.max(1, st.pop);
        const spare = spareAll(c.env, st, need / Math.max(1, st.pop));
        const take: Record<string, number> = {};
        for (const [id, v] of Object.entries(spare)) take[id] = v * p.rate;
        if (p.rate >= TRIBUTE_CRUSHING) for (const [id, v] of Object.entries(e.stores)) if (isFood(c.env, id)) take[id] = Math.max(take[id] ?? 0, v * p.rate);
        for (const [id, v] of Object.entries(take)) {
          if (!(v > 0)) continue;
          const got = Math.min(e.stores[id] ?? 0, v);
          e.stores[id] = (e.stores[id] ?? 0) - got;
          to.economy.stores[id] = (to.economy.stores[id] ?? 0) + got;
          worth += got * (e.prices?.[id] ?? baseWorth(c.env, id));
        }
      }
      p.paid = Math.round(worth);
      // Swallowed: a payer bled white (starving, far weaker, hated) is taken whole.
      const pt = towns(sim, payer.id);
      const fed = pt.length ? pt.reduce((n, s) => n + s.fed * s.pop, 0) / Math.max(1, pt.reduce((n, s) => n + s.pop, 0)) : 1;
      if (p.rate >= 0.3 && fed < 0.85 && potential(c, payer) < 0.3 * potential(c, lord) && c.rand() < 0.3) {
        const was = realmName(lib, payer);
        const house = payer.realm?.ruler.house;
        rel.pacts = rel.pacts.filter((q) => q !== p);
        absorb(c, payer, lord);
        c.log(`Starved and broken by years of tribute, ${was} is no more: ${realmName(lib, lord)} has taken its lands${house ? ` and set aside the house of ${house}` : ''}.`, at?.x, at?.y);
        continue;
      }
      // A tributary grown strong stops paying.
      if (p.kind === 'tributary' && potential(c, payer) >= 0.9 * potential(c, lord)) {
        rel.pacts = rel.pacts.filter((q) => q !== p);
        rel.memory = Math.max(-1, rel.memory - 0.15);
        c.log(`${realmName(lib, payer)} has grown strong enough to refuse its tribute to ${realmName(lib, lord)}.`, at?.x, at?.y);
        continue;
      }
      // Released: a long-loyal payer, well liked and lightly taxed, is let go (a tributary sooner).
      const years = (sim.day - p.since) / DAYS_PER_YEAR;
      if (p.rate < 0.06 && rel.opinion > 0.4 && years > (p.kind === 'tributary' ? 15 : 30) && c.rand() < 0.15) {
        rel.pacts = rel.pacts.filter((q) => q !== p);
        rel.memory = Math.min(1, rel.memory + 0.2);
        c.log(`${realmName(lib, lord)} has released its faithful ${what} ${realmName(lib, payer)}: it rules itself again, a friend.`, at?.x, at?.y);
      }
    }
  }
  // Offered: a weak realm facing a far stronger neighbour that bears it ill will buys peace with tribute.
  for (const W of sim.clans) {
    if (!W.realm || overlordOf(sim, W.id) !== undefined || tributeLordOf(sim, W.id) !== undefined || vassalsOf(sim, W.id).length || tributariesOf(sim, W.id).length) continue;
    const home = capitalOf(sim, W);
    if (!home || enemiesOf(sim, W.id).size) continue;
    const pw = potential(c, W);
    let threat: Clan | null = null;
    for (const S of sim.clans) {
      if (S === W || !S.realm || overlordOf(sim, S.id) !== undefined || tributeLordOf(sim, S.id) !== undefined) continue;
      const sc = capitalOf(sim, S);
      if (!sc || c.dist(sc.x, sc.y, home.x, home.y) > 320) continue;
      const rel = relationOf(sim, W.id, S.id);
      if (!rel || rel.opinion > -0.1 || (rel.truceUntil ?? -1) > sim.day || rel.pacts.some((q) => q.kind === 'peace' || q.kind === 'defence' || q.kind === 'marriage')) continue;
      if (potential(c, S) < 4 * pw) continue;
      if (!threat || potential(c, S) > potential(c, threat)) threat = S;
    }
    if (!threat || c.rand() >= 0.08) continue;
    const rel = relation(sim, W.id, threat.id);
    const pact: RealmRelation['pacts'][number] = { kind: 'tributary', since: sim.day, overlord: threat.id, rate: TRIBUTE_START };
    rel.pacts.push(pact);
    rel.memory = Math.min(1, rel.memory + 0.05);
    c.log(`Fearing the might of ${realmName(lib, threat)}, ${realmName(lib, W)} has offered it tribute for peace.`, home.x, home.y);
    if (c.rand() < 0.5) sendWard(c, W, threat, pact);
  }
}

// ---- Embargoes and gifts (REDESIGN.md 8.5, trade and wealth).

/** Realms whose capitals lie within this far of each other (km) deal with each other in goods. */
const DEALING_KM = 400;
/** A gift: this share of what the giver's capital can spare (goods, not food). */
export const GIFT_SHARE = 0.05;

/** Whether trade between two realms is cut off. */
export const embargoed = (sim: SimState, a: number, b: number) => !!relationOf(sim, a, b)?.embargo;

/**
 * Once a year: embargoes and gifts between settled realms that deal with each other.
 * - A realm that hates a neighbour (opinion below −0.4), is at war with it, or holds a hostile
 *   faith against its faith cuts off its trade (not with its own overlord): no caravans either way,
 *   none let in, the trade agreement gone. Its defensive allies that also think ill of the target
 *   may join it. It is lifted when opinion recovers (above −0.15, two years on) and they are at peace.
 * - Gifts: a realm sends goods from its capital to warm a neighbour it thinks coolly of and would
 *   deal with (trading and communal peoples most), to buy off a far stronger one that bears it ill
 *   will, or to have an embargo lifted. The more it gives (against the receiver's size), the more
 *   it is remembered; another gift within five years counts for less.
 */
export function embargoGiftsYear(c: WarContext): void {
  const { sim, lib } = c;
  const settled = sim.clans.filter((q) => q.realm && !tribalRule(lib, q) && capitalOf(sim, q));
  const pop = (q: Clan) => towns(sim, q.id).reduce((n, s) => n + s.pop, 0);
  const hostileFaiths = (A: Clan, B: Clan) => {
    const fa = realmFaith(sim, A);
    const fb = realmFaith(sim, B);
    return !!fa && !!fb && fa !== fb && fa.tolerance === 'Hostile';
  };
  for (const A of settled) for (const B of settled) {
    if (A === B) continue;
    const ca = capitalOf(sim, A)!;
    const cb = capitalOf(sim, B)!;
    if (c.dist(ca.x, ca.y, cb.x, cb.y) > DEALING_KM) continue;
    const rel = relation(sim, A.id, B.id);
    const war = enemiesOf(sim, A.id).has(B.id);
    // Lifting (A's part of it): tempers cooled, at peace, two years on.
    if (rel.embargo?.by.includes(A.id) && !war && rel.opinion > -0.15 && sim.day - rel.embargo.since >= 2 * DAYS_PER_YEAR) {
      rel.embargo.by = rel.embargo.by.filter((x) => x !== A.id);
      if (!rel.embargo.by.length) delete rel.embargo;
      c.log(`${realmName(lib, A)} has lifted its embargo on ${realmName(lib, B)}: their merchants may come and go again.`, ca.x, ca.y);
      continue;
    }
    // Laying one.
    if (!rel.embargo?.by.includes(A.id) && overlordOf(sim, A.id) !== B.id && tributeLordOf(sim, A.id) !== B.id) {
      const cause = war ? 'at war' : rel.opinion < -0.4 ? 'hatred' : hostileFaiths(A, B) && rel.opinion < 0 ? 'faith' : '';
      if (cause && c.rand() < (war ? 0.6 : 0.3)) {
        rel.embargo = { by: [...(rel.embargo?.by ?? []), A.id], since: sim.day };
        rel.pacts = rel.pacts.filter((p) => p.kind !== 'trade');
        c.log(`${realmName(lib, A)} has laid an embargo on ${realmName(lib, B)}${cause === 'faith' ? ', a people of a faith it will not suffer' : cause === 'at war' ? ', its enemy' : ''}: no trade between them.`, ca.x, ca.y);
        // Allies who think ill of the target join it.
        for (const C of settled) {
          if (C === A || C === B || !hasPact(sim, A.id, C.id, 'defence')) continue;
          const rc = relation(sim, C.id, B.id);
          if (rc.embargo?.by.includes(C.id) || rc.opinion >= -0.1 || overlordOf(sim, C.id) === B.id) continue;
          rc.embargo = { by: [...(rc.embargo?.by ?? []), C.id], since: sim.day };
          rc.pacts = rc.pacts.filter((p) => p.kind !== 'trade');
          c.log(`${realmName(lib, C)} joins its ally ${realmName(lib, A)} in the embargo on ${realmName(lib, B)}.`, ca.x, ca.y);
        }
        continue;
      }
    }
    // Gifts (from A to B).
    if (war || !ca.economy || !cb.economy) continue;
    const threat = potential(c, B) >= 2 * potential(c, A) && rel.opinion < 0;
    const lift = !!rel.embargo?.by.includes(B.id) && !rel.embargo.by.includes(A.id);
    const ethos = cultureOf(sim, A.culture)?.ethos ?? '';
    const warm = rel.opinion > -0.4 && rel.opinion < 0.2 && (['Commercial', 'Communal', 'Spiritual', 'Egalitarian'].includes(ethos) || tradeTiesOf(sim, A.id, B.id));
    const why = lift ? 'lift' : threat ? 'threat' : warm ? 'warm' : '';
    if (!why || c.rand() >= (why === 'lift' ? 0.3 : why === 'threat' ? 0.25 : 0.1)) continue;
    const spare = spareAll(c.env, ca, 1);
    let worth = 0;
    for (const [id, v] of Object.entries(spare)) {
      if (isFood(c.env, id) || !(v > 0)) continue;
      const g = v * GIFT_SHARE;
      ca.economy.stores[id] = Math.max(0, (ca.economy.stores[id] ?? 0) - g);
      cb.economy.stores[id] = (cb.economy.stores[id] ?? 0) + g;
      worth += g * (ca.economy.prices?.[id] ?? baseWorth(c.env, id));
    }
    if (worth < 1) continue;
    // Remembered by its worth against the receiver's size; less so soon after another.
    const recent = rel.lastGift && rel.lastGift.by === A.id && sim.day - rel.lastGift.day < 5 * DAYS_PER_YEAR;
    const warmth = Math.min(0.2, (worth / Math.max(50, pop(B) * 0.2)) * 0.1) * (recent ? 0.4 : 1);
    rel.memory = Math.min(1, rel.memory + warmth);
    rel.lastGift = { by: A.id, day: sim.day, worth: Math.round(worth) };
    c.log(`${realmName(lib, A)} has sent ${realmName(lib, B)} gifts worth ${Math.round(worth).toLocaleString()}${why === 'lift' ? ', hoping it will lift its embargo' : why === 'threat' ? ', to keep its armies from its borders' : ', to win its friendship'}.`, ca.x, ca.y);
  }
}
/** Whether two realms' towns trade with each other (a route between them). */
function tradeTiesOf(sim: SimState, a: number, b: number): boolean {
  const clanOf = (id: number) => sim.settlements.find((s) => s.id === id)?.clan;
  return sim.routes.some((r) => {
    const x = clanOf(r.a);
    const y = clanOf(r.b);
    return (x === a && y === b) || (x === b && y === a);
  });
}

export function warsYear(c: WarContext): void {
  const { sim, lib } = c;
  // Vassals and tributaries pay their tribute (and are squeezed, spared, released or swallowed).
  tributeYear(c);
  // Embargoes laid and lifted, gifts given.
  embargoGiftsYear(c);
  for (const A of [...sim.clans]) {
    if (tribalRule(lib, A) || !capitalOf(sim, A) || enemiesOf(sim, A.id).size) continue;
    const lord = overlordOf(sim, A.id);
    // Resting from a war lately ended.
    if ((sim.wars ?? []).some((w) => w.ended !== undefined && sim.day - w.ended < 5 * DAYS_PER_YEAR && sideOf(w, A.id))) continue;
    for (const B of contacts(c, A)) {
      if (lord !== undefined && B.id !== lord) continue;
      if (enemiesOf(sim, B.id).size && !enemiesOf(sim, B.id).has(A.id) && c.rand() < 0.5) continue;
      const o = warOutlook(c, A, B);
      if (!o || c.rand() >= o.chance) continue;
      declareWar(c, A, B, o);
      break;
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Armies

function foodStores(env: WarContext['env'], st: Settlement): [string, number][] {
  const S = st.economy?.stores ?? {};
  return Object.entries(S).filter(([id, v]) => v > 0 && isFood(env, id));
}
function takeFood(c: WarContext, st: Settlement, want: number): number {
  let got = 0;
  for (const [id, v] of foodStores(c.env, st)) {
    // A town keeps a month's food for itself.
    const spare = Math.max(0, v - st.pop * 0.5);
    const take = Math.min(spare, want - got);
    st.economy!.stores[id] = v - take;
    got += take;
    if (got >= want) break;
  }
  return got;
}

/** Raise an army for a war: fighters from the realm's towns (as far as its hold reaches), food from their stores. */
export function raiseArmy(c: WarContext, clan: Clan, war: War): Army | null {
  const { sim, lib } = c;
  const cap = capitalOf(sim, clan);
  if (!cap) return null;
  const share = levyShare(lib, clan);
  const from: Record<number, number> = {};
  let men = 0;
  for (const st of towns(sim, clan.id)) {
    if (st.occupied) continue;
    const reach = st === cap ? 1 : st.control ?? 0.5;
    if (reach < 0.2) continue;
    const fighters = Math.floor(st.warband * 0.6 * reach);
    const levy = Math.floor(st.pop * share * reach);
    if (fighters + levy < 1) continue;
    st.warband -= fighters;
    st.pop -= levy + fighters;
    from[st.id] = fighters + levy;
    men += fighters + levy;
  }
  if (men < 30) {
    // Too few to field: give them back.
    for (const [id, n] of Object.entries(from)) {
      const st = sim.settlements.find((q) => q.id === Number(id))!;
      st.pop += n;
      st.warband += n * 0.5;
    }
    return null;
  }
  let supply = 0;
  for (const st of towns(sim, clan.id)) if (from[st.id]) supply += takeFood(c, st, from[st.id] * 2);
  const g = govOf(lib, clan.realm?.gov ?? '');
  const word = ARMY_WORD[g?.army[0] ?? 'Clan warbands'] ?? 'Army';
  const n = (sim.armies ?? []).filter((a) => a.clan === clan.id).length + (sim.battles ?? []).filter((b) => b.a.clan === clan.id || b.b.clan === clan.id).length % 3;
  const comp = composition(c, clan, men);
  const heroes = gatherHeroes(c, clan);
  const army: Army = { id: sim.nextId++, name: `${ORDINAL[n % ORDINAL.length]} ${word} of ${clan.name}`, clan: clan.id, war: war.id, x: cap.x, y: cap.y, men, raised: men, morale: 1, supply, from, goal: sideOf(war, clan.id) === 'attackers' ? 'attack' : 'defend', target: -1, general: heroes[0].name, units: comp.units, specialists: comp.specialists, heroes };
  (sim.armies ??= []).push(army);
  const mix = UNIT_KINDS.filter((k) => (comp.units[k] ?? 0) >= 1).map((k) => `${Math.round(comp.units[k] ?? 0).toLocaleString()} ${kindName(k, comp.specialists)}`).join(', ');
  c.log(`${realmName(lib, clan)} raised the ${army.name}: ${men.toLocaleString()} (${mix}) under ${army.general}${heroes.length > 1 ? `, with ${heroes.slice(1).map((h) => h.name).join(' and ')}` : ''}.`, cap.x, cap.y);
  return army;
}

/** An army home again: its fighters go back to their towns (those still living). */
function disband(c: WarContext, a: Army): void {
  const { sim } = c;
  const alive = a.raised > 0 ? clamp(a.men / a.raised, 0, 1) : 0;
  for (const [id, n] of Object.entries(a.from)) {
    const st = sim.settlements.find((q) => q.id === Number(id) && !q.ruined);
    if (!st) continue;
    const back = n * alive;
    st.pop += back;
    st.warband += back * 0.6;
  }
  // Its heroes come home (a god's champion goes back to the god's keeping).
  const clan = sim.clans.find((q) => q.id === a.clan);
  if (clan?.realm) clan.realm.heroes = [...(clan.realm.heroes ?? []), ...(a.heroes ?? []).filter((h) => h.kind !== 'champion')].slice(-8);
  sim.armies = (sim.armies ?? []).filter((q) => q !== a);
}

/** Where an army is going now: a town to take or free, an enemy army to meet, or home. */
function chooseTarget(c: WarContext, a: Army, war: War): { x: number; y: number; town?: Settlement; army?: Army } | null {
  const { sim } = c;
  const clan = sim.clans.find((q) => q.id === a.clan);
  const home = capitalOf(sim, clan);
  if (a.goal === 'home') return home ? { x: home.x, y: home.y } : null;
  const side = sideOf(war, a.clan)!;
  const foes = new Set(side === 'attackers' ? war.defenders : war.attackers);
  const friends = new Set(side === 'attackers' ? war.attackers : war.defenders);
  // An enemy army near (within its reach, about 15 days' march): meet it.
  const reach = c.speed(clan?.race ?? '', clan?.culture ?? '') * 15;
  const near = (sim.armies ?? []).filter((e) => e.war === war.id && foes.has(e.clan)).sort((p, q) => c.dist(a.x, a.y, p.x, p.y) - c.dist(a.x, a.y, q.x, q.y))[0];
  if (near && c.dist(a.x, a.y, near.x, near.y) < (a.goal === 'defend' ? reach * 1.5 : reach * 0.5)) return { x: near.x, y: near.y, army: near };
  // Our towns under siege: relieve them (meeting the besiegers there).
  const sieged = live(sim).filter((s) => friends.has(s.clan) && s.besieged && foes.has(sim.armies?.find((q) => q.id === s.besieged!.by)?.clan ?? -1)).sort((p, q) => c.dist(a.x, a.y, p.x, p.y) - c.dist(a.x, a.y, q.x, q.y))[0];
  if (sieged && c.dist(a.x, a.y, sieged.x, sieged.y) < reach * 2) {
    const besieger = sim.armies!.find((q) => q.id === sieged.besieged!.by)!;
    return { x: besieger.x, y: besieger.y, army: besieger };
  }
  // Our towns the enemy holds: free them.
  const ours = live(sim).filter((s) => friends.has(s.clan) && s.occupied && foes.has(s.occupied.by)).sort((p, q) => c.dist(a.x, a.y, p.x, p.y) - c.dist(a.x, a.y, q.x, q.y))[0];
  if (ours) return { x: ours.x, y: ours.y, town: ours };
  if (a.goal === 'defend') {
    // Nothing to free: take the war to them once their armies are beaten, else guard the capital.
    if (war.score < -20 || !(sim.armies ?? []).some((e) => e.war === war.id && foes.has(e.clan))) {
      const t = live(sim).filter((s) => foes.has(s.clan) && !s.occupied).sort((p, q) => c.dist(a.x, a.y, p.x, p.y) - c.dist(a.x, a.y, q.x, q.y))[0];
      if (t && c.dist(a.x, a.y, t.x, t.y) < reach * 2) return { x: t.x, y: t.y, town: t };
    }
    return home ? { x: home.x, y: home.y } : null;
  }
  // Attack: the town the war is for, else the nearest enemy town not yet held (their capital if near).
  const goal = sim.settlements.find((s) => s.id === war.goalTown && !s.ruined && foes.has(s.clan) && !s.occupied);
  if (goal) return { x: goal.x, y: goal.y, town: goal };
  const theirs = live(sim).filter((s) => foes.has(s.clan) && !(s.occupied && friends.has(s.occupied.by)));
  const capitals = new Set([...foes].map((f) => sim.clans.find((q) => q.id === f)?.realm?.capital));
  const t = theirs.sort((p, q) => c.dist(a.x, a.y, p.x, p.y) * (capitals.has(p.id) ? 0.6 : 1) - c.dist(a.x, a.y, q.x, q.y) * (capitals.has(q.id) ? 0.6 : 1))[0];
  return t ? { x: t.x, y: t.y, town: t } : home ? { x: home.x, y: home.y } : null;
}

function nearestName(c: WarContext, x: number, y: number): string {
  const t = live(c.sim).sort((p, q) => c.dist(x, y, p.x, p.y) - c.dist(x, y, q.x, q.y))[0];
  if (t && c.dist(x, y, t.x, t.y) < 120) return t.name;
  const k = c.cellAt(x, y);
  const env = c.env;
  return k >= 0 && env.mzone[k] >= 2 ? 'the Heights' : k >= 0 && env.fresh[k] ? 'the River' : 'the Plain';
}

/** The ground where a battle is fought. */
function groundAt(c: WarContext, x: number, y: number): Ground {
  const k = c.cellAt(x, y);
  const e = c.env;
  if (k < 0) return { name: 'on open ground', hills: 0, river: false, forest: false, marsh: false };
  const cover = e.cover[k];
  const g: Ground = { name: '', hills: e.mzone[k], river: !!e.fresh[k], forest: cover === 0 || cover === 1 || cover === 12, marsh: cover === 4 };
  g.name = g.hills >= 2 ? 'in the mountains' : g.river ? 'at a river crossing' : g.hills === 1 ? 'in the hills' : g.forest ? 'in the forest' : g.marsh ? 'in the marsh' : 'on open ground';
  return g;
}
function sideOfArmy(c: WarContext, a: Army, defending: boolean): Side {
  const clan = c.sim.clans.find((q) => q.id === a.clan);
  const race = clan && c.racial ? c.racial(clan.race) : { flies: false, mountains: false, specialty: '' };
  return { label: `the ${a.name}`, units: { ...unitsOf(a) }, heroes: [...(a.heroes ?? [])], morale: a.morale, might: clan ? c.might(clan.race, clan.culture) : 1, arms: clan ? armsOf(c, clan) : 1, ranged: rangedOf(c, clan), defending, walls: 1, mountain: race.mountains, flies: race.flies, specialistName: a.specialists ?? 'specialists' };
}
/** Write a fought side back onto its army: fighters left, morale, heroes (and one risen). */
function afterFight(c: WarContext, a: Army, s: Side, morale: number, risen: Hero | undefined): void {
  a.units = s.units;
  sync(a);
  a.morale = morale;
  a.heroes = s.heroes;
  if (risen) {
    const clan = c.sim.clans.find((q) => q.id === a.clan);
    risen.name = c.name(clan?.culture ?? '');
    risen.born = c.sim.day - Math.round(25 * DAYS_PER_YEAR);
    a.heroes.push(risen);
  }
}
function reportOf(sides: [Side, Side], clans: [number, number], before: [Units, Units], heroes: [string[], string[]], ground: Ground, r: ReturnType<typeof fight>, outcome: string): BattleReport {
  return {
    ground: ground.name,
    sides: [0, 1].map((i) => ({ label: sides[i].label, clan: clans[i], units: before[i], heroes: heroes[i], specialists: sides[i].specialistName })),
    phases: r.phases,
    notes: r.notes,
    outcome,
  };
}

function record(c: WarContext, war: War, b: Battle): void {
  const { sim } = c;
  (sim.battles ??= []).push(b);
  if (sim.battles.length > 120) sim.battles.splice(0, sim.battles.length - 120);
  war.battles++;
  const aSide = sideOf(war, b.a.clan);
  const lostAtt = aSide === 'attackers' ? b.a.lost : b.b.lost;
  const lostDef = aSide === 'attackers' ? b.b.lost : b.a.lost;
  war.losses.attackers += lostAtt;
  war.losses.defenders += lostDef;
  const winAtt = sideOf(war, b.winner) === 'attackers';
  war.score = clamp(war.score + (winAtt ? 1 : -1) * (6 + 14 * (winAtt ? lostDef : lostAtt) / Math.max(1, lostAtt + lostDef)), -100, 100);
  // Losses wear on each realm.
  for (const [clanId, lost] of [[b.a.clan, b.a.lost], [b.b.clan, b.b.lost]] as const) {
    const cl = sim.clans.find((q) => q.id === clanId);
    if (!cl) continue;
    // Against all its people (those at home and in its armies); no one battle wears a realm out.
    const pop = towns(sim, clanId).reduce((n, s) => n + s.pop, 0) + (sim.armies ?? []).filter((a) => a.clan === clanId).reduce((n, a) => n + a.men, 0);
    war.weariness[clanId] = clamp((war.weariness[clanId] ?? 0) + Math.min(0.2, (3 * lost) / Math.max(300, pop)), 0, 2);
  }
}

/** Two armies meet: a phased battle (skirmish, clash, pursuit) on the ground where they stand. */
function fieldBattle(c: WarContext, war: War, A: Army, B: Army): void {
  const { sim, lib } = c;
  const ca = sim.clans.find((q) => q.id === A.clan);
  const cb = sim.clans.find((q) => q.id === B.clan);
  const k = c.cellAt(B.x, B.y);
  // The side on its own land holds its ground and defends.
  const bDefends = k >= 0 && sim.owner[k] === B.clan;
  const ground = groundAt(c, B.x, B.y);
  const sa = sideOfArmy(c, A, !bDefends && k >= 0 && sim.owner[k] === A.clan);
  const sb = sideOfArmy(c, B, bDefends);
  const before: [Units, Units] = [{ ...sa.units }, { ...sb.units }];
  const heroes: [string[], string[]] = [sa.heroes.map((h) => h.name), sb.heroes.map((h) => h.name)];
  const r = fight(c.rand, ground, sa, sb);
  afterFight(c, A, sa, r.morale[0], r.winner === 0 ? r.risen : undefined);
  afterFight(c, B, sb, r.morale[1], r.winner === 1 ? r.risen : undefined);
  const [W, L] = r.winner === 0 ? [A, B] : [B, A];
  if (L.morale < 0.4 || L.men < L.raised * 0.3) L.goal = 'home';
  if (ca && cb) noteBetween(sim, ca.culture, cb.culture, 'fights');
  // The fighting holds both armies where they are for a day or more.
  A.engagedUntil = B.engagedUntil = sim.day + r.days;
  const name = `Battle of ${nearestName(c, B.x, B.y)}`;
  const lw = Math.round(total(r.lost[r.winner]));
  const ll = Math.round(total(r.lost[1 - r.winner]));
  const wc = sim.clans.find((q) => q.id === W.clan)!;
  const outcome = `The ${W.name} of ${realmName(lib, wc)} won${r.routed ? `; the ${L.name} was routed` : ''}${L.goal === 'home' ? ` and falls back home` : ''}. ${lw.toLocaleString()} and ${ll.toLocaleString()} fell.${r.fallen[0].length + r.fallen[1].length ? ` Fallen heroes: ${[...r.fallen[0], ...r.fallen[1]].join(', ')}.` : ''}${r.risen ? ` ${r.risen.name} rose as a hero.` : ''}`;
  record(c, war, { id: sim.nextId++, war: war.id, name, x: B.x, y: B.y, day: sim.day, until: sim.day + r.days, a: { clan: A.clan, army: A.name, men: Math.round(total(before[0])), lost: Math.round(total(r.lost[0])) }, b: { clan: B.clan, army: B.name, men: Math.round(total(before[1])), lost: Math.round(total(r.lost[1])) }, winner: W.clan, report: reportOf([sa, sb], [A.clan, B.clan], before, heroes, ground, r, outcome) });
  c.log(`${name} (${war.name}), ${ground.name}: ${outcome}`, B.x, B.y);
}

/** An army falls on a town: its guards and townsfolk (behind walls), or the enemy holding it. Winning, the army takes it (or frees it). */
function assault(c: WarContext, war: War, a: Army, st: Settlement, wallsNow?: number): void {
  const { sim, lib } = c;
  const clan = sim.clans.find((q) => q.id === a.clan);
  const owner = sim.clans.find((q) => q.id === st.clan);
  const freeing = !!st.occupied && sideOf(war, st.clan) === sideOf(war, a.clan);
  const holder = freeing ? sim.clans.find((q) => q.id === st.occupied!.by) : owner;
  // The town's guards, and its townsfolk on the walls.
  // Starving defenders fight the weaker.
  const hunger = clamp(st.fed, 0.4, 1);
  const guards = (freeing ? st.occupied!.garrison : Math.max(1, st.warband + st.pop * 0.05)) * hunger;
  const ground = groundAt(c, st.x, st.y);
  const sa = sideOfArmy(c, a, false);
  // A town on another layer is harder to reach (layers.ts): sky islands most of all, unless the
  // attackers fly or come by airship.
  const att = clan && c.racial ? c.racial(clan.race) : null;
  const ships = !!clan && (clanKnows(lib, clan, 'airships') || clanKnows(lib, clan, 'mana-airships'));
  const height = layerWalls(st, { flies: !!att?.flies, airships: ships, digs: !!att?.digs });
  const walls = (wallsNow ?? (!freeing ? WALL_MIGHT[wallLevel(lib, st, isCapital(sim, st))] : 1)) * height;
  const race = holder && c.racial ? c.racial(holder.race) : { flies: false, mountains: false, specialty: '' };
  const sd: Side = { label: freeing ? `the garrison of ${st.name}` : `the defenders of ${st.name}`, units: { foot: guards * 0.7, archers: guards * 0.3, riders: 0, specialists: 0 }, heroes: [], morale: 1, might: holder ? c.might(holder.race, holder.culture) : 1, arms: holder ? armsOf(c, holder) : 1, ranged: rangedOf(c, holder), defending: true, walls: walls * 1.2, mountain: race.mountains, flies: race.flies, specialistName: 'specialists' };
  const before: [Units, Units] = [{ ...sa.units }, { ...sd.units }];
  const r = fight(c.rand, ground, sa, sd);
  const win = r.winner === 0;
  afterFight(c, a, sa, r.morale[0], win ? r.risen : undefined);
  const lostD = Math.round(total(r.lost[1]));
  if (freeing) st.occupied!.garrison = Math.max(0, st.occupied!.garrison - lostD);
  else {
    st.warband = Math.max(0, st.warband - lostD);
    st.pop = Math.max(10, st.pop - lostD);
  }
  a.engagedUntil = sim.day + r.days;
  const name = `Assault on ${st.name}`;
  const lostA = Math.round(total(r.lost[0]));
  const outcome = win ? `The ${a.name} carried ${st.name}${walls > 1 ? ' over its walls' : ''}. ${lostA.toLocaleString()} and ${lostD.toLocaleString()} fell.` : `${st.name} held${walls > 1 ? ' behind its walls' : ''}: the ${a.name} lost ${lostA.toLocaleString()}.`;
  record(c, war, { id: sim.nextId++, war: war.id, name, x: st.x, y: st.y, day: sim.day, until: sim.day + r.days, a: { clan: a.clan, army: a.name, men: Math.round(total(before[0])), lost: lostA }, b: { clan: holder?.id ?? st.clan, army: freeing ? 'its garrison' : `the defenders of ${st.name}`, men: Math.round(guards), lost: lostD }, winner: win ? a.clan : holder?.id ?? st.clan, town: st.id, report: reportOf([sa, sd], [a.clan, holder?.id ?? st.clan], before, [(a.heroes ?? []).map((h) => h.name), []], ground, r, outcome) });
  if (!win) {
    if (a.morale < 0.4) a.goal = 'home';
    c.log(`${name} (${war.name}) failed: ${outcome}`, st.x, st.y);
    return;
  }
  if (freeing) {
    delete st.occupied;
    c.log(`The ${a.name} freed ${st.name} (${war.name}).`, st.x, st.y);
    return;
  }
  // Taken: a garrison stays; the army eats from its stores.
  const garrison = Math.max(20, Math.round(a.men * 0.1));
  takeMen(a, garrison);
  st.occupied = { by: a.clan, war: war.id, since: sim.day, garrison };
  a.supply += takeFood(c, st, a.men * 2);
  loot(c, st, a.clan, 0.3);
  if (owner && clan) noteBetween(sim, clan.culture, owner.culture, 'fights');
  const cap = owner?.realm?.capital === st.id;
  c.log(`The ${a.name} took ${st.name}${cap ? `, the capital of ${owner ? realmName(lib, owner) : '?'}` : ''} (${war.name}).`, st.x, st.y);
}

/** Carry off a share of a town's goods (not its food) to the taker's capital. Returns the worth taken. */
function loot(c: WarContext, st: Settlement, by: number, share: number): number {
  const to = capitalOf(c.sim, c.sim.clans.find((q) => q.id === by));
  const S = st.economy?.stores;
  if (!S) return 0;
  let n = 0;
  for (const [id, v] of Object.entries(S)) {
    if (isFood(c.env, id) || v <= 0) continue;
    const take = v * share;
    S[id] = v - take;
    n += take;
    if (to?.economy) to.economy.stores[id] = (to.economy.stores[id] ?? 0) + take;
  }
  return n;
}

/**
 * A siege, a day of it (REDESIGN.md 8.4i; Phase 10 step 3). The besieged town works only the
 * fields within its walls and cannot trade, so it eats into its stores and starves; siege engines
 * (or cannon) breach its walls; sickness creeps into the besiegers' camp. The besiegers storm it
 * when the odds are good enough (or the walls are breached), or it surrenders when starving.
 * An unwalled place is simply invested for a few days and assaulted.
 */
function siegeDay(c: WarContext, war: War, a: Army, st: Settlement): void {
  const { sim, lib } = c;
  const freeing = !!st.occupied && sideOf(war, st.clan) === sideOf(war, a.clan);
  const level = freeing ? 0 : wallLevel(lib, st, isCapital(sim, st));
  if (!a.siege || a.siege.town !== st.id) {
    a.siege = { town: st.id, days: 0, breach: 0 };
    if (level >= 1) {
      const owner = sim.clans.find((q) => q.id === st.clan);
      c.log(`The ${a.name} laid siege to ${st.name}${owner ? ` (${realmName(lib, owner)})` : ''}, behind ${WALL_NAMES[level]} (${war.name}).`, st.x, st.y);
    }
  }
  const sg = a.siege;
  sg.days++;
  if (!freeing) st.besieged = { by: a.id, since: st.besieged?.by === a.id ? st.besieged.since : sim.day };
  // Unwalled: a few days to invest it, then the assault.
  if (level === 0) {
    if (sg.days >= 7 + st.pop / 100 && sim.day - (a.lastFight ?? -1e9) >= 7) {
      a.lastFight = sim.day;
      delete a.siege;
      assault(c, war, a, st, 1);
    }
    return;
  }
  // Engines breach the walls.
  const clan = sim.clans.find((q) => q.id === a.clan);
  const cap = capitalOf(sim, clan);
  const engines = cap && knows(lib, cap, 'cannons') ? 0.08 : cap && knows(lib, cap, 'siege') ? 0.025 : 0.004;
  sg.breach = Math.min(1, (sg.breach ?? 0) + engines / level);
  const wallsNow = 1 + (WALL_MIGHT[level] - 1) * (1 - (sg.breach ?? 0));
  // Sickness in a long siege.
  if (sg.days > 60) scaleUnits(a, 0.999);
  // Starved out: a town with nothing left may open its gates.
  if (st.fed < 0.5 && sg.days >= 30 && c.rand() < 0.04) {
    const owner = sim.clans.find((q) => q.id === st.clan);
    const garrison = Math.max(20, Math.round(a.men * 0.1));
    takeMen(a, garrison);
    st.occupied = { by: a.clan, war: war.id, since: sim.day, garrison };
    st.warband *= 0.5;
    delete st.besieged;
    delete a.siege;
    loot(c, st, a.clan, 0.2);
    c.log(`Starving after ${sg.days} days, ${st.name} surrendered to the ${a.name}${owner?.realm?.capital === st.id ? ` — the capital of ${realmName(lib, owner)}` : ''} (${war.name}).`, st.x, st.y);
    return;
  }
  if (sg.days < 7 || sim.day - (a.lastFight ?? -1e9) < 7) return;
  // Storm when the odds are good: breached walls, a starving garrison, or a long siege and still the stronger.
  const holder = sim.clans.find((q) => q.id === st.clan);
  const defence = Math.max(1, st.warband + st.pop * 0.05) * clamp(st.fed, 0.4, 1) * wallsNow * 1.2 * (holder ? c.might(holder.race, holder.culture) * armsOf(c, holder) : 1);
  const attack = a.men * (clan ? c.might(clan.race, clan.culture) * armsOf(c, clan) : 1) * clamp(a.morale, 0.2, 1.2);
  const odds = attack / defence;
  if (odds >= 3 || (sg.breach ?? 0) >= 0.8 || (sg.days > 180 && odds >= 1.5)) {
    a.lastFight = sim.day;
    delete a.siege;
    assault(c, war, a, st, wallsNow);
  }
}

/** Each day: armies march, eat, forage or starve, and fight what they meet. */
export function armiesDay(c: WarContext): void {
  const { sim, env } = c;
  if (!sim.armies?.length) return;
  const sIdx = northernSummer(sim.day) ? 0 : 1;
  // A siege ends when its army is gone, beaten off or has moved on.
  for (const st of sim.settlements) {
    if (!st.besieged) continue;
    const by = sim.armies.find((q) => q.id === st.besieged!.by);
    if (!by || by.siege?.town !== st.id || by.goal === 'home') {
      delete st.besieged;
      if (by?.goal === 'home' || !by) c.log(`The siege of ${st.name} is lifted.`, st.x, st.y);
    }
  }
  for (const a of [...sim.armies]) {
    if (!sim.armies.includes(a)) continue;
    const war = (sim.wars ?? []).find((w) => w.id === a.war);
    const clan = sim.clans.find((q) => q.id === a.clan);
    if (!clan) {
      sim.armies = sim.armies.filter((q) => q !== a);
      continue;
    }
    if (!war || war.ended !== undefined) a.goal = 'home';
    unitsOf(a);
    // Fighting a battle: it holds where it is (eating) until the fighting is done.
    if ((a.engagedUntil ?? -1) > sim.day) {
      a.supply = Math.max(0, a.supply - a.men / DAYS_PER_MONTH);
      continue;
    }
    type Dest = { x: number; y: number; town?: Settlement; army?: Army };
    const homeDest = (): Dest | null => {
      const h = capitalOf(sim, clan);
      return h ? { x: h.x, y: h.y } : null;
    };
    const to: Dest | null = war ? chooseTarget(c, a, war) : homeDest();
    if (!to) {
      disband(c, a);
      continue;
    }
    a.target = to.town?.id ?? to.army?.id ?? -1;
    // March.
    const k = c.cellAt(a.x, a.y);
    const slow = k >= 0 ? [1, 0.8, 0.6, 0.4, 0.3][env.mzone[k]] : 1;
    const cold = k >= 0 && env.temp[sIdx][k] < 0 ? 0.6 : 1;
    const ford = k >= 0 && env.fresh[k] && !sim.bridge?.[k] ? 1 / FORD_SLOW : 1;
    const step = c.speed(clan.race, clan.culture) * slow * cold * ford * (k >= 0 ? WAYS[sim.way[k]].speed : 1) * (a.supply <= 0 ? 0.8 : 1);
    // By the easiest way over the land, keeping to trails, roads and railways where they help
    // (march.ts); a flying army goes straight over everything; where no way over the land is
    // found (across water), province to province as before.
    const fliers = c.racial?.(clan.race).flies ?? false;
    const marched = fliers ? 'no way' : marchDay({ sim, env, cellAt: (x, y) => landCell(env, x, y), dist: c.dist }, a, to.x, to.y, c.speed(clan.race, clan.culture) * cold * (a.supply <= 0 ? 0.8 : 1));
    if (marched === 'no way') {
      // Province to province toward it (routes.ts): through each province's middle, round mountains and rough ground.
      stopMarch(a);
      const way = nextWaypoint(env, a.x, a.y, to.x, to.y);
      const d = c.dist(a.x, a.y, way.x, way.y);
      if (d > step) {
        let dx = way.x - a.x;
        if (env.wrapKm && Math.abs(dx) > env.wrapKm / 2) dx -= Math.sign(dx) * env.wrapKm;
        a.x += (dx * step) / d;
        a.y += ((way.y - a.y) * step) / d;
        if (env.wrapKm) a.x = ((a.x % env.wrapKm) + env.wrapKm) % env.wrapKm;
      } else {
        a.x = way.x;
        a.y = way.y;
      }
    }
    // Eat: a fighter eats a unit a month; the land feeds some, its own towns more.
    const need = a.men / DAYS_PER_MONTH;
    const forage = k >= 0 && env.land[k] ? Math.min(0.6, (0.4 * env.plant[sIdx][k]) / PLANT_K) : 0;
    a.supply -= need * (1 - forage);
    if (a.supply < need * 10 && k >= 0 && sim.owner[k] === a.clan) {
      const st = towns(sim, a.clan).filter((s) => !s.occupied).sort((p, q) => c.dist(a.x, a.y, p.x, p.y) - c.dist(a.x, a.y, q.x, q.y))[0];
      if (st && c.dist(a.x, a.y, st.x, st.y) < 120) a.supply += takeFood(c, st, a.men);
    }
    if (a.supply < 0) {
      // Hunger: sickness and desertion.
      a.supply = 0;
      scaleUnits(a, 0.99);
      a.morale -= 0.01;
    }
    // Arrived home (going home): disband.
    if (a.goal === 'home') {
      const h = capitalOf(sim, clan);
      if (!h || c.dist(a.x, a.y, h.x, h.y) < 5) disband(c, a);
      continue;
    }
    if (!war) continue;
    if (a.men < 15 || a.morale < 0.25) {
      a.goal = 'home';
      continue;
    }
    // Meeting an enemy army.
    const foes = new Set(sideOf(war, a.clan) === 'attackers' ? war.defenders : war.attackers);
    const rested = (q: Army) => sim.day - (q.lastFight ?? -1e9) >= 7;
    const enemy = rested(a) ? sim.armies.find((e) => e !== a && e.war === war.id && foes.has(e.clan) && e.goal !== 'home' && rested(e) && c.dist(a.x, a.y, e.x, e.y) < 15) : undefined;
    if (enemy) {
      a.lastFight = sim.day;
      enemy.lastFight = sim.day;
      fieldBattle(c, war, a, enemy);
      continue;
    }
    // At a town: besiege it (or, unwalled, invest it and assault).
    if (to.town && c.dist(a.x, a.y, to.town.x, to.town.y) < 5) siegeDay(c, war, a, to.town);
    else delete a.siege;
  }
}

// ---------------------------------------------------------------------------------------------
// Weariness and peace

/** Cede a town to another realm, with the land round it; the old realm keeps a claim. */
function cede(c: WarContext, st: Settlement, to: number): void {
  const { sim, env } = c;
  const from = st.clan;
  st.claimedBy = [...new Set([...(st.claimedBy ?? []), from])].filter((q) => q !== to);
  st.clan = to;
  delete st.occupied;
  st.unrest = 0;
  const left = towns(sim, from);
  // Its own province, and the old realm's provinces nearer it than any town the old realm keeps (within about 50 miles).
  const P = env.prov;
  const home = provAt(env, st.x, st.y);
  if (home >= 0 && holderOf(sim, home) === from) setHolder(sim, env, home, to);
  for (let p = 0; p < P.count; p++) {
    if (holderOf(sim, p) !== from) continue;
    const d = c.dist(P.x[p], P.y[p], st.x, st.y);
    if (d < 80 && left.every((o) => c.dist(P.x[p], P.y[p], o.x, o.y) > d)) setHolder(sim, env, p, to);
  }
}

/** A realm swallowed whole: its towns, tribes, land, armies and ties pass to another (or end). */
function absorb(c: WarContext, from: Clan, into: Clan): void {
  const { sim } = c;
  for (const st of towns(sim, from.id)) cede(c, st, into.id);
  for (const t of sim.tribes) if (t.clan === from.id) t.clan = into.id;
  transferAll(sim, c.env, from.id, into.id);
  for (const so of sim.sorties) if (so.clan === from.id) so.clan = into.id;
  for (const cv of sim.caravans) if (cv.clan === from.id) cv.clan = into.id;
  for (const a of [...(sim.armies ?? [])]) if (a.clan === from.id) disband(c, a);
  into.techs = [...new Set([...(into.techs ?? []), ...(from.techs ?? [])])];
  for (const st of sim.settlements) if (st.claimedBy?.includes(from.id)) st.claimedBy = st.claimedBy.filter((q) => q !== from.id);
  for (const k of Object.keys(sim.realmRelations ?? {})) if (k.split('|').includes(String(from.id))) delete sim.realmRelations![k];
  for (const w of activeWars(sim)) {
    w.attackers = w.attackers.filter((q) => q !== from.id);
    w.defenders = w.defenders.filter((q) => q !== from.id);
  }
  sim.clans = sim.clans.filter((q) => q !== from);
}

export type Fate = 'princes' | 'vassal' | 'killed' | 'exile';
/**
 * A realm conquered (REDESIGN.md 8.4b and the Phase 10 decisions): its ruling family is kept as
 * high princes where its hold on its lands stays strong (more so under a victor whose rule has
 * high princes, or holds land through lords); made a vassal (keeping its realm) under a feudal
 * victor most of all; killed after a holy war or a war of vengeance, by a warlike people, or by an
 * intolerant faith; or exiled to a realm that thinks well of it (from where its line may come back).
 */
export function conquer(c: WarContext, war: War, V: Clan, L: Clan, force?: Fate): string {
  const { sim, lib } = c;
  const lt = towns(sim, L.id);
  const hold = (L.realm?.centralization ?? 0.3) * (lt.reduce((n, s) => n + (s.loyalty ?? 0.6), 0) / Math.max(1, lt.length));
  const vg = govOf(lib, V.realm?.gov ?? '');
  const feudal = vg?.land === 'Great lords with vassals (feudal)';
  const princes = !!vg?.ruling.includes('High princes');
  const fV = realmFaith(sim, V);
  const fL = realmFaith(sim, L);
  const hostileFaith = !!fV && !!fL && fV !== fL && (fV.tolerance === 'Hostile' || fV.tolerance === 'Intolerant');
  const host = sim.clans
    .filter((q) => q !== V && q !== L && q.realm && !enemiesOf(sim, q.id).has(L.id))
    .map((q) => ({ q, op: relationOf(sim, q.id, L.id)?.opinion ?? -1 }))
    .filter((x) => x.op >= 0)
    .sort((a, b) => b.op - a.op)[0]?.q;
  const weights: [Fate, number][] = [
    ['princes', hold >= 0.3 ? (1 + 4 * hold) * (princes ? 2 : 1) * (feudal ? 1.3 : 1) : 0.1],
    ['vassal', feudal ? 1.5 : 0.6],
    ['killed', 0.3 + (war.reason === 'holy' || war.reason === 'revenge' ? 1 : 0) + (cultureOf(sim, V.culture)?.ethos === 'Warlike' ? 0.6 : 0) + (hostileFaith ? 0.8 : 0)],
    ['exile', host ? 1 : 0],
  ];
  let fate: Fate = force ?? 'killed';
  if (!force) {
    let r = c.rand() * weights.reduce((n, [, w]) => n + w, 0);
    for (const [f, w] of weights) if ((r -= w) <= 0) {
      fate = f;
      break;
    }
  }
  if (fate === 'exile' && !host) fate = 'killed';
  const ruler = L.realm!.ruler;
  const was = realmName(lib, L);
  const by = realmName(lib, V);
  const cap = capitalOf(sim, L);
  if (fate === 'vassal') {
    for (const st of lt) if (st.occupied?.war === war.id) delete st.occupied;
    const pact: RealmRelation['pacts'][number] = { kind: 'vassal', since: sim.day, overlord: V.id, rate: TRIBUTE_START };
    relation(sim, V.id, L.id).pacts = [pact];
    // A child of the vassal's house raised at the overlord's court, as a guarantee.
    if (c.rand() < 0.6) sendWard(c, L, V, pact);
    c.log(`${was} has bowed to ${by}: ${rulerTitleOf(lib, L)} ${ruler.name} keeps the throne as its vassal, paying tribute and following it to war.`, cap?.x, cap?.y);
    return `${was} becomes its vassal`;
  }
  const house = ruler.house;
  absorb(c, L, V);
  if (fate === 'princes') {
    for (const st of lt) st.prince = house;
    (V.realm!.highPrinces ??= []).push({ house, name: ruler.name, since: sim.day, was });
    c.log(`${was} has fallen to ${by}. Its house of ${house} still holds its lands: ${ruler.name} swears to ${by} as a high prince.`, cap?.x, cap?.y);
    return `${was} is annexed, its house of ${house} ruling its lands as high princes`;
  }
  if (fate === 'exile') {
    (V.realm!.claimants ??= []).push({ name: ruler.name, house, female: ruler.female, born: ruler.born, why: 'exile', hostedBy: host!.id, backing: 0.3, since: sim.day });
    const rel = relation(sim, host!.id, V.id);
    rel.memory = Math.max(-1, rel.memory - 0.2);
    c.log(`${was} has fallen to ${by}. ${ruler.name} of the house of ${house} fled into exile with ${realmName(lib, host!)}, still claiming the throne.`, cap?.x, cap?.y);
    return `${was} is annexed; its ruler fled to ${realmName(lib, host!)}`;
  }
  c.log(`${was} has fallen to ${by}. ${ruler.name} and the house of ${house} were put to the sword.`, cap?.x, cap?.y);
  return `${was} is annexed and its ruling house destroyed`;
}
const rulerTitleOf = (lib: Library, clan: Clan) => rulerTitle(lib, clan);

function makePeace(c: WarContext, war: War, winner: 'attackers' | 'defenders' | null): void {
  const { sim, lib } = c;
  const leader = (side: 'attackers' | 'defenders') => sim.clans.find((q) => q.id === war[side][0]);
  const A = leader('attackers');
  const D = leader('defenders');
  const terms: string[] = [];
  // Conquest: a loser whose capital and most of its people are held by the winners falls whole.
  if (winner && winner === 'attackers' && D && war.reason !== 'independence') {
    const lt = towns(sim, D.id);
    const pop = lt.reduce((n, s) => n + s.pop, 0);
    const heldPop = lt.filter((s) => s.occupied && war.attackers.includes(s.occupied.by)).reduce((n, s) => n + s.pop, 0);
    const cap = capitalOf(sim, D);
    if (cap?.occupied && war.attackers.includes(cap.occupied.by) && pop > 0 && heldPop >= pop * 0.8) {
      const V = sim.clans.find((q) => q.id === cap.occupied!.by)!;
      terms.push(conquer(c, war, V, D));
    }
  }
  // Independence won: the vassal is free.
  if (winner === 'attackers' && war.reason === 'independence' && A && D) {
    const rel = relation(sim, A.id, D.id);
    rel.pacts = rel.pacts.filter((p) => p.kind !== 'vassal' && p.kind !== 'tributary');
    terms.push(`${realmName(lib, A)} is free of ${realmName(lib, D)}`);
  }
  const held = live(sim).filter((s) => s.occupied?.war === war.id);
  if (winner) {
    const W = winner === 'attackers' ? war.attackers : war.defenders;
    const loser = winner === 'attackers' ? D : A;
    // Towns held by the winners are ceded to whoever holds them, as many as the win earned
    // (the town the war was for first, then those nearest the winner), up to half the loser's people.
    const L = winner === 'attackers' ? war.defenders : war.attackers;
    const loserPop = live(sim).filter((s) => L.includes(s.clan)).reduce((n, s) => n + s.pop, 0);
    let room = loserPop * Math.min(0.5, 0.15 + Math.abs(war.score) / 200);
    const wcap = capitalOf(sim, winner === 'attackers' ? A : D);
    const taken = held
      .filter((st) => W.includes(st.occupied!.by) && !W.includes(st.clan))
      .sort((p, q) => (p.id === war.goalTown ? -1 : q.id === war.goalTown ? 1 : 0) || (wcap ? c.dist(wcap.x, wcap.y, p.x, p.y) - c.dist(wcap.x, wcap.y, q.x, q.y) : 0));
    for (const st of taken) {
      if (st.pop > room && st.id !== war.goalTown) continue;
      room -= st.pop;
      const to = st.occupied!.by;
      terms.push(`${st.name} to ${realmName(lib, sim.clans.find((q) => q.id === to)!)}`);
      cede(c, st, to);
    }
    // A throne: the winner's claimant takes it.
    if (winner === 'attackers' && war.reason === 'throne' && D?.realm) {
      const q = (D.realm.claimants ?? []).find((x) => x.house === war.goalHouse);
      const host = q?.hostedBy !== undefined ? sim.clans.find((x) => x.id === q.hostedBy) : undefined;
      if (q && q.why === 'marriage' && host?.realm && host.realm.ruler.name === q.name && host.realm.ruler.house === q.house) {
        // A claim by marriage won for its own ruler: one ruler of both, the two become one realm.
        const was = realmName(lib, D);
        absorb(c, D, host);
        terms.push(`${was} passes by marriage to ${rulerTitleOf(lib, host)} ${q.name}: the two are one realm`);
      } else if (q) {
        D.realm.ruler = { name: q.name, house: q.house, female: q.female, born: q.born, since: sim.day };
        D.realm.claimants = D.realm.claimants!.filter((x) => x !== q);
        D.realm.family = [];
        D.realm.reigns++;
        terms.push(`${q.name} of the house of ${q.house} ${q.why === 'exile' ? 'returns from exile to' : 'takes'} the throne of ${realmName(lib, D)}${q.why === 'marriage' ? ' by marriage' : ''}`);
        // Kin now rule both: the marriage alliance is made again, and warmly.
        if (q.why === 'marriage' && host) {
          const r = relation(sim, host.id, D.id);
          if (!r.pacts.some((x) => x.kind === 'marriage')) r.pacts.push({ kind: 'marriage', since: sim.day });
          r.memory = Math.min(1, r.memory + 0.3);
        }
      }
    }
    // Payment, when little land changed hands.
    if (terms.length < 1 && loser) {
      const lc = capitalOf(sim, loser);
      const wc = capitalOf(sim, winner === 'attackers' ? A : D);
      if (lc?.economy && wc?.economy) {
        let worth = 0;
        for (const [id, v] of Object.entries(lc.economy.stores)) {
          const t = v * 0.3;
          lc.economy.stores[id] = v - t;
          wc.economy.stores[id] = (wc.economy.stores[id] ?? 0) + t;
          worth += t;
        }
        if (worth > 0) terms.push(`${realmName(lib, loser)} pays ${Math.round(worth).toLocaleString()} units of goods`);
      }
    }
  }
  // All other occupations end.
  for (const st of live(sim)) if (st.occupied?.war === war.id) delete st.occupied;
  // A truce between every pair on opposite sides.
  for (const a of war.attackers) for (const d of war.defenders) relation(sim, a, d).truceUntil = sim.day + 15 * DAYS_PER_YEAR;
  for (const a of sim.armies ?? []) if (a.war === war.id) a.goal = 'home';
  war.ended = sim.day;
  const who = winner ? (winner === 'attackers' ? A : D) : null;
  war.outcome = who ? `${realmName(lib, who)} won${terms.length ? `: ${terms.join('; ')}` : ''}.` : 'A white peace: nothing changed hands.';
  const cap = capitalOf(sim, D);
  c.log(`The ${war.name} has ended. ${war.outcome}`, cap?.x, cap?.y);
}

/** Each month: weariness grows; a worn-out or badly beaten side makes peace; realms at war without an army raise one. */
export function warsMonth(c: WarContext): void {
  const { sim } = c;
  for (const war of activeWars(sim)) {
    // Drop realms that are gone.
    war.attackers = war.attackers.filter((q) => sim.clans.some((x) => x.id === q));
    war.defenders = war.defenders.filter((q) => sim.clans.some((x) => x.id === q));
    if (!war.attackers.length || !war.defenders.length) {
      makePeace(c, war, war.attackers.length ? 'attackers' : war.defenders.length ? 'defenders' : null);
      continue;
    }
    // Occupation: the occupier takes a share of the town's goods each month; the townsfolk may rise against a thin garrison.
    for (const st of live(sim).filter((s) => s.occupied?.war === war.id)) {
      loot(c, st, st.occupied!.by, 0.05);
      st.unrest = (st.unrest ?? 0) + 1 / 12;
      if (st.occupied!.garrison < st.pop * 0.03 && c.rand() < 0.08) {
        const by = sim.clans.find((q) => q.id === st.occupied!.by);
        delete st.occupied;
        c.log(`The people of ${st.name} rose and threw out the garrison of ${by ? realmName(c.lib, by) : 'their occupiers'} (${war.name}).`, st.x, st.y);
      }
    }
    // Score from towns held.
    const held = live(sim).filter((s) => s.occupied?.war === war.id);
    const popOf = (side: number[]) => live(sim).filter((s) => side.includes(s.clan)).reduce((n, s) => n + s.pop, 0) || 1;
    const attHeld = held.filter((s) => war.attackers.includes(s.occupied!.by)).reduce((n, s) => n + s.pop, 0) / popOf(war.defenders);
    const defHeld = held.filter((s) => war.defenders.includes(s.occupied!.by)).reduce((n, s) => n + s.pop, 0) / popOf(war.attackers);
    const capTaken = (side: number[], by: number[]) => held.some((s) => by.includes(s.occupied!.by) && side.some((q) => sim.clans.find((x) => x.id === q)?.realm?.capital === s.id));
    const towardTowns = 70 * attHeld + (capTaken(war.defenders, war.attackers) ? 25 : 0) - 70 * defHeld - (capTaken(war.attackers, war.defenders) ? 25 : 0);
    war.score = clamp(war.score + (towardTowns - war.score) * 0.1, -100, 100);
    for (const clanId of [...war.attackers, ...war.defenders]) {
      const att = war.attackers.includes(clanId);
      const lostShare = att ? defHeld : attHeld;
      const fervent = realmFaith(sim, sim.clans.find((x) => x.id === clanId))?.fervour ?? 0.5;
      const holy = war.reason === 'holy' ? 0.7 + 0.3 * (1 - fervent) : 1;
      war.weariness[clanId] = clamp((war.weariness[clanId] ?? 0) + (0.011 + 0.06 * lostShare + (att && war.reason === 'conquest' ? 0.004 : 0)) * holy, 0, 2);
    }
    const wa = war.weariness[war.attackers[0]] ?? 0;
    const wd = war.weariness[war.defenders[0]] ?? 0;
    const months = (sim.day - war.started) / DAYS_PER_MONTH;
    if ((war.score >= 85 && months >= 6) || wd >= 1) makePeace(c, war, war.score > -15 ? 'attackers' : null);
    else if ((war.score <= -85 && months >= 6) || wa >= 1) makePeace(c, war, war.score < 15 ? 'defenders' : null);
    else if (sim.day - war.started > 15 * DAYS_PER_YEAR) makePeace(c, war, Math.abs(war.score) < 30 ? null : war.score > 0 ? 'attackers' : 'defenders');
    if (war.ended !== undefined) continue;
    // Realms in it without an army raise one (not too often, and not when worn out).
    for (const clanId of [...war.attackers, ...war.defenders]) {
      if ((sim.armies ?? []).some((a) => a.clan === clanId && a.war === war.id)) continue;
      if ((war.weariness[clanId] ?? 0) > 0.8) continue;
      const lastLost = (sim.battles ?? []).filter((b) => b.war === war.id && (b.a.clan === clanId || b.b.clan === clanId)).pop();
      if (lastLost && sim.day - lastLost.day < 4 * DAYS_PER_MONTH) continue;
      const clan = sim.clans.find((x) => x.id === clanId);
      if (clan) raiseArmy(c, clan, war);
    }
  }
}

