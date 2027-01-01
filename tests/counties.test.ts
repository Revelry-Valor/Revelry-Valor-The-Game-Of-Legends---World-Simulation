import { beforeAll, describe, expect, it } from 'vitest';
import { computeClimate } from '../src/core/climate';
import { countiesOf, countyAt, COUNTY_SQ_MI, insideRings, ROOM_SQ_MI, WATER_SPOTS } from '../src/core/counties';
import { brushDefaults, type BrushId, type Stroke, type Surface } from '../src/core/paint';
import { generateProvinces, PROVINCE_DEFAULTS, type ProvinceMap } from '../src/core/provinces';
import { defaultSettings } from '../src/core/settings';
const SQ_KM_PER_SQ_MI = 2.589988;
import { defaultLibrary } from '../src/core/libstore';
import type { Library } from '../src/core/library';
import { buildEnv, type Env } from '../src/sim/env';
import { addDawnCity, makeRoom, moveSettlement, newSim, placeStart, raceInfo } from '../src/sim/sim';
import { countyProduction, countyUse, roomOfTier, settlementMakes, spotFor } from '../src/sim/countyroom';
import { countryMonth, countyKey, countyOf, countyQuarter, countyTowns, dealsMonth, gatesOf, MARKET_FEE } from '../src/sim/ledger';
import type { TradeContext } from '../src/sim/trade';
import { capacityOf, traderWhere, tradersMonth, tradersQuarter } from '../src/sim/traders';
import { countyNeighbours, countyRoads, countySeats, countyWalkLinks, spotWay } from '../src/sim/countyroads';
import { netRoute, nodeNear, spotNet } from '../src/core/spotnet';
import { straightCells, walkPlaces } from '../src/sim/roads';
import { waysYear } from '../src/sim/ways';
import { landCell } from '../src/sim/env';
import { needsRescan, resInfoOf } from '../src/sim/economy';
import type { Economy, Settlement } from '../src/sim/state';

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

  it('spreads each county’s spots evenly, with some on its coast (about a quarter), and none by water where it has none', () => {
    const cm = countiesOf(pm);
    let coastal = 0;
    for (const c of cm.counties) {
      const n = c.spots.length / 2;
      expect(c.spotWater.length).toBe(n);
      // Evenly: no two spots much closer than an even spacing would put them.
      const even = Math.sqrt(c.area / n);
      for (let i = 0; i < n; i++)
        for (let j = i + 1; j < n; j++) expect(Math.hypot(c.spots[2 * i] - c.spots[2 * j], c.spots[2 * i + 1] - c.spots[2 * j + 1])).toBeGreaterThan(even * 0.3);
      // By the sea: its county touches it.
      const touchesSea = pm.provinces[c.province].coastal && cm.label.some((l, k) => {
        if (l !== c.index) return false;
        const { w } = pm.grid;
        return [k - 1, k + 1, k - w, k + w].some((m) => m >= 0 && m < pm.label.length && pm.label[m] >= 0 && pm.provinces[pm.label[m]].kind === 'sea');
      });
      const wet = c.spotWater.filter((t) => t).length;
      if (!touchesSea) {
        expect(wet).toBe(0);
        continue;
      }
      coastal++;
      // About a quarter (fewer on a short stretch of coast), at least one.
      expect(wet).toBeGreaterThanOrEqual(1);
      expect(wet).toBeLessThanOrEqual(Math.max(1, Math.round(n * WATER_SPOTS)));
      expect(c.spotWater.filter((t) => t === 'coast').length).toBe(wet);
      // Each by the sea: a sea point within a point and a half.
      c.spotWater.forEach((t, i) => {
        if (!t) return;
        const x = c.spots[2 * i];
        const y = c.spots[2 * i + 1];
        let best = Infinity;
        for (let k = 0; k < pm.label.length; k++) {
          if (pm.label[k] < 0 || pm.provinces[pm.label[k]].kind !== 'sea') continue;
          best = Math.min(best, Math.hypot(pm.grid.x0 + (k % pm.grid.w) * pm.grid.px - x, pm.grid.y0 + Math.floor(k / pm.grid.w) * pm.grid.px - y));
        }
        expect(best).toBeLessThan(pm.grid.px * 1.5);
      });
    }
    expect(coastal).toBeGreaterThan(10);
  });

  it('fits every county border to its province: it ends on the province’s outline, never short of it or past it', () => {
    const cm = countiesOf(pm);
    const toRing = (rings: number[][], x: number, y: number) => {
      let best = Infinity;
      for (const r of rings)
        for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
          const [ax, ay, dx, dy] = [r[j], r[j + 1], r[i] - r[j], r[i + 1] - r[j + 1]];
          const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1e-12)));
          best = Math.min(best, Math.hypot(x - ax - dx * t, y - ay - dy * t));
        }
      return best;
    };
    const key = (x: number, y: number) => `${Math.round(x * 100)},${Math.round(y * 100)}`;
    const ends = new Map<string, number>();
    for (const b of cm.borders) for (const e of [0, b.length - 2]) ends.set(key(b[e], b[e + 1]), (ends.get(key(b[e], b[e + 1])) ?? 0) + 1);
    let edge = 0;
    const out: number[][] = [];
    cm.borders.forEach((b, bi) => {
      const rings = pm.rings[cm.borderProvince[bi]];
      for (const e of [0, b.length - 2]) {
        if (ends.get(key(b[e], b[e + 1]))! > 1) continue;
        edge++;
        expect(toRing(rings, b[e], b[e + 1])).toBeLessThan(0.05);
      }
      for (let i = 0; i < b.length; i += 2) if (!(insideRings(rings, b[i], b[i + 1]) || toRing(rings, b[i], b[i + 1]) < 0.05)) out.push([i / 2, b.length / 2, toRing(rings, b[i], b[i + 1])]);
    });
    expect(out).toEqual([]);
    expect(edge).toBeGreaterThan(10);
  });
});

describe('spots by the water, and their spacing', () => {
  it('crowds spots closer within walking distance of water, and spaces them unevenly', () => {
    const cm = countiesOf(pm);
    const near: number[] = [];
    const far: number[] = [];
    const all: number[] = [];
    for (const c of cm.counties) {
      const n = c.spots.length / 2;
      const wet = [...Array(n).keys()].filter((i) => c.spotWater[i]);
      for (let i = 0; i < n; i++) {
        let nn = Infinity;
        for (let j = 0; j < n; j++) if (j !== i) nn = Math.min(nn, Math.hypot(c.spots[2 * i] - c.spots[2 * j], c.spots[2 * i + 1] - c.spots[2 * j + 1]));
        if (!isFinite(nn)) continue;
        all.push(nn);
        if (!wet.length || c.spotWater[i]) continue;
        const dw = Math.min(...wet.map((j) => Math.hypot(c.spots[2 * i] - c.spots[2 * j], c.spots[2 * i + 1] - c.spots[2 * j + 1])));
        (dw < 10 ? near : far).push(nn);
      }
    }
    const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
    expect(near.length).toBeGreaterThan(10);
    expect(mean(near)).toBeLessThan(mean(far) * 0.95);
    // No ruled grid: the spacing varies by a fair amount.
    const m = mean(all);
    const sd = Math.sqrt(mean(all.map((v) => (v - m) ** 2)));
    expect(sd / m).toBeGreaterThan(0.18);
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

describe('dawn cities on settlement spots', () => {
  let env: Env;
  let lib: Library;
  beforeAll(() => {
    lib = defaultLibrary();
    env = buildEnv(computeClimate(surface, settings), lib, surface, pm);
  }, 120000);
  const human = () => lib.species.find((s) => s.name === 'Human')!.races[0].id;
  const isSpot = (x: number, y: number) => countiesOf(pm).counties.some((c) => c.spots.some((v, i) => i % 2 === 0 && v === x && c.spots[i + 1] === y));

  it('places a dawn city automatically on one of the best settlement spots for its race', () => {
    const sim = newSim(env, 5);
    placeStart(sim, env, lib, [{ race: human(), tribes: 3, start: 'both', cityPop: 800 }]);
    const city = sim.settlements.find((q) => q.kind === 'dawn')!;
    expect(city).toBeDefined();
    expect(isSpot(city.x, city.y)).toBe(true);
    expect(sim.tribes.length).toBeGreaterThan(0);
  });

  it('keeps a dawn city placed by hand where it was put when the rest is placed again', () => {
    const c = countiesOf(pm).counties.find((q) => q.room >= 4 && Math.abs(q.x - 1500) < 500)!;
    const at = { x: c.spots[2], y: c.spots[3] };
    for (const seed of [5, 6]) {
      const sim = newSim(env, seed);
      placeStart(sim, env, lib, [{ race: human(), tribes: 3, start: 'both', cityPop: 800, cityAt: at }]);
      const city = sim.settlements.find((q) => q.kind === 'dawn')!;
      expect([city.x, city.y]).toEqual([at.x, at.y]);
    }
  });

  it('keeps a dawn city\u2019s name when it is placed again, or the peoples started over', () => {
    const sim = newSim(env, 5);
    const rows = [{ race: human(), tribes: 2, start: 'both' as const, cityPop: 800 }];
    placeStart(sim, env, lib, rows);
    const first = sim.settlements.find((q) => q.kind === 'dawn')!;
    first.name = 'Dawnhold';
    sim.seed = 99;
    placeStart(sim, env, lib, rows);
    expect(sim.settlements.find((q) => q.kind === 'dawn')!.name).toBe('Dawnhold');
    // Started over (the setup kept): still its name.
    const again = newSim(env, 7);
    placeStart(again, env, lib, sim.setup);
    expect(again.settlements.find((q) => q.kind === 'dawn')!.name).toBe('Dawnhold');
  });

  it('moves a settlement by hand onto the nearest free spot, never onto another\u2019s', () => {
    const c = countiesOf(pm).counties.find((q) => q.room >= 4 && Math.abs(q.x - 1500) < 500)!;
    const sim = newSim(env, 5);
    const a = addDawnCity(sim, env, lib, human(), c.spots[0], c.spots[1], 300)!;
    const elf = lib.species.find((s) => s.name === 'Elf')!.races[0].id;
    const b = addDawnCity(sim, env, lib, elf, c.spots[2] + 1, c.spots[3] - 1, 300)!;
    expect([b.x, b.y]).toEqual([c.spots[2], c.spots[3]]);
    // Dragged right onto the first one's spot: it goes to the nearest free one instead.
    moveSettlement(sim, env, lib, b.id, a.x, a.y);
    expect([b.x, b.y]).not.toEqual([a.x, a.y]);
    expect(isSpot(b.x, b.y)).toBe(true);
    // Dropped between spots: onto one.
    moveSettlement(sim, env, lib, a.id, (c.spots[0] + c.spots[4]) / 2 + 0.3, (c.spots[1] + c.spots[5]) / 2 + 0.3);
    expect(isSpot(a.x, a.y)).toBe(true);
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

describe('the county ledger and market (step 4, stage 1)', () => {
  let env: Env;
  let lib: Library;
  beforeAll(() => {
    lib = defaultLibrary();
    env = buildEnv(computeClimate(surface, settings), lib, surface, pm);
  }, 120000);
  const two = () => {
    const cm = countiesOf(pm);
    const c = cm.counties.find((q) => q.room >= 4 && Math.abs(q.x - 1500) < 500)!;
    const sim = newSim(env, 9);
    const human = lib.species.find((s) => s.name === 'Human')!.races[0].id;
    const a = addDawnCity(sim, env, lib, human, c.spots[0], c.spots[1], 300)!;
    const b = { ...a, id: sim.nextId++, name: 'Low', kind: 'village' as const, holyTo: [] as string[], x: c.spots[2], y: c.spots[3], pop: 200, fed: 1, economy: { stores: {}, jobs: {}, made: {}, crop: 0, cropId: '', harvest: null, comfort: 1, rates: {}, scan: { day: 0, pop: 200, tier: 0, techs: 0, besieged: false } } as Economy };
    sim.settlements.push(b);
    a.economy = { stores: { grain: 5000, timber: 400 }, jobs: {}, made: {}, crop: 0, cropId: '', harvest: null, comfort: 1, rates: { grain: 600, timber: 60 }, scan: { day: 0, pop: 300, tier: 0, techs: 0, besieged: false } };
    return { c, sim, a, b };
  };
  const quarter = (sim: ReturnType<typeof newSim>, best = () => ({ id: '', v: 0 }), log: string[] = []) => countyQuarter(sim, env, () => 1, best, (t) => log.push(t));

  it('sets a settlement’s rates once, and keeps them month to month until its conditions change', () => {
    const { a } = two();
    expect(needsRescan(a, 300)).toBe(false);
    expect(needsRescan(a, 380)).toBe(true);
    a.besieged = { by: 1, since: 0 };
    expect(needsRescan(a, 300)).toBe(true);
    a.besieged = undefined;
    a.economy!.rescan = true;
    expect(needsRescan(a, 300)).toBe(true);
  });

  it('makes standing deals between a county’s settlements, value for value, the county taking its tenth', () => {
    const { c, sim, a, b } = two();
    quarter(sim);
    const book = sim.ledger![countyKey(env, c.index)];
    const deal = book.deals.find((d) => d.from === a.id && d.to === b.id)!;
    expect(deal).toBeDefined();
    expect(resInfoOf(env, deal.good)!.food).toBe(true);
    const before = a.economy!.stores[deal.good];
    dealsMonth(sim);
    expect(b.economy.stores[deal.good]).toBeCloseTo(deal.perMonth, 3);
    expect(a.economy!.stores[deal.good]).toBeCloseTo(before - deal.perMonth, 3);
    expect(book.wealth).toBeGreaterThan(0);
    // Paid in coin here (the buyer has nothing the seller lacks): the seller earns, the county its fee.
    expect(a.economy!.wealth!).toBeCloseTo(deal.perMonth * deal.price * (1 - MARKET_FEE), 3);
    expect(book.wealth).toBeCloseTo(deal.perMonth * deal.price * MARKET_FEE, 3);
    // It runs month after month until the next check.
    dealsMonth(sim);
    expect(b.economy.stores[deal.good]).toBeCloseTo(deal.perMonth * 2, 3);
  });

  it('ends a deal at once when the seller is lost, and the buyer looks again', () => {
    const { c, sim, a, b } = two();
    quarter(sim);
    const book = sim.ledger![countyKey(env, c.index)];
    expect(book.deals.length).toBeGreaterThan(0);
    b.economy.rescan = false;
    a.ruined = true;
    dealsMonth(sim);
    expect(book.deals).toHaveLength(0);
    expect(b.economy.rescan).toBe(true);
  });

  it('suspends a besieged settlement’s deals (nothing moves, the deal stands) and makes it no new ones', () => {
    const { c, sim, a, b } = two();
    quarter(sim);
    const book = sim.ledger![countyKey(env, c.index)];
    const deal = book.deals.find((d) => d.from === a.id && d.to === b.id)!;
    b.besieged = { by: 1, since: 0 };
    const before = a.economy!.stores[deal.good];
    dealsMonth(sim);
    expect(book.deals).toContain(deal);
    expect(a.economy!.stores[deal.good]).toBe(before);
    expect(b.economy.stores[deal.good] ?? 0).toBe(0);
    quarter(sim);
    expect(book.deals).toEqual([deal]);
    // Lifted: it goes on.
    b.besieged = undefined;
    dealsMonth(sim);
    expect(b.economy.stores[deal.good]).toBeCloseTo(deal.perMonth, 3);
  });

  it('gives the best-placed settlement a role when its county goes short of a need two quarters running', () => {
    const { sim, a, b } = two();
    // No one has fuel, and the market can't find it.
    const log: string[] = [];
    const best = () => ({ id: 'timber', v: 0.5 });
    a.economy!.rates = { grain: 600 };
    a.economy!.stores = { grain: 5000 };
    quarter(sim, best, log);
    expect(a.economy!.focus).toBeUndefined();
    quarter(sim, best, log);
    expect([a.economy!.focus, b.economy.focus as string | undefined]).toContain('timber');
    expect(log.some((t) => /has taken up/.test(t))).toBe(true);
  });
});

describe('trade between counties: markets on the road, trade roads and traders (stage 2; step 4)', () => {
  let env: Env;
  let lib: Library;
  beforeAll(() => {
    lib = defaultLibrary();
    env = buildEnv(computeClimate(surface, settings), lib, surface, pm);
  }, 120000);
  const econ = (stores: Record<string, number>, pop: number): Economy => ({ stores, jobs: {}, made: {}, crop: 0, cropId: '', harvest: null, comfort: 1, rates: {}, scan: { day: 0, pop, tier: 0, techs: 0, besieged: false } });
  /** Two neighbouring counties, two settlements in each: the first of each on the road. */
  const world = () => {
    const cm = countiesOf(pm);
    const c1 = cm.counties.find((q) => q.room >= 4 && Math.abs(q.x - 1500) < 500 && q.spots.length >= 4)!;
    const c2 = cm.counties
      .filter((q) => q !== c1 && q.spots.length >= 4)
      .sort((p, q) => Math.hypot(p.x - c1.x, p.y - c1.y) - Math.hypot(q.x - c1.x, q.y - c1.y))[0];
    const sim = newSim(env, 21);
    const human = lib.species.find((s) => s.name === 'Human')!.races[0].id;
    const mk = (c: typeof c1, i: number, name: string) => {
      const st = addDawnCity(sim, env, lib, human, c.spots[2 * i], c.spots[2 * i + 1], 300)!;
      st.name = name;
      st.holyTo = [];
      st.fed = 1;
      return st;
    };
    const g1 = mk(c1, 0, 'Ford');
    const m1 = mk(c1, 1, 'Woodend');
    const g2 = mk(c2, 0, 'Saltmarsh');
    const m2 = mk(c2, 1, 'Fen');
    for (const g of [g1, g2]) sim.way[landCell(env, g.x, g.y)] = 2;
    g1.economy = econ({ grain: 9000, amber: 600 }, 300);
    m1.economy = econ({ grain: 9000, amber: 600 }, 300);
    g2.economy = econ({ grain: 9000, copper: 1500 }, 300);
    m2.economy = econ({ grain: 9000, copper: 1500 }, 300);
    const log: string[] = [];
    const c: TradeContext = {
      sim,
      env,
      lib,
      info: (t) => raceInfo(lib, t.race, t.culture, sim.cultures ?? []),
      dist: (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by),
      passableAt: () => true,
      cellAt: (x, y) => landCell(env, x, y),
      rand: () => 0.5,
      log: (t) => log.push(t),
    };
    return { c1, c2, sim, g1, m1, g2, m2, c, log };
  };


  it('makes the settlement on the road its county\u2019s market, and moves it only for one standing far better', () => {
    const { sim, g1, m1 } = world();
    const g = gatesOf(sim, env, countyTowns(sim, env)).gates;
    expect([...g.values()]).toContain(g1);
    expect([...g.values()]).not.toContain(m1);
    // A little better on the road is not enough at the review; far better is.
    sim.way[landCell(env, m1.x, m1.y)] = 2;
    sim.routes.push({ a: m1.id, b: 999, trips: 1, worth: 1, last: 0 });
    expect(gatesOf(sim, env, countyTowns(sim, env), true).changed).toHaveLength(0);
    sim.way[landCell(env, m1.x, m1.y)] = 5;
    const ch = gatesOf(sim, env, countyTowns(sim, env), true).changed;
    expect(ch.map((x) => x.to)).toContain(m1);
  });

  /** Quarters run (each market looks for a road once a year, by its turn), until a road opens. */
  const quarters = (c: TradeContext, n: number) => {
    for (let q = 0; q < n && !c.sim.tradeRoutes?.length; q++) {
      c.sim.day += 90;
      tradersQuarter(c);
    }
  };

  it('opens a trade road between the markets, with a trader of one of them planning its round', () => {
    const { sim, g1, g2, c, log } = world();
    quarters(c, 4);
    const r = sim.tradeRoutes![0];
    expect(r).toBeDefined();
    expect([r.stops[0], r.stops[r.stops.length - 1]].sort()).toEqual([g1.id, g2.id].sort());
    expect(r.path.length).toBeGreaterThan(1);
    expect(r.at).toHaveLength(r.stops.length);
    const t = sim.traders![0];
    expect([g1.id, g2.id]).toContain(t.home);
    // Out: what home can spare that the far market pays more for; sold there; what home wants brought back.
    const far = t.home === g1.id ? g2 : g1;
    const out = t.home === g1.id ? 'amber' : 'copper';
    const back = t.home === g1.id ? 'copper' : 'amber';
    expect(t.legs[0].buy[out]).toBeGreaterThan(0);
    expect(t.legs.find((l) => l.stop === far.id)!.sell[out]).toBeGreaterThan(0);
    expect(t.legs.find((l) => l.stop === far.id)!.buy[back]).toBeGreaterThan(0);
    expect(t.legs[t.legs.length - 1].sell[back]).toBeGreaterThan(0);
    expect(t.round).toBeGreaterThan(1);
    expect(capacityOf(t)).toBeGreaterThan(0);
    expect(log.some((x) => /A trade road opens from/.test(x))).toBe(true);
  });

  it('delivers by its round each month: bought from the whole county, sold at the far market, fees taken, the way worn', () => {
    const { sim, g1, m1, g2, m2, c } = world();
    quarters(c, 4);
    const t = sim.traders![0];
    const r = sim.tradeRoutes![0];
    const [home, member, far] = t.home === g1.id ? [g1, m1, g2] : [g2, m2, g1];
    const out = t.home === g1.id ? 'amber' : 'copper';
    const farHad = far.economy!.stores[out] ?? 0;
    const w0 = member.economy!.wealth ?? 0;
    const tr0 = r.path.map((k) => sim.traffic[k]);
    tradersMonth(c);
    expect(far.economy!.stores[out]).toBeGreaterThan(farHad);
    // The whole county sells: its other settlement earned from its share.
    expect(member.economy!.wealth!).toBeGreaterThan(w0);
    expect(Object.values(sim.ledger ?? {}).some((b) => b.wealth > 0)).toBe(true);
    expect(r.path.some((k, i) => sim.traffic[k] > tr0[i])).toBe(true);
    expect(sim.routes.some((q) => [q.a, q.b].includes(home.id))).toBe(true);
    expect(t.earned).not.toBe(0);
  });

  it('places a trader by its timetable: at home at the start of a round, out on the road half way through', () => {
    const { sim, c } = world();
    quarters(c, 4);
    const t = sim.traders![0];
    const r = sim.tradeRoutes![0];
    t.start = sim.day;
    expect(traderWhere(sim, r, t).at).toBe(t.home);
    sim.day += Math.round(t.round / 2);
    expect(traderWhere(sim, r, t).at).not.toBe(t.home);
  });

  it('passes a market ruined since its round was planned without trading there', () => {
    const { sim, g1, g2, c } = world();
    quarters(c, 4);
    const t = sim.traders![0];
    const far = t.home === g1.id ? g2 : g1;
    far.ruined = true;
    delete far.economy;
    expect(() => tradersMonth(c)).not.toThrow();
    expect(t.short ?? 0).toBeGreaterThan(0);
  });

  it('holds a house to its number of traders, however rich it grows', () => {
    const { sim, c } = world();
    quarters(c, 4);
    const t = sim.traders![0];
    t.wealth = 1e9;
    sim.traders!.push(...Array.from({ length: 6 }, (_, i) => ({ ...t, id: 9000 + i, legs: [...t.legs] })));
    for (let q = 0; q < 6; q++) {
      sim.day += 90;
      tradersQuarter(c);
    }
    expect(sim.traders!.filter((q) => q.home === t.home).length).toBeLessThanOrEqual(3);
  });

  it('sells the country\u2019s food to a town through its county market, the county taking its tenth', () => {
    const { sim, g1, c } = world();
    quarters(c, 1);
    const key = countyKey(env, countyOf(env, g1));
    const book = (sim.ledger![key] ??= { wealth: 0, deals: [], short: {} });
    const fees = book.wealth;
    g1.imports = { rations: 50, from: [], rent: 0, market: 50 };
    for (const id of Object.keys(g1.economy!.stores)) g1.economy!.stores[id] = 0;
    g1.economy!.wealth = 1000;
    countryMonth(sim, env, () => 1);
    expect(g1.imports.bought).toBeCloseTo(50, 3);
    expect(g1.economy!.wealth).toBeCloseTo(950, 3);
    expect(book.wealth - fees).toBeCloseTo(5, 3);
  });

  it('trades nothing with a realm under embargo', () => {
    const { sim, g1, g2, c } = world();
    sim.realmRelations = { [g1.clan < g2.clan ? `${g1.clan}|${g2.clan}` : `${g2.clan}|${g1.clan}`]: { opinion: 0, memory: 0, pacts: [], embargo: true } as never };
    quarters(c, 4);
    expect(sim.traders ?? []).toHaveLength(0);
  });

  it('gives up a road that no longer pays, and lets a road without traders go after a year', () => {
    const { sim, g1, m1, g2, m2, c } = world();
    quarters(c, 4);
    expect(sim.traders!.length).toBeGreaterThanOrEqual(1);
    // Nothing left to trade: two losing quarters and it gives up.
    for (const q of [g1, m1, g2, m2]) q.economy!.stores = { grain: 9000 };
    for (let i = 0; i < 3; i++) {
      sim.day += 90;
      tradersMonth(c);
      tradersQuarter(c);
    }
    expect(sim.traders).toHaveLength(0);
    for (let i = 0; i < 5; i++) {
      sim.day += 90;
      tradersQuarter(c);
    }
    expect(sim.tradeRoutes).toHaveLength(0);
  });
});

describe('roads within and between counties (stage 6)', () => {
  let env: Env;
  let lib: Library;
  beforeAll(() => {
    lib = defaultLibrary();
    env = buildEnv(computeClimate(surface, settings), lib, surface, pm);
  }, 120000);
  /** Two neighbouring counties: a seat and a smaller town in the first, a seat in the second, and a farm village in the first. */
  const world = () => {
    const cm = countiesOf(pm);
    const c1 = cm.counties.find((q) => q.room >= 4 && Math.abs(q.x - 1500) < 500 && q.spots.length >= 4)!;
    const nb = countyNeighbours(pm)[c1.index];
    const c2 = cm.counties.filter((q) => nb.has(q.index) && q.spots.length >= 2).sort((p, q) => Math.hypot(p.x - c1.x, p.y - c1.y) - Math.hypot(q.x - c1.x, q.y - c1.y))[0];
    const sim = newSim(env, 31);
    const human = lib.species.find((s) => s.name === 'Human')!.races[0].id;
    const mk = (c: typeof c1, i: number, name: string, pop: number) => {
      const st = addDawnCity(sim, env, lib, human, c.spots[2 * i], c.spots[2 * i + 1], pop)!;
      [st.name, st.holyTo, st.fed] = [name, [], 1];
      return st;
    };
    const seat1 = mk(c1, 0, 'Ford', 900);
    // Its spot furthest from the seat's.
    const far = [...Array(c1.spots.length / 2).keys()].slice(1).reduce((b, i) => (Math.hypot(c1.spots[2 * i] - c1.spots[0], c1.spots[2 * i + 1] - c1.spots[1]) > Math.hypot(c1.spots[2 * b] - c1.spots[0], c1.spots[2 * b + 1] - c1.spots[1]) ? i : b), 1);
    const small = mk(c1, far, 'Woodend', 200);
    const seat2 = mk(c2, 0, 'Saltmarsh', 700);
    const key = String(pm.provinces[c1.province].id);
    const site = { id: sim.nextId++, name: 'Barley', x: c1.spots[4], y: c1.spots[5], pop: 80, founded: 0, culture: '' };
    ((sim.sites ??= {})[key] ??= []).push(site);
    return { cm, c1, c2, sim, seat1, small, seat2, siteKey: `v${key}:${site.id}` };
  };
  const km = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by);

  it('knows which counties border one another', () => {
    const nb = countyNeighbours(pm);
    nb.forEach((set, a) => { for (const b of set) expect(nb[b].has(a)).toBe(true); });
    expect(nb.filter((q) => q.size > 0).length).toBeGreaterThan(countiesOf(pm).counties.length * 0.9);
  });

  it('takes a county’s seat from its title, else its market on the road, else its biggest settlement', () => {
    const { c1, sim, seat1, small } = world();
    expect(countySeats(sim, env).get(c1.index)).toBe(seat1);
    (sim.ledger ??= {})[countyKey(env, c1.index)] = { wealth: 0, deals: [], short: {}, gate: small.id };
    expect(countySeats(sim, env).get(c1.index)).toBe(small);
    (sim.titles ??= {})[`c:${countyKey(env, c1.index)}`] = { holder: -1, clan: 0, liege: '', since: 0, seat: seat1.id };
    expect(countySeats(sim, env).get(c1.index)).toBe(seat1);
  });

  it('walks each place to its county’s seat, and seats to neighbouring seats', () => {
    const { sim, seat1, small, seat2, siteKey } = world();
    const places = walkPlaces(sim);
    const links = countyWalkLinks(sim, env, places, km).map(([i, j]) => [places[i].key, places[j].key].sort().join('|'));
    const pair = (a: string, b: string) => [a, b].sort().join('|');
    expect(links).toContain(pair(`s${small.id}`, `s${seat1.id}`));
    expect(links).toContain(pair(`s${seat1.id}`, `s${seat2.id}`));
    expect(links).toContain(pair(siteKey, `s${seat1.id}`));
    // No way of its own from a county's lesser town to the next county's seat.
    expect(links).not.toContain(pair(`s${small.id}`, `s${seat2.id}`));
  });

  it('makes roads where the county’s paths are busy: the seat out to its towns, and each seat its half toward its neighbour', () => {
    const { sim, seat1, small, seat2 } = world();
    const cells = (a: Settlement, b: Settlement) => straightCells(env, a.x, a.y, b.x, b.y, (x, y) => landCell(env, x, y));
    const p1 = { a: { key: `s${small.id}`, x: small.x, y: small.y, pop: small.pop }, b: { key: `s${seat1.id}`, x: seat1.x, y: seat1.y, pop: seat1.pop }, cells: cells(small, seat1) };
    const p2 = { a: { key: `s${seat1.id}`, x: seat1.x, y: seat1.y, pop: seat1.pop }, b: { key: `s${seat2.id}`, x: seat2.x, y: seat2.y, pop: seat2.pop }, cells: cells(seat1, seat2) };
    const roads = countyRoads(sim, env, [p1, p2]);
    expect(roads.filter((r) => !r.half).map((r) => [r.from.name, r.to.name])).toEqual([['Ford', 'Woodend']]);
    expect(roads.filter((r) => r.half).map((r) => [r.from.name, r.to.name])).toEqual([['Ford', 'Saltmarsh'], ['Saltmarsh', 'Ford']]);
    // The seat knows the wheel and has wood: the busy way becomes a cart track, the quiet one stays.
    for (const st of [seat1, seat2]) {
      st.techs = ['wheel'];
      st.economy!.stores = { ...st.economy!.stores, [env.resInfo.find((r) => r.category === 'Wood')!.id]: 500 };
    }
    // (The two ways may share their first stretch, out of the seat.)
    for (const k of p2.cells) [sim.way[k], sim.traffic[k]] = [0, 0];
    for (const k of p1.cells) [sim.way[k], sim.traffic[k]] = [1, 50];
    const log: string[] = [];
    waysYear({ sim, env, lib, cellAt: (x, y) => landCell(env, x, y), log: (t) => log.push(t), countyRoads: roads });
    expect(p1.cells.filter((k) => sim.way[k] === 2).length).toBeGreaterThan(0);
    expect(p2.cells.filter((k) => !p1.cells.includes(k)).every((k) => sim.way[k] < 2)).toBe(true);
    expect(log.some((t) => /Ford began a county cart track toward Woodend/.test(t))).toBe(true);
  });
});

describe('the path network over the spots (step 3)', () => {
  let env: Env;
  let lib: Library;
  beforeAll(() => {
    lib = defaultLibrary();
    env = buildEnv(computeClimate(surface, settings), lib, surface, pm);
  }, 120000);

  it('joins up each county’s spots, and neighbouring counties', () => {
    const net = spotNet(pm);
    const cm = countiesOf(pm);
    expect(net.x.length).toBe(cm.counties.reduce((n, c) => n + c.spots.length / 2, 0));
    expect(spotNet(pm)).toBe(net);
    for (const c of cm.counties) {
      const m = c.spots.length / 2;
      const f = net.first[c.index];
      const reach = new Set([f]);
      const stack = [f];
      while (stack.length) {
        const i = stack.pop()!;
        for (const e of net.links[i]) {
          const j = net.a[e] === i ? net.b[e] : net.a[e];
          if (net.county[j] === c.index && !reach.has(j)) {
            reach.add(j);
            stack.push(j);
          }
        }
      }
      expect(reach.size).toBe(m);
    }
    const nb = countyNeighbours(pm);
    const linked = new Set<string>();
    for (let e = 0; e < net.a.length; e++) {
      const [p, q] = [net.county[net.a[e]], net.county[net.b[e]]];
      if (p !== q) linked.add(`${Math.min(p, q)},${Math.max(p, q)}`);
    }
    // Nearly every pair of neighbouring counties directly (not those with no good straight way
    // between them, as at a corner or round a third county), and every pair through the network.
    let direct = 0;
    let all = 0;
    nb.forEach((set, c) => { for (const o of set) if (o > c) [all, direct] = [all + 1, direct + (linked.has(`${c},${o}`) ? 1 : 0)]; });
    expect(direct).toBeGreaterThan(all * 0.9);
    const piece = new Int32Array(net.x.length).fill(-1);
    for (let s0 = 0, p = 0; s0 < net.x.length; s0++) {
      if (piece[s0] >= 0) continue;
      const stack = [s0];
      piece[s0] = p;
      while (stack.length) {
        const i = stack.pop()!;
        for (const e of net.links[i]) {
          const j = net.a[e] === i ? net.b[e] : net.a[e];
          if (piece[j] < 0) [piece[j] = p, stack.push(j)];
        }
      }
      p++;
    }
    nb.forEach((set, c) => { for (const o of set) expect(piece[net.first[c]]).toBe(piece[net.first[o]]); });
    // Not every spot to every other: a few links each.
    expect(net.a.length / net.x.length).toBeLessThan(3);
  });

  it('keeps each way to its own counties, over a border at most once, and never over the sea', () => {
    const net = spotNet(pm);
    const cm = countiesOf(pm);
    const { w, px, x0, y0 } = pm.grid;
    const at = (x: number, y: number) => Math.round((y - y0) / px) * w + Math.round((x - x0) / px);
    let bad = 0;
    for (let e = 0; e < net.a.length; e++) {
      const i = net.a[e];
      const j = net.b[e];
      const A = net.county[i];
      const B = net.county[j];
      const steps = Math.max(2, Math.ceil(net.len[e] / (px * 0.25)));
      // The counties it passes through, a stretch under half a point (the grid's roughness) not counted.
      const runs: number[] = [];
      let run = -9;
      let len = 0;
      let sea = 0;
      const close = () => {
        if (run !== -9 && len >= 2 && runs[runs.length - 1] !== run) runs.push(run);
      };
      for (let s = 1; s < steps; s++) {
        const k = at(net.x[i] + ((net.x[j] - net.x[i]) * s) / steps, net.y[i] + ((net.y[j] - net.y[i]) * s) / steps);
        let c = cm.label[k];
        if (c < 0) {
          sea = pm.provinces[pm.label[k]]?.kind === 'sea' ? sea + 1 : 0;
          if (sea >= 2) bad++;
          c = run >= 0 ? run : A;
        } else sea = 0;
        if (c === run) len++;
        else {
          close();
          run = c;
          len = 1;
        }
      }
      close();
      const changes = runs.filter((c, q) => q > 0 && c !== runs[q - 1]).length;
      if (runs.some((c) => c !== A && c !== B) || changes > (A === B ? 0 : 1)) bad++;
    }
    // (A county with no good way to its neighbour may take its nearest all the same: rare.)
    expect(bad).toBeLessThanOrEqual(Math.max(2, net.a.length * 0.001));
  });

  it('links spots side by side across a county border, not only each pair of counties\u2019 nearest', () => {
    const net = spotNet(pm);
    const pairs = new Map<string, number>();
    for (let e = 0; e < net.a.length; e++) {
      const [p, q] = [net.county[net.a[e]], net.county[net.b[e]]];
      if (p !== q) pairs.set(`${Math.min(p, q)},${Math.max(p, q)}`, (pairs.get(`${Math.min(p, q)},${Math.max(p, q)}`) ?? 0) + 1);
    }
    const counts = [...pairs.values()];
    // Most neighbouring counties are joined by more than one way.
    expect(counts.filter((n) => n >= 2).length).toBeGreaterThan(counts.length * 0.5);
  });

  it('routes over the network not much further than straight there', () => {
    const net = spotNet(pm);
    const cm = countiesOf(pm);
    const mid = cm.counties.filter((c) => Math.hypot(c.x - 1500, c.y - 1000) < 400);
    let tried = 0;
    for (let k = 0; k + 7 < mid.length && tried < 12; k += 7, tried++) {
      const a = net.first[mid[k].index];
      const b = net.first[mid[k + 7].index];
      const route = netRoute(net, a, b)!;
      expect(route).not.toBeNull();
      const len = route.reduce((n, e) => n + net.len[e], 0);
      const straight = Math.hypot(net.x[a] - net.x[b], net.y[a] - net.y[b]);
      expect(len).toBeLessThan(straight * 1.6 + 30);
    }
    expect(tried).toBeGreaterThan(3);
    expect(nodeNear(pm, net, net.x[5] + 0.1, net.y[5])).toBe(5);
  });

  it('gives the way between two places as climate points over the network, from one to the other', () => {
    const net = spotNet(pm);
    const cm = countiesOf(pm);
    const [c1, c2] = cm.counties.filter((c) => Math.hypot(c.x - 1500, c.y - 1000) < 400).slice(0, 40).filter((_, i) => i === 0 || i === 39);
    const sim = newSim(env, 4);
    const cells = spotWay(sim, env, c1.spots[0], c1.spots[1], c2.spots[0], c2.spots[1])!;
    expect(cells.length).toBeGreaterThan(2);
    expect(cells[0]).toBe(landCell(env, c1.spots[0], c1.spots[1]));
    expect(cells[cells.length - 1]).toBe(landCell(env, c2.spots[0], c2.spots[1]));
    // Unbroken: each point next to the last (within a step or so).
    for (let i = 1; i < cells.length; i++) {
      const [a, b] = [cells[i - 1], cells[i]];
      expect(Math.hypot((a % env.w) - (b % env.w), Math.floor(a / env.w) - Math.floor(b / env.w))).toBeLessThanOrEqual(1.5);
    }
    void net;
  });
});
