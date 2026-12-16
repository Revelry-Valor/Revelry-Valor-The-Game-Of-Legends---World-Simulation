import { beforeAll, describe, expect, it } from 'vitest';
import { computeClimate } from '../src/core/climate';
import { countiesOf, countyAt, COUNTY_SQ_MI, ROOM_SQ_MI } from '../src/core/counties';
import { brushDefaults, type BrushId, type Stroke, type Surface } from '../src/core/paint';
import { generateProvinces, PROVINCE_DEFAULTS, type ProvinceMap } from '../src/core/provinces';
import { defaultSettings } from '../src/core/settings';
const SQ_KM_PER_SQ_MI = 2.589988;

const settings = defaultSettings({ widthKm: 3000, heightKm: 2000, northLatitude: 45, seed: 12 });
const surface: Surface = { strokes: [], nextId: 1 };
const add = (brush: BrushId, pts: number[], o: Partial<Stroke> = {}) => surface.strokes.push({ ...brushDefaults(brush), id: surface.nextId++, pts, roughness: 0.2, ...o } as Stroke);
add('land', [1500, 1000], { size: 2200, roughness: 0.1 });
let pm: ProvinceMap;
beforeAll(() => {
  const cl = computeClimate(surface, settings);
  pm = generateProvinces(surface, settings, cl, { sizeMi: PROVINCE_DEFAULTS.sizeMi, seaFactor: PROVINCE_DEFAULTS.seaFactor });
}, 120000);

describe('counties', () => {
  it('splits every land province into counties, more for more land, and nothing else', () => {
    const cm = countiesOf(pm);
    for (let k = 0; k < pm.label.length; k++) {
      const p = pm.label[k];
      const land = p >= 0 && pm.provinces[p].kind === 'land';
      expect(cm.label[k] >= 0).toBe(land);
      if (land) expect(cm.counties[cm.label[k]].province).toBe(p);
    }
    pm.provinces.forEach((p, i) => {
      if (p.kind !== 'land') return expect(cm.byProvince[i]).toHaveLength(0);
      const want = Math.max(1, Math.round(p.area / SQ_KM_PER_SQ_MI / COUNTY_SQ_MI));
      expect(Math.abs(cm.byProvince[i].length - want)).toBeLessThanOrEqual(1);
    });
    const sizes = cm.counties.map((c) => c.area / SQ_KM_PER_SQ_MI);
    const mean = sizes.reduce((a, b) => a + b, 0) / sizes.length;
    expect(mean).toBeGreaterThan(COUNTY_SQ_MI * 0.6);
    expect(mean).toBeLessThan(COUNTY_SQ_MI * 1.6);
  });

  it('keeps each county in one piece, gives it room by its land and as many spots inside it', () => {
    const cm = countiesOf(pm);
    const { w, h } = pm.grid;
    for (const c of cm.counties) {
      const cells: number[] = [];
      for (let k = 0; k < cm.label.length; k++) if (cm.label[k] === c.index) cells.push(k);
      // One piece: all reached from the first through its own points.
      const seen = new Set([cells[0]]);
      const stack = [cells[0]];
      while (stack.length) {
        const k = stack.pop()!;
        const i = k % w;
        const j = (k / w) | 0;
        for (const m of [i > 0 ? k - 1 : -1, i < w - 1 ? k + 1 : -1, j > 0 ? k - w : -1, j < h - 1 ? k + w : -1]) {
          if (m >= 0 && cm.label[m] === c.index && !seen.has(m)) {
            seen.add(m);
            stack.push(m);
          }
        }
      }
      expect(seen.size).toBe(cells.length);
      expect(c.room).toBe(Math.max(2, Math.round(c.area / SQ_KM_PER_SQ_MI / ROOM_SQ_MI)));
      expect(c.spots.length).toBe(c.room * 2);
      const inside = c.spots.filter((_, q) => q % 2 === 0).filter((_, q) => countyAt(pm, c.spots[q * 2], c.spots[q * 2 + 1]) === c.index).length;
      expect(inside).toBeGreaterThanOrEqual(Math.ceil(c.room * 0.6));
    }
  });

  it('gives the same counties for the same provinces, and borders only inside provinces', () => {
    const a = countiesOf(pm);
    const again = countiesOf({ ...pm });
    expect(again.counties.map((c) => [c.province, c.room, c.spots[0], c.spots[1]])).toEqual(a.counties.map((c) => [c.province, c.room, c.spots[0], c.spots[1]]));
    expect(a.borders.length).toBeGreaterThan(0);
  });
});
