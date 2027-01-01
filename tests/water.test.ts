import { describe, expect, it } from 'vitest';
import { brushDefaults, emptySurface, type BrushId, type Stroke, type Surface } from '../src/core/paint';
import { evaluate, surfaceAt } from '../src/core/terrain';
import { finishCourse, flowAt, mouthOf, pointAt, riverNetwork, widthAt, widthForFlow } from '../src/core/water';
import { computeClimate } from '../src/core/climate';
import { defaultSettings } from '../src/core/settings';
import { generateProvinces, PROVINCE_DEFAULTS } from '../src/core/provinces';

const o = { seed: 5, wrapKm: 0 };
function world(...strokes: [BrushId, number[], Partial<Stroke>?][]): Surface {
  const s = emptySurface();
  for (const [brush, pts, extra] of strokes) s.strokes.push({ ...brushDefaults(brush), id: s.nextId++, pts, roughness: 0, variation: 0, ...extra });
  return s;
}
/** Add a river through clicked points and settle its course, as the map does. */
function river(s: Surface, ctrl: number[], extra: Partial<Stroke> = {}): Stroke {
  const st: Stroke = { ...brushDefaults('river'), id: s.nextId++, pts: ctrl.slice(0, 4), route: 'points', ctrl, ...extra };
  s.strokes = [...s.strokes, st];
  const c = finishCourse(s, st, o);
  const done = { ...st, pts: c.pts, joins: c.joins, falls: c.falls.length ? c.falls : undefined };
  s.strokes = s.strokes.map((x) => (x.id === st.id ? done : x));
  return done;
}
const land: [BrushId, number[], Partial<Stroke>?] = ['land', [0, 300, 1000, 300], { size: 700 }];

describe('rivers', () => {
  it('find a course around mountains instead of over them', () => {
    const s = world(land, ['mountains', [500, 150, 500, 350], { size: 120, strength: 1 }]);
    const r = river(s, [300, 250, 700, 250]);
    let maxMountain = 0;
    for (let k = 0; k < r.pts.length; k += 2) maxMountain = Math.max(maxMountain, surfaceAt(s, r.pts[k], r.pts[k + 1], o).mountain);
    expect(maxMountain).toBeLessThan(0.3);
    // It still runs from the first point to the last.
    expect([r.pts[0], r.pts[1]]).toEqual([300, 250]);
    expect([r.pts[r.pts.length - 2], r.pts[r.pts.length - 1]]).toEqual([700, 250]);
  });

  it('grow downstream, and a river that ends in another makes it bigger from there on', () => {
    const s = world(land);
    const main = river(s, [100, 300, 900, 300]);
    // Click the last point on the main river, as you would on the map.
    let k = 0;
    while (main.pts[k] < 500) k += 2;
    const trib = river(s, [500, 100, main.pts[k], main.pts[k + 1]]);
    expect(trib.joins?.id).toBe(main.id);
    const net = riverNetwork(s);
    const m = net.get(main.id)!;
    const at = trib.joins!.at;
    expect(flowAt(m, at + 1)).toBeGreaterThan(flowAt(m, at - 1) + 0.25);
    expect(widthForFlow(flowAt(m, m.total))).toBeGreaterThan(widthForFlow(flowAt(m, 0)));
  });

  it('fall over a plateau rim, with a pool at the foot and green ground around (an oasis)', () => {
    const s = world(land, ['plateau', [400, 200, 600, 200], { size: 160 }], ['dunes', [500, 300, 500, 450], { size: 300 }]);
    const r = river(s, [500, 200, 500, 450]);
    expect(r.falls?.length).toBe(1);
    const fall = r.falls![0];
    expect(fall.to).toBeGreaterThanOrEqual(fall.at);
    // Just below the fall there is a pool, and well-watered ground in the dunes around it.
    const info = riverNetwork(s).get(r.id)!;
    let pool = false;
    let wet = 0;
    for (let d = 0; d < 3; d += 0.1) {
      const [x, y] = pointAt(info, fall.to + d);
      const p = surfaceAt(s, x, y, o);
      if (p.water === 'lake') pool = true;
      wet = Math.max(wet, surfaceAt(s, x + 3, y, o).wet);
    }
    expect(pool).toBe(true);
    expect(wet).toBeGreaterThan(0.5);
  });
});

describe('volcanoes and lakes', () => {
  it('a volcano is a mountain with zones, and volcanic ground', () => {
    const s = world(land, ['volcano', [500, 300], { size: 60, strength: 1 }]);
    const top = surfaceAt(s, 500, 305, o);
    expect(top.volcanic).toBe(true);
    expect(top.zone).toBeGreaterThanOrEqual(2);
    expect(surfaceAt(s, 500, 400, o).volcanic).toBe(false);
  });

  it('lakes are fresh water on land', () => {
    const s = world(land, ['lake', [500, 300], { size: 60 }]);
    expect(surfaceAt(s, 500, 300, o).water).toBe('lake');
    expect(surfaceAt(s, 500, 300, o).ground).toBe('land');
  });
});

describe('river settings', () => {
  it('Width sets how wide the river starts', () => {
    const s = world(land);
    const narrow = river(s, [100, 200, 900, 200], { width: 0.1 });
    const wide = river(s, [100, 400, 900, 400], { width: 1.5 });
    const net = riverNetwork(s);
    expect(widthForFlow(flowAt(net.get(narrow.id)!, 0))).toBeCloseTo(0.1, 5);
    expect(widthForFlow(flowAt(net.get(wide.id)!, 0))).toBeCloseTo(1.5, 5);
  });
});

/** Draw a river by hand, its width at each point as given, and settle it as the map does. */
function drawn(s: Surface, pts: number[], widths: number[], snapKm = 0): Stroke {
  const st: Stroke = { ...brushDefaults('river'), id: s.nextId++, pts, widths, size: widths[0], roughness: 0 };
  s.strokes = [...s.strokes, st];
  const c = finishCourse(s, st, { ...o, snapKm });
  const done = { ...st, pts: c.pts, widths: c.widths, joins: c.joins, falls: c.falls.length ? c.falls : undefined };
  s.strokes = s.strokes.map((x) => (x.id === st.id ? done : x));
  return done;
}
/** The evaluated ground at a point, finely. */
const ev = (s: Surface, x: number, y: number) => {
  const f = evaluate(s, { x0: x, y0: y, px: 0.1, w: 1, h: 1 }, { ...o, noRelief: true });
  return { ground: f.ground[0], water: f.water[0], riverWidth: f.waterKind[0] === 1 ? f.riverWidth[0] : 0 };
};
const straight = (ax: number, ay: number, bx: number, by: number, n = 20) => Array.from({ length: n + 1 }, (_, i) => [ax + ((bx - ax) * i) / n, ay + ((by - ay) * i) / n]).flat();

describe('rivers drawn by hand', () => {
  it('keep the width drawn at each point: no growing downstream, or where another joins', () => {
    const s = world(land);
    const trunk = drawn(s, straight(150, 300, 850, 300), Array.from({ length: 21 }, (_, i) => (i < 10 ? 0.3 : 1.2)));
    drawn(s, straight(400, 100, 500, 300), new Array(21).fill(0.8));
    const r = riverNetwork(s).get(trunk.id)!;
    expect(widthAt(r, 0)).toBeCloseTo(0.3, 5);
    expect(widthAt(r, r.total)).toBeCloseTo(1.2, 5);
    // Halfway between a point drawn 0.3 and the next drawn 1.2: in between.
    expect(widthAt(r, r.cum[9] + (r.cum[10] - r.cum[9]) / 2)).toBeCloseTo(0.75, 5);
    // The water on the map is as wide as drawn (to within the map's grid).
    const at = (x: number, y: number) => ev(s, x, y);
    expect(at(700, 300).water).toBeGreaterThan(0.5);
    expect(at(700, 300).riverWidth).toBeCloseTo(1.2, 5);
    expect(at(700, 300.9).water).toBeLessThan(0.5);
    expect(at(200, 300).riverWidth).toBeCloseTo(0.3, 5);
  });

  it('join a river they end near, on its middle line, with no gap', () => {
    const s = world(land);
    const trunk = drawn(s, straight(150, 300, 850, 300), new Array(21).fill(1));
    // Ends 1.2 km short of the trunk's middle (inside its banks' reach).
    const trib = drawn(s, straight(500, 100, 500, 298.8), new Array(21).fill(0.4));
    expect(trib.joins?.id).toBe(trunk.id);
    expect(trib.pts[trib.pts.length - 1]).toBeCloseTo(300, 5);
    expect(trib.joins!.at).toBeCloseTo(350, 0);
    expect(trib.widths).toHaveLength(trib.pts.length / 2);
    // Further off: it joins only when the map says the hand was that close on screen.
    const far = drawn(s, straight(600, 100, 600, 294), new Array(21).fill(0.4));
    expect(far.joins).toBeUndefined();
    const near = drawn(s, straight(650, 100, 650, 294), new Array(21).fill(0.4), 8);
    expect(near.joins?.id).toBe(trunk.id);
  });

  it('run on into the sea when they end just short of it, and know their width at the mouth', () => {
    const s = world(land);
    // Where the coast is, along the river's line.
    let coast = 500;
    while (ev(s, coast, 300).ground >= 1.5) coast += 0.5;
    const r = drawn(s, straight(500, 300, coast - 3, 300), Array.from({ length: 21 }, (_, i) => 0.2 + i * 0.03));
    const end = r.pts.length - 2;
    expect(ev(s, r.pts[end], r.pts[end + 1]).ground).toBeLessThan(1.5);
    expect(r.widths).toHaveLength(r.pts.length / 2);
    const m = mouthOf(riverNetwork(s).get(r.id)!);
    expect(m.width).toBeCloseTo(0.8, 5);
    // No land between its water and the sea.
    for (let x = coast - 4; x < coast + 1; x += 0.25) {
      const p = ev(s, x, 300);
      expect(p.water > 0.5 || p.ground < 1.5).toBe(true);
    }
  });

  it('part provinces when too wide to wade; narrower ones run through them', { timeout: 240000 }, () => {
    const settings = defaultSettings({ widthKm: 1600, heightKm: 1000, northLatitude: 45, seed: 3 });
    const s = world(['land', [800, 500], { size: 1500, roughness: 0.1 }]);
    drawn(s, straight(300, 500, 1300, 500, 60), new Array(61).fill(0.3));
    const cl = computeClimate(s, settings);
    const crossing = (fordKm: number) => {
      const pm = generateProvinces(s, settings, cl, { sizeMi: PROVINCE_DEFAULTS.sizeMi, seaFactor: PROVINCE_DEFAULTS.seaFactor, fordKm });
      const { grid, label } = pm;
      const north = new Set<number>();
      const south = new Set<number>();
      for (let k = 0; k < label.length; k++) {
        const x = grid.x0 + (k % grid.w) * grid.px;
        const y = grid.y0 + Math.floor(k / grid.w) * grid.px;
        if (x < 350 || x > 1250 || label[k] < 0 || pm.provinces[label[k]].kind !== 'land') continue;
        if (y < 500 - grid.px * 1.5) north.add(label[k]);
        if (y > 500 + grid.px * 1.5) south.add(label[k]);
      }
      return [...north].filter((l) => south.has(l)).length;
    };
    // 0.3 km is too wide to wade at the usual 0.1 km: no province on both sides.
    expect(crossing(0.1)).toBe(0);
    // Asked to part provinces only from 1 km: it runs through them.
    expect(crossing(1)).toBeGreaterThan(0);
  });
});
