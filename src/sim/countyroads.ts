import { countyNear } from '../core/counties';
import { countyNeighbours, netRoute, nodeNear, spotNet, type SpotNet } from '../core/spotnet';
import { landCell, type Env } from './env';
import { findWay, straightCells } from './roads';
import { countyKey } from './ledger';
import type { WalkPlace } from './roads';
import type { Settlement, SimState } from './state';

/**
 * Roads within and between counties (REDESIGN.md, "The county economy", stage 6).
 *
 * With counties, the walking network follows them: every settlement and farm village walks to its
 * county's seat (its main settlement), and the seats of neighbouring counties walk to one another.
 * The paths wear the land as village paths did (trails form where they are busiest), and traders
 * go by them. Where a county's paths have worn into trails, its lord has them made into the best
 * way they know: from the seat out to the county's settlements, and their half of the way toward
 * each neighbouring seat (ways.ts), paid for on the ledger.
 */

/** Farthest a place walks to its county's seat, and a seat to a neighbouring seat (km). */
export const TO_SEAT_KM = 60;
export const SEAT_TO_SEAT_KM = 100;

export { countyNeighbours };

/** Each link's way over the land (climate points), worked out once and kept (the network never changes). */
const edgeWays = new WeakMap<Env, Map<number, number[]>>();
/** The points a link of the spot network runs over: straight for a short link, over the easiest ground for a long one. */
export function edgeWay(sim: SimState, env: Env, net: SpotNet, e: number): number[] {
  let m = edgeWays.get(env);
  if (!m) edgeWays.set(env, (m = new Map()));
  const hit = m.get(e);
  if (hit) return hit;
  const [a, b] = [net.a[e], net.b[e]];
  const cellAt = (x: number, y: number) => landCell(env, x, y);
  let cells: number[] = [];
  const along = net.along.get(e);
  if (along) {
    // By boat: down the river's own line.
    for (let q = 2; q < along.length; q += 2) for (const k of straightCells(env, along[q - 2], along[q - 1], along[q], along[q + 1], cellAt)) if (k >= 0 && cells[cells.length - 1] !== k) cells.push(k);
    m.set(e, cells);
    return cells;
  }
  if (net.len[e] > env.step * 3) cells = findWay(sim, env, cellAt(net.x[a], net.y[a]), cellAt(net.x[b], net.y[b]))?.cells ?? [];
  if (!cells.length) cells = straightCells(env, net.x[a], net.y[a], net.x[b], net.y[b], cellAt);
  m.set(e, cells);
  return cells;
}

/**
 * The way between two places over the spot network (REDESIGN.md, "Rivers, counties, spots, paths
 * and traders", step 3): from the spot nearest the one to the spot nearest the other, link by link,
 * as climate points from the first place to the second. Null without a province map, or where no
 * link joins them.
 */
export function spotWay(sim: SimState, env: Env, ax: number, ay: number, bx: number, by: number): number[] | null {
  return spotVoyage(sim, env, ax, ay, bx, by, false)?.path ?? null;
}

/**
 * The way between two places over the spot network, by boat along the rivers too where `boats`
 * (REDESIGN.md, "River routes"): its climate points, and for each step from one to the next, 0 over
 * land, +1 by boat downstream, −1 by boat upstream (going from the first place to the second).
 */
export function spotVoyage(sim: SimState, env: Env, ax: number, ay: number, bx: number, by: number, boats: boolean): { path: number[]; boat: number[] } | null {
  const pm = env.pmap;
  if (!pm) return null;
  const net = spotNet(pm);
  const na = nodeNear(pm, net, ax, ay, countyNear(pm, ax, ay));
  const nb = nodeNear(pm, net, bx, by, countyNear(pm, bx, by));
  const route = netRoute(net, na, nb, boats);
  if (!route) return null;
  const out: number[] = [];
  const boat: number[] = [];
  const add = (cells: number[], mode: number) => {
    for (const k of cells)
      if (k >= 0 && out[out.length - 1] !== k) {
        if (out.length) boat.push(mode);
        out.push(k);
      }
  };
  add([landCell(env, ax, ay)], 0);
  let at = na;
  for (const e of route) {
    const cells = edgeWay(sim, env, net, e);
    const fwd = net.a[e] === at;
    add(fwd ? cells : [...cells].reverse(), net.boat[e] * (fwd ? 1 : -1));
    at = fwd ? net.b[e] : net.a[e];
  }
  add([landCell(env, bx, by)], 0);
  return { path: out, boat };
}

/**
 * Each county's seat: the seat of its title (court.ts), else its market on the road (ledger.ts),
 * else its biggest settlement. Only counties with a settlement standing have one.
 */
export function countySeats(sim: SimState, env: Env): Map<number, Settlement> {
  const out = new Map<number, Settlement>();
  if (!env.pmap) return out;
  const pm = env.pmap;
  const byCounty = new Map<number, Settlement[]>();
  for (const st of sim.settlements) {
    if (st.ruined || st.layer || st.partOf !== undefined) continue;
    const c = countyNear(pm, st.x, st.y);
    if (c < 0) continue;
    (byCounty.get(c) ?? byCounty.set(c, []).get(c)!).push(st);
  }
  for (const [c, towns] of byCounty) {
    const key = countyKey(env, c);
    const bySeat = sim.titles?.[`c:${key}`]?.seat;
    const gate = sim.ledger?.[key]?.gate;
    const seat = towns.find((t) => t.id === bySeat) ?? towns.find((t) => t.id === gate) ?? towns.reduce((b, t) => (t.pop > b.pop ? t : b));
    out.set(c, seat);
  }
  return out;
}

/**
 * The county walking network's links (pairs of indices into `places`): each place to its county's
 * seat (a county with no settlement walks to its biggest farm village), and the seats of
 * neighbouring counties to one another.
 */
export function countyWalkLinks(sim: SimState, env: Env, places: WalkPlace[], dist: (ax: number, ay: number, bx: number, by: number) => number): [number, number][] {
  if (!env.pmap) return [];
  const pm = env.pmap;
  const seats = countySeats(sim, env);
  const index = new Map(places.map((p, i) => [p.key, i]));
  const byCounty = new Map<number, number[]>();
  places.forEach((p, i) => {
    const c = countyNear(pm, p.x, p.y);
    if (c >= 0) (byCounty.get(c) ?? byCounty.set(c, []).get(c)!).push(i);
  });
  const hub = new Map<number, number>();
  for (const [c, members] of byCounty) {
    const s = seats.get(c);
    const i = s ? index.get(`s${s.id}`) : undefined;
    hub.set(c, i ?? members.reduce((b, m) => (places[m].pop > places[b].pop ? m : b)));
  }
  const out: [number, number][] = [];
  const seen = new Set<string>();
  const add = (i: number, j: number) => {
    if (i === j) return;
    const k = i < j ? `${i},${j}` : `${j},${i}`;
    if (seen.has(k)) return;
    seen.add(k);
    out.push(i < j ? [i, j] : [j, i]);
  };
  const d = (i: number, j: number) => dist(places[i].x, places[i].y, places[j].x, places[j].y);
  for (const [c, members] of byCounty) {
    const h = hub.get(c)!;
    for (const m of members) if (m !== h && d(m, h) <= TO_SEAT_KM) add(m, h);
  }
  const nb = countyNeighbours(pm);
  for (const [c, h] of hub)
    for (const o of nb[c] ?? []) {
      const ho = hub.get(o);
      if (ho !== undefined && d(h, ho) <= SEAT_TO_SEAT_KM) add(h, ho);
    }
  return out;
}

/** A county road to be made: from a seat out to one of its settlements, or its half of the way to a neighbouring seat. */
export interface CountyRoad {
  from: Settlement;
  to: Settlement;
  cells: number[];
  half: boolean;
}

/** The county roads to look at this year, from the county walking network's paths between settlements. */
export function countyRoads(sim: SimState, env: Env, paths: { a: WalkPlace; b: WalkPlace; cells: number[] }[]): CountyRoad[] {
  if (!env.pmap) return [];
  const seats = countySeats(sim, env);
  const seatIds = new Set([...seats.values()].map((s) => s.id));
  const byId = new Map(sim.settlements.map((q) => [q.id, q]));
  const st = (key: string) => (key.startsWith('s') ? byId.get(Number(key.slice(1))) : undefined);
  const out: CountyRoad[] = [];
  for (const p of paths) {
    const a = st(p.a.key);
    const b = st(p.b.key);
    if (!a || !b || !p.cells.length) continue;
    const aSeat = seatIds.has(a.id);
    const bSeat = seatIds.has(b.id);
    if (aSeat && bSeat) {
      // Between counties: each seat makes its half.
      out.push({ from: a, to: b, cells: p.cells, half: true }, { from: b, to: a, cells: [...p.cells].reverse(), half: true });
    } else if (aSeat || bSeat) {
      // Within a county: the seat makes the way out to its settlement.
      out.push(aSeat ? { from: a, to: b, cells: p.cells, half: false } : { from: b, to: a, cells: [...p.cells].reverse(), half: false });
    }
  }
  return out;
}
