import type { ProvinceMap } from './provinces';
import { traceChains } from './trace';
import { milesToKm } from './units';

/**
 * Counties (REDESIGN.md, "Counties"): each land province split into counties, the more the more
 * land it has (about one per COUNTY_SQ_MI), made on the provinces' own fine grid: seeds spread
 * through the province (the same each time for the same province), each county the points nearer
 * its seed, kept whole. Counties are worked out from the provinces whenever they are, never
 * saved: the same provinces give the same counties.
 *
 * Each county has room for settlements (ROOM_SQ_MI of land a point of room) and its spots: the
 * places in it where settlements stand, spread through it. A village takes one point of room, a
 * town three, a city six, a great city the whole county.
 */

/** Land a county is made for (square miles), and land a point of room is. */
export const COUNTY_SQ_MI = 350;
export const ROOM_SQ_MI = 60;
/** Room each size of settlement takes (a great city takes the whole county). */
export const ROOM_OF = { village: 1, town: 3, city: 6 } as const;

export interface County {
  /** Its index in the list; its province (index into the province map). */
  index: number;
  province: number;
  /** Its middle (km), area (km²) and room (points). */
  x: number;
  y: number;
  area: number;
  room: number;
  /** Where settlements stand in it (km): as many spots as its room, spread through it, the first nearest its middle. */
  spots: number[];
}

export interface CountyMap {
  /** The county at each fine point of the provinces' grid (−1 none). */
  label: Int32Array;
  counties: County[];
  /** Each province's counties. */
  byProvince: number[][];
  /** Borders between counties of one province (km points), and the province each is in. */
  borders: number[][];
  borderProvince: number[];
}

/** A repeatable number in [0, 1) from two integers. */
function hash(a: number, b: number): number {
  let x = (a * 374761393 + b * 668265263) | 0;
  x = Math.imul(x ^ (x >>> 13), 1274126177);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

const cache = new WeakMap<ProvinceMap, CountyMap>();

/** The counties of a province map (worked out once for it). */
export function countiesOf(pm: ProvinceMap): CountyMap {
  const hit = cache.get(pm);
  if (hit) return hit;
  const { grid, label: provOf } = pm;
  const { w, h, px, x0, y0 } = grid;
  const n = w * h;
  const wrap = pm.wrapKm > 0;
  const label = new Int32Array(n).fill(-1);
  const counties: County[] = [];
  const byProvince: number[][] = pm.provinces.map(() => []);
  const xOf = (k: number) => x0 + (k % w) * px;
  const yOf = (k: number) => y0 + ((k / w) | 0) * px;
  const nb = (k: number, out: number[]) => {
    out.length = 0;
    const i = k % w;
    const j = (k / w) | 0;
    if (i > 0) out.push(k - 1);
    else if (wrap) out.push(k + w - 1);
    if (i < w - 1) out.push(k + 1);
    else if (wrap) out.push(k - w + 1);
    if (j > 0) out.push(k - w);
    if (j < h - 1) out.push(k + w);
    return out;
  };
  // The fine points of each land province.
  const pts: number[][] = pm.provinces.map(() => []);
  for (let k = 0; k < n; k++) {
    const p = provOf[k];
    if (p >= 0 && pm.provinces[p].kind === 'land') pts[p].push(k);
  }
  const buf: number[] = [];
  const pointSqMi = (px * px) / (milesToKm(1) * milesToKm(1));
  for (let p = 0; p < pm.provinces.length; p++) {
    const P = pts[p];
    if (!P.length) continue;
    const prov = pm.provinces[p];
    const sqMi = P.length * pointSqMi;
    const k = Math.max(1, Math.min(P.length, Math.round(sqMi / COUNTY_SQ_MI)));
    // Seeds spread through it: the first a repeatable point of it, each next the point furthest from those chosen.
    const seeds = [P[Math.floor(hash(prov.id, 1) * P.length)]];
    const far = new Float64Array(P.length).fill(Infinity);
    const d2 = (a: number, b: number) => {
      let dx = Math.abs(xOf(a) - xOf(b));
      if (wrap) dx = Math.min(dx, pm.wrapKm - dx);
      const dy = yOf(a) - yOf(b);
      return dx * dx + dy * dy;
    };
    for (let s = 1; s < k; s++) {
      let best = 0;
      for (let q = 0; q < P.length; q++) {
        far[q] = Math.min(far[q], d2(P[q], seeds[s - 1]));
        if (far[q] > far[best]) best = q;
      }
      seeds.push(P[best]);
    }
    // Settle them a little (twice: each seed to the point nearest its county's middle).
    const inProv = (m: number) => provOf[m] === p;
    const own = new Int32Array(P.length);
    const assign = () => {
      // Grow from the seeds over the province's points, so each county is one piece.
      const at = new Map<number, number>();
      P.forEach((q, i) => at.set(q, i));
      own.fill(-1);
      let front = seeds.map((s, c) => [s, c] as [number, number]);
      for (const [s, c] of front) own[at.get(s)!] = c;
      while (front.length) {
        const next: [number, number][] = [];
        for (const [q, c] of front) {
          for (const m of nb(q, buf)) {
            if (!inProv(m)) continue;
            const i = at.get(m)!;
            if (own[i] >= 0) continue;
            own[i] = c;
            next.push([m, c]);
          }
        }
        front = next;
      }
      // Points cut off from every seed (a province in pieces): the nearest seed's.
      for (let i = 0; i < P.length; i++) if (own[i] < 0) {
        let best = 0;
        for (let c = 1; c < seeds.length; c++) if (d2(P[i], seeds[c]) < d2(P[i], seeds[best])) best = c;
        own[i] = best;
      }
    };
    for (let round = 0; round < 3; round++) {
      assign();
      if (round === 2) break;
      for (let c = 0; c < seeds.length; c++) {
        let sx = 0;
        let sy = 0;
        let m = 0;
        for (let i = 0; i < P.length; i++) if (own[i] === c) {
          sx += xOf(P[i]);
          sy += yOf(P[i]);
          m++;
        }
        if (!m) continue;
        let best = seeds[c];
        let bd = Infinity;
        for (let i = 0; i < P.length; i++) if (own[i] === c) {
          const dd = (xOf(P[i]) - sx / m) ** 2 + (yOf(P[i]) - sy / m) ** 2;
          if (dd < bd) [bd, best] = [dd, P[i]];
        }
        seeds[c] = best;
      }
    }
    // The counties.
    for (let c = 0; c < seeds.length; c++) {
      const mine = P.filter((_, i) => own[i] === c);
      if (!mine.length) continue;
      const index = counties.length;
      for (const q of mine) label[q] = index;
      const cx = mine.reduce((a, q) => a + xOf(q), 0) / mine.length;
      const cy = mine.reduce((a, q) => a + yOf(q), 0) / mine.length;
      const area = mine.length * px * px;
      const room = Math.max(2, Math.round((mine.length * pointSqMi) / ROOM_SQ_MI));
      // Spots: the point nearest the middle first, then each furthest from those chosen (a little off the grid).
      const spotPts = [mine.reduce((a, q) => ((xOf(q) - cx) ** 2 + (yOf(q) - cy) ** 2 < (xOf(a) - cx) ** 2 + (yOf(a) - cy) ** 2 ? q : a))];
      const gap = new Float64Array(mine.length).fill(Infinity);
      // (Its own point nearest its middle: an odd-shaped county's middle may lie outside it.)
      const spots = [xOf(spotPts[0]), yOf(spotPts[0])];
      for (let s = 1; s < room; s++) {
        let best = -1;
        for (let i = 0; i < mine.length; i++) {
          gap[i] = Math.min(gap[i], d2(mine[i], spotPts[s - 1]));
          if (gap[i] > 0 && (best < 0 || gap[i] > gap[best])) best = i;
        }
        if (best < 0) {
          // More room than points: spots between the points.
          const q = mine[s % mine.length];
          spots.push(xOf(q) + (hash(prov.id * 31 + c, s) - 0.5) * px * 0.8, yOf(q) + (hash(prov.id * 17 + c, s + 7) - 0.5) * px * 0.8);
          continue;
        }
        spotPts.push(mine[best]);
        spots.push(xOf(mine[best]) + (hash(prov.id * 31 + c, s) - 0.5) * px * 0.6, yOf(mine[best]) + (hash(prov.id * 17 + c, s + 7) - 0.5) * px * 0.6);
      }
      counties.push({ index, province: p, x: cx, y: cy, area, room, spots: spots.map((v) => Math.round(v * 100) / 100) });
      byProvince[p].push(index);
    }
  }
  // Borders between counties of one province.
  const chains = traceChains(label, w, h, wrap, (l) => l >= 0, -3, 0.6);
  const lx = (X: number) => x0 + (X - 0.5) * px;
  const ly = (Y: number) => y0 + (Y - 0.5) * px;
  const borders: number[][] = [];
  for (const c of chains) {
    if (c.left < 0 || c.right < 0 || counties[c.left].province !== counties[c.right].province) continue;
    const out: number[] = [];
    for (let i = 0; i < c.pts.length; i += 2) out.push(Math.round(lx(c.pts[i]) * 100) / 100, Math.round(ly(c.pts[i + 1]) * 100) / 100);
    borders.push(out);
  }
  const borderProvince = countyOfBorder(chains, counties);
  fitBorders(borders, pm, borderProvince);
  const map = { label, counties, byProvince, borders, borderProvince };
  cache.set(pm, map);
  return map;
}

/** The county at a place (−1 none). */
export function countyAt(pm: ProvinceMap, x: number, y: number): number {
  const { w, h, px, x0, y0 } = pm.grid;
  let i = Math.round((x - x0) / px);
  const j = Math.round((y - y0) / px);
  if (j < 0 || j >= h) return -1;
  if (i < 0 || i >= w) {
    if (!pm.wrapKm) return -1;
    i = ((i % w) + w) % w;
  }
  return countiesOf(pm).label[j * w + i];
}

/** The province of each county border (in the order the borders were kept). */
function countyOfBorder(chains: { left: number; right: number }[], counties: County[]): number[] {
  const out: number[] = [];
  for (const c of chains) if (c.left >= 0 && c.right >= 0 && counties[c.left].province === counties[c.right].province) out.push(counties[c.left].province);
  return out;
}

/**
 * County borders fitted to their province's outline (the province's borders are smoothed and laid
 * on coasts and rivers on their own, so a county border traced on the grid can stop short of the
 * outline or run past it): an end at the edge (outside the outline, or near it, and not where three
 * counties meet within the province) goes onto the outline's nearest point, and any points just
 * before it that lie past the outline are dropped.
 */
function fitBorders(borders: number[][], pm: ProvinceMap, provOf: number[]): void {
  const endKey = (x: number, y: number) => `${Math.round(x * 100)},${Math.round(y * 100)}`;
  const ends = new Map<string, number>();
  for (const b of borders) for (const e of [0, b.length - 2]) ends.set(endKey(b[e], b[e + 1]), (ends.get(endKey(b[e], b[e + 1])) ?? 0) + 1);
  const reach = pm.grid.px * 2;
  borders.forEach((b, bi) => {
    const rings = pm.rings[provOf[bi]] ?? [];
    if (!rings.length || b.length < 4) return;
    for (const atStart of [true, false]) {
      const pts = atStart ? b.slice() : reverse(b);
      // Where three counties meet within the province: left as it is.
      if ((ends.get(endKey(pts[0], pts[1])) ?? 0) > 2) continue;
      const inside = insideRings(rings, pts[0], pts[1]);
      const q = nearestOnRings(rings, pts[0], pts[1]);
      if (!q || (inside && q[2] > reach)) continue;
      // The points just before it that lie past the outline go; the end goes onto the outline
      // (the same point for every border that ends there).
      let i = 2;
      while (i < pts.length - 2 && !insideRings(rings, pts[i], pts[i + 1])) i += 2;
      const fitted = [q[0], q[1], ...(inside && q[2] > 1e-6 ? pts.slice(0, 2) : []), ...pts.slice(i)];
      const out = atStart ? fitted : reverse(fitted);
      b.length = 0;
      b.push(...out.map((v) => Math.round(v * 100) / 100));
    }
  });
}
const reverse = (p: number[]) => {
  const out: number[] = [];
  for (let i = p.length - 2; i >= 0; i -= 2) out.push(p[i], p[i + 1]);
  return out;
};
/** Inside a province's outline (its rings, even–odd)? */
export function insideRings(rings: number[][], x: number, y: number): boolean {
  let inside = false;
  for (const r of rings)
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
      const yi = r[i + 1];
      const yj = r[j + 1];
      if (yi > y !== yj > y && x < ((r[j] - r[i]) * (y - yi)) / (yj - yi) + r[i]) inside = !inside;
    }
  return inside;
}
/** The nearest point on an outline, and how far it is. */
function nearestOnRings(rings: number[][], x: number, y: number): [number, number, number] | null {
  let best: [number, number, number] | null = null;
  for (const r of rings)
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
      const ax = r[j];
      const ay = r[j + 1];
      const dx = r[i] - ax;
      const dy = r[i + 1] - ay;
      const L2 = dx * dx + dy * dy || 1e-12;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L2));
      const qx = ax + dx * t;
      const qy = ay + dy * t;
      const d = Math.hypot(x - qx, y - qy);
      if (!best || d < best[2]) best = [qx, qy, d];
    }
  return best;
}
