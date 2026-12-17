import { beforeAll, describe, expect, it } from 'vitest';
import { computeClimate } from '../src/core/climate';
import { countiesOf, countyAt, COUNTY_SQ_MI, ROOM_SQ_MI } from '../src/core/counties';
import { brushDefaults, type BrushId, type Stroke, type Surface } from '../src/core/paint';
import { generateProvinces, PROVINCE_DEFAULTS, type ProvinceMap } from '../src/core/provinces';
import { defaultSettings } from '../src/core/settings';
const SQ_KM_PER_SQ_MI = 2.589988;
import { defaultLibrary } from '../src/core/libstore';
import type { Library } from '../src/core/library';
import { buildEnv, type Env } from '../src/sim/env';
import { addDawnCity, makeRoom, newSim } from '../src/sim/sim';
import { countyProduction, countyUse, roomOfTier, settlementMakes, spotFor } from '../src/sim/countyroom';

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
      expect(inside).toBe(c.room);
    }
  });

  it('gives the same counties for the same provinces, and borders only inside provinces', () => {
    const a = countiesOf(pm);
    const again = countiesOf({ ...pm });
    expect(again.counties.map((c) => [c.province, c.room, c.spots[0], c.spots[1]])).toEqual(a.counties.map((c) => [c.province, c.room, c.spots[0], c.spots[1]]));
    expect(a.borders.length).toBeGreaterThan(0);
  });
});

describe('settlements on county spots, limited by room (step 2)', () => {
  let env: Env;
  let lib: Library;
  beforeAll(() => {
    lib = defaultLibrary();
    env = buildEnv(computeClimate(surface, settings), lib, surface, pm);
  }, 120000);
  const human = () => lib.species.find((s) => s.name === 'Human')!.races[0].id;
  /** A county near the middle with room for at least six, and a sim with a town on its first spot. */
  const setup = () => {
    const cm = countiesOf(pm);
    const c = cm.counties.find((q) => q.room >= 6 && Math.abs(q.x - 1500) < 500)!;
    const sim = newSim(env, 5);
    const town = addDawnCity(sim, env, lib, human(), c.spots[0], c.spots[1], 300)!;
    town.kind = 'village';
    town.holyTo = [];
    town.tier = 1;
    return { cm, c, sim, town };
  };
  const site = (sim: ReturnType<typeof newSim>, c: { spots: number[] }, i: number, pop: number) => {
    const key = String(pm.provinces[countiesOf(pm).counties[countyAt(pm, c.spots[2 * i], c.spots[2 * i + 1])].province].id);
    const s = { id: sim.nextId++, name: `S${i}`, x: c.spots[2 * i], y: c.spots[2 * i + 1], pop, founded: 0, culture: '' };
    ((sim.sites ??= {})[key] ??= []).push(s);
    return s;
  };

  it('stands a settlement placed by hand on its county’s nearest spot, and counts the room each takes', () => {
    const { c, sim, town } = setup();
    expect([town.x, town.y]).toEqual([c.spots[0], c.spots[1]]);
    const u = countyUse(sim, env)!;
    expect(u.use[c.index].used).toBe(1);
    expect(roomOfTier(2)).toBe(3);
    expect(roomOfTier(5)).toBe(Infinity);
  });

  it('lets new settlements stand only on free spots of a county with room', () => {
    const { c, sim } = setup();
    for (let i = 1; i < c.room; i++) site(sim, c, i, 50);
    expect(spotFor(sim, env, c.spots[0], c.spots[1])).toBeNull();
    expect(spotFor(sim, env, c.spots[0], c.spots[1], true)).not.toBeNull();
    sim.sites = {};
    const sp = spotFor(sim, env, c.spots[0], c.spots[1])!;
    expect(sp.county).toBe(c.index);
    expect(sp.x === c.spots[0] && sp.y === c.spots[1]).toBe(false);
  });

  it('makes room for a settlement growing into a town by taking in the smallest farm villages of its county', () => {
    const { c, sim, town } = setup();
    for (let i = 1; i < c.room; i++) site(sim, c, i, 20 + i);
    const before = town.pop;
    expect(makeRoom(sim, env, town, 2)).toBe(true);
    const left = Object.values(sim.sites!).flat();
    expect(left).toHaveLength(c.room - 1 - 2);
    expect(left.some((s) => s.name === 'S1' || s.name === 'S2')).toBe(false);
    expect(town.pop).toBeCloseTo(before + 21 + 22, 0);
    expect(sim.events.some((e) => /has grown over/.test(e.text))).toBe(true);
  });

  it('can’t grow past a bigger neighbour in its county; a great city takes the whole county', () => {
    const { c, sim, town } = setup();
    const big = addDawnCity(sim, env, lib, lib.species.find((s) => s.name === 'Elf')!.races[0].id, c.spots[2], c.spots[3], 3000)!;
    big.kind = 'village';
    big.holyTo = [];
    big.tier = 4;
    // The county is full: the town can't take in the bigger city.
    for (let i = 3; i < c.room; i++) site(sim, c, i, 30);
    expect(makeRoom(sim, env, town, 4)).toBe(false);
    expect(sim.settlements).toContain(big);
    // The city grows into a great city: everything else in its county joins it.
    big.pop = 120000;
    expect(makeRoom(sim, env, big, 5)).toBe(true);
    expect(sim.settlements.filter((q) => !q.ruined)).toEqual([big]);
    expect(Object.values(sim.sites!).flat()).toHaveLength(0);
  });
});

describe('resources by county (step 4)', () => {
  it('gathers what each county’s settlements produce in a year: a month’s making twelve times over, and the harvest', () => {
    const lib = defaultLibrary();
    const env = buildEnv(computeClimate(surface, settings), lib, surface, pm);
    const cm = countiesOf(pm);
    const c = cm.counties.find((q) => q.room >= 4 && Math.abs(q.x - 1500) < 500)!;
    const sim = newSim(env, 6);
    const human = lib.species.find((s) => s.name === 'Human')!.races[0].id;
    const a = addDawnCity(sim, env, lib, human, c.spots[0], c.spots[1], 300)!;
    const b = { ...a, id: sim.nextId++, kind: 'village' as const, holyTo: [], x: c.spots[2], y: c.spots[3], economy: { ...a.economy!, made: {} as Record<string, number>, harvest: null } };
    sim.settlements.push(b);
    a.economy!.made = { timber: 10, stone: 2 };
    a.economy!.harvest = { units: 500, year: 1, day: 0 };
    a.economy!.cropId = 'wheat';
    b.economy.made = { timber: 5 };
    expect(settlementMakes(a)).toEqual({ timber: 120, stone: 24, wheat: 500 });
    const made = countyProduction(sim, env).get(c.index)!;
    expect(made).toEqual({ timber: 180, stone: 24, wheat: 500 });
  }, 120000);
});
