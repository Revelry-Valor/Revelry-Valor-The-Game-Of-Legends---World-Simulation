import { countiesOf, countyAt, type CountyMap, countyNear } from '../core/counties';
import type { Env } from './env';
import type { VillageSite } from './rural';
import type { Settlement, SimState } from './state';
import { tierOf } from './tiers';

/**
 * Room in a county (REDESIGN.md, "Counties", step 2). Every settlement and farm village stands on
 * one of its county's spots and takes room by its size: a hamlet or village (and a farm village)
 * 1, a market or large town 3, a city 6, a great city the whole county. New ones stand only on a
 * free spot of a county with room left; one growing into a bigger size takes the room it needs,
 * taking in the smallest of its neighbours there when the county is short (sim.ts makeRoom).
 */

/** Room a settlement of a tier takes (Infinity: the whole county). */
export const roomOfTier = (tier: number): number => (tier <= 1 ? 1 : tier <= 3 ? 3 : tier === 4 ? 6 : Infinity);

/** Who stands in a county: its farm villages and its settlements, the room they take, and the spots taken. */
export interface CountyUse {
  used: number;
  /** Indexes of its spots taken. */
  taken: Set<number>;
  sites: { key: string; site: VillageSite }[];
  towns: Settlement[];
}

/** The county map, where the simulation has its province map. */
export const countyMapOf = (env: Env): CountyMap | null => (env.pmap ? countiesOf(env.pmap) : null);

/** The spot of a county nearest a place (its index), of those not taken. */
function nearestSpot(cm: CountyMap, c: number, x: number, y: number, taken?: Set<number>): number {
  const s = cm.counties[c].spots;
  let best = -1;
  let bd = Infinity;
  for (let i = 0; i < s.length / 2; i++) {
    if (taken?.has(i)) continue;
    const d = (s[2 * i] - x) ** 2 + (s[2 * i + 1] - y) ** 2;
    if (d < bd) [bd, best] = [d, i];
  }
  return best;
}

/** Each county's use: who stands there, the room they take, and their spots (the nearest to each). */
export function countyUse(sim: SimState, env: Env): { cm: CountyMap; use: CountyUse[] } | null {
  const cm = countyMapOf(env);
  if (!cm || !env.pmap) return null;
  const use: CountyUse[] = cm.counties.map(() => ({ used: 0, taken: new Set(), sites: [], towns: [] }));
  const place = (x: number, y: number, room: number) => {
    const c = countyAt(env.pmap!, x, y);
    if (c < 0) return -1;
    const u = use[c];
    u.used += room === Infinity ? cm.counties[c].room : room;
    const s = nearestSpot(cm, c, x, y, u.taken);
    if (s >= 0) u.taken.add(s);
    return c;
  };
  for (const st of sim.settlements) {
    if (st.ruined || st.layer) continue;
    const c = place(st.x, st.y, roomOfTier(tierOf(st)));
    if (c >= 0) use[c].towns.push(st);
  }
  for (const [key, sites] of Object.entries(sim.sites ?? {})) for (const site of sites) {
    const c = place(site.x, site.y, 1);
    if (c >= 0) use[c].sites.push({ key, site });
  }
  return { cm, use };
}

/** The free spots of a province's counties with room left (each with its county), for new farm villages and settlements. */
export function freeSpots(sim: SimState, env: Env, p: number, u = countyUse(sim, env)): { x: number; y: number; county: number }[] {
  if (!u) return [];
  const out: { x: number; y: number; county: number }[] = [];
  for (const c of u.cm.byProvince[p] ?? []) {
    const county = u.cm.counties[c];
    const free = county.room - u.use[c].used;
    if (free < 1) continue;
    const spots: { x: number; y: number; county: number }[] = [];
    for (let i = 0; i < county.spots.length / 2; i++) if (!u.use[c].taken.has(i)) spots.push({ x: county.spots[2 * i], y: county.spots[2 * i + 1], county: c });
    out.push(...spots.slice(0, Math.floor(free)));
  }
  return out;
}

/**
 * Where a new settlement near a place stands: the nearest free spot of the county there (with room
 * for a village), or with `anyRoom` (the author's hand) the nearest spot of that county whatever
 * its room. Null where there is no county (or no room).
 */
export function spotFor(sim: SimState, env: Env, x: number, y: number, anyRoom = false): { x: number; y: number; county: number } | null {
  const u = countyUse(sim, env);
  if (!u || !env.pmap) return null;
  const c = countyNear(env.pmap, x, y);
  if (c < 0) return null;
  const county = u.cm.counties[c];
  if (!anyRoom && county.room - u.use[c].used < 1) return null;
  const i = nearestSpot(u.cm, c, x, y, anyRoom ? undefined : u.use[c].taken);
  return i < 0 ? null : { x: county.spots[2 * i], y: county.spots[2 * i + 1], county: c };
}

/**
 * The spot a settlement placed or moved by hand goes to: the nearest free spot of the county
 * there (spots held by other settlements and farm villages are taken; its own, if it is being
 * moved, is free), else the nearest spot whatever stands on it. Null where there is no county.
 */
export function spotNear(sim: SimState, env: Env, x: number, y: number, except?: Settlement): { x: number; y: number; county: number } | null {
  const u = countyUse(except ? { ...sim, settlements: sim.settlements.filter((q) => q !== except) } : sim, env);
  if (!u || !env.pmap) return null;
  const c = countyNear(env.pmap, x, y);
  if (c < 0) return null;
  const county = u.cm.counties[c];
  let i = nearestSpot(u.cm, c, x, y, u.use[c].taken);
  if (i < 0) i = nearestSpot(u.cm, c, x, y);
  return i < 0 ? null : { x: county.spots[2 * i], y: county.spots[2 * i + 1], county: c };
}

/**
 * Every county's spots (km), for choosing where a people's dawn city stands when placed
 * automatically. Empty without counties.
 */
export function allSpots(env: Env): { x: number; y: number }[] {
  const cm = countyMapOf(env);
  if (!cm) return [];
  const out: { x: number; y: number }[] = [];
  for (const c of cm.counties) for (let i = 0; i < c.spots.length / 2; i++) out.push({ x: c.spots[2 * i], y: c.spots[2 * i + 1] });
  return out;
}

/** What a settlement produces in a year, by resource id: what it made last month (twelve times over) and its harvest. */
export function settlementMakes(st: Settlement): Record<string, number> {
  const out: Record<string, number> = {};
  const e = st.economy;
  if (!e || st.ruined) return out;
  for (const [id, v] of Object.entries(e.made ?? {})) if (v > 0) out[id] = (out[id] ?? 0) + v * 12;
  if (e.harvest && e.cropId && e.harvest.units > 0) out[e.cropId] = (out[e.cropId] ?? 0) + e.harvest.units;
  return out;
}

/**
 * Resources by county (REDESIGN.md, "Counties", step 4): what each county's settlements produce
 * in a year, gathered together (each settlement keeps its own; the county holds the sum).
 */
export function countyProduction(sim: SimState, env: Env): Map<number, Record<string, number>> {
  const out = new Map<number, Record<string, number>>();
  if (!env.pmap) return out;
  for (const st of sim.settlements) {
    if (st.ruined || st.layer) continue;
    const c = countyNear(env.pmap, st.x, st.y);
    if (c < 0) continue;
    const sum = out.get(c) ?? {};
    for (const [id, v] of Object.entries(settlementMakes(st))) sum[id] = (sum[id] ?? 0) + v;
    out.set(c, sum);
  }
  return out;
}
