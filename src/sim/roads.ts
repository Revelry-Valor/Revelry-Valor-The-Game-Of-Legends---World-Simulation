import { landCell, type Env } from './env';
import type { Route, SimState } from './state';
import { FORD_SLOW, WAYS } from './ways';

/**
 * Roads (REDESIGN.md 8.0, step 4): how traders find their ways, and how the ways become roads.
 *
 * - A trader going somewhere new takes the easiest way across the land, point to point over the
 *   grid: slopes, forest, marsh and fords cost more; peaks and water can't be walked. So routes
 *   follow the terrain, never a straight line.
 * - Worn ways are quicker, and so cheaper: a trader follows the trails and roads that are already
 *   there as far as they help, then breaks off onto a new path. Over time the branches make a
 *   network.
 * - The first few trips between two places try somewhat different ways (each trader judging the
 *   land a little differently); the best found is kept, and from then on everyone goes that way.
 * - Once a year each route's way is checked against the best way now (new roads, bridges): when
 *   one is much better, traffic moves to it, and the old way fades as it goes unused.
 */

/** Trips that try a way of their own before a route's way is settled. */
export const SCOUT_TRIPS = 3;
/** A new way must be this much quicker to replace a settled route's way. */
export const BETTER = 0.85;

/** How hard the ground at a point is to cross, per km (Infinity: not at all). */
export function groundCost(env: Env, k: number): number {
  if (k < 0 || !env.land[k]) return Infinity;
  const relief = [1, 1.4, 1.8, 3, Infinity][env.mzone[k]] ?? Infinity;
  const c = env.cover[k];
  // forest, jungle, grassland, tundra, marsh, dunes, badlands, saltflats, glacier, beach, savanna, scrub, taiga, steppe, rockdesert
  const cover = [1.3, 1.5, 1, 1.1, 1.7, 1.4, 1.3, 1, 1.6, 1, 1, 1.1, 1.3, 1, 1.2][c] ?? 1;
  return relief * cover;
}

const dxOn = (env: Env, dx: number) => (env.wrapKm && Math.abs(dx) > env.wrapKm / 2 ? dx - Math.sign(dx) * env.wrapKm : dx);

/** A hash in [0, 1) of a point and a seed (the same each time: no draw on the simulation's dice). */
const hash = (k: number, seed: number) => {
  let x = (k * 374761393 + seed * 668265263) | 0;
  x = Math.imul(x ^ (x >>> 13), 1274126177);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
};

/** What one step from point a to its neighbour b costs (days-ish: km over speed, rough ground dearer). */
export function stepCost(sim: SimState, env: Env, a: number, b: number, d?: number): number {
  d ??= stepKm(env, a, b);
  const g = (groundCost(env, a) + groundCost(env, b)) / 2;
  if (!Number.isFinite(g)) return Infinity;
  // On a way the ground matters much less: it was cleared and levelled.
  const tier = Math.min(sim.way[a], sim.way[b]);
  const ground = tier >= 2 ? 1 + (g - 1) * 0.3 : tier === 1 ? 1 + (g - 1) * 0.7 : g;
  let c = (d * ground) / WAYS[tier].speed;
  // Coming onto a river without a bridge: a ford.
  if (env.fresh[b] && !env.fresh[a] && !sim.bridge?.[b]) c += (d * (FORD_SLOW - 1)) / 2;
  return c;
}

export interface WayFound {
  cells: number[];
  /** What it costs to go that way now (without any trader's own judgement). */
  cost: number;
}

/**
 * The easiest way from one point to another over the land (A*, eight neighbours). `judge` (0–1)
 * makes each point look up to that much dearer or cheaper, differently for each `seed`: a
 * trader's own reading of the land. Null when there is no way.
 */
export function findWay(sim: SimState, env: Env, from: number, to: number, judge = 0, seed = 0): WayFound | null {
  if (from < 0 || to < 0 || !env.land[from] || !env.land[to]) return null;
  if (from === to) return { cells: [from], cost: 0 };
  const { w, h, n, step } = env;
  const wrap = env.wrapKm > 0;
  let fastest = 1;
  for (let k = 0; k < n; k++) if (sim.way[k] > 0 && WAYS[sim.way[k]].speed > fastest) fastest = WAYS[sim.way[k]].speed;
  const tx = to % w;
  const ty = (to / w) | 0;
  const hOf = (k: number) => {
    let dx = Math.abs((k % w) - tx);
    if (wrap) dx = Math.min(dx, w - dx);
    const dy = Math.abs(((k / w) | 0) - ty);
    return (Math.hypot(dx, dy) * step) / fastest;
  };
  const g = new Float64Array(n).fill(Infinity);
  const came = new Int32Array(n).fill(-1);
  const done = new Uint8Array(n);
  g[from] = 0;
  // A binary heap of points by f.
  const hk: number[] = [];
  const hf: number[] = [];
  const push = (k: number, f: number) => {
    hk.push(k);
    hf.push(f);
    let i = hk.length - 1;
    while (i > 0) {
      const u = (i - 1) >> 1;
      if (hf[u] <= hf[i]) break;
      [hk[u], hk[i]] = [hk[i], hk[u]];
      [hf[u], hf[i]] = [hf[i], hf[u]];
      i = u;
    }
  };
  const pop = () => {
    const top = hk[0];
    const lk = hk.pop()!;
    const lf = hf.pop()!;
    if (hk.length) {
      hk[0] = lk;
      hf[0] = lf;
      let i = 0;
      for (;;) {
        const a = 2 * i + 1;
        const b = a + 1;
        let m = i;
        if (a < hk.length && hf[a] < hf[m]) m = a;
        if (b < hk.length && hf[b] < hf[m]) m = b;
        if (m === i) break;
        [hk[m], hk[i]] = [hk[i], hk[m]];
        [hf[m], hf[i]] = [hf[i], hf[m]];
        i = m;
      }
    }
    return top;
  };
  push(from, hOf(from));
  const D = Math.SQRT2 * step;
  while (hk.length) {
    const k = pop();
    if (done[k]) continue;
    if (k === to) break;
    done[k] = 1;
    const i = k % w;
    const j = (k / w) | 0;
    for (let dj = -1; dj <= 1; dj++) {
      const nj = j + dj;
      if (nj < 0 || nj >= h) continue;
      for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        let ni = i + di;
        if (ni < 0 || ni >= w) {
          if (!wrap) continue;
          ni = (ni + w) % w;
        }
        const m = nj * w + ni;
        if (done[m] || !env.land[m]) continue;
        let c = stepCost(sim, env, k, m, di && dj ? D : step);
        if (!Number.isFinite(c)) continue;
        if (judge) c *= 1 + judge * (hash(m, seed) * 2 - 1);
        const gm = g[k] + c;
        if (gm < g[m]) {
          g[m] = gm;
          came[m] = k;
          push(m, gm + hOf(m));
        }
      }
    }
  }
  if (came[to] < 0) return null;
  const cells = [to];
  for (let k = to; k !== from; ) {
    k = came[k];
    cells.push(k);
  }
  cells.reverse();
  return { cells, cost: wayCost(sim, env, cells) };
}

/** How far apart two neighbouring points are (km). */
export function stepKm(env: Env, a: number, b: number): number {
  const di = dxOn(env, ((b % env.w) - (a % env.w)) * env.step);
  const dj = (((b / env.w) | 0) - ((a / env.w) | 0)) * env.step;
  return Math.hypot(di, dj);
}

/** What going along a way costs now. */
export function wayCost(sim: SimState, env: Env, cells: number[]): number {
  let c = 0;
  for (let i = 1; i < cells.length; i++) c += stepCost(sim, env, cells[i - 1], cells[i]);
  return c;
}

/** Whether a way is still walkable (nothing on it has become water or impassable). */
export const walkable = (env: Env, cells: number[]) => cells.every((k) => Number.isFinite(groundCost(env, k)));

/**
 * The way a trader takes between two settlements' points (from a to b). On a route still being
 * scouted, the trader tries a way of its own; a better one found becomes the route's way.
 */
export function traderWay(sim: SimState, env: Env, route: Route | undefined, from: number, to: number, fromKey?: string, toKey?: string): number[] | null {
  // Along the walking network, from place to place (traders keep to the paths and roads).
  if (fromKey && toKey) {
    const net = networkWay(sim, env, fromKey, toKey);
    if (net && net.cells[0] === from && net.cells[net.cells.length - 1] === to) {
      if (route) {
        const kept = route.path && walkable(env, route.path) ? (route.path[0] === from ? route.path : [...route.path].reverse()) : null;
        // A way already settled stays until the network's is clearly better (betterWays).
        if (kept && (route.scouted ?? 0) >= SCOUT_TRIPS && kept[0] === from && kept[kept.length - 1] === to && wayCost(sim, env, kept) * BETTER <= net.cost) return kept;
        route.path = net.cells;
        route.scouted = SCOUT_TRIPS;
      }
      return net.cells;
    }
  }
  // A route's way is kept in either direction.
  const orient = (cells: number[]) => (cells[0] === from ? cells : [...cells].reverse());
  let known = route?.path && walkable(env, route.path) ? orient(route.path) : null;
  if (known && (known[0] !== from || known[known.length - 1] !== to)) known = null;
  const tries = route?.scouted ?? 0;
  if (known && tries >= SCOUT_TRIPS) return known;
  const seed = (route ? route.a * 7919 + route.b * 104729 : from * 31 + to * 17) + tries * 977;
  const found = findWay(sim, env, from, to, 0.5, seed);
  if (route) route.scouted = tries + 1;
  if (!found) return known;
  if (known && wayCost(sim, env, known) <= found.cost) return known;
  if (route) route.path = found.cells;
  return found.cells;
}

/**
 * Once a year: each settled route's way against the best way now. Returns the routes whose way
 * changed (traffic moves to the new way; the old one fades as it goes unused).
 */
export function betterWays(sim: SimState, env: Env, cellOfSettlement: (id: number) => number): Route[] {
  const changed: Route[] = [];
  for (const r of sim.routes) {
    if (!r.path || (r.scouted ?? 0) < SCOUT_TRIPS) continue;
    const from = r.path[0];
    const to = r.path[r.path.length - 1];
    if (cellOfSettlement(r.a) < 0 || cellOfSettlement(r.b) < 0) continue;
    const now = walkable(env, r.path) ? wayCost(sim, env, r.path) : Infinity;
    // Along the walking network where both ends are on it, else the easiest way over the land.
    const onNet = networkWay(sim, env, `s${r.a}`, `s${r.b}`);
    const netBest = onNet && (onNet.cells[0] === from ? onNet : { ...onNet, cells: [...onNet.cells].reverse() });
    const best = netBest && netBest.cells[0] === from && netBest.cells[netBest.cells.length - 1] === to ? netBest : findWay(sim, env, from, to);
    if (!best || best.cost >= now * BETTER) continue;
    r.path = best.cells;
    changed.push(r);
  }
  return changed;
}

/** The points on a straight line between two places (a village path: short and direct). */
export function straightCells(env: Env, ax: number, ay: number, bx: number, by: number, cellAt: (x: number, y: number) => number): number[] {
  const dx = dxOn(env, bx - ax);
  const dy = by - ay;
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / (env.step * 0.5)));
  const out: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const k = cellAt(ax + (dx * i) / steps, ay + (dy * i) / steps);
    if (k >= 0 && env.land[k] && out[out.length - 1] !== k) out.push(k);
  }
  return out;
}

/** A way via another place this much longer than straight there (at most) is "on the way": no path of its own is needed. */
export const DETOUR = 1.25;
/** Each place is weighed against its nearest few within reach (a path past them would have one on the way). */
const NEAREST = 12;
/** Traffic a year a walking path wears on each point it crosses, for two places of 150 people (more for bigger, up to twice; a trail forms at about 20). */
export const PATH_WEAR = 5;

/**
 * Which places get a walking path between them (village paths): each place to those within a
 * day's walk, but not to one it already reaches by way of another on the way there. A path from
 * A to B is left out when some C is nearer to both than they are to each other and going by C is
 * barely longer (DETOUR): the path runs A to C, and C to B. A place with neighbours spread all
 * round it gets a path to each. Each place is weighed against its nearest NEAREST within reach.
 * Returns pairs of indices into `pts`.
 */
export function walkingLinks(pts: { x: number; y: number }[], range: number, dist: (ax: number, ay: number, bx: number, by: number) => number): [number, number][] {
  const n = pts.length;
  // Buckets a day's walk across, so only places near each other are compared.
  const key = (x: number, y: number) => `${Math.floor(x / range)},${Math.floor(y / range)}`;
  const buckets = new Map<string, number[]>();
  pts.forEach((p, i) => {
    const k = key(p.x, p.y);
    const b = buckets.get(k);
    if (b) b.push(i);
    else buckets.set(k, [i]);
  });
  const near: number[][] = pts.map((p, i) => {
    const bx = Math.floor(p.x / range);
    const by = Math.floor(p.y / range);
    const out: [number, number][] = [];
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const j of buckets.get(`${bx + dx},${by + dy}`) ?? []) {
      if (j === i) continue;
      const d = dist(p.x, p.y, pts[j].x, pts[j].y);
      if (d <= range) out.push([j, d]);
    }
    return out.sort((a, b) => a[1] - b[1]).slice(0, NEAREST).map((q) => q[0]);
  });
  const d = (i: number, j: number) => dist(pts[i].x, pts[i].y, pts[j].x, pts[j].y);
  const out: [number, number][] = [];
  const seen = new Set<number>();
  for (let i = 0; i < n; i++) {
    for (const j of near[i]) {
      const pair = Math.min(i, j) * n + Math.max(i, j);
      if (seen.has(pair)) continue;
      seen.add(pair);
      const ab = d(i, j);
      let via = false;
      for (const c of new Set([...near[i], ...near[j]])) {
        if (c === i || c === j) continue;
        const ac = d(i, c);
        if (ac >= ab) continue;
        const cb = d(c, j);
        if (cb < ab && ac + cb <= ab * DETOUR) {
          via = true;
          break;
        }
      }
      if (!via) out.push([Math.min(i, j), Math.max(i, j)]);
    }
  }
  return out;
}

/** A place on the walking network: a settlement or a farm village. */
export interface WalkPlace {
  key: string;
  x: number;
  y: number;
  pop: number;
}
/** A walking path between two places, with the points of the grid it wears. */
export interface WalkPath {
  a: WalkPlace;
  b: WalkPlace;
  cells: number[];
}

/** The places on the walking network: settlements (on the surface, standing) and farm villages. */
export function walkPlaces(sim: SimState): WalkPlace[] {
  const out: WalkPlace[] = sim.settlements.filter((s) => !s.ruined && !s.layer).map((s) => ({ key: `s${s.id}`, x: s.x, y: s.y, pop: s.pop }));
  for (const [pid, sites] of Object.entries(sim.sites ?? {})) for (const v of sites) out.push({ key: `v${pid}:${v.id}`, x: v.x, y: v.y, pop: v.pop });
  return out;
}

/** The walking network's links (no wear): for drawing. */
export function walkingNetwork(sim: SimState, range: number, dist: (ax: number, ay: number, bx: number, by: number) => number, links?: (places: WalkPlace[]) => [number, number][]): { a: WalkPlace; b: WalkPlace }[] {
  const places = walkPlaces(sim);
  return (links ? links(places) : walkingLinks(places, range, dist)).map(([i, j]) => ({ a: places[i], b: places[j] }));
}

/** Village paths found, by pair of places (kept while neither moves). */
const pathCache = new WeakMap<SimState, Map<string, { ax: number; ay: number; bx: number; by: number; cells: number[] }>>();

/**
 * Village paths (REDESIGN.md, "Roads from the bottom up", step 1): every settlement and farm
 * village walks to the places within a day's walk of it, by way of any on the way (walkingLinks).
 * Each path wears the points of the grid it crosses, more between bigger places; where paths run
 * together the wear adds up, so trails form along the busiest. Longer paths (settlement to
 * settlement) follow the easiest way over the land; short ones run straight. Returns the paths.
 */
export function villagePaths(sim: SimState, env: Env, range: number, wear: number, cellAt: (x: number, y: number) => number, dist: (ax: number, ay: number, bx: number, by: number) => number, links?: (places: WalkPlace[]) => [number, number][], way?: (a: WalkPlace, b: WalkPlace) => number[] | null): WalkPath[] {
  const places = walkPlaces(sim);
  let cache = pathCache.get(sim);
  if (!cache) pathCache.set(sim, (cache = new Map()));
  const out: WalkPath[] = [];
  const used = new Set<string>();
  // With counties, the county network (countyroads.ts): each place to its county's seat, seats to neighbouring seats.
  for (const [i, j] of links ? links(places) : walkingLinks(places, range, dist)) {
    const a = places[i];
    const b = places[j];
    const key = `${a.key}|${b.key}`;
    used.add(key);
    let hit = cache.get(key);
    if (!hit || hit.ax !== a.x || hit.ay !== a.y || hit.bx !== b.x || hit.by !== b.y) {
      // Over the spot network where there is one (countyroads.ts `spotWay`).
      let cells: number[] = way?.(a, b) ?? [];
      if (!cells.length && dist(a.x, a.y, b.x, b.y) > env.step * 1.5) {
        const ka = cellAt(a.x, a.y);
        const kb = cellAt(b.x, b.y);
        cells = (ka >= 0 && kb >= 0 ? findWay(sim, env, ka, kb)?.cells : null) ?? [];
      }
      if (!cells.length) cells = straightCells(env, a.x, a.y, b.x, b.y, cellAt);
      hit = { ax: a.x, ay: a.y, bx: b.x, by: b.y, cells };
      cache.set(key, hit);
    }
    if (!hit.cells.length) continue;
    const w = wear * Math.min(2, (a.pop + b.pop) / 300);
    for (const k of hit.cells) sim.traffic[k] += w;
    out.push({ a, b, cells: hit.cells });
  }
  for (const key of [...cache.keys()]) if (!used.has(key)) cache.delete(key);
  nets.set(sim, buildNet(places, out, dist));
  return out;
}

// ---------------------------------------------------------------------------------------------
// Traders on the network (REDESIGN.md, "Roads from the bottom up", step 2)

/** A day's walk (km): how far apart places are linked by a walking path. */
export const WALK_KM = 30;
/** Striking out across country costs this much more than going by the paths (a trader keeps to the paths unless they are much longer). */
export const OFF_PATH = 1.6;
/** How far across country a trader will strike out to the next place (km), and to how many of the nearest. */
const OFF_REACH_KM = 160;
const OFF_NEAREST = 8;
/** Ground cost a trader expects across unknown country, per km (before OFF_PATH). */
const OFF_GROUND = 1.3;

interface NetEdge {
  to: number;
  /** The way, from this place to the other (a walking path); null across country until first taken. */
  cells: number[] | null;
  /** Across country (no path): its expected cost, until its way is found. */
  off?: number;
}
interface Net {
  places: WalkPlace[];
  index: Map<string, number>;
  adj: NetEdge[][];
}
/** The latest walking network, by simulation (rebuilt each year with the village paths). */
const nets = new WeakMap<SimState, Net>();

function buildNet(places: WalkPlace[], paths: WalkPath[], dist: (ax: number, ay: number, bx: number, by: number) => number): Net {
  const index = new Map(places.map((p, i) => [p.key, i]));
  const adj: NetEdge[][] = places.map(() => []);
  const linked = new Set<number>();
  for (const p of paths) {
    const i = index.get(p.a.key)!;
    const j = index.get(p.b.key)!;
    adj[i].push({ to: j, cells: p.cells });
    adj[j].push({ to: i, cells: [...p.cells].reverse() });
    linked.add(i * places.length + j).add(j * places.length + i);
  }
  // Across country, to the nearest places further than a day's walk (where the paths don't reach).
  const B = OFF_REACH_KM;
  const buckets = new Map<string, number[]>();
  places.forEach((p, i) => {
    const k = `${Math.floor(p.x / B)},${Math.floor(p.y / B)}`;
    (buckets.get(k) ?? buckets.set(k, []).get(k)!).push(i);
  });
  places.forEach((p, i) => {
    const bx = Math.floor(p.x / B);
    const by = Math.floor(p.y / B);
    const near: [number, number][] = [];
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const j of buckets.get(`${bx + dx},${by + dy}`) ?? []) {
      if (j === i || linked.has(i * places.length + j)) continue;
      const d = dist(p.x, p.y, places[j].x, places[j].y);
      if (d <= B) near.push([j, d]);
    }
    near.sort((a, b) => a[1] - b[1]);
    for (const [j, d] of near.slice(0, OFF_NEAREST)) {
      if (adj[i].some((e) => e.to === j)) continue;
      const off = d * OFF_GROUND * OFF_PATH;
      adj[i].push({ to: j, cells: null, off });
      adj[j].push({ to: i, cells: null, off });
    }
  });
  return { places, index, adj };
}

/** The walking network: the latest built with the village paths, or built now (without wearing anything). */
function netOf(sim: SimState, env: Env): Net {
  let net = nets.get(sim);
  if (net) return net;
  const km = (ax: number, ay: number, bx: number, by: number) => Math.hypot(dxOn(env, bx - ax), by - ay);
  const places = walkPlaces(sim);
  const paths: WalkPath[] = walkingLinks(places, WALK_KM, km).map(([i, j]) => {
    const a = places[i];
    const b = places[j];
    const ka = landCell(env, a.x, a.y);
    const kb = landCell(env, b.x, b.y);
    const cells = (km(a.x, a.y, b.x, b.y) > env.step * 1.5 && ka >= 0 && kb >= 0 ? findWay(sim, env, ka, kb)?.cells : null) ?? straightCells(env, a.x, a.y, b.x, b.y, (x, y) => landCell(env, x, y));
    return { a, b, cells };
  });
  net = buildNet(places, paths.filter((p) => p.cells.length), km);
  nets.set(sim, net);
  return net;
}

/**
 * The way a trader takes between two places over the walking network: from place to place along
 * the village paths (the quicker for trails and roads on them), striking out across country only
 * where the paths don't reach, which it counts dearer (OFF_PATH), and there taking the easiest
 * way over the land (worn ways and roads first). Null when the places aren't on the network or
 * no way joins them.
 */
export function networkWay(sim: SimState, env: Env, fromKey: string, toKey: string): WayFound | null {
  const net = netOf(sim, env);
  const s = net.index.get(fromKey);
  const t = net.index.get(toKey);
  if (s === undefined || t === undefined) return null;
  if (s === t) return null;
  const n = net.places.length;
  const g = new Float64Array(n).fill(Infinity);
  const came = new Int32Array(n).fill(-1);
  const via: (NetEdge | null)[] = new Array(n).fill(null);
  const done = new Uint8Array(n);
  g[s] = 0;
  const open = [s];
  while (open.length) {
    // The nearest open place (a small heap would do; the network is small).
    let bi = 0;
    for (let q = 1; q < open.length; q++) if (g[open[q]] < g[open[bi]]) bi = q;
    const u = open[bi];
    open[bi] = open[open.length - 1];
    open.pop();
    if (done[u]) continue;
    done[u] = 1;
    if (u === t) break;
    for (const e of net.adj[u]) {
      if (done[e.to]) continue;
      const c = e.cells ? (e.off !== undefined ? wayCost(sim, env, e.cells) * OFF_PATH : wayCost(sim, env, e.cells)) : e.off!;
      if (!Number.isFinite(c)) continue;
      if (g[u] + c < g[e.to]) {
        g[e.to] = g[u] + c;
        came[e.to] = u;
        via[e.to] = e;
        open.push(e.to);
      }
    }
  }
  if (came[t] < 0) return null;
  const chain: number[] = [];
  for (let k = t; k !== s; k = came[k]) chain.push(k);
  chain.push(s);
  chain.reverse();
  const cells: number[] = [];
  for (let q = 1; q < chain.length; q++) {
    const a = chain[q - 1];
    const b = chain[q];
    const e = via[b]!;
    if (!e.cells) {
      // Across country, the first time: the easiest way over the land, kept for this leg both ways.
      const pa = net.places[a];
      const pb = net.places[b];
      const found = findWay(sim, env, landCell(env, pa.x, pa.y), landCell(env, pb.x, pb.y));
      if (!found) return null;
      e.cells = found.cells;
      const back = net.adj[b].find((x) => x.to === a && x.off !== undefined);
      if (back) back.cells = [...found.cells].reverse();
    }
    const leg = e.cells;
    cells.push(...(cells.length && cells[cells.length - 1] === leg[0] ? leg.slice(1) : leg));
  }
  return cells.length > 1 ? { cells, cost: wayCost(sim, env, cells) } : null;
}
