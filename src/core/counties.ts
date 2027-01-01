import type { ProvinceMap } from './provinces';
import { traceChains } from './trace';
import { milesToKm } from './units';
import { fbm } from './noise';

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

export interface County {
  /** Its index in the list; its province (index into the province map). */
  index: number;
  province: number;
  /** Its middle (km), area (km²) and room (points). */
  x: number;
  y: number;
  area: number;
  room: number;
  /** Where settlements stand in it (km): as many spots as its room, spread evenly through it, the first nearest its middle. */
  spots: number[];
  /** The water each spot stands by ('' none): some spots are on its coast, lake shore or river (for ports and bridges). */
  spotWater: SpotWater[];
}

export type SpotWater = '' | 'coast' | 'lake' | 'river';
/** Share of a county's spots by its water, where it has any (at least one). */
export const WATER_SPOTS = 0.4;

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
  /** Every spot placed so far (x, y), by a coarse cell, so each county spaces its spots against its neighbours'. */
  const placed = new Map<string, number[]>();
  const PLACED_CELL = 40;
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
      // Spots spread evenly through it, some by its water (spotsOf).
      const { spots, water } = spotsOf(pm, p, mine, room, xOf, yOf, placed, PLACED_CELL);
      for (let q = 0; q < spots.length; q += 2) {
        const key = `${Math.floor(spots[q] / PLACED_CELL)},${Math.floor(spots[q + 1] / PLACED_CELL)}`;
        const l = placed.get(key);
        if (l) l.push(spots[q], spots[q + 1]);
        else placed.set(key, [spots[q], spots[q + 1]]);
      }
      counties.push({ index, province: p, x: cx, y: cy, area, room, spots: spots.map((v) => Math.round(v * 100) / 100), spotWater: water });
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

/**
 * The county a place belongs to: the one it stands in, else (a place on a shore or a river's
 * point of the grid) the nearest county point within two grid steps; −1 where there is none.
 */
export function countyNear(pm: ProvinceMap, x: number, y: number): number {
  const c = countyAt(pm, x, y);
  if (c >= 0) return c;
  const { px } = pm.grid;
  let best = -1;
  let bd = Infinity;
  for (let dj = -2; dj <= 2; dj++)
    for (let di = -2; di <= 2; di++) {
      const d = di * di + dj * dj;
      if (d === 0 || d >= bd) continue;
      const q = countyAt(pm, x + di * px, y + dj * px);
      if (q >= 0) [best, bd] = [q, d];
    }
  return best;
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

/** How far people walk to the water (km, about 5 miles): settlements crowd closer within it. */
const WALK_KM = 8;

/** Samples a fine point across (4 × 4 to a point): fine enough to space a county's spots evenly. */
const SUB = 4;

/**
 * A county's spots (REDESIGN.md, "Rivers, counties, spots, paths and traders", step 2): as many as
 * its room, spread evenly through it, with some of them by its water. The county is sampled finely
 * (inside its province's outline, out of any river's water). Samples next to the sea, a lake or a
 * river (big or small) can be water spots: where the county has water, about a quarter of its
 * spots (at least one) stand along it, spaced out along the water, each knowing its water (for
 * ports and bridges). The rest are spread through the county (each the sample furthest from those
 * chosen), then evened out a few times (each moved to the middle of the samples nearest it, the
 * water spots staying where they are). The first spot is the one nearest the county's middle.
 */
function spotsOf(pm: ProvinceMap, p: number, mine: number[], room: number, xOf: (k: number) => number, yOf: (k: number) => number, placed: Map<string, number[]>, cell: number): { spots: number[]; water: SpotWater[] } {
  const { w, h, px } = pm.grid;
  const wrap = pm.wrapKm > 0;
  const rings = pm.rings[p] ?? [];
  // Any river's water over the county (its outline's box near the county's points).
  let bx0 = Infinity;
  let by0 = Infinity;
  let bx1 = -Infinity;
  let by1 = -Infinity;
  for (const k of mine) [bx0, by0, bx1, by1] = [Math.min(bx0, xOf(k) - px), Math.min(by0, yOf(k) - px), Math.max(bx1, xOf(k) + px), Math.max(by1, yOf(k) + px)];
  const rivers = riverRings(pm).filter((r) => r.box[2] >= bx0 && r.box[0] <= bx1 && r.box[3] >= by0 && r.box[1] <= by1).map((r) => r.ring);
  // Water near the county: the points of the sea, lakes and rivers within a point of it.
  const wet: [number, number, SpotWater][] = [];
  const seen = new Set<number>();
  for (const k of mine) {
    const i0 = k % w;
    const j0 = (k / w) | 0;
    for (let dj = -1; dj <= 1; dj++)
      for (let di = -1; di <= 1; di++) {
        // Beside it (not across a corner), or on it (a river running through).
        if (di && dj) continue;
        const j = j0 + dj;
        let i = i0 + di;
        if (j < 0 || j >= h) continue;
        if (i < 0 || i >= w) {
          if (!wrap) continue;
          i = ((i % w) + w) % w;
        }
        const m = j * w + i;
        if (seen.has(m)) continue;
        seen.add(m);
        const l = pm.label[m];
        const kind = l >= 0 ? pm.provinces[l].kind : '';
        const t: SpotWater = kind === 'sea' ? 'coast' : kind === 'lake' ? 'lake' : pm.river?.[m] ? 'river' : '';
        if (t) wet.push([xOf(k) + di * px, yOf(k) + dj * px, t]);
      }
  }
  // The county finely sampled: inside the province's outline, out of a river's water.
  const sx: number[] = [];
  const sy: number[] = [];
  for (const k of mine)
    for (let a = 0; a < SUB; a++)
      for (let b = 0; b < SUB; b++) {
        const x = xOf(k) + ((a + 0.5) / SUB - 0.5) * px;
        const y = yOf(k) + ((b + 0.5) / SUB - 0.5) * px;
        if (rings.length && !insideRings(rings, x, y)) continue;
        // (Each river stretch by itself: neighbouring stretches overlap where they meet.)
        if (rivers.some((r) => insideRings([r], x, y))) continue;
        sx.push(x);
        sy.push(y);
      }
  // Too small to sample (a sliver): its own points, a little apart.
  if (sx.length < room) {
    for (const k of mine) [sx.push(xOf(k)), sy.push(yOf(k))];
  }
  const S = sx.length;
  const d2 = (i: number, x: number, y: number) => {
    let dx = Math.abs(sx[i] - x);
    if (wrap) dx = Math.min(dx, pm.wrapKm - dx);
    return dx * dx + (sy[i] - y) ** 2;
  };
  // Samples by the water: those nearest a water point (each knowing which water it is).
  const byWater: SpotWater[] = new Array(S).fill('');
  const near = new Float64Array(S).fill(Infinity);
  for (let i = 0; i < S; i++)
    for (const [x, y, t] of wet) {
      const d = d2(i, x, y);
      if (d < near[i]) [near[i], byWater[i]] = [d, t];
    }
  // How closely settlements crowd at each sample (spacing goes as one over its square root):
  // closer within walking distance of water (up to four times as crowded at the shore, half the spacing), and
  // varying a little from place to place, so no two stretches of country look ruled alike.
  const rho = new Float64Array(S);
  for (let i = 0; i < S; i++) {
    const dw = byWater[i] ? Math.sqrt(near[i]) : Infinity;
    const byW = dw < WALK_KM ? 1 + 3 * (1 - dw / WALK_KM) : 1;
    rho[i] = byW * Math.exp(2.5 * fbm(sx[i], sy[i], 12, 3, 9173, 3));
  }
  // By a river: on its points (they carry the river itself). By the sea or a lake: those nearest its
  // shore (half a point off its points), within a quarter of a point of the nearest.
  const candidates: number[] = [];
  let shore = Infinity;
  for (let i = 0; i < S; i++) if (byWater[i] && byWater[i] !== 'river') shore = Math.min(shore, Math.sqrt(near[i]));
  for (let i = 0; i < S; i++) {
    const d = Math.sqrt(near[i]);
    if (byWater[i] === 'river' ? d <= px * 0.6 : byWater[i] && shore <= px * 1.85 && d <= Math.max(px * 0.85, shore + px * 0.25)) candidates.push(i);
  }
  const nWater = candidates.length ? Math.max(1, Math.min(room - 1 || 1, Math.round(room * WATER_SPOTS))) : 0;
  // The middle of the county.
  let mx = 0;
  let my = 0;
  for (let i = 0; i < S; i++) [mx, my] = [mx + sx[i], my + sy[i]];
  [mx, my] = [mx / S, my / S];
  const chosen: number[] = [];
  // How far each sample is from the nearest spot, as crowding makes it seem (farther where more crowd).
  const gap = new Float64Array(S).fill(Infinity);
  const take = (i: number) => {
    chosen.push(i);
    for (let q = 0; q < S; q++) gap[q] = Math.min(gap[q], d2(q, sx[i], sy[i]) * rho[q]);
  };
  // Spots already placed in the counties round it count too: no crowding at a border, no empty band along it.
  const reachCells = 1;
  const bx = (v: number) => Math.floor(v / cell);
  const near0 = new Set<string>();
  for (let i = 0; i < S; i++) for (let a = -reachCells; a <= reachCells; a++) for (let b = -reachCells; b <= reachCells; b++) near0.add(`${bx(sx[i]) + a},${bx(sy[i]) + b}`);
  const around: number[] = [];
  for (const key of near0) around.push(...(placed.get(key) ?? []));
  const gapAround = new Float64Array(S).fill(Infinity);
  for (let q = 0; q < S; q++) for (let a = 0; a < around.length; a += 2) gapAround[q] = Math.min(gapAround[q], d2(q, around[a], around[a + 1]) * rho[q]);
  // Water spots: the one nearest the middle, then each furthest along the water from those chosen.
  if (nWater) {
    take(candidates.reduce((b, i) => (d2(i, mx, my) < d2(b, mx, my) ? i : b)));
    // More only where the water runs on far enough (half an even spacing apart, at least).
    const apart = (S / room) * (px / SUB) ** 2 * 0.25;
    while (chosen.length < nWater) {
      const best = candidates.reduce((b, i) => (gap[i] > gap[b] ? i : b));
      if (gap[best] <= apart) break;
      take(best);
    }
  }
  const fixed = chosen.length;
  // The rest through the county: each the sample furthest from those chosen (the first, with no water, nearest the middle).
  if (!chosen.length) take([...Array(S).keys()].reduce((b, i) => (d2(i, mx, my) < d2(b, mx, my) ? i : b)));
  for (let q = 0; q < S; q++) gap[q] = Math.min(gap[q], gapAround[q]);
  while (chosen.length < room) {
    let best = 0;
    for (let i = 1; i < S; i++) if (gap[i] > gap[best]) best = i;
    if (gap[best] <= 0) break;
    take(best);
  }
  // Evened out: each free spot to the middle of the samples nearest it (snapped to a sample).
  const px2 = chosen.map((i) => sx[i]);
  const py2 = chosen.map((i) => sy[i]);
  const pick = chosen.slice();
  // A few gentle rounds only (each spot half way to the middle of its samples, as crowding weighs
  // them), so the spacing stays a little uneven, as real country is, and spots keep near the borders.
  for (let round = 0; round < 2; round++) {
    const ax = new Float64Array(pick.length);
    const ay = new Float64Array(pick.length);
    const an = new Float64Array(pick.length);
    for (let i = 0; i < S; i++) {
      let b = 0;
      let bd = Infinity;
      for (let c = 0; c < pick.length; c++) {
        const d = d2(i, px2[c], py2[c]);
        if (d < bd) [bd, b] = [d, c];
      }
      // Across the seam, toward the spot.
      let x = sx[i];
      if (wrap && Math.abs(x - px2[b]) > pm.wrapKm / 2) x -= Math.sign(x - px2[b]) * pm.wrapKm;
      ax[b] += x * rho[i];
      ay[b] += sy[i] * rho[i];
      an[b] += rho[i];
    }
    for (let c = fixed; c < pick.length; c++) {
      if (!an[c]) continue;
      const cx = (px2[c] + ax[c] / an[c]) / 2;
      const cy = (py2[c] + ay[c] / an[c]) / 2;
      let s = 0;
      let sd = Infinity;
      for (let i = 0; i < S; i++) {
        const d = d2(i, cx, cy);
        if (d < sd) [sd, s] = [d, i];
      }
      // Never onto another spot's sample.
      if (s !== pick[c] && pick.includes(s)) continue;
      pick[c] = s;
      [px2[c], py2[c]] = [sx[s], sy[s]];
    }
  }
  // The first spot is the one nearest the middle (where the county's first settlement goes).
  let first = 0;
  for (let c = 1; c < pick.length; c++) if (d2(pick[c], mx, my) < d2(pick[first], mx, my)) first = c;
  const order = [first, ...pick.map((_, c) => c).filter((c) => c !== first)];
  const spots: number[] = [];
  const water: SpotWater[] = [];
  for (const c of order) {
    spots.push(sx[pick[c]], sy[pick[c]]);
    water.push(c < fixed ? byWater[pick[c]] : '');
  }
  // More room than samples (a sliver): the rest stacked on its samples.
  for (let q = 0; spots.length < room * 2; q++) {
    spots.push(sx[q % S], sy[q % S]);
    water.push('');
  }
  return { spots, water };
}

/** The river provinces' outlines with their boxes (worked out once for each province map). */
const riverCache = new WeakMap<ProvinceMap, { ring: number[]; box: [number, number, number, number] }[]>();
function riverRings(pm: ProvinceMap): { ring: number[]; box: [number, number, number, number] }[] {
  let out = riverCache.get(pm);
  if (out) return out;
  out = [];
  pm.provinces.forEach((q, l) => {
    if (q.kind !== 'river') return;
    for (const ring of pm.rings[l] ?? []) {
      const box: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
      for (let i = 0; i < ring.length; i += 2) [box[0], box[1], box[2], box[3]] = [Math.min(box[0], ring[i]), Math.min(box[1], ring[i + 1]), Math.max(box[2], ring[i]), Math.max(box[3], ring[i + 1])];
      out!.push({ ring, box });
    }
  });
  riverCache.set(pm, out);
  return out;
}
