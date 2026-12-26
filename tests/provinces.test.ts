import { beforeAll, describe, expect, it } from 'vitest';
import { computeClimate, type Climate } from '../src/core/climate';
import { brushDefaults, type BrushId, type Stroke, type Surface } from '../src/core/paint';
import { defaultSettings } from '../src/core/settings';
import { KM_PER_DEGREE } from '../src/core/units';
import { fineGeography, sampleGround } from '../src/core/finegeo';
import { generateProvinces, provinceIndexAt, type ProvinceCache, type ProvinceMap } from '../src/core/provinces';
import { riverNetwork } from '../src/core/water';
import { countiesOf } from '../src/core/counties';
import { spotNet } from '../src/core/spotnet';
import { createWorld } from '../src/core/world';
import * as terrain from '../src/core/terrain';
import { parseWorld } from '../src/core/storage';

/** A continent with a mountain range, a forest, a big river and a lake. */
const north = 40;
const settings = defaultSettings({ widthKm: 6000, heightKm: 50 * KM_PER_DEGREE, northLatitude: north, edges: 'wrap', seed: 11 });
const yAt = (lat: number) => (north - lat) * KM_PER_DEGREE;
const line = (pts: [number, number][], step = 60) => {
  const out: number[] = [];
  for (let k = 0; k < pts.length - 1; k++) {
    const [ax, ay] = pts[k];
    const [bx, by] = pts[k + 1];
    const n = Math.ceil(Math.hypot(bx - ax, by - ay) / step);
    for (let i = 0; i < n; i++) out.push(ax + ((bx - ax) * i) / n, ay + ((by - ay) * i) / n);
  }
  out.push(...pts[pts.length - 1]);
  return out;
};
const surface: Surface = { strokes: [], nextId: 1 };
const add = (brush: BrushId, pts: number[], o: Partial<Stroke> = {}) => surface.strokes.push({ ...brushDefaults(brush), id: surface.nextId++, pts, roughness: 0.2, ...o } as Stroke);
add('land', line([[3000, yAt(30)], [3000, yAt(-5)]]), { size: 2200 });
add('mountains', line([[2300, yAt(28)], [2300, yAt(12)]], 25), { size: 200, strength: 1 });
add('forest', line([[3300, yAt(25)], [3500, yAt(15)]]), { size: 500 });
add('river', line([[2600, yAt(20)], [3200, yAt(10)], [4100, yAt(5)]]), { width: 2 });
add('lake', line([[3700, yAt(22)], [3760, yAt(22)]]), { size: 120 });
add('cliffs', line([[2700, yAt(5)], [3100, yAt(0)]], 10));
add('canyon', line([[3500, yAt(12)], [3800, yAt(4)]], 10), { size: 70 });
add('ravine', line([[2500, yAt(8)], [2750, yAt(14)]], 10));

let cl: Climate;
let pm: ProvinceMap;
const SIZE_MI = 50;
beforeAll(() => {
  cl = computeClimate(surface, settings);
  pm = generateProvinces(surface, settings, cl, { sizeMi: SIZE_MI, seaFactor: 3 });
}, 120000);

/** Connected pieces (4 neighbours, wrapping east–west) of each label. */
function pieces(label: Int32Array, w: number, h: number): Map<number, number> {
  const seen = new Uint8Array(w * h);
  const out = new Map<number, number>();
  for (let k = 0; k < w * h; k++) {
    if (seen[k] || label[k] < 0) continue;
    const l = label[k];
    out.set(l, (out.get(l) ?? 0) + 1);
    const st = [k];
    seen[k] = 1;
    while (st.length) {
      const c = st.pop()!;
      const i = c % w;
      const j = (c / w) | 0;
      for (const m of [i > 0 ? c - 1 : c + w - 1, i < w - 1 ? c + 1 : c - w + 1, j > 0 ? c - w : -1, j < h - 1 ? c + w : -1]) {
        if (m >= 0 && !seen[m] && label[m] === l) {
          seen[m] = 1;
          st.push(m);
        }
      }
    }
  }
  return out;
}

describe('fine geography', () => {
  it('keeps every region and water in one piece', () => {
    const fine = cl.geo!.fine!;
    for (const arr of [fine.region, fine.water]) {
      const split = [...pieces(arr, fine.grid.w, fine.grid.h)].filter(([, c]) => c > 1);
      expect(split).toEqual([]);
    }
  });
  it('puts painted mountains in a mountain or highland region', () => {
    const fine = cl.geo!.fine!;
    const g = sampleGround(surface, settings, fine.grid);
    let high = 0;
    let inRange = 0;
    for (let k = 0; k < g.band.length; k++) {
      // High mountains and peaks (not foothills, highlands or plateaus).
      if (g.band[k] < 3 || g.band[k] >= 5) continue;
      high++;
      const kind = cl.geo!.regions[fine.region[k]]?.kind;
      if (kind === 'Mountains' || kind === 'Highlands') inRange++;
    }
    expect(high).toBeGreaterThan(20);
    expect(inRange / high).toBeGreaterThan(0.9);
  });
});

describe('provinces', () => {
  it('splits land and sea into provinces about the size asked for', () => {
    const land = pm.provinces.filter((p) => p.kind === 'land');
    const sea = pm.provinces.filter((p) => p.kind === 'sea');
    expect(land.length).toBeGreaterThan(100);
    expect(sea.length).toBeGreaterThan(10);
    const across = land.map((p) => Math.sqrt(p.area) / 1.609344).sort((a, b) => a - b);
    const median = across[Math.floor(across.length / 2)];
    expect(median).toBeGreaterThan(SIZE_MI * 0.75);
    expect(median).toBeLessThan(SIZE_MI * 1.25);
    // Sea provinces are bigger.
    const seaMedian = sea.map((p) => p.area).sort((a, b) => a - b)[Math.floor(sea.length / 2)];
    expect(seaMedian).toBeGreaterThan(land[Math.floor(land.length / 2)].area * 3);
  });
  it('makes every province one piece', () => {
    const split = [...pieces(pm.label, pm.grid.w, pm.grid.h)].filter(([, c]) => c > 1);
    expect(split).toEqual([]);
  });
  it('never mixes land and sea, or crosses a region border', () => {
    const g = sampleGround(surface, settings, pm.grid);
    const fg = fineGeography(cl, g, settings.seed);
    let mixed = 0;
    let crossed = 0;
    let landPts = 0;
    for (let k = 0; k < pm.label.length; k++) {
      const p = pm.provinces[pm.label[k]];
      if (g.land[k] && !g.lake[k]) {
        landPts++;
        if (p.kind === 'sea') mixed++;
        // Lowland provinces keep to their region (a mountain range or canyon is one zone across regions).
        else if (p.kind === 'land' && !['Mountains', 'Highlands', 'Foothills', 'Plateau', 'Canyon'].includes(p.terrain) && fg.region[k] !== p.region) crossed++;
      } else if (!g.land[k] && p.kind !== 'sea') mixed++;
    }
    // The coast is a hard line: not one point of land in a sea province, nor of sea in a land one.
    expect(mixed).toBe(0);
    expect(crossed / landPts).toBeLessThan(0.01);
  });
  it('lays the coast between land and sea provinces on the painted coastline itself', () => {
    // How far each point of a border between land and sea is from the painted coastline: the ground
    // sampled finely round it, the nearest place where land meets sea.
    const { evaluate } = terrain;
    // Sampled as finely as the map draws the coast at its closest.
    const q = 0.3;
    const W = 2 * Math.round(3 / q) + 1;
    const c0 = (W - 1) / 2;
    const ds: number[] = [];
    for (const b of pm.borders) {
      if (b.a < 0 || b.b < 0 || (pm.provinces[b.a].kind === 'sea') === (pm.provinces[b.b].kind === 'sea')) continue;
      for (let i = 0; i < b.pts.length; i += 6) {
        const x = b.pts[i];
        const y = b.pts[i + 1];
        const f = evaluate(surface, { x0: x - c0 * q, y0: y - c0 * q, px: q, w: W, h: W }, { seed: settings.seed, wrapKm: settings.widthKm, noRelief: true });
        let best = Infinity;
        for (let j = 0; j < W; j++) for (let k = 0; k < W - 1; k++) {
          const a = f.ground[j * W + k] >= 1.5;
          const c = f.ground[j * W + k + 1] >= 1.5;
          const e = f.ground[Math.min(W - 1, j + 1) * W + k] >= 1.5;
          if (a !== c || a !== e) best = Math.min(best, Math.hypot(k - c0, j - c0) * q);
        }
        ds.push(best);
      }
    }
    expect(ds.length).toBeGreaterThan(100);
    ds.sort((a, b) => a - b);
    const mean = ds.reduce((a, b) => a + (Number.isFinite(b) ? b : 3), 0) / ds.length;
    const p95 = ds[Math.floor(ds.length * 0.95)];
    // On the coastline: within a sample or so of it (before: a few km off, and up to a grid step).
    expect(mean).toBeLessThan(0.3);
    expect(p95).toBeLessThan(0.6);
    expect(ds[ds.length - 1]).toBeLessThan(1.5);
  }, 120000);
  it('gives an island too small to stand alone a province of its own, never folding it into the sea', () => {
    const s2 = defaultSettings({ widthKm: 2000, heightKm: 1500, northLatitude: 30, seed: 5 });
    const sf: Surface = { strokes: [], nextId: 1 };
    const put = (brush: BrushId, pts: number[], o: Partial<Stroke> = {}) => sf.strokes.push({ ...brushDefaults(brush), id: sf.nextId++, pts, roughness: 0, ...o } as Stroke);
    put('land', [700, 750], { size: 900 });
    // A speck of an island, far smaller than a province (a couple of fine points).
    put('land', [1600, 750], { size: 34 });
    const c2 = computeClimate(sf, s2);
    const m = generateProvinces(sf, s2, c2, { sizeMi: 50, seaFactor: 3 });
    const g = sampleGround(sf, s2, m.grid);
    let isle = 0;
    for (let k = 0; k < m.label.length; k++) {
      const p = m.provinces[m.label[k]];
      if (g.land[k] && !g.lake[k]) expect(p.kind).not.toBe('sea');
      else if (!g.land[k]) expect(p.kind).toBe('sea');
      const x = m.grid.x0 + (k % m.grid.w) * m.grid.px;
      if (g.land[k] && x > 1400) isle++;
    }
    expect(isle).toBeGreaterThan(0);
  }, 120000);
  it('gives mountains, lakes and big rivers their due', () => {
    // A range is split into mountain provinces (only the heart of a wide one is impassable).
    const mountains = pm.provinces.filter((p) => p.kind === 'land' && (p.terrain === 'Mountains' || p.terrain === 'Highlands'));
    const waste = pm.provinces.filter((p) => p.kind === 'wasteland');
    expect(mountains.length).toBeGreaterThan(2);
    expect(mountains.reduce((a, p) => a + p.area, 0)).toBeGreaterThan(waste.reduce((a, p) => a + p.area, 0));
    expect(pm.provinces.some((p) => p.kind === 'lake')).toBe(true);
    expect(pm.provinces.some((p) => p.river)).toBe(true);
    // No province holds land on both banks of the big river: walk across it and the province changes.
    const g = sampleGround(surface, settings, pm.grid);
    const { w } = pm.grid;
    let crossings = 0;
    let same = 0;
    for (let k = 0; k < pm.label.length - 3 * w; k++) {
      // A straight run north–south: land, big river, land.
      if (!g.land[k] || g.river[k] === 2 || g.lake[k]) continue;
      let q = k + w;
      let wide = 0;
      while (q < pm.label.length && g.river[q] === 2 && wide < 6) {
        q += w;
        wide++;
      }
      if (!wide || q >= pm.label.length || !g.land[q] || g.river[q] === 2 || g.lake[q]) continue;
      crossings++;
      if (pm.label[k] === pm.label[q]) same++;
    }
    expect(crossings).toBeGreaterThan(10);
    expect(same / crossings).toBeLessThan(0.05);
  });
  it('lists each province’s neighbours both ways', () => {
    for (let i = 0; i < pm.provinces.length; i++) for (const j of pm.provinces[i].neighbours) expect(pm.provinces[j].neighbours).toContain(i);
    expect(pm.provinces.some((p) => p.coastal)).toBe(true);
  });
  it('keeps each province (and its id) in place when updated after repainting', () => {
    const more: Surface = { strokes: [...surface.strokes, { ...brushDefaults('land'), id: 999, pts: line([[4400, yAt(10)], [4700, yAt(12)]]), size: 400, roughness: 0.2 } as Stroke], nextId: 1000 };
    const cl2 = computeClimate(more, settings);
    const next = generateProvinces(more, settings, cl2, { sizeMi: SIZE_MI, seaFactor: 3, saved: pm.saved });
    const idAt = (m: ProvinceMap, k: number) => m.provinces[m.label[k]].id;
    // Away from the new land, provinces stay as they were.
    let kept = 0;
    let total = 0;
    for (let k = 0; k < pm.label.length; k++) {
      const x = pm.grid.x0 + (k % pm.grid.w) * pm.grid.px;
      if (x > 3900) continue;
      total++;
      if (idAt(pm, k) === idAt(next, k)) kept++;
    }
    expect(kept / total).toBeGreaterThan(0.95);
    expect(next.saved.nextId).toBeGreaterThan(pm.saved.nextId);
  }, 60000);
  it('is saved with the world', () => {
    const w = { ...createWorld(settings), surface, provinces: pm.saved };
    const back = parseWorld(JSON.stringify(w));
    expect(back.provinces?.ids.length).toBe(pm.saved.ids.length);
    expect(back.provinces?.seeds).toEqual(pm.saved.seeds);
    expect(parseWorld(JSON.stringify({ ...w, provinces: { v: 1, sizeMi: 40 } })).provinces).toBeUndefined();
  });
  it('reshapes and merges provinces with the paint tool, and keeps the edits', () => {
    // Two neighbouring land provinces: paint all of the second with the first.
    const a = pm.provinces.findIndex((p) => p.kind === 'land' && p.neighbours.some((q) => pm.provinces[q].kind === 'land'));
    const b = pm.provinces[a].neighbours.find((q) => pm.provinces[q].kind === 'land')!;
    const A = pm.provinces[a];
    const B = pm.provinces[b];
    const r = Math.sqrt(B.area) * 1.5;
    const saved = { ...pm.saved, edits: [{ id: A.id, r, pts: [B.x, B.y] }] };
    const cache: ProvinceCache = {};
    const first = generateProvinces(surface, settings, cl, { sizeMi: SIZE_MI, seaFactor: 3, saved: pm.saved }, cache);
    const edited = generateProvinces(surface, settings, cl, { sizeMi: SIZE_MI, seaFactor: 3, saved }, cache);
    const grownA = edited.provinces.find((p) => p.id === A.id)!;
    expect(grownA.area).toBeGreaterThan(A.area + B.area * 0.5);
    // B is gone (or nearly all of it), and nothing went from land to sea.
    const bAfter = edited.provinces.find((p) => p.id === B.id);
    expect(bAfter ? bAfter.area : 0).toBeLessThan(B.area * 0.3);
    expect(grownA.kind).toBe('land');
    // Still every province one piece.
    expect([...pieces(edited.label, edited.grid.w, edited.grid.h)].filter(([, c]) => c > 1)).toEqual([]);
    // The edit is kept, and grown again without the cache it comes out the same.
    expect(edited.saved.edits?.length).toBe(1);
    const again = generateProvinces(surface, settings, cl, { sizeMi: SIZE_MI, seaFactor: 3, saved: edited.saved });
    expect(Array.from(again.label)).toEqual(Array.from(edited.label));
    expect(first.provinces.length).toBe(pm.provinces.length);
  }, 60000);
  it('starts mountain provinces at the foot of the range, cuts at cliffs, and gives canyons their own', () => {
    const g = sampleGround(surface, settings, pm.grid);
    const { w } = pm.grid;
    // The foothills belong to the mountain provinces.
    let foot = 0;
    let inRange = 0;
    for (let k = 0; k < g.band.length; k++) {
      if (!g.land[k] || g.band[k] !== 6) continue;
      foot++;
      if (['Mountains', 'Highlands', 'Foothills'].includes(pm.provinces[pm.label[k]].terrain) || pm.provinces[pm.label[k]].kind === 'wasteland') inRange++;
    }
    expect(foot).toBeGreaterThan(10);
    expect(inRange / foot).toBeGreaterThan(0.8);
    // Across a cliff the province changes.
    let across = 0;
    let same = 0;
    for (let k = w; k < g.cliff.length - w; k++) {
      if (!g.cliff[k]) continue;
      // Along the painted cliff, away from its ends (a province may go round the tip of a cliff).
      const x = pm.grid.x0 + (k % w) * pm.grid.px;
      if (x < 2800 || x > 3000) continue;
      for (const [a, b] of [[k - 1, k + 1], [k - w, k + w]]) {
        if (!g.land[a] || !g.land[b] || g.cliff[a] || g.cliff[b] || g.gorge[a] || g.gorge[b]) continue;
        if (pm.provinces[pm.label[a]].kind !== 'land' || pm.provinces[pm.label[b]].kind !== 'land') continue;
        across++;
        if (pm.label[a] === pm.label[b]) {
          same++;
        }
      }
    }
    expect(across).toBeGreaterThan(3);
    expect(same / across).toBeLessThan(0.15);
    // Inside the canyon: provinces of its own, not shared with the land round it.
    expect(pm.provinces.some((p) => p.terrain === 'Canyon')).toBe(true);
    // Even a narrow ravine holds provinces of its own.
    expect(pm.provinces.some((p) => p.terrain === 'Ravine')).toBe(true);
    let gorge = 0;
    let mixed = 0;
    for (let k = 0; k < g.gorge.length; k++) if (g.gorge[k]) {
      gorge++;
      if (!['Canyon', 'Ravine'].includes(pm.provinces[pm.label[k]].terrain)) mixed++;
    }
    expect(mixed / gorge).toBeLessThan(0.1);
    // Ravine and canyon edges are hard: no province holds ground both in and out.
    const leak: string[] = [];
    for (let k = 0; k < g.gorge.length; k++) if (g.land[k] && !g.gorge[k] && !g.lake[k] && ['Canyon', 'Ravine'].includes(pm.provinces[pm.label[k]].terrain)) leak.push(`${k}:c${g.cliff[k]}r${g.river[k]}b${g.band[k]}`);
    expect(leak).toEqual([]);
  });
  it('has its own size for mountain provinces', () => {
    const big = generateProvinces(surface, settings, cl, { sizeMi: SIZE_MI, seaFactor: 3, mountainMi: SIZE_MI * 2 });
    const median = (m: ProvinceMap) => {
      const a = m.provinces.filter((p) => p.kind === 'land' && ['Mountains', 'Highlands', 'Foothills'].includes(p.terrain)).map((p) => p.area).sort((x, y) => x - y);
      return a[Math.floor(a.length / 2)];
    };
    expect(median(big)).toBeGreaterThan(median(pm) * 1.8);
    expect(big.saved.mountainMi).toBe(SIZE_MI * 2);
    // Lowland provinces stay their own size.
    const low = (m: ProvinceMap) => m.provinces.filter((p) => p.terrain === 'Forest').length;
    expect(Math.abs(low(big) - low(pm))).toBeLessThan(low(pm) * 0.2);
  });
  it('gives wide rivers provinces of their own, and sizes rivers, canyons and ravines by their own adjusters', () => {
    const rivers = pm.provinces.filter((p) => p.kind === 'river');
    expect(rivers.length).toBeGreaterThan(1);
    expect(rivers.every((p) => p.terrain === 'River')).toBe(true);
    // The land beside them knows it is on a river.
    expect(pm.provinces.some((p) => p.kind === 'land' && p.river && p.neighbours.some((q) => pm.provinces[q].kind === 'river'))).toBe(true);
    const count = (m: ProvinceMap, t: string) => m.provinces.filter((p) => p.terrain === t).length;
    const bigger = generateProvinces(surface, settings, cl, { sizeMi: SIZE_MI, seaFactor: 3, riverMi: SIZE_MI * 3, canyonMi: SIZE_MI * 3, ravineMi: SIZE_MI * 3 });
    expect(count(bigger, 'River')).toBeLessThan(count(pm, 'River'));
    expect(count(bigger, 'Canyon')).toBeLessThan(count(pm, 'Canyon'));
    expect(count(bigger, 'River')).toBeGreaterThan(0);
    expect(bigger.saved.riverMi).toBe(SIZE_MI * 3);
    // Only rivers at least so wide have provinces.
    const none = generateProvinces(surface, settings, cl, { sizeMi: SIZE_MI, seaFactor: 3, riverMinKm: 9 });
    expect(count(none, 'River')).toBe(0);
  }, 60000);

  it('makes a big river’s provinces its water only, the land meeting on its line', () => {
    const rivers = pm.provinces.map((p, i) => [p, i] as const).filter(([p]) => p.kind === 'river');
    // No point of the grid belongs to a river: the land beside it holds it all.
    for (let k = 0; k < pm.label.length; k++) if (pm.label[k] >= 0) expect(pm.provinces[pm.label[k]].kind).not.toBe('river');
    // Each river province is its water: an outline about as wide as the river (2 km here), not a strip of land.
    for (const [p, i] of rivers) {
      expect(pm.rings[i].length).toBe(1);
      let len = 0;
      const r = pm.rings[i][0];
      for (let q = 2; q < r.length; q += 2) len += Math.hypot(r[q] - r[q - 2], r[q + 1] - r[q - 1]);
      // Half the outline is about its length.
      expect(p.area / (len / 2)).toBeLessThan(4);
      // Found where it is, over the land.
      expect(provinceIndexAt(pm, p.x, p.y)).toBe(i);
    }
    // The land either side meets on the river's own line.
    const line = [...riverNetwork(surface).values()][0].stroke.pts;
    const toLine = (x: number, y: number) => {
      let best = Infinity;
      for (let q = 0; q + 3 < line.length; q += 2) {
        const [ax, ay, bx, by] = [line[q], line[q + 1], line[q + 2], line[q + 3]];
        const L2 = (bx - ax) ** 2 + (by - ay) ** 2 || 1e-9;
        const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / L2));
        best = Math.min(best, Math.hypot(x - ax - (bx - ax) * t, y - ay - (by - ay) * t));
      }
      return best;
    };
    const px = pm.grid.px;
    let along = 0;
    for (const b of pm.borders) {
      if (b.a < 0 || b.b < 0 || pm.provinces[b.a].kind !== 'land' || pm.provinces[b.b].kind !== 'land') continue;
      const d: number[] = [];
      for (let q = 0; q < b.pts.length; q += 2) d.push(toLine(b.pts[q], b.pts[q + 1]));
      if (d.filter((v) => v < px).length < d.length * 0.5) continue;
      along++;
      // Every point near the river lies on its line (the sampled line, to a few hundred metres).
      for (let q = 1; q < d.length - 1; q++) if (d[q] < px) expect(d[q]).toBeLessThan(0.5);
    }
    expect(along).toBeGreaterThan(2);
    // Neighbours: the land on both banks, the next stretch, and the sea at its mouth.
    for (const [p] of rivers) expect(p.neighbours.filter((q) => pm.provinces[q].kind === 'land').length).toBeGreaterThanOrEqual(2);
    expect(rivers.some(([p]) => p.neighbours.some((q) => pm.provinces[q].kind === 'river'))).toBe(true);
    expect(rivers.some(([p]) => p.neighbours.some((q) => pm.provinces[q].kind === 'sea' || pm.provinces[q].kind === 'lake'))).toBe(true);
    // Counties the river runs through have spots by it (for bridges and river ports), out of its water.
    const cm = countiesOf(pm);
    const byRiver = cm.counties.filter((c) => c.spotWater.includes('river'));
    expect(byRiver.length).toBeGreaterThan(3);
    for (const c of byRiver)
      c.spotWater.forEach((t, i) => {
        if (t !== 'river') return;
        const x = c.spots[2 * i];
        const y = c.spots[2 * i + 1];
        // Beside a point the river (as drawn, meanders and all) runs through.
        let best = Infinity;
        for (let k = 0; k < pm.label.length; k++) if (pm.river?.[k]) best = Math.min(best, Math.hypot(pm.grid.x0 + (k % pm.grid.w) * px - x, pm.grid.y0 + Math.floor(k / pm.grid.w) * px - y));
        expect(best).toBeLessThan(px * 0.7);
        expect(pm.provinces[provinceIndexAt(pm, x, y)].kind).not.toBe('river');
      });
    // The spot network crosses the river (where a bridge may stand), mostly from bank to bank.
    const net = spotNet(pm);
    const crossings = [...net.crossing.keys()].filter((e) => net.crossing[e]);
    expect(crossings.length).toBeGreaterThan(2);
    expect(crossings.filter((e) => net.water[net.a[e]] === 'river' && net.water[net.b[e]] === 'river').length).toBeGreaterThan(crossings.length / 2);
    // Updated, each keeps its id.
    const again = generateProvinces(surface, settings, cl, { sizeMi: SIZE_MI, seaFactor: 3, saved: pm.saved });
    expect(again.provinces.filter((p) => p.kind === 'river').map((p) => p.id)).toEqual(rivers.map(([p]) => p.id));
    expect(new Set(again.provinces.map((p) => p.id)).size).toBe(again.provinces.length);
  }, 60000);
});
