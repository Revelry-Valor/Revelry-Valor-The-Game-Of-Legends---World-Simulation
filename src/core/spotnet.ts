import { countiesOf, type SpotWater } from './counties';
import type { ProvinceMap, RiverCourse } from './provinces';

/**
 * The path network over the settlement spots (REDESIGN.md, "Rivers, counties, spots, paths and
 * traders", step 3): worked out once for the provinces and kept, so every way in the world runs
 * along it, whether or not a settlement stands on a spot. Each spot walks to its near neighbours
 * in its county (not to one it reaches by way of another barely out of the way), each county's
 * spots all joined up; neighbouring counties are joined by their nearest spots, across a big river
 * by spots on its banks where there are any. A link over a big river's water is a crossing (where
 * a bridge may stand).
 */

export interface SpotNet {
  /** Each node (a spot): where it is, its county, and its water. */
  x: Float64Array;
  y: Float64Array;
  county: Int32Array;
  water: SpotWater[];
  /** Each county's first node (its spots are the nodes from there, in order). */
  first: Int32Array;
  /** Links: their two ends, their length (km), and whether they cross a big river. */
  a: Int32Array;
  b: Int32Array;
  len: Float64Array;
  crossing: Uint8Array;
  /** The links at each node. */
  links: number[][];
  /**
   * Links by boat along a river too wide to wade (REDESIGN.md, "River routes"): 0 a way over land;
   * +1 by boat, downstream from a to b; −1 by boat, downstream from b to a. A boat link's length is
   * along the river, and `along` holds the river's line (km) from a to b.
   */
  boat: Int8Array;
  along: Map<number, number[]>;
}

/** A way via another spot this much longer than straight there (at most) is "on the way". */
export const NET_DETOUR = 1.2;
/** Each spot is weighed against this many nearest in its county. */
const NEAREST = 5;

const cache = new WeakMap<ProvinceMap, SpotNet>();

/** Counties that share a border, by county (worked out once for each province map). */
const neighbourCache = new WeakMap<ProvinceMap, Set<number>[]>();
export function countyNeighbours(pm: ProvinceMap): Set<number>[] {
  let out = neighbourCache.get(pm);
  if (out) return out;
  const cm = countiesOf(pm);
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
  neighbourCache.set(pm, out);
  return out;
}

/** The spot network of a province map (worked out once for it). */
export function spotNet(pm: ProvinceMap): SpotNet {
  const hit = cache.get(pm);
  if (hit) return hit;
  const cm = countiesOf(pm);
  const W = pm.wrapKm;
  const dx = (d: number) => (W > 0 ? d - Math.round(d / W) * W : d);
  const N = cm.counties.reduce((n, c) => n + c.spots.length / 2, 0);
  const x = new Float64Array(N);
  const y = new Float64Array(N);
  const county = new Int32Array(N);
  const water: SpotWater[] = [];
  const first = new Int32Array(cm.counties.length);
  let n = 0;
  for (const c of cm.counties) {
    first[c.index] = n;
    for (let i = 0; i < c.spots.length / 2; i++) {
      [x[n], y[n], county[n]] = [c.spots[2 * i], c.spots[2 * i + 1], c.index];
      water.push(c.spotWater[i] ?? '');
      n++;
    }
  }
  const d = (i: number, j: number) => Math.hypot(dx(x[i] - x[j]), y[i] - y[j]);
  const ea: number[] = [];
  const eb: number[] = [];
  const seen = new Set<number>();
  const link = (i: number, j: number) => {
    if (i === j) return;
    const k = Math.min(i, j) * N + Math.max(i, j);
    if (seen.has(k)) return;
    seen.add(k);
    ea.push(Math.min(i, j));
    eb.push(Math.max(i, j));
  };
  // ---- How a straight way between two spots goes over the ground: it must keep to their own
  // county (or, between neighbouring counties, go from the one into the other once, through no
  // third), and never over the sea or a lake. Over a river too wide to wade it is a crossing.
  // (The counties' grid is coarse: a stretch under half a point into another county is the grid's
  // roughness, not the way's.)
  const { w: GW, h: GH, px: GP, x0: GX, y0: GY } = pm.grid;
  const gridAt = (X: number, Y: number) => {
    let gi = Math.round((X - GX) / GP);
    const gj = Math.round((Y - GY) / GP);
    if (gj < 0 || gj >= GH) return -1;
    if (gi < 0 || gi >= GW) {
      if (!W) return -1;
      gi = ((gi % GW) + GW) % GW;
    }
    return gj * GW + gi;
  };
  const rivers = riverRings(pm);
  // The rivers too wide to wade, as lines with their boxes.
  const fords = (pm.fordCourses ?? []).map((c) => c.pts).map((l) => {
    const box: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
    for (let q = 0; q < l.length; q += 2) [box[0], box[1], box[2], box[3]] = [Math.min(box[0], l[q]), Math.min(box[1], l[q + 1]), Math.max(box[2], l[q]), Math.max(box[3], l[q + 1])];
    return { line: l, box };
  });
  const overFord = (i: number, j: number) => fords.some((f) => segBox(f.box, x[i], y[i], x[i] + dx(x[j] - x[i]), y[j]) && crossesLine(f.line, x[i], y[i], x[i] + dx(x[j] - x[i]), y[j]));
  const overBig = (i: number, j: number) => rivers.some((r) => segBox(r.box, x[i], y[i], x[i] + dx(x[j] - x[i]), y[j]) && crossesRing(r.ring, x[i], y[i], x[i] + dx(x[j] - x[i]), y[j]));
  /** 0 not a way; 1 a way; 2 a way over a river too wide to wade (a crossing). */
  const wayOf = (i: number, j: number): number => {
    const A = county[i];
    const B = county[j];
    const ex = dx(x[j] - x[i]);
    const ey = y[j] - y[i];
    const steps = Math.max(2, Math.ceil(Math.hypot(ex, ey) / (GP * 0.25)));
    const seq: number[] = [];
    let run = -2;
    let len = 0;
    const close = () => {
      if (run !== -2 && len >= 2 && seq[seq.length - 1] !== run) seq.push(run);
    };
    for (let s = 1; s < steps; s++) {
      const k = gridAt(x[i] + (ex * s) / steps, y[i] + (ey * s) / steps);
      if (k < 0) return 0;
      let c = cm.label[k];
      if (c < 0) {
        const l = pm.label[k];
        const kind = l >= 0 ? pm.provinces[l].kind : 'sea';
        if (kind === 'sea' || kind === 'lake') {
          // Water a little way off the coast is the grid's roughness too; more is not walkable.
          c = -3;
        } else c = run >= 0 ? run : A;
      }
      if (c === run) len++;
      else {
        close();
        run = c;
        len = 1;
      }
    }
    close();
    if (seq.includes(-3)) return 0;
    const ok = A === B ? seq.every((c) => c === A) : seq.every((c) => c === A || c === B) && seq.filter((c, q) => q > 0 && c !== seq[q - 1]).length <= 1 && (seq.length === 0 || seq[0] === A);
    if (!ok) return 0;
    return overFord(i, j) || overBig(i, j) ? 2 : 1;
  };
  const way = new Map<number, number>();
  const wayCached = (i: number, j: number) => {
    const k = Math.min(i, j) * N + Math.max(i, j);
    let v = way.get(k);
    if (v === undefined) {
      v = i < j ? wayOf(i, j) : wayOf(j, i);
      way.set(k, v);
    }
    return v;
  };
  // ---- Each spot walks to its near neighbours, in its county and the counties round it, by good
  // ways (above), but not to one it reaches by way of another barely out of the way. A crossing
  // counts a little longer.
  const nb = countyNeighbours(pm);
  const cost = (i: number, j: number) => d(i, j) * (wayCached(i, j) === 2 ? 1.1 : 1);
  const nodesOf = (c: number) => Array.from({ length: cm.counties[c].spots.length / 2 }, (_, q) => first[c] + q);
  const near: number[][] = new Array(N);
  for (const c of cm.counties) {
    const pool = [...nodesOf(c.index), ...[...nb[c.index]].flatMap(nodesOf)];
    for (const i of nodesOf(c.index)) {
      const byD = pool.filter((j) => j !== i).sort((p, q) => d(i, p) - d(i, q));
      const out: number[] = [];
      for (const j of byD) {
        if (out.length >= NEAREST) break;
        if (d(i, j) > (out.length ? d(i, out[0]) * 3 : Infinity)) break;
        // Over a river too wide to wade only from bank to bank (the spots on it): the rest cross by them.
        const wy = wayCached(i, j);
        if (wy === 1 || (wy === 2 && water[i] === 'river' && water[j] === 'river')) out.push(j);
      }
      near[i] = out;
    }
  }
  for (let i = 0; i < N; i++)
    for (const j of near[i] ?? []) {
      const ab = cost(i, j);
      let via = false;
      for (const k of new Set([...near[i], ...(near[j] ?? [])])) {
        if (k === i || k === j || !wayCached(i, k) || !wayCached(k, j)) continue;
        const ak = cost(i, k);
        const kb = cost(k, j);
        if (ak < ab && kb < ab && ak + kb <= ab * NET_DETOUR) {
          via = true;
          break;
        }
      }
      if (!via) link(i, j);
    }
  // ---- Each county's spots all joined up (any piece cut off joins the rest by its nearest good pair,
  // else its nearest pair), and neighbouring counties joined (by their nearest good pair, else nearest).
  const parent = new Int32Array(N).map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  for (let e = 0; e < ea.length; e++) if (county[ea[e]] === county[eb[e]]) parent[find(ea[e])] = find(eb[e]);
  /** How good a way between two spots is: 0 a way over land, 1 a crossing from bank to bank, 2 another crossing, 3 no way. */
  const rank = (i: number, j: number) => {
    const wy = wayCached(i, j);
    return wy === 1 ? 0 : wy === 2 ? (water[i] === 'river' && water[j] === 'river' ? 1 : 2) : 3;
  };
  const nearestPair = (A: number[], B: number[]) => {
    let best: [number, number] | null = null;
    let br = 4;
    for (const i of A)
      for (const j of B) {
        const r = rank(i, j);
        if (!best || r < br || (r === br && d(i, j) < d(best[0], best[1]))) [best, br] = [[i, j], r];
      }
    return best ? { pair: best, rank: br } : null;
  };
  for (const c of cm.counties) {
    const nodes = nodesOf(c.index);
    for (;;) {
      const root = find(nodes[0]);
      const inRoot = nodes.filter((i) => find(i) === root);
      const out = nodes.filter((i) => find(i) !== root);
      if (!out.length) break;
      const best = nearestPair(inRoot, out)!.pair;
      link(best[0], best[1]);
      parent[find(best[1])] = root;
    }
  }
  const joined = new Set<string>();
  for (let e = 0; e < ea.length; e++) if (county[ea[e]] !== county[eb[e]]) joined.add(`${Math.min(county[ea[e]], county[eb[e]])},${Math.max(county[ea[e]], county[eb[e]])}`);
  // (Counties facing each other across a river too wide to wade are joined only from bank to bank:
  // otherwise by way of the bank towns.)
  const later: [number, number, [number, number]][] = [];
  cm.counties.forEach((c, ci) => {
    for (const o of nb[ci]) {
      if (o < ci || joined.has(`${ci},${o}`)) continue;
      const best = nearestPair(nodesOf(ci), nodesOf(o));
      if (!best) continue;
      if (best.rank <= 1) link(best.pair[0], best.pair[1]);
      else later.push([ci, o, best.pair]);
    }
  });
  // Nothing cut off: wherever counties that border each other are still in separate pieces of the
  // network, they are joined by their best pair (over the river if need be).
  parent.forEach((_, i) => (parent[i] = i));
  for (let e = 0; e < ea.length; e++) parent[find(ea[e])] = find(eb[e]);
  for (const [ci, o, pair] of later) {
    if (find(first[ci]) === find(first[o])) continue;
    link(pair[0], pair[1]);
    parent[find(pair[0])] = find(pair[1]);
  }
  // ---- Boat links along the rivers too wide to wade (ordinary links above are all over land).
  const landLinks = ea.length;
  const boats = riverLinks(pm, x, y, water, d, dx, pm.fordCourses ?? []);
  for (const bl of boats) {
    ea.push(bl.a);
    eb.push(bl.b);
  }
  const E = ea.length;
  const net: SpotNet = {
    x,
    y,
    county,
    water,
    first,
    a: Int32Array.from(ea),
    b: Int32Array.from(eb),
    len: Float64Array.from(ea, (i, e) => (e < landLinks ? d(i, eb[e]) : boats[e - landLinks].len)),
    crossing: new Uint8Array(E),
    links: Array.from({ length: N }, () => []),
    boat: new Int8Array(E),
    along: new Map(),
  };
  for (let e = 0; e < E; e++) {
    net.links[ea[e]].push(e);
    net.links[eb[e]].push(e);
    if (e >= landLinks) {
      net.boat[e] = boats[e - landLinks].down;
      net.along.set(e, boats[e - landLinks].pts);
    } else if (wayCached(ea[e], eb[e]) === 2 || overBig(ea[e], eb[e])) net.crossing[e] = 1;
  }
  cache.set(pm, net);
  return net;
}

/** The node nearest a point in its county (else the nearest anywhere), −1 with no nodes. */
export function nodeNear(pm: ProvinceMap, net: SpotNet, x: number, y: number, county = -1): number {
  const W = pm.wrapKm;
  const dx = (d: number) => (W > 0 ? d - Math.round(d / W) * W : d);
  let best = -1;
  let bd = Infinity;
  const from = county >= 0 ? net.first[county] : 0;
  const to = county >= 0 ? (county + 1 < net.first.length ? net.first[county + 1] : net.x.length) : net.x.length;
  for (let i = from; i < to; i++) {
    const dd = Math.hypot(dx(net.x[i] - x), net.y[i] - y);
    if (dd < bd) [bd, best] = [dd, i];
  }
  return best < 0 && county >= 0 ? nodeNear(pm, net, x, y) : best;
}

/** Boats' speed against walking on a round trip (down and back up), for choosing a way by water. */
export const BOAT_ROUND = 0.75;

/**
 * The shortest way over the network between two nodes: the links it takes, in order (null if none
 * joins them). Over land only, unless `boats` (then along the rivers too, a boat link counted at
 * `BOAT_ROUND` of its length).
 */
export function netRoute(net: SpotNet, from: number, to: number, boats = false): number[] | null {
  if (from < 0 || to < 0) return null;
  if (from === to) return [];
  const N = net.x.length;
  const g = new Map<number, number>([[from, 0]]);
  const came = new Map<number, number>();
  const open: [number, number][] = [[0, from]];
  const hx = net.x[to];
  const hy = net.y[to];
  const hf = boats ? BOAT_ROUND * 0.999 : 0.999;
  const h = (i: number) => Math.hypot(net.x[i] - hx, net.y[i] - hy) * hf;
  const done = new Set<number>();
  while (open.length) {
    // The open node with the least cost (a small list: a linear search is enough).
    let bi = 0;
    for (let i = 1; i < open.length; i++) if (open[i][0] < open[bi][0]) bi = i;
    const [, i] = open[bi];
    open[bi] = open[open.length - 1];
    open.pop();
    if (done.has(i)) continue;
    done.add(i);
    if (i === to) break;
    const gi = g.get(i)!;
    for (const e of net.links[i]) {
      if (net.boat[e] && !boats) continue;
      const j = net.a[e] === i ? net.b[e] : net.a[e];
      if (done.has(j)) continue;
      const gj = gi + net.len[e] * (net.boat[e] ? BOAT_ROUND : 1);
      if (gj < (g.get(j) ?? Infinity)) {
        g.set(j, gj);
        came.set(j, e);
        open.push([gj + h(j), j]);
      }
    }
    if (done.size > N) break;
  }
  if (!came.has(to)) return null;
  const out: number[] = [];
  for (let i = to; i !== from; ) {
    const e = came.get(i)!;
    out.push(e);
    i = net.a[e] === i ? net.b[e] : net.a[e];
  }
  return out.reverse();
}

/**
 * The boat links along the rivers too wide to wade: each river's spots (those beside its water, the
 * banks and the port at its mouth) in order down it, each to the next; and where a river runs into
 * another, its last spot to the next spot down the other from where they meet.
 */
function riverLinks(pm: ProvinceMap, x: Float64Array, y: Float64Array, water: string[], d: (i: number, j: number) => number, dx: (v: number) => number, courses: RiverCourse[]): { a: number; b: number; down: 1 | -1; len: number; pts: number[] }[] {
  const out: { a: number; b: number; down: 1 | -1; len: number; pts: number[] }[] = [];
  const reach = pm.grid.px * 1.2;
  const N = x.length;
  // Each course's length along it at each point.
  const arc = courses.map((c) => {
    const s = [0];
    for (let q = 2; q < c.pts.length; q += 2) s.push(s[s.length - 1] + Math.hypot(dx(c.pts[q] - c.pts[q - 2]), c.pts[q + 1] - c.pts[q - 1]));
    return s;
  });
  /** Where a point comes nearest a course: its distance beyond the water's edge, how far along, and its bank (+1 left, −1 right, going down). */
  const onto = (ci: number, px: number, py: number) => {
    const c = courses[ci];
    let best = Infinity;
    let at = 0;
    let side = 1;
    for (let q = 2; q < c.pts.length; q += 2) {
      const ax = c.pts[q - 2];
      const ay = c.pts[q - 1];
      const ex = dx(c.pts[q] - ax);
      const ey = c.pts[q + 1] - ay;
      const L2 = ex * ex + ey * ey || 1e-9;
      const vx = dx(px - ax);
      const vy = py - ay;
      const t = Math.max(0, Math.min(1, (vx * ex + vy * ey) / L2));
      const dd = Math.hypot(vx - ex * t, vy - ey * t) - (c.widths[q / 2 - 1] + (c.widths[q / 2] - c.widths[q / 2 - 1]) * t) / 2;
      if (dd < best) [best, at, side] = [dd, arc[ci][q / 2 - 1] + (arc[ci][q / 2] - arc[ci][q / 2 - 1]) * t, ex * vy - ey * vx >= 0 ? 1 : -1];
    }
    return { dist: best, at, side };
  };
  /** The course's line from one place along it to another (either way). */
  const lineOf = (ci: number, s0: number, s1: number) => {
    const c = courses[ci];
    const s = arc[ci];
    const pt = (v: number) => {
      let q = 1;
      while (q < s.length - 1 && s[q] < v) q++;
      const t = s[q] > s[q - 1] ? Math.max(0, Math.min(1, (v - s[q - 1]) / (s[q] - s[q - 1]))) : 0;
      return [c.pts[2 * q - 2] + dx(c.pts[2 * q] - c.pts[2 * q - 2]) * t, c.pts[2 * q - 1] + (c.pts[2 * q + 1] - c.pts[2 * q - 1]) * t];
    };
    const [lo, hi] = s0 < s1 ? [s0, s1] : [s1, s0];
    const pts = [...pt(lo)];
    for (let q = 0; q < s.length; q++) if (s[q] > lo && s[q] < hi) pts.push(c.pts[2 * q], c.pts[2 * q + 1]);
    pts.push(...pt(hi));
    if (s0 > s1) {
      const rev: number[] = [];
      for (let q = pts.length - 2; q >= 0; q -= 2) rev.push(pts[q], pts[q + 1]);
      return rev;
    }
    return pts;
  };
  const seen = new Set<number>();
  const add = (a: number, b: number, down: 1 | -1, len: number, pts: number[]) => {
    if (a === b) return;
    const k = Math.min(a, b) * N + Math.max(a, b);
    if (seen.has(k)) return;
    seen.add(k);
    // Kept with a < b, as the other links: `down` and the line turned to match.
    if (a > b) {
      const rev: number[] = [];
      for (let q = pts.length - 2; q >= 0; q -= 2) rev.push(pts[q], pts[q + 1]);
      [a, b, down, pts] = [b, a, (down === 1 ? -1 : 1) as 1 | -1, rev];
    }
    out.push({ a, b, down, len: Math.max(len, d(a, b)), pts });
  };
  // The spots on each course, in order down it.
  const onCourse = courses.map((c, ci) => {
    const box = [Infinity, Infinity, -Infinity, -Infinity];
    let wmax = 0;
    for (let q = 0; q < c.pts.length; q += 2) [box[0], box[1], box[2], box[3]] = [Math.min(box[0], c.pts[q]), Math.min(box[1], c.pts[q + 1]), Math.max(box[2], c.pts[q]), Math.max(box[3], c.pts[q + 1])];
    for (const w of c.widths) wmax = Math.max(wmax, w);
    const m = reach + wmax / 2;
    const got: { i: number; at: number; side: number }[] = [];
    for (let i = 0; i < N; i++) {
      if (!water[i]) continue;
      if (x[i] < box[0] - m || x[i] > box[2] + m || y[i] < box[1] - m || y[i] > box[3] + m) continue;
      const o = onto(ci, x[i], y[i]);
      if (o.dist <= reach) got.push({ i, at: o.at, side: o.side });
    }
    return got.sort((p, q) => p.at - q.at);
  });
  // Down each bank, spot to spot (from one bank to the other is a crossing, over land links).
  courses.forEach((_, ci) => {
    for (const side of [1, -1]) {
      const g = onCourse[ci].filter((p) => p.side === side);
      for (let q = 1; q < g.length; q++) add(g[q - 1].i, g[q].i, 1, g[q].at - g[q - 1].at, lineOf(ci, g[q - 1].at, g[q].at));
    }
  });
  // Where a river runs into another: from its last spot down the other.
  courses.forEach((c, ci) => {
    const g = onCourse[ci];
    if (!g.length) return;
    const n = c.pts.length;
    const [ex, ey] = [c.pts[n - 2], c.pts[n - 1]];
    const last = g[g.length - 1];
    const rest = arc[ci][arc[ci].length - 1] - last.at;
    courses.forEach((_, cj) => {
      if (cj === ci) return;
      const o = onto(cj, ex, ey);
      if (o.dist > reach * 0.5) return;
      // It must meet the other partway along (not where the other begins, as a river split at a lake).
      if (o.at < reach || o.at > arc[cj][arc[cj].length - 1] - reach) return;
      // (Its own bank of the other: the side it comes in from.)
      const from = onto(cj, c.pts[Math.max(0, n - 8)], c.pts[Math.max(1, n - 7)]).side;
      const next = onCourse[cj].find((p) => p.at >= o.at && p.side === from) ?? onCourse[cj].find((p) => p.at >= o.at);
      if (!next) return;
      add(last.i, next.i, 1, rest + next.at - o.at, [...lineOf(ci, last.at, arc[ci][arc[ci].length - 1]), ...lineOf(cj, o.at, next.at)]);
    });
  });
  return out;
}

/** The river provinces' outlines with their boxes. */
function riverRings(pm: ProvinceMap): { ring: number[]; box: [number, number, number, number] }[] {
  const out: { ring: number[]; box: [number, number, number, number] }[] = [];
  pm.provinces.forEach((q, l) => {
    if (q.kind !== 'river') return;
    for (const ring of pm.rings[l] ?? []) {
      const box: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
      for (let i = 0; i < ring.length; i += 2) [box[0], box[1], box[2], box[3]] = [Math.min(box[0], ring[i]), Math.min(box[1], ring[i + 1]), Math.max(box[2], ring[i]), Math.max(box[3], ring[i + 1])];
      out.push({ ring, box });
    }
  });
  return out;
}
const segBox = (b: [number, number, number, number], ax: number, ay: number, bx: number, by: number) => Math.max(ax, bx) >= b[0] && Math.min(ax, bx) <= b[2] && Math.max(ay, by) >= b[1] && Math.min(ay, by) <= b[3];
/** Does a segment cross a line (open)? */
function crossesLine(l: number[], ax: number, ay: number, bx: number, by: number): boolean {
  for (let i = 2; i < l.length; i += 2) if (segsCross(l[i - 2], l[i - 1], l[i], l[i + 1], ax, ay, bx, by)) return true;
  return false;
}
function segsCross(cx: number, cy: number, qx: number, qy: number, ax: number, ay: number, bx: number, by: number): boolean {
  const ex = bx - ax;
  const ey = by - ay;
  const fx = qx - cx;
  const fy = qy - cy;
  const den = ex * fy - ey * fx;
  if (Math.abs(den) < 1e-12) return false;
  const t = ((cx - ax) * fy - (cy - ay) * fx) / den;
  const u = ((cx - ax) * ey - (cy - ay) * ex) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1;
}
/** Does a segment cross a ring's outline? */
function crossesRing(r: number[], ax: number, ay: number, bx: number, by: number): boolean {
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    const cx = r[j];
    const cy = r[j + 1];
    const ex = bx - ax;
    const ey = by - ay;
    const fx = r[i] - cx;
    const fy = r[i + 1] - cy;
    const den = ex * fy - ey * fx;
    if (Math.abs(den) < 1e-12) continue;
    const t = ((cx - ax) * fy - (cy - ay) * fx) / den;
    const u = ((cx - ax) * ey - (cy - ay) * ex) / den;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return true;
  }
  return false;
}
