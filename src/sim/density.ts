import type { Env } from './env';
import { hardBirths, hardDeaths } from './attraction';
import { markThinned } from './thinned';
import type { SimState } from './state';

/**
 * Wilderness density (REDESIGN.md 8.0, step 1): the small family groups living out in the wild,
 * kept as a population density over the land, one map for each race (people per climate point).
 *
 * - It starts only from something: settlements (dawn cities, pre-placed ones) send a trickle of
 *   their people out into the land round them, and a tribe settling down leaves families round
 *   its new village. Nothing is scattered over the world at the start.
 * - Each month the families eat what the land still has after the tribes and towns have foraged:
 *   wild plants (which grow back each season) and game (thinned by their hunting, breeding back
 *   slowly). Fed, they grow; hungry, they die back and more of them move on.
 * - Within a province they drift toward the points with food left. Between provinces they spread
 *   evenly, from fuller provinces into emptier neighbours (spreadProvinces): the fuller a province
 *   is for the food it has, and the emptier and easier its neighbour, the faster they go, and a
 *   province with several peopled neighbours fills from them all. They die out where the land can't
 *   keep them. (Without a province map every point is its own province and they drift point to point.)
 * - Races that can live together share the land; where they can't, the stronger presence pushes
 *   the weaker out.
 */

/** What the density needs to know about a race. */
export interface DensityRace {
  /** Food each person needs a month (person-months; Medium = 1). */
  need: number;
  /** Births and deaths a year per person in good times. */
  births: number;
  deaths: number;
  /** How readily it lives beside others: Welcoming, Indifferent or Wary. */
  attitude: string;
  species: string;
  /** How well it can live at a climate point (below 0: not at all), and whether it can go there. */
  live(k: number): number;
  /**
   * How easily its families spread into a point (0.1 to 1.5; 1 if not given): low in land that
   * doesn't suit the race (its climates, ground covers and heights), high along coasts and rivers.
   */
  ease?(k: number): number;
  /** How hard the climate is on it at a point (1 within its tolerances; less the further past): fewer births, more deaths. */
  hard?(k: number): number;
  /**
   * Dry country at a point: off limits for want of water, but livable with water skins. Families
   * who know them (knows, by province) live there; others only as pioneers, on hard terms.
   */
  pioneer?(k: number): boolean;
  knows?(p: number): boolean;
}

export interface DensityContext {
  sim: SimState;
  env: Env;
  race(id: string): DensityRace | null;
  /** Plant food still to be had this month (person-months), after the tribes and towns. */
  left: Float32Array;
  /** Points round a town (1): its pooled stores and market make life in the wild easier there. */
  boost?: Float32Array;
  /**
   * A province with more of a race's people than its food feeds, and no emptier neighbour to
   * spread into this month: how many more than it can feed (for tribes breaking off, sim.ts).
   */
  crowded?(race: string, p: number, surplus: number): void;
  /** Whether a province's holder has closed its land to a race (its families may not spread in). */
  closed?(race: string, p: number): boolean;
}

/** Below this many people, and hungry, a point's families are gone. */
const GONE = 0.1;
/** Share of the families that move on each month: a little always, more when hungry. */
const DRIFT = 0.02;
const HUNGRY_DRIFT = 0.1;
/** Of what they eat, the share from wild plants first (then game, then more plants if game is short). */
const PLANT_PART = 0.65;
/**
 * Spreading between provinces (each month): the share of a province's families that set out for
 * one neighbour, per unit of the gap in fullness between them (people over the food they have),
 * at even going (ease 1, open lowland), shared among its neighbours. At most MAX_OUT go in a month.
 */
const SPREAD = 0.02;
const MAX_OUT = 0.06;
/** Fuller than this (people over the food they find), with nowhere emptier to spread, a province is crowded: tribes break off. */
const CROWDED = 1.1;
/** Pioneers in dry country they don't know yet: how much slower they go in, and how hard life is there (a climate factor). */
const PIONEER_RATE = 0.25;
const PIONEER_HARD = 0.35;
/** How well dry country suits families who know water skins (its pull, as a live score). */
const DRY_LIVE = 0.05;

/**
 * Whether a race's families can be at a point, and on what terms: 'yes' (land it lives on, or dry
 * country its families there know), 'pioneer' (dry country they don't know yet), or 'no'.
 */
export function standing(r: DensityRace, k: number, p: number): 'yes' | 'pioneer' | 'no' {
  if (r.live(k) >= 0) return 'yes';
  if (!r.pioneer?.(k)) return 'no';
  return p >= 0 && r.knows?.(p) ? 'yes' : 'pioneer';
}
/** A point's live score for families (dry country counts a little for those who know it). */
const liveFor = (r: DensityRace, k: number, p: number) => {
  const s = standing(r, k, p);
  return s === 'no' ? -1 : r.live(k) >= 0 ? r.live(k) : DRY_LIVE;
};

/** Whether two races can live side by side (each must accept the other; races of one species, sub-races and all, always can). */
export function canLiveTogether(a: DensityRace, aId: string, b: DensityRace, bId: string): boolean {
  if (aId === bId || (a.species && a.species === b.species)) return true;
  const accepts = (x: DensityRace, y: DensityRace) => x.attitude === 'Welcoming' || (x.attitude === 'Indifferent' && x.species === y.species);
  return accepts(a, b) && accepts(b, a);
}

/** The density map of a race (made on first use). */
export function densityOf(sim: SimState, env: Env, race: string): Float32Array {
  const all = (sim.density ??= {});
  let D = all[race];
  if (!D || D.length !== env.n) D = all[race] = new Float32Array(env.n);
  return D;
}

/**
 * Put people out into the land round a place: onto the best of its points (the most wild food),
 * a couple of families or more to each, so a trickle takes hold instead of thinning to nothing.
 */
export function seedDensity(sim: SimState, env: Env, race: string, cells: number[], people: number): void {
  if (!cells.length || people <= 0) return;
  const D = densityOf(sim, env, race);
  const land = cells.filter((k) => env.land[k]);
  if (!land.length) return;
  const food = (k: number) => env.plant[0][k] + env.plant[1][k];
  const best = land.sort((a, b) => food(b) - food(a)).slice(0, Math.max(1, Math.min(land.length, Math.floor(people / 2))));
  for (const k of best) D[k] += people / best.length;
}

/** One month of the wilderness: eating, growing or dying back, moving on, and races pressing on each other. */
export function densityMonth(c: DensityContext): void {
  const { sim, env, left } = c;
  const all = sim.density;
  if (!all) return;
  // With provinces, the countryside lives by province (provinceMonth); the points only show it.
  if (env.prov?.real) return provinceMonth(c);
  const { w, h, n } = env;
  const wrap = env.wrapKm > 0;
  const races = Object.keys(all).filter((id) => c.race(id));
  // The wild plants at each point are shared among the races there by what each needs (none eats
  // first because it was listed first).
  const left0 = Float32Array.from(left);
  const wanted = new Float32Array(n);
  for (const id of races) {
    const D = all[id];
    const need = c.race(id)!.need;
    for (let k = 0; k < n; k++) if (D[k] > 0) wanted[k] += D[k] * need;
  }
  for (const id of races) {
    const r = c.race(id)!;
    const D = all[id];
    const fed = new Float32Array(n);
    const ate = new Float32Array(n);
    const move = new Float32Array(n);
    // ---- Eating, growing and dying ----
    for (let k = 0; k < n; k++) {
      const P = D[k];
      if (P <= 0) continue;
      const pk = env.prov?.of[k] ?? -1;
      const stand = standing(r, k, pk);
      if (stand === 'no') {
        D[k] = 0;
        continue;
      }
      const need = P * r.need;
      // Its share of the plants here.
      const share = Math.min(left[k], wanted[k] > need ? (left0[k] * need) / wanted[k] : left0[k]);
      let plants = Math.min(share, need * PLANT_PART);
      let got = plants;
      // Game: a little of what the beasts here are worth in meat, thinning them.
      for (const b of env.beastInfo) {
        if (b.water || got >= need) continue;
        const B = sim.beasts[b.id];
        const stock = B[k] * b.meat * env.cellArea;
        if (stock <= 0) continue;
        const take = Math.min(stock * 0.05 * b.catchRate, need - got);
        got += take;
        B[k] = Math.max(0, B[k] - take / (b.meat * env.cellArea));
        markThinned(sim, b.id, k);
      }
      // Short of game, more of the wild plants (its share).
      if (got < need && share > plants) {
        const more = Math.min(share - plants, need - got);
        plants += more;
        got += more;
      }
      left[k] = Math.max(0, left[k] - plants);
      const f = need > 0 ? Math.min(1.2, got / need) : 1;
      fed[k] = f;
      ate[k] = got;
      const hc = (r.hard ? r.hard(k) : 1) * (stand === 'pioneer' ? PIONEER_HARD : 1);
      const births = (r.births / 12) * Math.min(1, f) * (f >= 1 ? 1.2 : 1) * (c.boost?.[k] ? 1.5 : 1) * hardBirths(hc);
      const deaths = r.deaths / 12 + (f < 1 ? ((1 - f) * 0.6) / 12 : 0) + (r.deaths * hardDeaths(hc)) / 12;
      D[k] = P * (1 + births - deaths);
      // A last few, hungry, are gone (well fed, even a family or two at the edge holds on).
      if (D[k] < GONE && f < 1) D[k] = 0;
    }
    // ---- Moving on: toward land it can live on, where food is left ----
    const nbrs = (k: number) => {
      const i = k % w;
      const j = (k / w) | 0;
      const out: number[] = [];
      if (i > 0) out.push(k - 1);
      else if (wrap) out.push(k + w - 1);
      if (i < w - 1) out.push(k + 1);
      else if (wrap) out.push(k - w + 1);
      if (j > 0) out.push(k - w);
      if (j < h - 1) out.push(k + w);
      return out;
    };
    // With provinces, families drift only within their own; between provinces they spread evenly (below).
    const Pv = env.prov?.real ? env.prov : null;
    for (let k = 0; k < n; k++) {
      const P = D[k];
      if (P <= 0) continue;
      const nb = Pv ? nbrs(k).filter((m) => Pv.of[m] === Pv.of[k]) : nbrs(k);
      if (!nb.length) continue;
      // Easy country round it (a coast, a river) speeds them on; country that doesn't suit
      // the race slows them: of those setting out for it, most turn back.
      const ease = nb.map((m) => (r.ease ? r.ease(m) : 1));
      const movers = P * (DRIFT * Math.max(0.5, ...ease) + HUNGRY_DRIFT * Math.max(0, 1 - fed[k]));
      if (movers < 0.05) continue;
      let sum = 0;
      const wt = nb.map((m, q) => {
        const live = liveFor(r, m, Pv ? Pv.of[m] : -1);
        if (live < 0) return 0;
        // Food per head there (what is left, over the people already there).
        const room = left[m] / Math.max(1, D[m] * r.need);
        const v = Math.max(0.01, live) * (0.3 + Math.min(2, room)) * ease[q];
        sum += v;
        return v;
      });
      if (sum <= 0) continue;
      let gone = 0;
      nb.forEach((m, q) => {
        const go = ((movers * wt[q]) / sum) * Math.min(1, ease[q]);
        move[m] += go;
        gone += go;
      });
      D[k] -= gone;
    }
    for (let k = 0; k < n; k++) if (move[k]) D[k] += move[k];
    if (Pv) spreadProvinces(c, r, D, ate, id);
  }
  // ---- Races that can't live together: the stronger presence pushes the weaker out ----
  for (let a = 0; a < races.length; a++) {
    for (let b = a + 1; b < races.length; b++) {
      const ra = c.race(races[a])!;
      const rb = c.race(races[b])!;
      if (canLiveTogether(ra, races[a], rb, races[b])) continue;
      const A = all[races[a]];
      const B = all[races[b]];
      for (let k = 0; k < n; k++) {
        if (A[k] <= 0 || B[k] <= 0) continue;
        const share = A[k] / (A[k] + B[k]);
        // Each loses in proportion to how much of the place the other holds; the weaker the more.
        A[k] *= 1 - 0.08 * (1 - share) * (share < 0.5 ? 1.5 : 0.5);
        B[k] *= 1 - 0.08 * share * (share > 0.5 ? 1.5 : 0.5);
        if (A[k] < GONE) A[k] = 0;
        if (B[k] < GONE) B[k] = 0;
      }
    }
  }
}

/**
 * The countryside by province (REDESIGN.md, "Counties", step 3): each province holds each race's
 * families as one number. Each month its food (the wild plants and farm food on its land, and a
 * little of its game) is shared among its races by what each needs; each grows or dies back by how
 * well it is fed and how hard the land is on it (the climate away from home, dry country for
 * pioneers); families spread between provinces (spreadProvinces); races that can't live together
 * press on each other. The points of a province only show its people, laid over the land they can
 * live on by its food. A locked province (the author's hand) keeps its people as they are.
 */
function provinceMonth(c: DensityContext): void {
  const { sim, env, left } = c;
  const all = sim.density!;
  const P = env.prov;
  const n = env.n;
  const races = Object.keys(all).filter((id) => c.race(id));
  const left0 = Float32Array.from(left);
  const locked = sim.provLock ?? {};
  const isLocked = (p: number) => !!locked[String(P.ids[p])];
  // People of each race by province (none off the provinces).
  const people = races.map(() => new Float64Array(P.count));
  races.forEach((id, i) => {
    const D = all[id];
    for (let k = 0; k < n; k++) {
      if (D[k] <= 0) continue;
      const p = P.of[k];
      if (p < 0) D[k] = 0;
      else people[i][p] += D[k];
    }
  });
  // Each province's wild plants and farm food, and game to be had this month.
  const plants = new Float64Array(P.count);
  const game = new Float64Array(P.count);
  for (let p = 0; p < P.count; p++) {
    if (P.kind[p] !== 0) continue;
    for (let q = P.start[p]; q < P.start[p + 1]; q++) {
      const k = P.cells[q];
      if (!env.land[k]) continue;
      plants[p] += left0[k];
      for (const b of env.beastInfo) if (!b.water) game[p] += sim.beasts[b.id][k] * b.meat * env.cellArea * 0.05 * b.catchRate;
    }
  }
  /** How a race lays its people over a province's points: the land it can live on, by its food. */
  const weights = (r: DensityRace, p: number, knowing: boolean): [number, number][] => {
    const out: [number, number][] = [];
    for (let q = P.start[p]; q < P.start[p + 1]; q++) {
      const k = P.cells[q];
      if (!env.land[k]) continue;
      const s = standing(r, k, p);
      if (s === 'no') continue;
      const live = r.live(k) >= 0 ? Math.max(0.05, r.live(k)) : knowing || s === 'yes' ? DRY_LIVE : DRY_LIVE * 0.5;
      out.push([k, (left0[k] + 0.01) * live]);
    }
    return out;
  };
  const layOut = (D: Float32Array, p: number, total: number, w: [number, number][]) => {
    for (let q = P.start[p]; q < P.start[p + 1]; q++) D[P.cells[q]] = 0;
    if (total <= 0 || !w.length) return;
    const sum = w.reduce((a, [, v]) => a + v, 0) || 1;
    for (const [k, v] of w) D[k] = (total * v) / sum;
  };
  const ateBy = races.map(() => new Float32Array(n));
  // ---- Eating, growing and dying, province by province ----
  for (let p = 0; p < P.count; p++) {
    if (P.kind[p] !== 0) continue;
    let demand = 0;
    const want = races.map((id, i) => people[i][p] * c.race(id)!.need);
    for (const v of want) demand += v;
    if (demand <= 0) continue;
    // A capacity the author set: food for that many people (at its people's needs), in place of the land's.
    const cap = sim.provCap?.[String(P.ids[p])];
    let heads = 0;
    races.forEach((_, i) => (heads += people[i][p]));
    const food = cap !== undefined ? (cap * demand) / Math.max(1e-9, heads) : plants[p] + game[p];
    let plantsEaten = 0;
    let gameEaten = 0;
    races.forEach((id, i) => {
      const N = people[i][p];
      if (N <= 0) return;
      const r = c.race(id)!;
      const D = all[id];
      const knowing = !!r.knows?.(p);
      const w = weights(r, p, knowing);
      if (!w.length) {
        // Nowhere here it can live: gone.
        if (!isLocked(p)) layOut(D, p, 0, w);
        people[i][p] = 0;
        return;
      }
      // Its share of the food, by what it needs; game for at most its share of meat.
      const share = (food * want[i]) / demand;
      const got = Math.min(want[i], share);
      const g = Math.min(got * (1 - PLANT_PART), (game[p] * want[i]) / demand);
      gameEaten += g;
      plantsEaten += got - g;
      const f = want[i] > 0 ? Math.min(1.2, got / want[i]) : 1;
      // How hard its land is on it, over where it lives: the climate, and dry country for pioneers.
      let hc = 0;
      let pio = 0;
      let boost = 0;
      let wsum = 0;
      for (const [k, v] of w) {
        hc += (r.hard ? r.hard(k) : 1) * v;
        if (standing(r, k, p) === 'pioneer') pio += v;
        if (c.boost?.[k]) boost += v;
        wsum += v;
      }
      hc = (hc / wsum) * (1 - (pio / wsum) * (1 - PIONEER_HARD));
      const boosted = boost / wsum > 0.5;
      const births = (r.births / 12) * Math.min(1, f) * (f >= 1 ? 1.2 : 1) * (boosted ? 1.5 : 1) * hardBirths(hc);
      const deaths = r.deaths / 12 + (f < 1 ? ((1 - f) * 0.6) / 12 : 0) + (r.deaths * hardDeaths(hc)) / 12;
      let next = isLocked(p) ? N : N * (1 + births - deaths);
      // A last few, hungry, are gone.
      if (next < 1 && f < 1) next = 0;
      people[i][p] = next;
      layOut(D, p, next, w);
      // What it ate, laid over its points (for the spreading below).
      const sum = w.reduce((a, [, v]) => a + v, 0) || 1;
      for (const [k, v] of w) ateBy[i][k] = (got * v) / sum;
    });
    // The plants eaten come off its points, and the game thins.
    if (plants[p] > 0 && plantsEaten > 0) {
      const f = Math.max(0, 1 - plantsEaten / plants[p]);
      for (let q = P.start[p]; q < P.start[p + 1]; q++) left[P.cells[q]] *= f;
    }
    if (game[p] > 0 && gameEaten > 0) {
      const f = Math.min(1, gameEaten / game[p]);
      for (let q = P.start[p]; q < P.start[p + 1]; q++) {
        const k = P.cells[q];
        for (const b of env.beastInfo) {
          if (b.water) continue;
          const B = sim.beasts[b.id];
          if (B[k] <= 0) continue;
          B[k] = Math.max(0, B[k] * (1 - 0.05 * b.catchRate * f));
          markThinned(sim, b.id, k);
        }
      }
    }
  }
  // ---- Spreading between provinces (locked ones neither send nor take) ----
  races.forEach((id, i) => spreadProvinces(c, c.race(id)!, all[id], ateBy[i], id));
  // ---- Races that can't live together: the stronger presence pushes the weaker out, province by province ----
  for (let a = 0; a < races.length; a++) {
    for (let b = a + 1; b < races.length; b++) {
      const ra = c.race(races[a])!;
      const rb = c.race(races[b])!;
      if (canLiveTogether(ra, races[a], rb, races[b])) continue;
      const A = all[races[a]];
      const B = all[races[b]];
      for (let p = 0; p < P.count; p++) {
        if (isLocked(p)) continue;
        let na = 0;
        let nb = 0;
        for (let q = P.start[p]; q < P.start[p + 1]; q++) {
          na += A[P.cells[q]];
          nb += B[P.cells[q]];
        }
        if (na <= 0 || nb <= 0) continue;
        const share = na / (na + nb);
        const fa = 1 - 0.08 * (1 - share) * (share < 0.5 ? 1.5 : 0.5);
        const fb = 1 - 0.08 * share * (share > 0.5 ? 1.5 : 0.5);
        for (let q = P.start[p]; q < P.start[p + 1]; q++) {
          A[P.cells[q]] *= fa;
          B[P.cells[q]] *= fb;
        }
      }
    }
  }
}

/**
 * Families spreading between provinces, evenly: from each province into its land neighbours that
 * are less full (people over the food the race can find there: wild food left, what they ate, and
 * a little of the game). How many go depends on how full the province is, how empty and how able
 * to feed them the neighbour is, and how hard it is to get there (its ground, and how well the
 * race takes to it). A province with several peopled neighbours fills from all of them. Land the
 * race can't live on at all is not entered.
 */
/**
 * Families who moved between provinces this year, by "race|from|to" (province indices): who they
 * are (their culture, faith and tongue) goes with them (pops.ts `countryYear` reads and clears it).
 */
export const yearFlows = new WeakMap<SimState, Map<string, number>>();

export function spreadProvinces(c: DensityContext, r: DensityRace, D: Float32Array, ate: Float32Array, raceId = ''): void {
  const { sim, env, left } = c;
  const P = env.prov;
  const people = new Float64Array(P.count);
  const food = new Float64Array(P.count);
  const ease = new Float64Array(P.count);
  const livable = new Int32Array(P.count);
  // Points only pioneers (or those who know water skins) can live on: dry country.
  const dryOnly = new Int32Array(P.count);
  for (let p = 0; p < P.count; p++) {
    if (P.kind[p] !== 0) continue;
    for (let q = P.start[p]; q < P.start[p + 1]; q++) {
      const k = P.cells[q];
      people[p] += D[k];
      if (!env.land[k]) continue;
      if (r.live(k) < 0) {
        if (!r.pioneer?.(k)) continue;
        dryOnly[p]++;
      }
      livable[p]++;
      let game = 0;
      for (const b of env.beastInfo) if (!b.water) game += sim.beasts[b.id][k] * b.meat * env.cellArea * 0.05 * b.catchRate;
      food[p] += left[k] + ate[k] + game;
      ease[p] += r.ease ? r.ease(k) : 1;
    }
    if (livable[p]) ease[p] /= livable[p];
  }
  // A capacity the author set stands for the land's food.
  for (let p = 0; p < P.count; p++) {
    const cap = sim.provCap?.[String(P.ids[p])];
    if (cap !== undefined) food[p] = cap * r.need;
  }
  const full = (p: number) => (people[p] * r.need) / Math.max(1e-6, food[p]);
  const out = new Float64Array(P.count);
  const into = new Float64Array(P.count);
  // Whether those going into a province know dry country (most of those going in do).
  const intoKnowing = new Float64Array(P.count);
  const locked = (p: number) => !!sim.provLock?.[String(P.ids[p])];
  for (let p = 0; p < P.count; p++) {
    if (people[p] < 1 || P.kind[p] !== 0 || locked(p)) continue;
    const fp = full(p);
    const nbs: number[] = [];
    for (let i = P.nbStart[p]; i < P.nbStart[p + 1]; i++) nbs.push(P.nb[i]);
    const go: [number, number][] = [];
    let total = 0;
    // Those who know water skins go into dry country as into any other; others only as pioneers, slowly.
    const knows = !!r.knows?.(p);
    for (const q of nbs) {
      if (P.kind[q] !== 0 || !livable[q] || food[q] <= 0 || !Number.isFinite(P.rough[q]) || locked(q)) continue;
      // A realm's law keeping the race out of its land.
      if (c.closed?.(raceId, q)) continue;
      const gap = fp - full(q);
      if (gap <= 0.05) continue;
      const dryShare = dryOnly[q] / livable[q];
      const pace = knows ? 1 : 1 - dryShare * (1 - PIONEER_RATE);
      const n = (SPREAD * people[p] * Math.min(2, gap) * Math.min(1.5, ease[q]) * pace) / P.rough[q] / Math.max(1, nbs.length);
      go.push([q, n]);
      total += n;
    }
    if (!total) {
      // Too many for the land, and nowhere emptier to go: more than it feeds.
      if (fp > CROWDED) c.crowded?.(raceId, p, people[p] * (1 - 1 / fp));
      continue;
    }
    const k = Math.min(1, (MAX_OUT * people[p]) / total);
    let flows = yearFlows.get(sim);
    if (!flows) yearFlows.set(sim, (flows = new Map()));
    for (const [q, n] of go) {
      into[q] += n * k;
      out[p] += n * k;
      const fk = `${raceId}|${p}|${q}`;
      flows.set(fk, (flows.get(fk) ?? 0) + n * k);
      if (knows) intoKnowing[q] += n * k;
    }
  }
  for (let p = 0; p < P.count; p++) {
    if (out[p] > 0 && people[p] > 0) {
      const keep = 1 - out[p] / people[p];
      for (let q = P.start[p]; q < P.start[p + 1]; q++) D[P.cells[q]] *= keep;
    }
    if (into[p] > 0) {
      // Over the province's livable points, more where there is more food.
      let sum = 0;
      const w: [number, number][] = [];
      const knowing = intoKnowing[p] > into[p] / 2;
      for (let q = P.start[p]; q < P.start[p + 1]; q++) {
        const k = P.cells[q];
        if (!env.land[k]) continue;
        const dry = r.live(k) < 0;
        if (dry && !r.pioneer?.(k)) continue;
        // Pioneers keep mostly to what land they can live on, venturing a little into the dry.
        const v = (left[k] + ate[k] + 0.01) * (dry ? (knowing ? DRY_LIVE : DRY_LIVE * 0.5) : Math.max(0.05, r.live(k)));
        w.push([k, v]);
        sum += v;
      }
      if (sum > 0) for (const [k, v] of w) D[k] += (into[p] * v) / sum;
    }
  }
}

/** The wilderness people at a point: everyone, and by race. */
export function densityAt(sim: SimState, k: number): { total: number; byRace: [string, number][] } {
  const byRace: [string, number][] = [];
  let total = 0;
  for (const [id, D] of Object.entries(sim.density ?? {})) {
    const v = D[k] ?? 0;
    if (v <= 0) continue;
    byRace.push([id, v]);
    total += v;
  }
  byRace.sort((a, b) => b[1] - a[1]);
  return { total, byRace };
}

/** Totals over a set of points (a province's): the wilderness people by race, the game (meat) and this season's wild food. */
export function totalsOver(sim: SimState, env: Env, cells: ArrayLike<number>, season: 0 | 1): { people: Record<string, number>; game: number; plants: number } {
  const people: Record<string, number> = {};
  let game = 0;
  let plants = 0;
  for (let q = 0; q < cells.length; q++) {
    const k = cells[q];
    for (const [id, D] of Object.entries(sim.density ?? {})) if (D[k] > 0) people[id] = (people[id] ?? 0) + D[k];
    for (const b of env.beastInfo) if (!b.water) game += sim.beasts[b.id][k] * b.meat * env.cellArea;
    if (env.land[k]) plants += env.plant[season][k] * env.cellArea;
  }
  return { people, game, plants };
}
