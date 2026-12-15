import { beforeAll, describe, expect, it } from 'vitest';
import { computeClimate } from '../src/core/climate';
import { defaultLibrary } from '../src/core/libstore';
import type { Library } from '../src/core/library';
import { brushDefaults, type BrushId, type Stroke, type Surface } from '../src/core/paint';
import { defaultSettings } from '../src/core/settings';
import { buildEnv, type Env } from '../src/sim/env';
import { betterWays, findWay, groundCost, SCOUT_TRIPS, networkWay, PATH_WEAR, traderWay, villagePaths, walkingLinks, wayCost } from '../src/sim/roads';
import { addDawnCity, newSim, stepDays } from '../src/sim/sim';
import { newEconomy } from '../src/sim/economy';
import type { Route } from '../src/sim/state';
import { waysYear } from '../src/sim/ways';

const settings = defaultSettings({ widthKm: 3000, heightKm: 2000, northLatitude: 45, seed: 21 });
const surface: Surface = { strokes: [], nextId: 1 };
const add = (brush: BrushId, pts: number[], o: Partial<Stroke> = {}) => surface.strokes.push({ ...brushDefaults(brush), id: surface.nextId++, pts, roughness: 0.2, ...o } as Stroke);
add('land', [1500, 1000], { size: 2400, roughness: 0.1 });
// A mountain range standing between west and east, with open country round its ends.
const ridge: number[] = [];
for (let y = 700; y <= 1300; y += 25) ridge.push(1500, y);
add('mountains', ridge, { size: 160, strength: 1 });

let env: Env;
let lib: Library;
beforeAll(() => {
  env = buildEnv(computeClimate(surface, settings), defaultLibrary(), surface);
  lib = defaultLibrary();
  const human = lib.species.find((s) => s.name === 'Human')!.races.find((r) => r.name === 'Human')!;
  human.lifespan = 70;
  human.fightingAge ??= 16;
}, 60000);

const cellAt = (x: number, y: number) => Math.round((y - env.y0) / env.step) * env.w + Math.round((x - env.x0) / env.step);
const xOf = (k: number) => env.x0 + (k % env.w) * env.step;
const yOf = (k: number) => env.y0 + Math.floor(k / env.w) * env.step;

describe('roads (step 4)', () => {
  it('finds the easiest way over the land: round the mountains, never a straight line over them', () => {
    const sim = newSim(env, 1);
    const from = cellAt(1200, 1000);
    const to = cellAt(1800, 1000);
    expect(groundCost(env, cellAt(1500, 1000))).toBeGreaterThan(2);
    const way = findWay(sim, env, from, to)!;
    expect(way.cells[0]).toBe(from);
    expect(way.cells[way.cells.length - 1]).toBe(to);
    // Through easier ground than the straight line's, at a lower cost.
    const straight: number[] = [];
    for (let x = 1200; x <= 1800; x += env.step / 2) {
      const k = cellAt(x, 1000);
      if (straight[straight.length - 1] !== k) straight.push(k);
    }
    expect(way.cost).toBeLessThan(wayCost(sim, env, straight));
    expect(Math.max(...way.cells.map((k) => groundCost(env, k)))).toBeLessThan(Math.max(...straight.map((k) => groundCost(env, k))));
  });

  it('follows worn ways as far as they help, then breaks off onto a path of its own', () => {
    const sim = newSim(env, 2);
    // A road running east, along y = 1500, south of the ridge.
    const road: number[] = [];
    for (let x = 900; x <= 1300; x += env.step / 2) {
      const k = cellAt(x, 1500);
      if (road[road.length - 1] !== k) road.push(k);
    }
    expect(road.every((k) => env.land[k])).toBe(true);
    for (const k of road) sim.way[k] = 3;
    // Somewhere a little north of the road's far end.
    const way = findWay(sim, env, road[0], cellAt(1300, 1350))!;
    const onRoad = way.cells.filter((k) => sim.way[k] === 3).length;
    expect(onRoad).toBeGreaterThan(road.length * 0.6);
    // Off it at the end: a branch.
    expect(sim.way[way.cells[way.cells.length - 1]]).toBe(0);
  });

  it('scouts a route over its first trips, keeps the best way found, and then always goes that way', () => {
    const sim = newSim(env, 3);
    const from = cellAt(1200, 900);
    const to = cellAt(1800, 1100);
    const route: Route = { a: 1, b: 2, trips: 0, worth: 0, last: 0 };
    const costs: number[] = [];
    for (let t = 0; t < SCOUT_TRIPS + 3; t++) {
      const way = traderWay(sim, env, route, t % 2 ? to : from, t % 2 ? from : to)!;
      expect(way[0]).toBe(t % 2 ? to : from);
      costs.push(wayCost(sim, env, route.path!));
    }
    // Never worse than what was found before; settled once scouted.
    for (let i = 1; i < costs.length; i++) expect(costs[i]).toBeLessThanOrEqual(costs[i - 1] + 1e-9);
    expect(route.scouted).toBe(SCOUT_TRIPS);
    const settled = route.path!.join();
    traderWay(sim, env, route, from, to);
    expect(route.path!.join()).toBe(settled);
  });

  it('moves a route to a much better way when one is made, and lets the old way fade as it goes unused', () => {
    const sim = newSim(env, 4);
    const from = cellAt(1100, 1600);
    const to = cellAt(1900, 1600);
    const via = cellAt(1500, 1900);
    // Its traders have gone the long way round, by a worn trail.
    const old = [...findWay(sim, env, from, via)!.cells, ...findWay(sim, env, via, to)!.cells.slice(1)];
    const route: Route = { a: 1, b: 2, trips: 10, worth: 0, last: 0, path: old, scouted: SCOUT_TRIPS };
    sim.routes.push(route);
    for (const k of old) [sim.way[k], sim.traffic[k]] = [1, 30];
    // A paved road is made straight across.
    for (let x = 1100; x <= 1900; x += env.step / 2) [sim.way[cellAt(x, 1600)], sim.traffic[cellAt(x, 1600)]] = [3, 30];
    expect(betterWays(sim, env, () => 0)).toEqual([route]);
    expect(route.path!.every((k) => Math.abs(yOf(k) - 1600) < env.step * 1.5)).toBe(true);
    expect(betterWays(sim, env, () => 0)).toHaveLength(0);
    // Nobody walks the old way now: it fades.
    const left = old.filter((k) => !route.path!.includes(k));
    for (const k of left) sim.traffic[k] = 0;
    waysYear({ sim, env, lib, cellAt, log: () => {} });
    expect(left.every((k) => sim.way[k] === 0)).toBe(true);
    // And a paved road nobody walks is not kept up: it falls back a tier a year.
    for (const k of route.path!) sim.traffic[k] = 0;
    waysYear({ sim, env, lib, cellAt, log: () => {} });
    expect(route.path!.filter((k) => sim.way[k] === 3)).toHaveLength(0);
    void xOf;
  });

  it('walks trading caravans along their routes’ ways, wearing trails over the land', () => {
    const sim = newSim(env, 5);
    const humanId = lib.species.find((s) => s.name === 'Human')!.races.find((r) => r.name === 'Human')!.id;
    const farming = ['agriculture', 'husbandry', 'fishing', 'pottery'];
    const elfId = lib.species.find((s) => s.name === 'Elf')!.races[0].id;
    const a = addDawnCity(sim, env, lib, humanId, 1000, 1000, 300, farming)!;
    const b = addDawnCity(sim, env, lib, elfId, 1000, 1200, 300, farming)!;
    a.economy = newEconomy(300, 1, 20);
    a.economy.stores = { grain: 9000 };
    b.economy = newEconomy(300, 1, 20);
    b.economy.stores = { provisions: 6000, salt: 600 };
    stepDays(sim, env, lib, 360 * 3);
    const routes = sim.routes.filter((r) => r.path && r.path.length > 2);
    expect(routes.length).toBeGreaterThan(0);
    const r = routes.sort((p, q) => q.trips - p.trips)[0];
    expect(r.trips).toBeGreaterThan(2);
    // Worn along its way.
    const worn = r.path!.filter((k) => sim.way[k] >= 1).length;
    expect(worn).toBeGreaterThan(r.path!.length * 0.5);
  }, 180000);
});

describe('village paths (roads from the bottom up, step 1)', () => {
  const flat = (ax: number, ay: number, bx: number, by: number) => Math.hypot(bx - ax, by - ay);
  const linked = (links: [number, number][], a: number, b: number) => links.some(([i, j]) => (i === a && j === b) || (i === b && j === a));

  it('links a row of villages each to the next, not past one to the one beyond', () => {
    const row = [{ x: 0, y: 0 }, { x: 12, y: 1 }, { x: 25, y: 0 }];
    const links = walkingLinks(row, 30, flat);
    expect(linked(links, 0, 1)).toBe(true);
    expect(linked(links, 1, 2)).toBe(true);
    expect(linked(links, 0, 2)).toBe(false);
  });

  it('gives a village with neighbours spread all round it a path to each; leaves out those beyond a day’s walk', () => {
    const hub = [{ x: 0, y: 0 }, ...Array.from({ length: 6 }, (_, i) => ({ x: 20 * Math.cos((i * Math.PI) / 3), y: 20 * Math.sin((i * Math.PI) / 3) })), { x: 60, y: 0 }];
    const links = walkingLinks(hub, 30, flat);
    for (let i = 1; i <= 6; i++) expect(linked(links, 0, i)).toBe(true);
    expect(links.some(([i, j]) => i === 7 || j === 7)).toBe(false);
  });

  it('keeps a direct path where the other village is off to the side, not on the way', () => {
    const pts = [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 0, y: 10 }];
    expect(linked(walkingLinks(pts, 30, flat), 0, 1)).toBe(true);
  });

  it('wears the paths over the land between settlements and farm villages, so trails form where they are busy', () => {
    const sim = newSim(env, 3);
    const a = addDawnCity(sim, env, lib, lib.species.find((s) => s.name === 'Human')!.races[0].id, 1100, 1000, 300)!;
    const b = { ...a, id: sim.nextId++, kind: 'village' as const, x: 1100 + 25, y: 1000, pop: 60, partOf: undefined };
    const far = { ...b, id: sim.nextId++, x: 1100 + 200 };
    sim.settlements.push(b, far);
    // A farm village off by the far settlement.
    sim.sites = { 1: [{ id: 1, name: 'Ash', x: 1100 + 210, y: 1000, pop: 150, founded: 0, culture: '' }] };
    const paths = villagePaths(sim, env, 30, PATH_WEAR, cellAt, flat);
    expect(paths).toHaveLength(2);
    expect(paths.map((p) => [p.a.key, p.b.key].sort().join('|')).sort()).toEqual([[`s${a.id}`, `s${b.id}`].sort().join('|'), [`s${far.id}`, 'v1:1'].sort().join('|')].sort());
    for (const k of paths[0].cells) expect(sim.traffic[k]).toBeGreaterThan(0);
    // Walked year after year (traffic fading as it does), the busier path wears into a trail.
    for (let y = 0; y < 8; y++) {
      villagePaths(sim, env, 30, PATH_WEAR, cellAt, flat);
      waysYear({ sim, env, lib, cellAt, log: () => {} });
      for (let k = 0; k < sim.traffic.length; k++) sim.traffic[k] *= 0.85;
    }
    expect(sim.way[cellAt(1112, 1000)]).toBeGreaterThanOrEqual(1);
  });
});

describe('traders on the walking network (roads from the bottom up, step 2)', () => {
  const flat = (ax: number, ay: number, bx: number, by: number) => Math.hypot(bx - ax, by - ay);
  /** Two cities 140 km apart, and a chain of villages (a day's walk apart at most) bowing out between them by `bow` km. */
  const world = (bow: number) => {
    const sim = newSim(env, 7);
    const a = addDawnCity(sim, env, lib, lib.species.find((s) => s.name === 'Human')!.races[0].id, 1000, 1000, 300)!;
    const b = { ...a, id: sim.nextId++, kind: 'village' as const, x: 1140, y: 1000, pop: 300, partOf: undefined };
    sim.settlements.push(b);
    const chain = [];
    for (let i = 1; i < 40; i++) {
      const t = i / 40;
      chain.push({ id: i, name: `V${i}`, x: 1000 + 140 * t, y: 1000 - bow * Math.sin(Math.PI * t), pop: 150, founded: 0, culture: '' });
    }
    sim.sites = { 1: chain };
    villagePaths(sim, env, 30, PATH_WEAR, cellAt, flat);
    return { sim, a, b, chain };
  };
  it('goes from village to village along the paths when they are not much longer than straight across', () => {
    const { sim, a, b, chain } = world(40);
    const way = networkWay(sim, env, `s${a.id}`, `s${b.id}`)!;
    expect(way).not.toBeNull();
    expect(way.cells[0]).toBe(cellAt(a.x, a.y));
    expect(way.cells[way.cells.length - 1]).toBe(cellAt(b.x, b.y));
    // It passes by the villages on the way.
    const near = chain.filter((v) => way.cells.some((k) => Math.hypot(xOf(k) - v.x, yOf(k) - v.y) < env.step * 1.2));
    expect(near.length).toBeGreaterThan(chain.length * 0.8);
    expect(Math.max(...way.cells.map((k) => Math.abs(yOf(k) - 1000)))).toBeGreaterThan(30);
    // A trader's way between the two is that way, and settled.
    const route: Route = { a: a.id, b: b.id, trips: 0, worth: 0, last: 0 };
    const t = traderWay(sim, env, route, cellAt(a.x, a.y), cellAt(b.x, b.y), `s${a.id}`, `s${b.id}`)!;
    expect(route.path).toEqual(t);
    expect(t[0]).toBe(cellAt(a.x, a.y));
    expect(Math.max(...t.map((k) => Math.abs(yOf(k) - 1000)))).toBeGreaterThan(30);
    expect(route.scouted).toBe(SCOUT_TRIPS);
  });
  it('strikes out across country when the paths would take it far out of its way', () => {
    const { sim, a, b, chain } = world(250);
    const way = networkWay(sim, env, `s${a.id}`, `s${b.id}`)!;
    expect(way).not.toBeNull();
    expect(way.cells).not.toContain(cellAt(chain[20].x, chain[20].y));
    expect(Math.max(...way.cells.map((k) => Math.abs(yOf(k) - 1000)))).toBeLessThan(60);
  });
});
