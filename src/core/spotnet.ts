import { countiesOf, type SpotWater } from './counties';
import type { ProvinceMap } from './provinces';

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
  // ---- Within each county: near neighbours, not past one on the way; then all joined up.
  for (const c of cm.counties) {
    const f = first[c.index];
    const m = c.spots.length / 2;
    const nodes = Array.from({ length: m }, (_, i) => f + i);
    const near = nodes.map((i) => nodes.filter((j) => j !== i).sort((p, q) => d(i, p) - d(i, q)).slice(0, NEAREST));
    const mine: [number, number][] = [];
    for (let s = 0; s < m; s++)
      for (const j of near[s]) {
        const i = nodes[s];
        const ab = d(i, j);
        let via = false;
        for (const k of new Set([...near[s], ...near[j - f]])) {
          if (k === i || k === j) continue;
          const ak = d(i, k);
          const kb = d(k, j);
          if (ak < ab && kb < ab && ak + kb <= ab * NET_DETOUR) {
            via = true;
            break;
          }
        }
        if (!via) mine.push([i, j]);
      }
    // Joined up: any piece cut off joins the rest by its nearest pair.
    const parent = new Map(nodes.map((i) => [i, i]));
    const find = (i: number): number => (parent.get(i) === i ? i : find(parent.get(i)!));
    for (const [i, j] of mine) {
      link(i, j);
      parent.set(find(i), find(j));
    }
    for (;;) {
      const root = find(nodes[0]);
      const out = nodes.filter((i) => find(i) !== root);
      if (!out.length) break;
      let best: [number, number] | null = null;
      for (const i of nodes) if (find(i) === root) for (const j of out) if (!best || d(i, j) < d(best[0], best[1])) best = [i, j];
      link(best![0], best![1]);
      parent.set(find(best![1]), root);
    }
  }
  // ---- Neighbouring counties: their nearest spots (across a big river, spots on its banks where there are any).
  const rivers = riverRings(pm);
  const crosses = (i: number, j: number) => rivers.some((r) => segBox(r.box, x[i], y[i], x[i] + dx(x[j] - x[i]), y[j]) && crossesRing(r.ring, x[i], y[i], x[i] + dx(x[j] - x[i]), y[j]));
  const nb = countyNeighbours(pm);
  cm.counties.forEach((c, ci) => {
    for (const o of nb[ci]) {
      if (o < ci) continue;
      const A = Array.from({ length: c.spots.length / 2 }, (_, i) => first[ci] + i);
      const B = Array.from({ length: cm.counties[o].spots.length / 2 }, (_, i) => first[o] + i);
      let best: [number, number] | null = null;
      for (const i of A) for (const j of B) if (!best || d(i, j) < d(best[0], best[1])) best = [i, j];
      if (!best) continue;
      if (crosses(best[0], best[1])) {
        let bank: [number, number] | null = null;
        for (const i of A) if (water[i] === 'river') for (const j of B) if (water[j] === 'river' && (!bank || d(i, j) < d(bank[0], bank[1]))) bank = [i, j];
        if (bank && d(bank[0], bank[1]) < d(best[0], best[1]) * 2) best = bank;
      }
      link(best[0], best[1]);
    }
  });
  const E = ea.length;
  const net: SpotNet = {
    x,
    y,
    county,
    water,
    first,
    a: Int32Array.from(ea),
    b: Int32Array.from(eb),
    len: Float64Array.from(ea, (i, e) => d(i, eb[e])),
    crossing: new Uint8Array(E),
    links: Array.from({ length: N }, () => []),
  };
  for (let e = 0; e < E; e++) {
    net.links[ea[e]].push(e);
    net.links[eb[e]].push(e);
    if (crosses(ea[e], eb[e])) net.crossing[e] = 1;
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

/** The shortest way over the network between two nodes: the links it takes, in order (null if none joins them). */
export function netRoute(net: SpotNet, from: number, to: number): number[] | null {
  if (from < 0 || to < 0) return null;
  if (from === to) return [];
  const N = net.x.length;
  const g = new Map<number, number>([[from, 0]]);
  const came = new Map<number, number>();
  const open: [number, number][] = [[0, from]];
  const hx = net.x[to];
  const hy = net.y[to];
  const h = (i: number) => Math.hypot(net.x[i] - hx, net.y[i] - hy) * 0.999;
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
      const j = net.a[e] === i ? net.b[e] : net.a[e];
      if (done.has(j)) continue;
      const gj = gi + net.len[e];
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
