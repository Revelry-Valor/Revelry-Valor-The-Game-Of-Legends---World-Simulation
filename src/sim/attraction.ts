import { RAIN_VERY_WET, RAIN_WET } from '../core/climate';
import { COVER_BRUSHES } from '../core/paint';
import { PLANT_K, type Env } from './env';
import { fromTolerances, harshness, type Ranges, type Tolerances } from '../core/habitat';
export { ALT, COLD, DRY, HEAT, levelNeeded, limitAt, WET, type Tolerances } from '../core/habitat';

/**
 * Where a people wants to live (REDESIGN.md, "Where peoples live: requirements and attraction").
 *
 * Each place is first held up to the race's requirements, then its pulls are added up:
 *
 * - **Water (a requirement).** Right by fresh water (a river or lake at the place) is best; a short
 *   walk from it will do. Further than that people won't live, unless the country is wet enough
 *   to live off the rain (very wet in one season, wet in the other: rainforest, monsoon). Salt
 *   water alone is no use: an island people lives off its rain, or not at all (until a later
 *   technology: wells, carrying water).
 * - **Climate (a requirement).** The race's ranges (core/habitat.ts) for temperature, rainfall and
 *   altitude, against the place's hottest and coldest seasons, its rain and its height: easy
 *   inside the comfortable range, harder out toward the survivable limits, much harder past them;
 *   far enough past, and they won't even try to live there, however rich it is.
 * - **Pulls (added up).** Food (wild plants, game, fish), the race's preferred climates, ground
 *   covers and heights, resources, trade (a coast, a river), and mana for those who feel it.
 * - Pushes (crowding, others' land, enemies) depend on who is about, and are taken off where
 *   places are chosen.
 *
 * The score is water × climate × pulls; a place failing a requirement is off limits.
 */

/**
 * Life away from a race's home climate (REDESIGN.md, "Races, sub-races and the god's hand",
 * step 2): any race can live anywhere with food and water; the habitat sliders only mark its home
 * climate. Away from it life is a little harder (climate factor 1 at home, toward 0 far from it):
 * births fall by at most a tenth and deaths rise by at most a tenth, so a well-fed people still
 * grows anywhere. Over generations a people living away from home becomes that country's sub-race.
 */
export const hardBirths = (climate: number) => 0.9 + 0.1 * Math.max(0, Math.min(1, climate));
/** Extra deaths, as a share of the race's usual deaths. */
export const hardDeaths = (climate: number) => 0.1 * (1 - Math.max(0, Math.min(1, climate)));

/** A short walk (km): people live no further than this from fresh water (wet country aside). */
export const SHORT_WALK_KM = 10;

/** What a race asks of a place, and what draws it. */
export interface Wants {
  /** Its comfortable and survivable ranges (with what its traits and culture have added); else from its tolerances. */
  ranges?: Ranges;
  /** Its older 1–5 tolerances (heat, cold, wet, dry, altitude), for what isn't drawn as a range. */
  tolerances?: Tolerances;
  /** Its ranges were drawn on the habitat sliders: being comfortable draws it (otherwise its preferred climates and heights do, as before). */
  drawn?: boolean;
  /** Preferred climate zones, ground covers and mountain zones (empty: no preference). */
  climates: number[];
  covers: string[];
  heights: number[];
  manaSensitive: boolean;
  /** Can it go there at all (high mountains, water). */
  passable(k: number): boolean;
  /** How much fresh water it needs: High, Normal, Low or None (see WATER). */
  water?: string;
  /** It knows water skins (its culture learned to live in dry country): WATER_SKINS. */
  dryWays?: boolean;
  /**
   * A tribe, camping (not families or towns): in the most severe country it can camp where fresh
   * water is within its travel (it goes to it and back), or where it is rained on now and then.
   */
  tribal?: { travelKm: number };
  /** What draws it most: food, water, resources and trade, each 0 to 2 (1 usual). */
  priorities?: { food: number; water: number; resources: number; trade: number };
  /** What its culture's ways draw it to at a point (a seafaring people to coasts…; culture.ts). */
  lean?: (k: number) => number;
}

/**
 * Water needs: how far from fresh water it will live (km), and what rain will do instead
 * ('very': very wet in one season and wet in the other; 'wet': wet in one season; 'never').
 */
export const WATER: Record<string, { walkKm: number; rain: 'very' | 'wet' | 'never'; none?: boolean }> = {
  High: { walkKm: 3, rain: 'never' },
  Normal: { walkKm: 10, rain: 'very' },
  Low: { walkKm: 30, rain: 'wet' },
  None: { walkKm: Infinity, rain: 'very', none: true },
};
/** The same, for a people that knows water skins (carrying and storing water): further from it, and a wet season will do. */
export const WATER_SKINS: Record<string, { walkKm: number; rain: 'very' | 'wet' | 'never'; none?: boolean }> = {
  High: { walkKm: 10, rain: 'never' },
  Normal: { walkKm: 30, rain: 'wet' },
  Low: { walkKm: 60, rain: 'wet' },
  None: WATER.None,
};

/** Whether a place has the water a need asks (by it, a walk from it, or rain enough). */
function watered(env: Env, k: number, need: { walkKm: number; rain: 'very' | 'wet' | 'never'; none?: boolean }): boolean {
  if (need.none || env.fresh[k]) return true;
  const fk = env.freshKm?.[k] ?? Infinity;
  return fk <= need.walkKm || rainFed(env, k, need.rain);
}


/** The parts of a place's attraction, each shown in the breakdown. */
export interface Attraction {
  /** Off limits: why (a requirement failed), or ''. */
  off: string;
  /** Water: 1 by fresh water, 0.75 a short walk from it, 0.6 living off the rain, 0 none. */
  water: number;
  /** Off limits for want of water, but a people knowing water skins could live there (dry country pioneers can learn). */
  dryLearnable?: boolean;
  /** A tribe's camp in severe country, on water it travels to or the odd rain: hard on it. */
  desertCamp?: boolean;
  waterWhy: string;
  /** Climate: 1 within all tolerances, less the harsher it is; and what is too much. */
  climate: number;
  harsh: string[];
  /** Pulls. */
  food: number;
  prefer: number;
  resources: number;
  trade: number;
  mana: number;
  /** The total: water × climate × pulls (−1 off limits). */
  score: number;
}

/** A people's ranges: as drawn, else from its tolerances (the middle, 3, where none are given). */
export const rangesOf = (w: Wants): Ranges => w.ranges ?? fromTolerances(w.tolerances ?? { heat: 3, cold: 3, wet: 3, dry: 3, altitude: 3 });

/** A climate point's seasons, rain and height (for the habitat ranges). */
export function placeAt(env: Env, k: number) {
  return {
    hot: Math.max(env.temp[0][k], env.temp[1][k]),
    cold: Math.min(env.temp[0][k], env.temp[1][k]),
    wetSeason: Math.max(env.rain?.[0][k] ?? 0.2, env.rain?.[1][k] ?? 0.2),
    drySeason: Math.min(env.rain?.[0][k] ?? 0.2, env.rain?.[1][k] ?? 0.2),
    heightKm: env.height?.[k] ?? 0,
  };
}

/** Whether a place's rain is enough to live on without a river or lake (for a people needing the usual; 'wet' for those needing little). */
export const rainFed = (env: Env, k: number, how: 'very' | 'wet' | 'never' = 'very') => {
  if (how === 'never') return false;
  const a = env.rain?.[0][k] ?? 0;
  const b = env.rain?.[1][k] ?? 0;
  return how === 'wet' ? Math.max(a, b) >= RAIN_WET : Math.max(a, b) >= RAIN_VERY_WET && Math.min(a, b) >= RAIN_WET;
};

/** How much a place draws a people, and why (see the top of this file). */
export function attraction(env: Env, w: Wants, k: number): Attraction {
  const none: Attraction = { off: '', water: 0, waterWhy: '', climate: 0, harsh: [], food: 0, prefer: 0, resources: 0, trade: 0, mana: 0, score: -1 };
  if (k < 0 || !env.land[k]) return { ...none, off: 'not land' };
  if (!w.passable(k)) return { ...none, off: 'they cannot go there' };
  // ---- Water (by how much it needs) ----
  const table = w.dryWays ? WATER_SKINS : WATER;
  const need = table[w.water || 'Normal'] ?? table.Normal;
  const fk = env.freshKm?.[k] ?? (env.fresh[k] ? 0 : Infinity);
  let water = 0;
  let waterWhy = '';
  if (need.none) [water, waterWhy] = [1, 'needs no water'];
  else if (env.fresh[k]) [water, waterWhy] = [1, 'by a river or lake'];
  else if (fk <= need.walkKm) [water, waterWhy] = [need.walkKm > SHORT_WALK_KM ? Math.max(0.6, 0.85 - fk / 100) : 0.75, `fresh water ${Math.round(fk)} km off`];
  else if (rainFed(env, k, need.rain)) [water, waterWhy] = [0.6, 'wet enough to live off the rain'];
  else waterWhy = need.rain === 'never' ? `must live right by fresh water (nearest ${Number.isFinite(fk) ? `${Math.round(fk)} km` : 'far'} off)` : Number.isFinite(fk) ? `no fresh water within a ${need.walkKm > SHORT_WALK_KM ? 'long' : 'short'} walk (nearest ${Math.round(fk)} km), and too dry to live off the rain` : 'no fresh water, and too dry to live off the rain';
  // A tribe in the most severe country: water within its travel, or the odd rain.
  let desertCamp = false;
  if (!water && w.tribal && !need.none) {
    const someRain = Math.max(env.rain?.[0][k] ?? 0, env.rain?.[1][k] ?? 0) >= RAIN_WET * 0.5;
    if (fk <= w.tribal.travelKm) [water, waterWhy, desertCamp] = [0.35, `fresh water ${Math.round(fk)} km off: the tribe goes to it and back`, true];
    else if (someRain) [water, waterWhy, desertCamp] = [0.3, 'rained on now and then: the tribe lives off the rain pools', true];
  }
  const pri = w.priorities ?? { food: 1, water: 1, resources: 1, trade: 1 };
  // How much being right by the water matters to them (1 usual; 0 not at all, 2 twice as much).
  if (water > 0) water = Math.pow(water, pri.water);
  // ---- Climate ----
  const hz = harshness(rangesOf(w), placeAt(env, k));
  const harsh = hz.harsh;
  const climate = Math.exp(-hz.past);
  // ---- Pulls ----
  const plants = (env.plant[0][k] + env.plant[1][k]) / 2 / PLANT_K;
  let game = 0;
  for (const b of env.beastInfo) if (!b.water) game += env.beastK[b.id][k] * b.meat;
  const fish = env.coast[k] ? 0.2 : env.fresh[k] ? 0.15 : 0;
  const food = plants + Math.min(1, game / 8) * 0.6 + fish;
  const zone = env.zone?.[k] ?? -1;
  const cover = env.cover[k] >= 0 ? COVER_BRUSHES[env.cover[k]] : '';
  let prefer = 0;
  // Comfortable on every count draws it (ranges drawn on the sliders); else its preferred climates and heights.
  if (w.drawn) prefer += hz.comfortable ? 0.45 : -0.2;
  else {
    if (w.climates.length && zone >= 0) prefer += w.climates.includes(zone) ? 0.3 : -0.2;
    if (w.heights.length) prefer += w.heights.includes(env.mzone[k]) ? 0.15 : -0.1;
  }
  if (w.covers.length && cover) prefer += w.covers.includes(cover) ? 0.15 : -0.05;
  prefer += w.lean?.(k) ?? 0;
  let res = 0;
  for (const r of env.resInfo) if ((env.res[r.id]?.[k] ?? 0) > 0.4) res += 0.03;
  const resources = Math.min(0.3, res);
  const trade = Math.min(0.25, (env.coast[k] ? 0.15 : 0) + (env.fresh[k] ? 0.15 : 0));
  const mana = w.manaSensitive ? 0.5 * (env.manaBase[k] - 0.2) : 0;
  const pulls = Math.max(0, food * pri.food + prefer + resources * pri.resources + trade * pri.trade) + mana;
  const a: Attraction = { off: '', water, waterWhy, ...(desertCamp ? { desertCamp } : {}), climate, harsh, food: food * pri.food, prefer, resources: resources * pri.resources, trade: trade * pri.trade, mana, score: water * climate * pulls };
  if (!water) {
    a.off = waterWhy;
    // Dry country with a wet season, or water within a longer walk: water skins would do.
    if (!w.dryWays && watered(env, k, WATER_SKINS[w.water || 'Normal'] ?? WATER_SKINS.Normal)) a.dryLearnable = true;
  }
  if (a.off) a.score = -1;
  return a;
}

/** How far (km) each climate point is from fresh water (a river or lake), across the land. */
export function freshDistance(env: Pick<Env, 'w' | 'h' | 'n' | 'step' | 'fresh' | 'wrapKm'>): Float32Array {
  const { w, h, n, step } = env;
  const d = new Float32Array(n).fill(Infinity);
  for (let k = 0; k < n; k++) if (env.fresh[k]) d[k] = 0;
  const D = step * Math.SQRT2;
  // Two sweeps (a chamfer distance): close enough to the true distance for "a short walk".
  const relax = (k: number, i: number, j: number, di: number, dj: number, c: number) => {
    let ii = i + di;
    const jj = j + dj;
    if (jj < 0 || jj >= h) return;
    if (ii < 0 || ii >= w) {
      if (!env.wrapKm) return;
      ii = (ii + w) % w;
    }
    const v = d[jj * w + ii] + c;
    if (v < d[k]) d[k] = v;
  };
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const k = j * w + i;
    relax(k, i, j, -1, 0, step);
    relax(k, i, j, 0, -1, step);
    relax(k, i, j, -1, -1, D);
    relax(k, i, j, 1, -1, D);
  }
  for (let j = h - 1; j >= 0; j--) for (let i = w - 1; i >= 0; i--) {
    const k = j * w + i;
    relax(k, i, j, 1, 0, step);
    relax(k, i, j, 0, 1, step);
    relax(k, i, j, 1, 1, D);
    relax(k, i, j, -1, 1, D);
  }
  // From a point's edge, not its middle: water anywhere in a neighbouring point is that much nearer.
  for (let k = 0; k < n; k++) if (d[k] > 0) d[k] = Math.max(0, d[k] - step / 2);
  return d;
}

/** What a province offers for living (its land points taken together), for its card. */
export interface ProvinceLiving {
  /** Mean temperature of its hottest and coldest seasons (°C), and its mean height (km). */
  hot: number;
  cold: number;
  heightKm: number;
  /** The rain in its wetter and drier seasons (rain index). */
  wetSeason: number;
  drySeason: number;
  /** A river or lake in it; or else how far the nearest fresh water is (km, from its nearest point). */
  fresh: boolean;
  freshKm: number;
  /** Share of it wet enough to live off the rain, and share within a short walk of fresh water. */
  rainFed: number;
  nearWater: number;
  coast: boolean;
}

export function provinceLiving(env: Env, cells: ArrayLike<number>): ProvinceLiving | null {
  let n = 0;
  const o: ProvinceLiving = { hot: 0, cold: 0, heightKm: 0, wetSeason: 0, drySeason: 0, fresh: false, freshKm: Infinity, rainFed: 0, nearWater: 0, coast: false };
  for (let q = 0; q < cells.length; q++) {
    const k = cells[q];
    if (!env.land[k]) continue;
    n++;
    o.hot += Math.max(env.temp[0][k], env.temp[1][k]);
    o.cold += Math.min(env.temp[0][k], env.temp[1][k]);
    o.heightKm += env.height?.[k] ?? 0;
    o.wetSeason += Math.max(env.rain?.[0][k] ?? 0, env.rain?.[1][k] ?? 0);
    o.drySeason += Math.min(env.rain?.[0][k] ?? 0, env.rain?.[1][k] ?? 0);
    if (env.fresh[k]) o.fresh = true;
    const fk = env.freshKm?.[k] ?? Infinity;
    o.freshKm = Math.min(o.freshKm, fk);
    if (rainFed(env, k)) o.rainFed++;
    if (env.fresh[k] || fk <= SHORT_WALK_KM) o.nearWater++;
    if (env.coast[k]) o.coast = true;
  }
  if (!n) return null;
  for (const f of ['hot', 'cold', 'heightKm', 'wetSeason', 'drySeason', 'rainFed', 'nearWater'] as const) o[f] /= n;
  return o;
}

/** A race's attraction over a province: the mean over its land points (off-limits points count 0), the share off limits, and why most often. */
export function provinceAttraction(env: Env, w: Wants, cells: ArrayLike<number>, score?: (k: number) => number): { score: number; off: number; why: string } | null {
  let n = 0;
  let sum = 0;
  let off = 0;
  const whys = new Map<string, number>();
  for (let q = 0; q < cells.length; q++) {
    const k = cells[q];
    if (!env.land[k]) continue;
    n++;
    const s = score ? score(k) : attraction(env, w, k).score;
    if (s < 0) {
      off++;
      const a = attraction(env, w, k);
      const why = a.off.startsWith('too harsh') ? a.off : !a.water ? 'no fresh water near, too dry to live off the rain' : a.off;
      whys.set(why, (whys.get(why) ?? 0) + 1);
    } else sum += s;
  }
  if (!n) return null;
  let why = '';
  let wc = 0;
  for (const [k, c] of whys) if (c > wc) [why, wc] = [k, c];
  return { score: sum / n, off: off / n, why };
}
