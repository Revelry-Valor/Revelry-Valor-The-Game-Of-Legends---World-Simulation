import { beforeAll, describe, expect, it } from 'vitest';
import { computeClimate } from '../src/core/climate';
import { brushDefaults, type BrushId, type Stroke, type Surface } from '../src/core/paint';
import { generateProvinces, PROVINCE_DEFAULTS, type ProvinceMap } from '../src/core/provinces';
import { defaultSettings } from '../src/core/settings';
import { defaultLibrary } from '../src/core/libstore';
import type { Library } from '../src/core/library';
import { netRoute, spotNet } from '../src/core/spotnet';
import { buildEnv, landCell, type Env } from '../src/sim/env';
import { spotVoyage, spotWay } from '../src/sim/countyroads';
import { addDawnCity, newSim, raceInfo } from '../src/sim/sim';
import type { Markets, TradeContext } from '../src/sim/trade';
import { BOAT_DOWN_KM, BOAT_UP_KM, boatKm, makeRoute } from '../src/sim/traders';
import { knows } from '../src/sim/tech';

/** River routes (REDESIGN.md, "River routes"): boats along the rivers too wide to wade. */
const settings = defaultSettings({ widthKm: 3000, heightKm: 2000, northLatitude: 45, seed: 12 });
const surface: Surface = { strokes: [], nextId: 1 };
const add = (brush: BrushId, pts: number[], o: Partial<Stroke> = {}) => surface.strokes.push({ ...brushDefaults(brush), id: surface.nextId++, pts, roughness: 0.2, ...o } as Stroke);
add('land', [1500, 1000], { size: 2200, roughness: 0.1 });
// A river 1.5 km wide, flowing east (drawn from its source).
const n = 41;
add('river', Array.from({ length: n }, (_, i) => [900 + i * 20, 1000 + 60 * Math.sin(i / 5)]).flat(), { widths: new Array(n).fill(1.5), roughness: 0 });
let pm: ProvinceMap;
let env: Env;
let lib: Library;
beforeAll(() => {
  const cl = computeClimate(surface, settings);
  pm = generateProvinces(surface, settings, cl, { sizeMi: PROVINCE_DEFAULTS.sizeMi, seaFactor: PROVINCE_DEFAULTS.seaFactor });
  lib = defaultLibrary();
  env = buildEnv(cl, lib, surface, pm);
}, 180000);

describe('river routes', () => {
  /** The spots on the river's banks, west to east. */
  const banks = () => {
    const net = spotNet(pm);
    return [...net.x.keys()].filter((i) => net.water[i] === 'river' && net.x[i] > 950 && net.x[i] < 1650).sort((a, b) => net.x[a] - net.x[b]);
  };

  it('links the spots on a river too wide to wade by boat, in order down it', () => {
    const net = spotNet(pm);
    const boat = [...net.boat.keys()].filter((e) => net.boat[e]);
    expect(boat.length).toBeGreaterThan(20);
    for (const e of boat) {
      // Downstream is east here: the link's downstream end lies further east (give or take the bends).
      const [up, down] = net.boat[e] === 1 ? [net.a[e], net.b[e]] : [net.b[e], net.a[e]];
      expect(net.x[down]).toBeGreaterThan(net.x[up] - 15);
      expect(net.len[e]).toBeGreaterThanOrEqual(Math.hypot(net.x[up] - net.x[down], net.y[up] - net.y[down]) - 1e-9);
      expect(net.along.get(e)!.length).toBeGreaterThanOrEqual(4);
      expect(net.crossing[e]).toBe(0);
    }
    // Walkers never take a boat.
    const b = banks();
    const walk = netRoute(net, b[0], b[b.length - 1])!;
    expect(walk.every((e) => !net.boat[e])).toBe(true);
    const sail = netRoute(net, b[0], b[b.length - 1], true)!;
    expect(sail.filter((e) => net.boat[e]).length).toBeGreaterThan(sail.length / 2);
  });

  it('goes by boat between places up and down the river, downstream one way and upstream the other', () => {
    const net = spotNet(pm);
    const b = banks();
    const [w, e] = [b[0], b[b.length - 1]];
    const down = spotVoyage(null as never, env, net.x[w], net.y[w], net.x[e], net.y[e], true)!;
    expect(down.boat).toHaveLength(down.path.length - 1);
    expect(down.boat.filter((v) => v === 1).length).toBeGreaterThan(down.boat.length / 2);
    expect(down.boat.filter((v) => v === -1).length).toBeLessThan(down.boat.length * 0.1);
    const up = spotVoyage(null as never, env, net.x[e], net.y[e], net.x[w], net.y[w], true)!;
    expect(up.boat.filter((v) => v === -1).length).toBeGreaterThan(up.boat.length / 2);
    // Without boats, over land only.
    const land = spotVoyage(null as never, env, net.x[w], net.y[w], net.x[e], net.y[e], false)!;
    expect(land.boat.every((v) => v === 0)).toBe(true);
    expect(spotWay(null as never, env, net.x[w], net.y[w], net.x[e], net.y[e])).toEqual(land.path);
  });

  it('opens a river road for a market that knows boats: quicker down than up, and by land for one that doesn\u2019t', () => {
    const net = spotNet(pm);
    const b = banks();
    const sim = newSim(env, 3);
    const human = lib.species.find((s) => s.name === 'Human')!.races[0].id;
    const mk = (i: number, name: string) => {
      const st = addDawnCity(sim, env, lib, human, net.x[i], net.y[i], 300)!;
      st.name = name;
      st.holyTo = [];
      return st;
    };
    const west = mk(b[0], 'Springs');
    const east = mk(b[b.length - 1], 'Mouth');
    const c: TradeContext = {
      sim,
      env,
      lib,
      info: (t) => raceInfo(lib, t.race, t.culture, sim.cultures ?? []),
      dist: (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by),
      passableAt: () => true,
      cellAt: (x, y) => landCell(env, x, y),
      rand: () => 0.5,
      log: () => {},
    };
    const m = { gates: new Map(), members: new Map(), book: new Map() } as Markets;
    west.techs = [...(west.techs ?? []), 'rafts'];
    const r = makeRoute(c, m, west, east)!;
    expect(r.boat).toHaveLength(r.path.length - 1);
    const km = r.km[r.km.length - 1];
    expect(boatKm(env, r)).toBeGreaterThan(km * 0.5);
    expect(r.name).toMatch(/river road/);
    // Down and back up: slower against the stream.
    expect(BOAT_DOWN_KM).toBeGreaterThan(BOAT_UP_KM);
    // A market that doesn't know boats goes by land.
    expect(knows(lib, { ...east, techs: [] }, 'rafts') || knows(lib, { ...east, techs: [] }, 'sailing')).toBe(false);
    const r2 = makeRoute(c, m, { ...east, techs: [] }, west)!;
    expect(r2.path.length).toBeGreaterThan(1);
    expect(r2.boat).toBeUndefined();
    expect(r2.name).not.toMatch(/river road/);
  });
});
