import { countiesOf, countyAt, type CountyMap } from '../core/counties';
import type { ProvinceMap } from '../core/provinces';
import type { Env } from './env';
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

/** Counties that share a border, by county (worked out once for each county map). */
const neighbourCache = new WeakMap<CountyMap, Set<number>[]>();
export function countyNeighbours(pm: ProvinceMap): Set<number>[] {
  const cm = countiesOf(pm);
  let out = neighbourCache.get(cm);
  if (out) return out;
  out = cm.counties.map(() => new Set<number>());
  const { w, h } = pm.grid;
  const L = cm.label;
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const a = L[j * w + i];
      if (a < 0) continue;
      const right = i + 1 < w ? L[j * w + i + 1] : pm.wrapKm ? L[j * w] : -1;
      const down = j + 1 < h ? L[(j + 1) * w + i] : -1;
      for (const b of [right, down])
        if (b >= 0 && b !== a) {
          out[a].add(b);
          out[b].add(a);
        }
    }
  neighbourCache.set(cm, out);
  return out;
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
    const c = countyAt(pm, st.x, st.y);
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
    const c = countyAt(pm, p.x, p.y);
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
