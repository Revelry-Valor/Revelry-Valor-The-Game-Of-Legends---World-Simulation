import type { Library } from '../core/library';
import { landCell, type Env } from './env';
import { resInfoOf } from './economy';
import type { Settlement, SimState } from './state';
import { knows } from './tech';
import { cellsAlong, routePlan } from './routes';
import { betterWays, findWay } from './roads';
export { knows };

/**
 * The travel network (REDESIGN.md 8.4h and the Phase 7 decisions, step 3).
 *
 * Trails grow from use: where people, herds and caravans walk often a trail forms, and it fades
 * when they stop. Past trails, a way has to be built: the builder must know how (a technology)
 * and have the resources, and must keep paying upkeep each year or the way falls back a tier.
 * Busy trade routes are improved by whichever end can. Trains need the whole way laid as railway,
 * and burn coal for each run.
 *
 * Realms build royal roads from their capital to their towns (nations.ts), but only over ways
 * already in use; traders find the ways (roads.ts). Bridges are a
 * nation's choice: where a settled realm that knows stone bridges builds a road over a river (to
 * shorten the way between its towns, to draw trade along a busy route, or as a pact's term of
 * shared roads between capitals). Elsewhere rivers are forded, slowly.
 */

export interface WayTier {
  tier: number;
  id: string;
  name: string;
  /** Technologies that let it be built (any one of them); none for a trail. */
  techs: string[];
  /** How much faster than open country. */
  speed: number;
  /** Resources to build a kilometre, by kind ('wood', 'stone', or a resource id). */
  build: Record<string, number>;
  /** Share of the building cost needed each year to keep it up. */
  upkeep: number;
  colour: string;
}

export const WAYS: WayTier[] = [
  { tier: 0, id: 'none', name: 'No way', techs: [], speed: 1, build: {}, upkeep: 0, colour: '' },
  { tier: 1, id: 'trail', name: 'Trail', techs: [], speed: 1.25, build: {}, upkeep: 0, colour: '#b08a5a' },
  { tier: 2, id: 'track', name: 'Cart track', techs: ['wheel'], speed: 1.5, build: { wood: 0.2 }, upkeep: 0.05, colour: '#8c5a2b' },
  { tier: 3, id: 'road', name: 'Paved road', techs: ['roads'], speed: 2, build: { stone: 1 }, upkeep: 0.05, colour: '#d8d4cc' },
  { tier: 4, id: 'rail', name: 'Railway', techs: ['railways', 'mana-rail'], speed: 6, build: { iron: 2, wood: 1, stone: 0.5 }, upkeep: 0.05, colour: '#1c1c1c' },
];
/** A stone bridge over a river. */
export const BRIDGE_COST: Record<string, number> = { stone: 8, wood: 2 };
/** Mana rail is laid with mana crystals in place of iron. */
const MANA_RAIL_BUILD: Record<string, number> = { 'mana-crystal': 0.2, stone: 0.5 };
/** Coal a train burns per 100 km of a run (each way). */
export const TRAIN_COAL_PER_100KM = 1;
/** Traffic (see SimState.traffic) at which a trail forms, and below which an unbuilt trail fades. */
const TRAIL_FORMS = 20;
const TRAIL_FADES = 4;
/** Ways built per year by a settlement along a route (points of the grid). */
const BUILD_PER_YEAR = 4;


/** The best way a settlement can build (1: trails only), and with which technology. */
export function bestWay(lib: Library, st: Settlement): { tier: number; tech: string } {
  for (let i = WAYS.length - 1; i >= 2; i--) {
    const tech = WAYS[i].techs.find((t) => knows(lib, st, t));
    if (tech) return { tier: i, tech };
  }
  return { tier: 1, tech: '' };
}

/** What building a tier costs per km (mana rail differs). */
export function buildCost(tier: number, tech = ''): Record<string, number> {
  if (tier === 4 && tech === 'mana-rail') return MANA_RAIL_BUILD;
  return WAYS[tier]?.build ?? {};
}

/**
 * Take resources of a kind ('wood' and 'stone' take any wood or stone) from a builder's stores and,
 * on the ledger, its county's: the builder's own first, then up to half of what each of the others
 * keeps. Returns what each gave, or null (nothing taken) if they haven't enough between them.
 */
export function payFrom(env: Env, builder: Settlement, others: Settlement[], cost: Record<string, number>): Map<Settlement, Record<string, number>> | null {
  const who = [builder, ...others.filter((q) => q !== builder && q.economy && !q.ruined && !q.besieged)];
  const pick = (S: Record<string, number>, kind: string) => Object.keys(S).filter((id) => (kind === 'wood' ? resInfoOf(env, id)?.category === 'Wood' : kind === 'stone' ? resInfoOf(env, id)?.category === 'Stone' : id === kind));
  const share = (q: Settlement) => (q === builder ? 1 : 0.5);
  for (const [kind, amount] of Object.entries(cost)) {
    let have = 0;
    for (const q of who) {
      const S = q.economy?.stores;
      if (S) have += pick(S, kind).reduce((n, id) => n + Math.max(0, S[id] ?? 0), 0) * share(q);
    }
    if (have < amount) return null;
  }
  const taken = new Map<Settlement, Record<string, number>>();
  for (const [kind, amount] of Object.entries(cost)) {
    let left = amount;
    for (const q of who) {
      const S = q.economy?.stores;
      if (!S || left <= 0) continue;
      for (const id of pick(S, kind)) {
        const take = Math.min(Math.max(0, S[id]) * share(q), left);
        if (take <= 0) continue;
        S[id] -= take;
        left -= take;
        const g = taken.get(q) ?? {};
        g[id] = (g[id] ?? 0) + take;
        taken.set(q, g);
        if (left <= 0) break;
      }
    }
  }
  return taken;
}
/** A builder pays for works: from its county on the ledger (its lord or the crown buying the materials), else from its own stores. */
function pay(c: WaysContext, st: Settlement, cost: Record<string, number>, royal = false): boolean {
  if (!st.economy) return false;
  const taken = payFrom(c.env, st, c.county?.(st) ?? [], cost);
  if (!taken) return false;
  c.paid?.(st, taken, royal);
  return true;
}
const scale = (c: Record<string, number>, f: number) => Object.fromEntries(Object.entries(c).map(([k, v]) => [k, v * f]));

/**
 * The points of the grid on the way between two places, from a to b (land only). With provinces
 * the way runs province to province through their middles (routes.ts), round mountains and rough
 * ground and over rivers where it must; without, straight.
 */
export function pathCells(env: Env, ax: number, ay: number, bx: number, by: number, cellAt: (x: number, y: number) => number): number[] {
  if (env.prov.real) return cellsAlong(env, routePlan(env, ax, ay, bx, by).pts);
  let dx = bx - ax;
  if (env.wrapKm && Math.abs(dx) > env.wrapKm / 2) dx -= Math.sign(dx) * env.wrapKm;
  const dy = by - ay;
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / (env.step * 0.5)));
  const out: number[] = [];
  for (let i = 0; i <= n; i++) {
    const k = cellAt(ax + (dx * i) / n, ay + (dy * i) / n);
    if (k >= 0 && env.land[k] && out[out.length - 1] !== k) out.push(k);
  }
  return out;
}

/** Travel is this much slower over a river with no bridge (fording, or finding a boat). */
export const FORD_SLOW = 3;

/** How much faster than open country travel is along a path (the average over its points); rivers without a bridge slow it. */
export function pathSpeed(sim: SimState, cells: number[], fresh?: Uint8Array): number {
  if (!cells.length) return 1;
  // Time adds up per point: the harmonic mean.
  let t = 0;
  for (let i = 0; i < cells.length; i++) t += (fresh && crossing(cells, i, fresh) && !sim.bridge?.[cells[i]] ? FORD_SLOW : 1) / WAYS[sim.way[cells[i]]].speed;
  return cells.length / t;
}
/** Where a path comes onto a river (the point it must cross at); walking on along the bank is not a crossing. */
export const crossing = (cells: number[], i: number, fresh: Uint8Array) => !!fresh[cells[i]] && (i === 0 || !fresh[cells[i - 1]]);
/** Is the whole path railway (a train can run)? */
export const allRail = (sim: SimState, cells: number[]) => cells.length > 0 && cells.every((k) => sim.way[k] >= 4);

export interface WaysContext {
  sim: SimState;
  env: Env;
  lib: Library;
  cellAt: (x: number, y: number) => number;
  log: (text: string, x?: number, y?: number) => void;
  /** Roads a realm's capital builds to its towns this year, and toward a pact partner's capital (from, to: settlement ids). */
  royalRoads?: [number, number][];
  /** May this settlement's realm build bridges (a settled realm, not clans and tribes)? */
  bridges?: (st: Settlement) => boolean;
  /** On the ledger: the settlements of a builder's county (materials come from all of them), and the works paid for (court.ts `payWorks`). */
  county?: (st: Settlement) => Settlement[];
  paid?: (st: Settlement, taken: Map<Settlement, Record<string, number>>, royal: boolean) => void;
  /** County roads to make where busy (countyroads.ts): from a seat out to its settlements, and each seat's half of the way to its neighbours. */
  countyRoads?: { from: Settlement; to: Settlement; cells: number[]; half: boolean }[];
  /** The way between two settlements over the spot network (countyroads.ts `spotWay`), where there is one. */
  way?: (a: Settlement, b: Settlement) => number[] | null;
}

/** Share of a county road's way that must be worn into a trail before its lord makes it a road. */
export const COUNTY_ROAD_BUSY = 0.6;

/** Each year: trails form and fade with use; keepers pay upkeep or their ways fall back; busy routes are improved. */
export function waysYear(c: WaysContext): void {
  const { sim, env, lib } = c;
  // Trails from use.
  for (let k = 0; k < env.n; k++) {
    if (!env.land[k]) continue;
    if (sim.way[k] === 0 && sim.traffic[k] >= TRAIL_FORMS) sim.way[k] = 1;
    else if (sim.way[k] === 1 && sim.traffic[k] < TRAIL_FADES) sim.way[k] = 0;
  }
  // Upkeep, by keeper. A built way nobody uses any more is not kept up: it falls back a tier a
  // year (an old road left when traffic moved to a better one fades away).
  const owed = new Map<number, { cost: Record<string, number>; cells: number[] }>();
  for (let k = 0; k < env.n; k++) {
    const t = sim.way[k];
    if (t < 2) continue;
    if (sim.traffic[k] < TRAIL_FADES) {
      sim.way[k] = t - 1;
      if (sim.way[k] < 2) sim.wayKeeper[k] = -1;
      continue;
    }
    const keeper = sim.wayKeeper[k];
    const o = owed.get(keeper) ?? { cost: {}, cells: [] };
    const st = sim.settlements.find((q) => q.id === keeper);
    const tech = st ? bestWay(lib, st).tech : '';
    for (const [kind, v] of Object.entries(buildCost(t, tech))) o.cost[kind] = (o.cost[kind] ?? 0) + v * env.step * WAYS[t].upkeep;
    o.cells.push(k);
    owed.set(keeper, o);
  }
  for (const [keeper, o] of owed) {
    const st = sim.settlements.find((q) => q.id === keeper && !q.ruined);
    if (st && pay(c, st, o.cost)) continue;
    // Unkept: every way it kept falls back a tier (to a trail if still walked).
    for (const k of o.cells) {
      sim.way[k] = Math.max(sim.traffic[k] >= TRAIL_FADES ? 1 : 0, sim.way[k] - 1);
      if (sim.way[k] < 2) sim.wayKeeper[k] = -1;
    }
    if (st) c.log(`The ways ${st.name} keeps are falling into disrepair: it lacks the ${Object.keys(o.cost).join(', ')} to keep them up.`, st.x, st.y);
  }
  // Builders keep back next year's materials: a year's building on each busy route, and upkeep.
  for (const st of sim.settlements) {
    if (!st.economy) continue;
    const best = bestWay(lib, st);
    const reserve: Record<string, number> = {};
    const add = (cost: Record<string, number>, f: number) => {
      for (const [kind, v] of Object.entries(cost)) reserve[kind] = (reserve[kind] ?? 0) + v * f;
    };
    if (best.tier >= 2 && (sim.routes.some((r) => r.a === st.id || r.b === st.id) || c.royalRoads?.some((r) => r[0] === st.id))) add(buildCost(best.tier, best.tech), env.step * BUILD_PER_YEAR);
    const mine = owed.get(st.id);
    if (mine) add(mine.cost, 1);
    st.economy.reserve = reserve;
  }
  // Better ways: a route whose traders have found a much quicker way now takes it (roads.ts).
  const at = (id: number) => {
    const st = sim.settlements.find((q) => q.id === id && !q.ruined);
    return st ? landCell(env, st.x, st.y) : -1;
  };
  for (const r of betterWays(sim, env, at)) {
    const a = sim.settlements.find((q) => q.id === r.a);
    const b = sim.settlements.find((q) => q.id === r.b);
    if (a && b && r.trips >= 5) c.log(`Traders between ${a.name} and ${b.name} found a better way; the old one will fade.`, a.x, a.y);
  }
  // Busy routes are improved by whichever end can, along the way their traders take.
  for (const r of sim.routes) {
    const yearTrips = r.trips - (r.mark ?? 0);
    r.mark = r.trips;
    if (yearTrips < 2) continue;
    const a = sim.settlements.find((q) => q.id === r.a && !q.ruined);
    const b = sim.settlements.find((q) => q.id === r.b && !q.ruined);
    if (!a || !b) continue;
    buildToward(c, a, b, '', r.path);
    buildToward(c, b, a, '', r.path);
  }
  // Royal roads: a realm's capital ties its towns to it (nations.ts).
  for (const [from, to] of c.royalRoads ?? []) {
    const a = sim.settlements.find((q) => q.id === from && !q.ruined);
    const b = sim.settlements.find((q) => q.id === to && !q.ruined);
    if (a && b) buildToward(c, a, b, 'royal ');
  }
  // County roads: where the county's paths have worn into trails along most of the way, its seat
  // makes them the best way it can (out to its settlements, and its half toward each neighbour).
  for (const r of c.countyRoads ?? []) {
    if (r.from.ruined || r.to.ruined || r.from.besieged) continue;
    const cells = r.half ? r.cells.slice(0, Math.ceil(r.cells.length / 2)) : r.cells;
    if (!cells.length || cells.filter((k) => sim.way[k] >= 1).length < cells.length * COUNTY_ROAD_BUSY) continue;
    buildToward(c, r.from, r.to, 'county ', cells, r.half);
  }
}

/**
 * A year's building on the way from one settlement toward another, at the best tier it can build
 * and pay for: along the way traders take (or the easiest way, roads.ts), and only where it is
 * already in use (a worn trail at least). Nobody builds a road nobody walks.
 */
function buildToward(c: WaysContext, from: Settlement, to: Settlement, kind = '', path?: number[], half = false): void {
  const royal = kind === 'royal ';
  const { sim, env, lib } = c;
  const best = bestWay(lib, from);
  if (best.tier < 2) return;
  const fk = landCell(env, from.x, from.y);
  const tk = landCell(env, to.x, to.y);
  let cells = path && path.length > 1 ? (path[0] === fk ? path : path[path.length - 1] === fk ? [...path].reverse() : path) : (c.way?.(from, to) ?? findWay(sim, env, fk, tk)?.cells) ?? [];
  if (!cells.length) cells = pathCells(env, from.x, from.y, to.x, to.y, c.cellAt);
  let built = 0;
  for (let i = 0; i < cells.length; i++) {
    const k = cells[i];
    if (built >= BUILD_PER_YEAR) break;
    if (sim.way[k] < 1) continue;
    if (sim.way[k] >= best.tier) {
      // An old road over an unbridged river: bridge it when it can.
      if (crossing(cells, i, env.fresh) && !sim.bridge?.[k] && c.bridges?.(from) && knows(lib, from, 'bridges') && pay(c, from, BRIDGE_COST, royal)) {
        (sim.bridge ??= new Uint8Array(env.n))[k] = 1;
        built++;
        c.log(`${from.name} built a bridge on the way to ${to.name}.`, from.x, from.y);
      }
      continue;
    }
    if (!pay(c, from, scale(buildCost(best.tier, best.tech), env.step), royal)) break;
    const first = !cells.some((q) => sim.way[q] >= best.tier);
    sim.way[k] = best.tier;
    sim.wayKeeper[k] = from.id;
    built++;
    // A river on the way: a realm that knows how bridges it (to shorten the way between its towns, draw trade, or as a pact's term).
    if (crossing(cells, i, env.fresh) && !sim.bridge?.[k] && c.bridges?.(from) && knows(lib, from, 'bridges') && pay(c, from, BRIDGE_COST, royal)) {
      (sim.bridge ??= new Uint8Array(env.n))[k] = 1;
      c.log(`${from.name} built a bridge on the way to ${to.name}.`, from.x, from.y);
    }
    if (first) c.log(`${from.name} began ${best.tier === 4 ? `a ${kind}railway` : `a ${kind}${WAYS[best.tier].name.toLowerCase()}`} toward ${to.name}.`, from.x, from.y);
  }
  if (built && !half && cells.every((q) => sim.way[q] >= best.tier || !env.land[q])) c.log(`The ${kind}${WAYS[best.tier].name.toLowerCase()} between ${from.name} and ${to.name} is finished.`, to.x, to.y);
}
