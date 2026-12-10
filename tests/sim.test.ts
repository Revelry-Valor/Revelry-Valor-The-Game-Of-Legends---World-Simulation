import { beforeAll, describe, expect, it } from 'vitest';
import { computeClimate, type Climate } from '../src/core/climate';
import { defaultLibrary } from '../src/core/libstore';
import { brushDefaults, type BrushId, type Stroke, type Surface } from '../src/core/paint';
import { defaultSettings } from '../src/core/settings';
import { KM_PER_DEGREE } from '../src/core/units';
import type { Library } from '../src/core/library';
import { buildEnv, type Env } from '../src/sim/env';
import { addDawnCity, addTribe, attractionFor, clanLand, eligibleRaces, moveSettlement, newSim, placeStart, populateProvince, stepDays, techOutlook } from '../src/sim/sim';
import { cultureOf } from '../src/sim/culture';
import { countryOf } from '../src/sim/pops';
import { DAYS_PER_YEAR, dateText, type Clan, type Hero, type RealmRelation, type Settlement, type SimState } from '../src/sim/state';
import { fight, total, type Ground, type Side } from '../src/sim/battle';
import { borderMap } from '../src/ui/borders';
import { ensureRealm, nationsYear, type NationContext } from '../src/sim/nations';
import { hasPact, noteAttack, opinionText, politicsYear, relationOf, sendWard, spiesDay, tradeFactor, type PoliticsContext } from '../src/sim/politics';
import { waysYear } from '../src/sim/ways';
import { findWay } from '../src/sim/roads';
import { armiesDay, conquer, declareWar, embargoed, embargoGiftsYear, overlordOf, raiseArmy, tributeLordOf, tributeWanted, tributeYear, TRIBUTE_CRUSHING, wallLevel, warOutlook, warsMonth, warsYear, type WarContext } from '../src/sim/wars';
import { newCulture, newFaith, newGod, newGovernment } from '../src/core/library';
import { championMight, faithLoyalty, faithOf, faithYear, type FaithContext } from '../src/sim/faith';
import { packSim, unpackSim } from '../src/sim/pack';
import { cropYear, isFood, newEconomy } from '../src/sim/economy';
import { updatePrices } from '../src/sim/trade';
import { bestWay, knows, pathCells, pathSpeed } from '../src/sim/ways';
import { armsMight, clanKnows } from '../src/sim/tech';
import { acceptance, noteBetween } from '../src/sim/cultureChange';
import { holderOf, PK, provAt, setHolder, transferAll } from '../src/sim/land';
import { manaAtPlace, manaLinesNow, manaNow, manaYear, TOWER_MANA } from '../src/sim/mana';
import { PERMANENT_MANA, RIFT_KINDS, riftsYear, type Rift } from '../src/sim/rifts';
import { hordesDay, monstersMonth } from '../src/sim/monsters';
import { nextWaypoint, provinceRoute, routePlan } from '../src/sim/routes';
import { generateProvinces } from '../src/core/provinces';
import { tierOf } from '../src/sim/tiers';

/** A seeded random stream for the contexts the tests build (so a run is the same every time). */
const testRand = (() => {
  let a = 20261101;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
})();

/** The test continent from the climate tests: 55°N to 35°S, with a western range. */
const north = 70;
const settings = defaultSettings({ widthKm: 14000, heightKm: 130 * KM_PER_DEGREE, northLatitude: north, edges: 'wrap', seed: 7 });
const yAt = (lat: number) => (north - lat) * KM_PER_DEGREE;
const line = (pts: [number, number][], step = 80) => {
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
add('land', line([[6000, yAt(50)], [6000, yAt(-30)]]), { size: 5000 });
add('mountains', line([[4900, yAt(52)], [4900, yAt(38)]], 30), { size: 300, strength: 1 });

let cl: Climate;
let env: Env;
let lib: Library;
beforeAll(() => {
  cl = computeClimate(surface, settings);
  lib = defaultLibrary();
  // Complete one race for the test (the roster still lacks lifespans).
  const human = lib.species.find((s) => s.name === 'Human')!.races.find((r) => r.name === 'Human')!;
  human.lifespan = 70;
  human.fightingAge ??= 16;
  const elf = lib.species.find((s) => s.name === 'Elf')!.races[0];
  elf.lifespan = 300;
  elf.fightingAge ??= 20;
  env = buildEnv(cl, lib, surface);
}, 60000);

const humanId = () => eligibleRaces(lib).find((r) => r.race.name === 'Human')!.race.id;
const elfId = () => eligibleRaces(lib).find((r) => r.race.name === 'Elf')!.race.id;
const cellOf = (x: number, y: number) => Math.round((y - cl.y0) / cl.step) * cl.w + Math.round((((x - cl.x0) / cl.step) % cl.w + cl.w) % cl.w);

describe('the first peoples', () => {
  it('lets only complete races take part', () => {
    const fresh = defaultLibrary();
    expect(eligibleRaces(fresh).length).toBe(0);
    expect(eligibleRaces(lib).map((r) => r.race.name)).toContain('Human');
  });
  it('places starting tribes on land, in clans', () => {
    const sim = newSim(env, 3);
    placeStart(sim, env, lib, [{ race: humanId(), tribes: 8 }], cl.zone);
    expect(sim.tribes.length).toBeGreaterThanOrEqual(6);
    for (const t of sim.tribes) expect(env.land[cellOf(t.x, t.y)]).toBe(1);
    expect(sim.clans.length).toBeGreaterThanOrEqual(2);
    expect(sim.clans.length).toBeLessThanOrEqual(3);
  });
  it('runs for years: tribes move with the seasons, claim land, and stay a sensible size', () => {
    const sim = newSim(env, 5);
    placeStart(sim, env, lib, [{ race: humanId(), tribes: 8 }], cl.zone);
    const start = new Map(sim.tribes.map((t) => [t.id, { x: t.x, y: t.y }]));
    const pop0 = sim.tribes.reduce((n, t) => n + t.pop, 0);
    // How far each tribe has gone from where it began (at most), over the seasons.
    const far = new Map<number, number>();
    for (let d = 0; d < 360; d += 10) {
      stepDays(sim, env, lib, 10);
      for (const t of sim.tribes) if (start.has(t.id)) far.set(t.id, Math.max(far.get(t.id) ?? 0, Math.hypot(t.x - start.get(t.id)!.x, t.y - start.get(t.id)!.y)));
    }
    expect([...far.values()].some((v) => v > 20)).toBe(true);
    stepDays(sim, env, lib, DAYS_PER_YEAR * 19);
    expect(dateText(sim.day)).toBe('Day 1, month 1, year 21');
    // People in tribes, and in the settlements some of them have founded.
    const pop = sim.tribes.reduce((n, t) => n + t.pop, 0) + sim.settlements.reduce((n, q) => n + q.pop, 0);
    expect(pop).toBeGreaterThan(pop0 * 0.3);
    expect(pop).toBeLessThan(pop0 * 30);
    for (const t of sim.tribes) {
      expect(t.pop).toBeGreaterThanOrEqual(15);
      expect(t.warband).toBeLessThanOrEqual(t.pop);
      expect(env.land[cellOf(t.x, t.y)]).toBe(1);
    }
    const land = [...clanLand(sim, env).values()].reduce((a, b) => a + b, 0);
    expect(land).toBeGreaterThan(env.cellArea * 20);
    // Claims never fade: every claimed point belongs to a clan that exists or existed.
    expect(sim.owner.some((o) => o >= 0)).toBe(true);
  }, 60000);
  it('thins the game near tribes, and it grows back', () => {
    const sim = newSim(env, 9);
    const t = addTribe(sim, env, lib, humanId(), 6000, yAt(30), -1, 400)!;
    const k = cellOf(t.x, t.y);
    const game = () => env.beastInfo.filter((b) => !b.water).reduce((n, b) => n + sim.beasts[b.id][k], 0);
    const before = game();
    t.summer = { x: t.x, y: t.y };
    t.winter = { x: t.x, y: t.y };
    stepDays(sim, env, lib, 30 * 6);
    expect(game()).toBeLessThan(before);
  });
  it('sends warbands out and brings them home', () => {
    // Warbands go out now and then (a fight between neighbours here comes in about one start in
    // five, by where the tribes split off to): starts where one comes within the years tried.
    let out = 0;
    let fights = 0;
    let sim = newSim(env, 26);
    for (const seed of [26, 22]) {
      sim = newSim(env, seed);
      const a = addTribe(sim, env, lib, humanId(), 6000, yAt(30), -1, 400)!;
      // Neighbours of another people (kin of one culture are slow to fight each other).
      const b = addTribe(sim, env, lib, elfId(), 6030, yAt(30), -1, 400)!;
      expect(a.clan).not.toBe(b.clan);
      for (let d = 0; d < 360 * 40; d += 5) {
        for (const t of sim.tribes) {
          t.summer = { x: t.x, y: t.y };
          t.winter = { x: t.x, y: t.y };
        }
        // Keep them roaming tribes (knowing nothing that would let them settle down).
        for (const c of sim.clans) c.techs = [];
        stepDays(sim, env, lib, 5);
        out = Math.max(out, sim.sorties.length);
        fights = sim.events.filter((e) => /warband/.test(e.text)).length;
        if (fights > 0) break;
      }
      if (fights > 0) break;
    }
    expect(out).toBeGreaterThan(0);
    expect(fights).toBeGreaterThan(0);
    stepDays(sim, env, lib, 20);
    for (const t of sim.tribes) {
      if (!sim.sorties.some((s) => s.tribe === t.id)) expect(t.away).toBe(0);
    }
  }, 600000);
  it('saves and comes back the same, small enough to keep', () => {
    const sim = newSim(env, 21);
    placeStart(sim, env, lib, [{ race: humanId(), tribes: 8 }], cl.zone);
    stepDays(sim, env, lib, DAYS_PER_YEAR * 5);
    const text = JSON.stringify(packSim(sim, env));
    expect(text.length).toBeLessThan(400_000);
    const back = unpackSim(JSON.parse(text), env)!;
    expect(back).not.toBeNull();
    expect(back.day).toBe(sim.day);
    expect(back.tribes).toEqual(sim.tribes);
    expect([...back.owner]).toEqual([...sim.owner]);
    const id = env.beastInfo[0].id;
    for (let k = 0; k < env.n; k += 97) expect(back.beasts[id][k]).toBeCloseTo(sim.beasts[id][k], 2);
    // And it runs on the same from there.
    stepDays(back, env, lib, 30);
    expect(back.day).toBe(sim.day + 30);
  });
});

describe('dawn cities', () => {
  it('starts a race at its dawn city, holy to it, alone or with tribes around', () => {
    const sim = newSim(env, 31);
    placeStart(sim, env, lib, [{ race: humanId(), tribes: 4, start: 'both' }, { race: elfId(), tribes: 6, start: 'dawn', cityPop: 600 }], cl.zone);
    const dawn = sim.settlements.filter((s) => s.kind === 'dawn');
    expect(dawn.length).toBe(2);
    const elfCity = dawn.find((s) => s.race === elfId())!;
    expect(elfCity.holyTo).toEqual([elfId()]);
    expect(elfCity.pop).toBe(600);
    expect(env.land[cellOf(elfCity.x, elfCity.y)]).toBe(1);
    expect(sim.owner[cellOf(elfCity.x, elfCity.y)]).toBe(elfCity.clan);
    // Elves start only in their city; humans have tribes round theirs.
    expect(sim.tribes.filter((t) => t.race === elfId()).length).toBe(0);
    expect(sim.tribes.filter((t) => t.race === humanId()).length).toBe(4);
    // Placing it again moves it: one dawn city per race.
    addDawnCity(sim, env, lib, elfId(), elfCity.x + 100, elfCity.y);
    expect(sim.settlements.filter((s) => s.kind === 'dawn' && s.race === elfId()).length).toBe(1);
  });
  it('grows, and its people spread out into the wild and settle villages', () => {
    const sim = newSim(env, 33);
    placeStart(sim, env, lib, [{ race: humanId(), tribes: 0, start: 'dawn', cityPop: 1000, techs: ['agriculture', 'husbandry', 'fishing'] }], cl.zone);
    stepDays(sim, env, lib, DAYS_PER_YEAR * 40);
    const city = sim.settlements.find((s) => s.kind === 'dawn')!;
    expect(city.ruined).toBe(false);
    expect(city.pop).toBeGreaterThan(300);
    // (On farmed land its villages are village sites now, rural.ts.)
    expect(sim.settlements.length + sim.tribes.length + Object.values(sim.sites ?? {}).flat().length).toBeGreaterThan(2);
  }, 60000);
  it('is never raided by its own race; others who raid it earn the race’s grudge', () => {
    const sim = newSim(env, 35);
    const city = addDawnCity(sim, env, lib, humanId(), 6000, yAt(30), 120)!;
    const kin = addTribe(sim, env, lib, humanId(), 6040, yAt(30), -1, 500)!;
    const elves = addTribe(sim, env, lib, elfId(), 5960, yAt(30), -1, 500)!;
    // Ten years of hungry kin next door: they never send a warband against their holy city.
    for (let m = 0; m < 120; m++) {
      for (const t of [kin, elves]) {
        t.summer = { x: t.x, y: t.y };
        t.winter = { x: t.x, y: t.y };
        const clan = sim.clans.find((c) => c.id === t.clan);
        if (clan) clan.techs = [];
      }
      stepDays(sim, env, lib, 30);
      expect(sim.sorties.some((s) => s.tribe === kin.id && s.targetKind === 'settlement' && s.target === city.id)).toBe(false);
    }
    // An Elf warband falls on it.
    if (sim.tribes.includes(elves)) {
      sim.sorties.push({ id: sim.nextId++, tribe: elves.id, clan: elves.clan, target: city.id, targetKind: 'settlement', strength: 60, x: elves.x, y: elves.y, leg: 'out' });
      elves.away += 60;
      stepDays(sim, env, lib, 30);
    }
    expect(sim.events.some((e) => e.text.includes(city.name) && e.text.includes(elves.name))).toBe(true);
    expect(sim.grudges.some((g) => g.race === humanId() && g.against === elfId())).toBe(true);
  }, 60000);
  it('falls to ruin, stays holy, and is built again', () => {
    const sim = newSim(env, 37);
    const city = addDawnCity(sim, env, lib, humanId(), 6000, yAt(30), 20)!;
    stepDays(sim, env, lib, 30);
    expect(city.ruined).toBe(true);
    expect(city.holyTo).toEqual([humanId()]);
    const t = addTribe(sim, env, lib, humanId(), 6020, yAt(30), -1, 300)!;
    for (let y = 0; y < 25 && city.ruined; y++) {
      t.summer = { x: 6020, y: yAt(30) };
      t.winter = { x: 6020, y: yAt(30) };
      stepDays(sim, env, lib, DAYS_PER_YEAR);
    }
    expect(city.ruined).toBe(false);
    expect(city.pop).toBeGreaterThan(50);
    expect(city.holyTo).toEqual([humanId()]);
  }, 60000);
  it('saves its settlements with the run', () => {
    const sim = newSim(env, 39);
    placeStart(sim, env, lib, [{ race: humanId(), tribes: 2, start: 'both' }], cl.zone);
    stepDays(sim, env, lib, DAYS_PER_YEAR);
    const back = unpackSim(JSON.parse(JSON.stringify(packSim(sim, env))), env)!;
    expect(back.settlements).toEqual(sim.settlements);
    expect(back.grudges).toEqual(sim.grudges);
  });
});

describe('settlements and their economy', () => {
  it('finds each resource where the library says: crops on farmland, ores in patches in the hills, fish on coasts', () => {
    const land = [...env.land.keys()].filter((k) => env.land[k]);
    const where = (id: string) => land.filter((k) => env.res[id][k] > 0);
    expect(where('grain').length).toBeGreaterThan(50);
    const copper = where('copper');
    expect(copper.every((k) => env.mzone[k] >= 1)).toBe(true);
    const hills = land.filter((k) => env.mzone[k] >= 1);
    expect(copper.length).toBeGreaterThan(0);
    expect(copper.length).toBeLessThan(hills.length * 0.6);
    expect(where('fish').every((k) => env.coast[k] || env.fresh[k])).toBe(true);
    expect(env.resInfo.find((r) => r.id === 'fish')!.spoil).toBeGreaterThan(env.resInfo.find((r) => r.id === 'grain')!.spoil);
  });
  it('has mostly ordinary years, now and then a poor harvest or a failed one', () => {
    const ys = Array.from({ length: 2000 }, (_, i) => cropYear(env, 6000, yAt(40), i));
    const failed = ys.filter((v) => v < 0.6).length / ys.length;
    const poor = ys.filter((v) => v < 0.9).length / ys.length;
    expect(failed).toBeGreaterThan(0.02);
    expect(failed).toBeLessThan(0.07);
    expect(poor).toBeLessThan(0.2);
  });
  it('settles tribes by their way of life: settled peoples soon, nomads rarely', () => {
    const race = lib.species.find((s) => s.name === 'Human')!.races.find((r) => r.name === 'Human')!;
    const before = race.lifestyle;
    const run = (life: string, seed: number) => {
      race.lifestyle = life;
      const sim = newSim(env, seed);
      // Knowing how to farm (this world has no rivers: they live off the rain, inland, where fishing can't feed a village).
      placeStart(sim, env, lib, [{ race: race.id, tribes: 8, techs: ['agriculture'] }], cl.zone);
      stepDays(sim, env, lib, DAYS_PER_YEAR * 15);
      return sim.events.filter((e) => e.text.includes('settled down')).length;
    };
    // Two starts of eight tribes each (the exact counts shift with the random draws).
    const settled = run('Settled', 41) + run('Settled', 42);
    const nomads = run('Nomadic', 41) + run('Nomadic', 42);
    race.lifestyle = before;
    expect(settled).toBeGreaterThanOrEqual(10);
    expect(nomads).toBeLessThan(settled / 2);
    // Rarely: a few of eight at most.
    expect(nomads).toBeLessThanOrEqual(6);
  }, 120000);
  it('farms, brings in harvests, keeps stores and feeds its people', () => {
    const sim = newSim(env, 43);
    // Good farmland: humid temperate lowland with grain, green in summer.
    const k = [...env.land.keys()].find((q) => env.land[q] && [7, 8, 9, 10].includes(cl.zone[q]) && env.mzone[q] === 0 && env.res.grain[q] >= 0.4 && env.plant[0][q] > 0.1)!;
    expect(k).toBeDefined();
    const city = addDawnCity(sim, env, lib, humanId(), env.x0 + (k % env.w) * env.step, env.y0 + Math.floor(k / env.w) * env.step, 600, ['agriculture', 'husbandry', 'fishing'])!;
    let fedMonths = 0;
    for (let m = 0; m < 120; m++) {
      stepDays(sim, env, lib, 30);
      if (city.fed >= 0.95) fedMonths++;
    }
    const e = city.economy!;
    expect(fedMonths).toBeGreaterThan(110);
    expect(e.harvest).not.toBeNull();
    expect(e.harvest!.units).toBeGreaterThan(0);
    // Farmers set for the year (in the fields through the growing season).
    expect(e.farmers).toBeGreaterThan(0);
    expect(Object.entries(e.stores).some(([id, v]) => isFood(env, id) && v > 0)).toBe(true);
    // Its needs beyond food are met from the land round it.
    expect(e.comfort).toBeGreaterThan(0.5);
  }, 60000);
  it('on poor dry land, shrinks toward what the land can feed instead of dying out', () => {
    const sim = newSim(env, 45);
    const city = addDawnCity(sim, env, lib, humanId(), 6000, yAt(40), 600, ['agriculture', 'husbandry'])!;
    stepDays(sim, env, lib, DAYS_PER_YEAR * 10);
    expect(city.ruined).toBe(false);
    expect(city.pop).toBeLessThan(600);
    // (A town's own fields are only the land close round it, which here feeds few: it falls back to a
    // village working all the land round it, and holds there.)
    expect(city.pop).toBeGreaterThan(100);
    // It herds as well as farms.
    expect(Object.keys(city.economy!.jobs).some((k) => k.startsWith('herd:'))).toBe(true);
  }, 60000);
});

describe('the population brush (Peoples tab)', () => {
  it('sets a race’s people in a province’s countryside, as its clan’s people, where it can live, and they live on there', () => {
    const sim = newSim(env, 47);
    const att = attractionFor(env, lib, humanId())!;
    // Good farmland the race likes, and a neighbouring point as good.
    const good = (q: number) => q >= 0 && env.land[q] && [7, 8, 9, 10].includes(cl.zone[q]) && env.mzone[q] === 0 && env.res.grain[q] >= 0.4 && att.score(q) >= 0;
    const k = [...env.land.keys()].find((q) => good(q) && good(q + 1))!;
    const at = (q: number) => ({ x: env.x0 + (q % env.w) * env.step, y: env.y0 + Math.floor(q / env.w) * env.step });
    const city = addDawnCity(sim, env, lib, humanId(), at(k).x, at(k).y, 800, ['agriculture'])!;
    const p = provAt(env, at(k + 1).x, at(k + 1).y);
    const P = env.prov;
    const inP = () => [...P.cells.subarray(P.start[p], P.start[p + 1])].reduce((n, q) => n + sim.density![humanId()][q], 0);
    const wildOf = () => countryOf(sim, env, p).filter((q) => q.race === humanId()).reduce((n, q) => n + q.n, 0);
    expect(populateProvince(sim, env, lib, humanId(), p, 2000, city.clan)).toBe(true);
    expect(inP()).toBeCloseTo(2000, 0);
    expect(wildOf()).toBeCloseTo(2000, 0);
    expect(countryOf(sim, env, p).find((q) => q.race === humanId())!.culture).toBe(city.culture);
    expect(holderOf(sim, p)).toBe(city.clan);
    // Painting it again replaces them; none clears them.
    populateProvince(sim, env, lib, humanId(), p, 500, city.clan);
    expect(inP()).toBeCloseTo(500, 0);
    expect(wildOf()).toBeCloseTo(500, 0);
    populateProvince(sim, env, lib, humanId(), p, 0, -1);
    expect(inP()).toBe(0);
    // No clan to belong to, or land the race can't live on: nothing.
    expect(populateProvince(sim, env, lib, humanId(), p, 500, 9999)).toBe(false);
    const bleak = [...env.land.keys()].find((q) => env.land[q] && att.score(q) < 0);
    if (bleak !== undefined) expect(populateProvince(sim, env, lib, humanId(), P.of[bleak], 500, city.clan)).toBe(false);
    // A farming clan's people keep to their land through a year.
    populateProvince(sim, env, lib, humanId(), p, 800, city.clan);
    stepDays(sim, env, lib, DAYS_PER_YEAR);
    expect(inP()).toBeGreaterThan(400);
  }, 120000);
});

describe('moving a town by hand in a running world', () => {
  it('moves it, keeps its realm’s land, and lets go of the ways worked out for the old place', () => {
    const sim = newSim(env, 48);
    const att = attractionFor(env, lib, humanId())!;
    const ok = (q: number) => q >= 0 && env.land[q] && att.score(q) >= 0;
    const at = (q: number) => ({ x: env.x0 + (q % env.w) * env.step, y: env.y0 + Math.floor(q / env.w) * env.step });
    const ks = [...env.land.keys()].filter(ok);
    const k = ks[0];
    const far = ks.find((q) => Math.hypot(at(q).x - at(k).x, at(q).y - at(k).y) > env.step * 8)!;
    const city = addDawnCity(sim, env, lib, humanId(), at(k).x, at(k).y, 800, ['agriculture'])!;
    const other = addDawnCity(sim, env, lib, elfId(), at(far).x + env.step * 2, at(far).y, 300, ['agriculture']);
    sim.started = true;
    const held = clanLand(sim, env).get(city.clan) ?? 0;
    const village = { ...city, id: sim.nextId++, kind: 'village' as const, name: 'Joined', pop: 50, partOf: city.id };
    sim.settlements.push(village);
    if (other) sim.routes.push({ a: city.id, b: other.id, trips: 3, worth: 10, last: sim.day, path: [k, k + 1], scouted: 3 });
    moveSettlement(sim, env, lib, city.id, at(far).x, at(far).y);
    expect(Math.hypot(city.x - at(far).x, city.y - at(far).y)).toBeLessThan(env.step * 2);
    expect(clanLand(sim, env).get(city.clan) ?? 0).toBeGreaterThanOrEqual(held);
    expect(village.partOf).toBeUndefined();
    if (other) expect(sim.routes[0].path).toBeUndefined();
    // It lives on in its new place.
    stepDays(sim, env, lib, 60);
    expect(sim.settlements.find((q) => q.id === city.id)!.pop).toBeGreaterThan(0);
  }, 120000);
});

describe('markets and trade', () => {
  /** Two peoples' cities near each other, one with grain to spare and no salt, the other the other way round. */
  const pair = (seed: number) => {
    const sim = newSim(env, seed);
    const farming = ['agriculture', 'husbandry', 'fishing'];
    const a = addDawnCity(sim, env, lib, humanId(), 6000, yAt(-12), 300, farming)!;
    const other = addDawnCity(sim, env, lib, elfId(), 6150, yAt(-12), 300, farming)!;
    a.economy = newEconomy(300, 1, 20);
    a.economy.stores = { grain: 9000 };
    other.economy = newEconomy(300, 1, 20);
    // (Food for five months: its own fields keep it fed, but grain is worth more there.)
    other.economy.stores = { [Object.keys(other.economy.stores)[0]]: 1500, salt: 600 };
    return { sim, a, other };
  };
  it('prices goods dear where they are short and cheap where they are plentiful', () => {
    const { a, other } = pair(51);
    const pa = updatePrices(env, a, 1);
    const pb = updatePrices(env, other, 1);
    expect(pa.salt).toBeGreaterThan(pb.salt);
    expect(pa.grain).toBeLessThan(pb.grain);
  });
  it('sends caravans that barter one surplus for the other, both sides gaining', () => {
    const { sim, a, other } = pair(53);
    let seen = 0;
    for (let d = 0; d < 360 * 2; d += 10) {
      stepDays(sim, env, lib, 10);
      seen = Math.max(seen, sim.caravans.length);
    }
    expect(seen).toBeGreaterThan(0);
    expect(a.economy!.stores.salt ?? 0).toBeGreaterThan(0);
    expect(sim.routes.length).toBeGreaterThan(0);
    expect(sim.events.some((e) => e.text.startsWith(`Traders from ${a.name}`) || e.text.startsWith(`Traders from ${other.name}`))).toBe(true);
    // The way between them gets worn.
    expect(Math.max(...sim.traffic)).toBeGreaterThan(0);
    // Traders come home and go back to work.
    expect(a.economy!.away ?? 0).toBeLessThanOrEqual(sim.caravans.filter((v) => v.from === a.id).reduce((n, v) => n + v.people, 0));
  }, 60000);
  it('does not trade with a people holding a grudge', () => {
    const { sim, a, other } = pair(55);
    sim.grudges.push({ race: other.race, against: a.race, until: 1e9 });
    stepDays(sim, env, lib, 360);
    expect(sim.routes.length).toBe(0);
  }, 60000);
  it('saves caravans, routes and the worn ways', () => {
    const { sim } = pair(57);
    stepDays(sim, env, lib, 200);
    const back = unpackSim(JSON.parse(JSON.stringify(packSim(sim, env))), env)!;
    expect(back.caravans).toEqual(sim.caravans);
    expect(back.routes).toEqual(sim.routes);
    expect(Math.max(...back.traffic)).toBeCloseTo(Math.max(...sim.traffic), 0);
  }, 60000);
});

describe('trails, roads and railways', () => {
  /** Two trading cities, one with grain and no salt, the other with salt (as in the trade tests). */
  const pair = (seed: number, extra: Record<string, number> = {}, techs: string[] = []) => {
    const sim = newSim(env, seed);
    const a = addDawnCity(sim, env, lib, humanId(), 6000, yAt(-12), 300, ['agriculture', 'husbandry', 'fishing'])!;
    const b = addDawnCity(sim, env, lib, elfId(), 6150, yAt(-12), 300, ['agriculture', 'husbandry', 'fishing'])!;
    a.economy = newEconomy(300, 1, 20);
    a.economy.stores = { grain: 9000, ...extra };
    b.economy = newEconomy(300, 1, 20);
    b.economy.stores = { provisions: 6000, salt: 600 };
    a.techs = [...a.techs!, ...techs];
    const cellAt = (x: number, y: number) => Math.round((y - env.y0) / env.step) * env.w + ((Math.round((x - env.x0) / env.step) % env.w) + env.w) % env.w;
    const path = pathCells(env, a.x, a.y, b.x, b.y, cellAt);
    return { sim, a, b, path };
  };
  it('knows only the technologies every people starts with, until it learns more', () => {
    const { a } = pair(61);
    expect(knows(lib, a, 'barter')).toBe(true);
    expect(knows(lib, a, 'roads')).toBe(false);
    expect(bestWay(lib, a).tier).toBe(1);
    a.techs = ['roads'];
    expect(bestWay(lib, a).tier).toBe(3);
  });
  it('wears trails where caravans go, and builds nothing more without the know-how', () => {
    const { sim, path } = pair(63);
    stepDays(sim, env, lib, DAYS_PER_YEAR * 4);
    expect(path.some((k) => sim.way[k] === 1)).toBe(true);
    expect(Math.max(...sim.way)).toBeLessThanOrEqual(1);
  }, 60000);
  it('trails fade when no one walks them', () => {
    const { sim, path } = pair(65);
    stepDays(sim, env, lib, DAYS_PER_YEAR * 4);
    sim.settlements = [];
    sim.caravans = [];
    sim.routes = [];
    stepDays(sim, env, lib, DAYS_PER_YEAR * 30);
    expect(path.every((k) => sim.way[k] === 0)).toBe(true);
  }, 60000);
  it('builds a paved road along a busy route when it knows how and has the stone, and travel is faster on it', () => {
    const { sim, a, path } = pair(69, { stone: 400 }, ['roads']);
    const before = pathSpeed(sim, path);
    stepDays(sim, env, lib, DAYS_PER_YEAR * 3);
    const road = path.filter((k) => sim.way[k] === 3);
    expect(road.length).toBeGreaterThan(0);
    expect(road.every((k) => sim.wayKeeper[k] === a.id)).toBe(true);
    expect(pathSpeed(sim, path)).toBeGreaterThan(before);
    expect(sim.events.some((e) => e.text.includes('began a paved road'))).toBe(true);
  }, 60000);
  it('lets a road fall back when its keeper can no longer keep it up', () => {
    const { sim, a, path } = pair(69, { stone: 400 }, ['roads']);
    stepDays(sim, env, lib, DAYS_PER_YEAR * 3);
    const road = path.filter((k) => sim.way[k] === 3);
    expect(road.length).toBeGreaterThan(0);
    // No stone left, and no stone to be had round it.
    a.techs = [];
    for (let m = 0; m < 36; m++) {
      for (const id of Object.keys(a.economy!.stores)) if (env.resInfo.find((r) => r.id === id)?.category === 'Stone') a.economy!.stores[id] = 0;
      stepDays(sim, env, lib, 30);
    }
    expect(road.every((k) => sim.way[k] < 3)).toBe(true);
    expect(sim.events.some((e) => e.text.includes('falling into disrepair'))).toBe(true);
  }, 60000);
  it('lays a railway with iron, wood and stone, and runs trains on it that burn coal', () => {
    const { sim, a, path } = pair(71, { iron: 2000, hardwood: 1500, stone: 1500, coal: 400 }, ['railways']);
    let trains = 0;
    for (let m = 0; m < 12 * 6; m++) {
      // Keep the materials coming (as mines and woods round it would).
      for (const [id, v] of Object.entries({ iron: 2000, hardwood: 1500, stone: 1500 })) a.economy!.stores[id] = Math.max(a.economy!.stores[id] ?? 0, v);
      a.economy!.stores.coal = Math.max(a.economy!.stores.coal ?? 0, 50);
      stepDays(sim, env, lib, 30);
      trains += sim.caravans.filter((v) => v.train).length;
    }
    expect(path.every((k) => sim.way[k] === 4)).toBe(true);
    expect(trains).toBeGreaterThan(0);
  }, 60000);
  it('saves its ways', () => {
    const { sim, path } = pair(73, { stone: 400 }, ['roads']);
    stepDays(sim, env, lib, DAYS_PER_YEAR * 3);
    const back = unpackSim(JSON.parse(JSON.stringify(packSim(sim, env))), env)!;
    expect(path.map((k) => back.way[k])).toEqual(path.map((k) => sim.way[k]));
    expect(path.map((k) => back.wayKeeper[k])).toEqual(path.map((k) => sim.wayKeeper[k]));
  }, 60000);
});

describe('technology', () => {
  const at = (x: number, lat: number) => ({ x, y: yAt(lat) });
  it('farms only with agriculture: basic survival (gathering, hunting) is free', () => {
    const run = (techs: string[]) => {
      const sim = newSim(env, 81);
      const p = at(6000, -12);
      const city = addDawnCity(sim, env, lib, humanId(), p.x, p.y, 400, techs)!;
      let farmed = false;
      for (let m = 0; m < 24; m++) {
        stepDays(sim, env, lib, 30);
        if (Object.keys(city.economy!.jobs).some((k) => k.startsWith('farm:'))) farmed = true;
      }
      return { farmed, city };
    };
    const without = run([]);
    expect(without.farmed).toBe(false);
    // It lives by gathering, hunting, simple fishing (or herding, once it discovers husbandry by hunting).
    expect(Object.keys(without.city.economy!.jobs).some((k) => k === 'gather' || k === 'hunt' || k.startsWith('fish:') || k.startsWith('herd:'))).toBe(true);
    expect(run(['agriculture']).farmed).toBe(true);
  }, 60000);
  it('settles only peoples who know a way to feed a village', () => {
    const race = lib.species.find((s) => s.name === 'Human')!.races.find((r) => r.name === 'Human')!;
    const before = race.lifestyle;
    race.lifestyle = 'Settled';
    const run = (techs: string[]) => {
      const sim = newSim(env, 83);
      placeStart(sim, env, lib, [{ race: race.id, tribes: 6, techs }], cl.zone);
      // Keep them from discovering farming for themselves in the meantime.
      for (let y = 0; y < 8; y++) {
        for (const c of sim.clans) c.techs = [...techs];
        stepDays(sim, env, lib, DAYS_PER_YEAR);
      }
      return sim.events.filter((e) => e.text.includes('settled down')).length;
    };
    const foragers = run([]);
    const farmers = run(['agriculture']);
    race.lifestyle = before;
    expect(foragers).toBe(0);
    expect(farmers).toBeGreaterThan(0);
  }, 60000);
  it('lets foragers discover agriculture in time, by tending wild plants', () => {
    let found = 0;
    for (const seed of [91, 92, 93, 94, 95, 96]) {
      const sim = newSim(env, seed);
      const p = at(6000, -12);
      const city = addDawnCity(sim, env, lib, humanId(), p.x, p.y, 600)!;
      for (let y = 0; y < 80 && !city.techs!.includes('agriculture'); y++) stepDays(sim, env, lib, DAYS_PER_YEAR);
      if (city.techs!.includes('agriculture')) found++;
    }
    expect(found).toBeGreaterThanOrEqual(2);
  }, 120000);
  it('learns from neighbours what they know, far faster than finding it alone', () => {
    const sim = newSim(env, 95);
    const a = addDawnCity(sim, env, lib, humanId(), 6000, yAt(-12), 400, ['agriculture', 'writing'])!;
    const b = addDawnCity(sim, env, lib, elfId(), 6120, yAt(-12), 400, ['agriculture'])!;
    let years = 0;
    while (years < 25 && !b.techs!.includes('writing')) {
      stepDays(sim, env, lib, DAYS_PER_YEAR);
      years++;
    }
    expect(b.techs).toContain('writing');
    void a;
  }, 120000);
  it('never knows a technology before what it builds on', () => {
    const sim = newSim(env, 97);
    placeStart(sim, env, lib, [{ race: humanId(), tribes: 6, start: 'both', techs: ['agriculture', 'husbandry', 'copper'] }], cl.zone);
    stepDays(sim, env, lib, DAYS_PER_YEAR * 40);
    const ok = (known: string[]) => known.every((id) => (lib.techs.find((t) => t.id === id)?.requires ?? []).every((r) => known.includes(r) || lib.techs.find((t) => t.id === r)?.start));
    for (const st of sim.settlements) if (!st.ruined) expect(ok(st.techs ?? [])).toBe(true);
    for (const c of sim.clans) expect(ok(c.techs ?? [])).toBe(true);
  }, 120000);
  it('forgets deep knowledge where too few are left and no one near knows it, unless an archive keeps it', () => {
    const deep = ['agriculture', 'husbandry', 'fishing', 'copper', 'bronze', 'iron', 'steel', 'pottery', 'mudbrick', 'masonry', 'writing', 'mathematics', 'engineering'];
    const run = (extra: string[]) => {
      const sim = newSim(env, 99);
      const v = addDawnCity(sim, env, lib, humanId(), 6000, yAt(-12), 70, [...deep, ...extra])!;
      stepDays(sim, env, lib, DAYS_PER_YEAR * 20);
      expect(v.ruined).toBe(false);
      return v.techs!;
    };
    // Steel and engineering need about 140 people to keep alive.
    const alone = run([]);
    expect(alone.includes('engineering') && alone.includes('steel')).toBe(false);
    const archived = run(['libraries']);
    expect(archived.includes('engineering') && archived.includes('steel')).toBe(true);
  }, 120000);
  it('arms its fighters with what it knows', () => {
    expect(armsMight(() => false)).toBe(1);
    expect(armsMight((id) => id === 'iron-arms')).toBeGreaterThan(armsMight((id) => id === 'bronze-arms'));
    const sim = newSim(env, 101);
    const t = addTribe(sim, env, lib, humanId(), 6000, yAt(-12), -1, 200)!;
    const clan = sim.clans.find((c) => c.id === t.clan)!;
    expect(clanKnows(lib, clan, 'spears')).toBe(true);
    expect(clanKnows(lib, clan, 'iron-arms')).toBe(false);
  });
});

describe('culture change', () => {
  const farming = ['agriculture', 'husbandry', 'fishing'];
  it('comes to accept those it trades with, and to distrust those it fights', () => {
    const sim = newSim(env, 201);
    const a = addDawnCity(sim, env, lib, humanId(), 6000, yAt(-12), 500, farming)!;
    const b = addDawnCity(sim, env, lib, elfId(), 6150, yAt(-12), 500, farming)!;
    const start = acceptance(sim, a.culture, b.culture);
    for (let y = 0; y < 6; y++) {
      for (let i = 0; i < 10; i++) noteBetween(sim, a.culture, b.culture, 'trades');
      stepDays(sim, env, lib, DAYS_PER_YEAR);
    }
    const traded = acceptance(sim, a.culture, b.culture);
    expect(traded).toBeGreaterThan(start + 0.1);
    for (let y = 0; y < 3; y++) {
      for (let i = 0; i < 8; i++) noteBetween(sim, a.culture, b.culture, 'fights');
      stepDays(sim, env, lib, DAYS_PER_YEAR);
    }
    expect(acceptance(sim, a.culture, b.culture)).toBeLessThan(traded - 0.2);
  }, 120000);
  // (A small settlement drawn into a big neighbour's culture: the culture tick now, tests/culturetick.test.ts.)
  // (A people far from its heartland growing apart, and two cultures blending: drift now, tests/drift.test.ts.)
});

describe('realms', () => {
  const farming = ['agriculture', 'husbandry', 'fishing'];
  const ctx = (sim: SimState, L = lib): NationContext => ({
    sim,
    env,
    lib: L,
    rand: testRand,
    dist: (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by),
    cellAt: cellOf,
    log: (text, x, y) => sim.events.push({ day: sim.day, text, x, y }),
    name: () => 'Ana',
    lifespan: () => 70,
  });
  /** Another town of the same clan and culture, some km away. */
  const town = (sim: SimState, base: Settlement, dx: number, dy: number, pop: number): Settlement => {
    const st: Settlement = { ...base, id: sim.nextId++, kind: 'village', holyTo: [], x: base.x + dx, y: base.y + dy, pop, economy: newEconomy(pop, 1, 6), techs: [...(base.techs ?? [])] };
    sim.settlements.push(st);
    return st;
  };
  const learn = (sim: SimState, cultureId: string, ids: string[]) => {
    const cu = sim.cultures!.find((c) => c.id === cultureId)!;
    cu.behaviours = [...new Set([...cu.behaviours, ...ids])];
  };

  it('makes every clan a realm under a chief, and a settled clan that learned to rule together a chiefdom', () => {
    const sim = newSim(env, 301);
    const t = addTribe(sim, env, lib, humanId(), 6000, yAt(-12), -1, 150)!;
    const clan = sim.clans.find((c) => c.id === t.clan)!;
    expect(clan.realm?.gov).toBe('clan');
    expect(clan.realm?.ruler.house).toBe(clan.name);
    const city = addDawnCity(sim, env, lib, humanId(), 6000, yAt(-12), 600, farming)!;
    town(sim, city, 80, 0, 200);
    stepDays(sim, env, lib, 1);
    learn(sim, city.culture, ['oral-law', 'tribal-council', 'settling']);
    nationsYear(ctx(sim));
    const realm = sim.clans.find((c) => c.id === city.clan)!.realm!;
    expect(realm.gov).toBe('chiefdom');
    expect(realm.capital).toBe(city.id);
    // Kept with the save.
    const back = unpackSim(JSON.parse(JSON.stringify(packSim(sim, env))), env)!;
    expect(back.clans.find((c) => c.id === city.clan)!.realm!.gov).toBe('chiefdom');
  });

  it('keeps a government its culture locks, once its people can have it', () => {
    const L = structuredClone(lib);
    const cu = newCulture('rabbit-ways', 'Rabbit ways');
    cu.races = [humanId()];
    cu.government = 'theocracy';
    cu.governmentHold = 'Locked';
    L.cultures.push(cu);
    const sim = newSim(env, 303);
    const city = addDawnCity(sim, env, L, humanId(), 6000, yAt(-12), 1200, farming)!;
    stepDays(sim, env, L, 1);
    expect(sim.cultures!.find((c) => c.id === city.culture)!.source).toBe('rabbit-ways');
    for (let y = 0; y < 3; y++) nationsYear(ctx(sim, L));
    expect(sim.clans.find((c) => c.id === city.clan)!.realm!.gov).toBe('theocracy');
  });

  it('holds near towns more firmly than far ones, and holds the far ones better along a road', () => {
    const sim = newSim(env, 305);
    const city = addDawnCity(sim, env, lib, humanId(), 6000, yAt(-12), 900, farming)!;
    const near = town(sim, city, 60, 0, 200);
    const far = town(sim, city, 0, 400, 200);
    stepDays(sim, env, lib, 1);
    nationsYear(ctx(sim));
    expect(near.control!).toBeGreaterThan(far.control!);
    const before = far.control!;
    for (const k of pathCells(env, city.x, city.y, far.x, far.y, cellOf)) sim.way[k] = 3;
    nationsYear(ctx(sim));
    expect(far.control!).toBeGreaterThan(before * 1.3);
  });

  // (A realm pressing its culture on its towns: the culture tick now, tests/culturetick.test.ts.)

  it('draws a small kindred clan nearby into a settled realm', () => {
    const sim = newSim(env, 309);
    const city = addDawnCity(sim, env, lib, humanId(), 6000, yAt(-12), 2500, farming)!;
    town(sim, city, 90, 0, 600);
    town(sim, city, -90, 0, 600);
    stepDays(sim, env, lib, 1);
    learn(sim, city.culture, lib.behaviours.map((b) => b.id));
    const small = addTribe(sim, env, lib, humanId(), 6000, yAt(-13), -1, 100)!;
    small.culture = city.culture;
    sim.clans.find((c) => c.id === small.clan)!.culture = city.culture;
    for (let y = 0; y < 80 && small.clan !== city.clan; y++) nationsYear(ctx(sim));
    expect(sim.clans.find((c) => c.id === city.clan)!.realm!.gov).not.toBe('clan');
    expect(small.clan).toBe(city.clan);
  });
});

describe('politics', () => {
  const farming = ['agriculture', 'husbandry', 'fishing'];
  const ctx = (sim: SimState, L = lib): PoliticsContext => {
    const c: PoliticsContext = {
      sim,
      env,
      lib: L,
      rand: testRand,
      dist: (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by),
      cellAt: cellOf,
      log: (text, x, y) => sim.events.push({ day: sim.day, text, x, y }),
      name: () => `N${sim.nextId++}`,
      lifespan: () => 70,
      newClan: (from) => {
        const nc: Clan = { id: sim.nextId++, name: 'Rebels', colour: '#000', species: from.species, race: from.race, culture: from.culture, founded: sim.day, parent: from.id, techs: [] };
        ensureRealm(c, nc);
        sim.clans.push(nc);
        return nc;
      },
    };
    return c;
  };
  const town = (sim: SimState, base: Settlement, dx: number, dy: number, pop: number): Settlement => {
    const st: Settlement = { ...base, id: sim.nextId++, kind: 'village', holyTo: [], x: base.x + dx, y: base.y + dy, pop, economy: newEconomy(pop, 1, 6), techs: [...(base.techs ?? [])] };
    sim.settlements.push(st);
    return st;
  };
  const realmOf = (sim: SimState, st: Settlement) => sim.clans.find((c) => c.id === st.clan)!;
  const old = (sim: SimState) => sim.day - 69 * DAYS_PER_YEAR;
  const kid = (sim: SimState, house: string, name: string, age: number) => ({ name, house, female: false, born: sim.day - age * DAYS_PER_YEAR });

  it('passes the throne to the eldest child where the eldest inherits', () => {
    const sim = newSim(env, 401);
    const city = addDawnCity(sim, env, lib, humanId(), 6000, yAt(-12), 900, farming)!;
    stepDays(sim, env, lib, 1);
    const realm = realmOf(sim, city).realm!;
    realm.gov = 'petty-kingdom';
    const house = realm.ruler.house;
    for (let y = 0; y < 40 && realm.reigns === 1; y++) {
      realm.ruler.born = old(sim);
      realm.family = [kid(sim, house, 'Younger', 20), kid(sim, house, 'Eldest', 30)];
      politicsYear(ctx(sim));
    }
    expect(realm.ruler.name).toBe('Eldest');
    expect(realm.ruler.house).toBe(house);
  });

  it('makes the old line a claimant when a new house takes a true-line throne', () => {
    const L = structuredClone(lib);
    const g = newGovernment('lords-choose', 'Lords choose');
    Object.assign(g, { head: 'King or queen', land: 'Great lords with vassals (feudal)', succession: 'Election by lords', legitimacy: 'True line / sacred blood' });
    L.governments.push(g);
    const sim = newSim(env, 403);
    const city = addDawnCity(sim, env, L, humanId(), 6000, yAt(-12), 900, farming)!;
    stepDays(sim, env, L, 1);
    const realm = realmOf(sim, city).realm!;
    realm.gov = 'lords-choose';
    for (let y = 0; y < 80 && !realm.claimants?.length; y++) {
      realm.ruler.born = old(sim);
      realm.family = [kid(sim, realm.ruler.house, 'Heir', 25)];
      politicsYear(ctx(sim, L));
    }
    expect(realm.claimants?.[0]?.why).toBe('true line');
  });

  it('makes treaties between realms that send envoys, and remembers a broken one as a betrayal; allies take up the quarrel', () => {
    const sim = newSim(env, 405);
    const a = addDawnCity(sim, env, lib, humanId(), 6000, yAt(-12), 900, farming)!;
    const b = addTribe(sim, env, lib, humanId(), 6200, yAt(-12), -1, 300)!;
    const c3 = addDawnCity(sim, env, lib, elfId(), 6100, yAt(-13), 900, farming)!;
    stepDays(sim, env, lib, 1);
    for (const cu of sim.cultures!) cu.behaviours.push('envoys');
    const B = sim.clans.find((q) => q.id === b.clan)!;
    const [A, C] = [realmOf(sim, a), realmOf(sim, c3)];
    for (let y = 0; y < 40 && !hasPact(sim, A.id, B.id, 'peace'); y++) politicsYear(ctx(sim));
    expect(hasPact(sim, A.id, B.id, 'peace')).toBe(true);
    // B and C are allies.
    sim.realmRelations![B.id < C.id ? `${B.id}|${C.id}` : `${C.id}|${B.id}`] = { opinion: 0.6, memory: 0, pacts: [{ kind: 'defence', since: sim.day }] };
    noteAttack(sim, lib, (text) => sim.events.push({ day: sim.day, text }), A.id, B.id);
    expect(hasPact(sim, A.id, B.id, 'peace')).toBe(false);
    expect(A.realm!.betrayals).toBe(1);
    expect(relationOf(sim, C.id, A.id)!.hostileUntil!).toBeGreaterThan(sim.day);
    // B striking back at A is justified: no betrayal.
    relationOf(sim, A.id, B.id)!.pacts.push({ kind: 'peace', since: sim.day });
    noteAttack(sim, lib, (text) => sim.events.push({ day: sim.day, text }), B.id, A.id);
    expect(B.realm!.betrayals ?? 0).toBe(0);
  });

  it('joins two realms by marriage when a line dies out', () => {
    const sim = newSim(env, 407);
    const a = addDawnCity(sim, env, lib, humanId(), 6000, yAt(-12), 900, farming)!;
    const b = addDawnCity(sim, env, lib, elfId(), 6200, yAt(-12), 900, farming)!;
    stepDays(sim, env, lib, 1);
    const [A, B] = [realmOf(sim, a), realmOf(sim, b)];
    A.realm!.gov = 'petty-kingdom';
    B.realm!.gov = 'petty-kingdom';
    sim.realmRelations = { [A.id < B.id ? `${A.id}|${B.id}` : `${B.id}|${A.id}`]: { opinion: 0.5, memory: 0.2, pacts: [{ kind: 'marriage', since: sim.day }] } };
    for (let y = 0; y < 60 && sim.clans.includes(A); y++) {
      A.realm!.ruler.born = old(sim);
      A.realm!.family = [];
      A.realm!.claimants = [];
      B.realm!.ruler.born = sim.day;
      politicsYear(ctx(sim));
    }
    expect(sim.clans.includes(A)).toBe(false);
    expect(a.clan).toBe(B.id);
  });

  it('lets long-discontented towns far from the capital break away when they are the stronger', () => {
    const sim = newSim(env, 409);
    const city = addDawnCity(sim, env, lib, humanId(), 6000, yAt(-12), 900, farming)!;
    stepDays(sim, env, lib, 1);
    const realm = realmOf(sim, city);
    realm.realm!.gov = 'feudal-kingdom';
    const near = town(sim, city, 50, 0, 200);
    const far = [town(sim, city, 0, 700, 400), town(sim, city, 60, 700, 400)];
    for (let y = 0; y < 80 && far[0].clan === realm.id; y++) {
      for (const s of far) {
        s.control = 0;
        s.warband = 300;
        s.fed = 0.5;
      }
      near.warband = 5;
      city.warband = 5;
      politicsYear(ctx(sim));
    }
    expect(far[0].clan).not.toBe(realm.id);
    expect(far[1].clan).toBe(far[0].clan);
    expect(sim.clans.find((c) => c.id === far[0].clan)!.parent).toBe(realm.id);
  });

  it('sends spies from a royal court to steal what a rival knows', () => {
    const sim = newSim(env, 411);
    const a = addDawnCity(sim, env, lib, humanId(), 6000, yAt(-12), 900, farming)!;
    addDawnCity(sim, env, lib, elfId(), 6200, yAt(-12), 900, [...farming, 'pottery'])!;
    stepDays(sim, env, lib, 1);
    sim.cultures!.find((c) => c.id === a.culture)!.behaviours.push('royal-court');
    const c = ctx(sim);
    // Chance plays a part (a spy may not be sent, may watch instead, or be caught): a century is ample.
    for (let y = 0; y < 100 && !(a.techs ?? []).includes('pottery'); y++) {
      nationsYear(c);
      politicsYear(c);
      for (let d = 0; d < 30; d++) spiesDay(c);
    }
    expect(a.techs).toContain('pottery');
  });

  it('bridges a river on a settled realm’s road, which makes the crossing faster than fording', () => {
    const sim = newSim(env, 413);
    const a = addDawnCity(sim, env, lib, humanId(), 6000, yAt(-12), 900, [...farming, 'roads', 'bridges', 'masonry'])!;
    const b = addDawnCity(sim, env, lib, elfId(), 6000 + env.step * 6, yAt(-12), 900, farming)!;
    // A river running north and south between them.
    const mid = cellOf(6000 + env.step * 3, yAt(-12));
    const river: number[] = [];
    for (let j = -12; j <= 12; j++) river.push(mid + j * env.w);
    const was = river.map((q) => env.fresh[q]);
    river.forEach((q) => (env.fresh[q] = 1));
    try {
      const cells = findWay(sim, env, cellOf(a.x, a.y), cellOf(b.x, b.y))!.cells;
      const k = cells.find((q) => env.fresh[q])!;
      expect(k).toBeDefined();
      // Walked already (roads are built only on ways in use).
      for (const q of cells) [sim.way[q], sim.traffic[q]] = [1, 30];
      const ford = pathSpeed(sim, cells, env.fresh);
      a.economy!.stores = { ...a.economy!.stores, stone: 500, hardwood: 500 };
      for (let y = 0; y < 5 && !sim.bridge?.[k]; y++) waysYear({ sim, env, lib, cellAt: cellOf, log: () => {}, royalRoads: [[a.id, b.id]], bridges: () => true });
      expect(sim.bridge![k]).toBe(1);
      expect(pathSpeed(sim, cells, env.fresh)).toBeGreaterThan(ford * 1.5);
    } finally {
      river.forEach((q, i) => (env.fresh[q] = was[i]));
    }
  });
});

describe('faiths and gods', () => {
  const farming = ['agriculture', 'husbandry', 'fishing'];
  const ctx = (sim: SimState, L = lib): FaithContext => ({
    sim,
    env,
    lib: L,
    rand: testRand,
    dist: (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by),
    cellAt: cellOf,
    log: (text, x, y) => sim.events.push({ day: sim.day, text, x, y }),
    name: () => `N${sim.nextId++}`,
    lifespan: () => 70,
  });
  const town = (sim: SimState, base: Settlement, dx: number, dy: number, pop: number): Settlement => {
    const st: Settlement = { ...base, id: sim.nextId++, kind: 'village', holyTo: [], x: base.x + dx, y: base.y + dy, pop, economy: newEconomy(pop, 1, 6), techs: [...(base.techs ?? [])] };
    sim.settlements.push(st);
    return st;
  };
  const elfSpecies = () => lib.species.find((s) => s.name === 'Elf')!.id;
  const humanSpecies = () => lib.species.find((s) => s.name === 'Human')!.id;

  it('gives every people a faith from the start: the Library faith of its people, else its folk belief with a holy site', () => {
    const L = structuredClone(lib);
    const f = newFaith('starlight', 'The Starlight');
    f.species = [elfSpecies()];
    f.organization = 'Organized (temples and priesthood)';
    f.holySites = [{ name: 'The Star Pool', kind: 'Lake or spring', description: '' }];
    L.faiths.push(f);
    const sim = newSim(env, 501);
    const h = addDawnCity(sim, env, L, humanId(), 6000, yAt(-12), 900, farming)!;
    const e = addDawnCity(sim, env, L, elfId(), 6400, yAt(-12), 900, farming)!;
    stepDays(sim, env, L, DAYS_PER_YEAR);
    expect(e.faith).toBe('starlight');
    const folk = faithOf(sim, h.faith)!;
    expect(folk.source).toBe('');
    expect(folk.holySites[0].name).toBe(h.name);
    expect(faithOf(sim, 'starlight')!.maxOrganization).toBe(2);
    // Kept with the save.
    const back = unpackSim(JSON.parse(JSON.stringify(packSim(sim, env))), env)!;
    expect(back.settlements.find((q) => q.id === e.id)!.faith).toBe('starlight');
    expect(back.faiths!.length).toBe(sim.faiths!.length);
  });

  it('draws a small town into the faith of the big, fervent one beside it', () => {
    const sim = newSim(env, 503);
    const big = addDawnCity(sim, env, lib, humanId(), 6000, yAt(-12), 4000, [...farming, 'writing'])!;
    const small = addDawnCity(sim, env, lib, elfId(), 6060, yAt(-12), 150, farming)!;
    const c = ctx(sim);
    faithYear(c);
    expect(small.faith).not.toBe(big.faith);
    for (let y = 0; y < 40 && small.faith !== big.faith; y++) faithYear(c);
    expect(small.faith).toBe(big.faith);
  });

  it('lets an intolerant ruler press its faith on its towns, which are less loyal meanwhile', () => {
    const sim = newSim(env, 505);
    const city = addDawnCity(sim, env, lib, humanId(), 6000, yAt(-12), 900, farming)!;
    const elves = addDawnCity(sim, env, lib, elfId(), 6000, yAt(-16), 300, farming)!;
    const c = ctx(sim);
    nationsYear(c);
    faithYear(c);
    elves.clan = city.clan;
    elves.holyTo = [];
    elves.control = 0.9;
    const rf = faithOf(sim, city.faith)!;
    rf.tolerance = 'Hostile';
    const clan = sim.clans.find((q) => q.id === city.clan)!;
    expect(faithLoyalty(sim, clan, elves)).toBeGreaterThan(0.25);
    for (let y = 0; y < 60 && elves.faith !== city.faith; y++) {
      elves.control = 0.9;
      faithYear(c);
    }
    expect(elves.faith).toBe(city.faith);
    expect(faithLoyalty(sim, clan, elves)).toBe(0);
  });

  it('lets the gods act when the world allows, and never when religion is belief only', () => {
    const L = structuredClone(lib);
    const g = newGod('sela', 'Sela');
    Object.assign(g, { domains: ['Harvest'], powers: ['Blessings', 'Choosing champions'], favouredSpecies: [humanSpecies()], activity: 5 });
    L.gods.push(g);
    for (const active of [false, true]) {
      const sim = newSim(env, 507);
      const city = addDawnCity(sim, env, L, humanId(), 6000, yAt(-12), 900, farming)!;
      sim.gods = { active, activity: 100 };
      const c = ctx(sim, L);
      nationsYear(c);
      for (let y = 0; y < 30; y++) faithYear(c);
      expect(faithOf(sim, city.faith)!.gods).toContain('sela');
      const acts = sim.events.filter((e) => e.text.startsWith('Sela')).length;
      if (!active) expect(acts).toBe(0);
      else {
        expect(acts).toBeGreaterThan(2);
        expect(sim.champions!.some((ch) => ch.clan === city.clan)).toBe(true);
        expect(championMight(sim, city.clan)).toBeGreaterThan(1);
      }
    }
  });

  it('lets far followers of an organized faith break off in a heresy', () => {
    const sim = newSim(env, 509);
    const city = addDawnCity(sim, env, lib, humanId(), 6000, yAt(-12), 3000, [...farming, 'writing'])!;
    town(sim, city, 80, 0, 500);
    const far = [town(sim, city, 0, 900, 700), town(sim, city, 80, 900, 700)];
    const c = ctx(sim);
    faithYear(c);
    const f = faithOf(sim, city.faith)!;
    for (let y = 0; y < 400 && far[0].faith === f.id; y++) {
      f.founded = sim.day - 100 * DAYS_PER_YEAR;
      f.fervour = 0.2;
      faithYear(c);
    }
    const nf = faithOf(sim, far[0].faith)!;
    expect(nf.id).not.toBe(f.id);
    expect(nf.parent).toBe(f.id);
    expect(far[1].faith).toBe(nf.id);
    expect(city.faith).toBe(f.id);
  });
});

describe('wars and armies', () => {
  const farming = ['agriculture', 'husbandry', 'fishing'];
  const ctx = (sim: SimState): WarContext => ({
    sim,
    env,
    lib,
    rand: testRand,
    dist: (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by),
    cellAt: cellOf,
    log: (text, x, y) => sim.events.push({ day: sim.day, text, x, y }),
    name: () => `N${sim.nextId++}`,
    lifespan: () => 70,
    might: () => 1,
    speed: () => 20,
  });
  const town = (sim: SimState, base: Settlement, dx: number, dy: number, pop: number): Settlement => {
    const st: Settlement = { ...base, id: sim.nextId++, name: `T${sim.nextId}`, kind: 'village', holyTo: [], x: base.x + dx, y: base.y + dy, pop, warband: pop * 0.1, economy: newEconomy(pop, 1, 6), techs: [...(base.techs ?? [])] };
    st.economy!.stores = { ...st.economy!.stores, grain: pop * 3 };
    sim.settlements.push(st);
    return st;
  };
  /** Two settled realms: a strong one and a weak one beside it. */
  const setup = (seed: number) => {
    const sim = newSim(env, seed);
    const a = addDawnCity(sim, env, lib, humanId(), 6000, yAt(-12), 3000, farming)!;
    const b = addDawnCity(sim, env, lib, elfId(), 6000, yAt(-14.5), 600, farming)!;
    a.economy!.stores = { ...a.economy!.stores, grain: 20000 };
    b.economy!.stores = { ...b.economy!.stores, grain: 4000 };
    a.warband = 600;
    b.warband = 60;
    const bt = town(sim, b, 60, 0, 300);
    const c = ctx(sim);
    nationsYear(c);
    const A = sim.clans.find((q) => q.id === a.clan)!;
    const B = sim.clans.find((q) => q.id === b.clan)!;
    A.realm!.gov = 'feudal-kingdom';
    B.realm!.gov = 'feudal-kingdom';
    return { sim, c, a, b, bt, A, B };
  };

  it('goes to war for a claim when it has the stronger army', () => {
    const { sim, c, bt, A, B } = setup(601);
    bt.claimedBy = [A.id];
    for (let y = 0; y < 200 && !sim.wars?.length; y++) warsYear(c);
    const w = sim.wars![0];
    expect(w.reason).toBe('claim');
    expect(w.goalTown).toBe(bt.id);
    expect(w.attackers[0]).toBe(A.id);
    expect(w.defenders[0]).toBe(B.id);
  });

  it('calls a defender’s allies into the war', () => {
    const { sim, c, A, B } = setup(603);
    // A separate realm (its own clan).
    const third = addTribe(sim, env, lib, humanId(), 6400, yAt(-14), -1, 300)!;
    const C = sim.clans.find((q) => q.id === third.clan)!;
    sim.realmRelations = { [B.id < C.id ? `${B.id}|${C.id}` : `${C.id}|${B.id}`]: { opinion: 0.6, memory: 0, pacts: [{ kind: 'defence', since: 0 }] } };
    let joined = false;
    for (let i = 0; i < 20 && !joined; i++) {
      sim.wars = [];
      const w = declareWar(c, A, B, { reason: 'revenge' });
      joined = w.defenders.includes(C.id);
    }
    expect(joined).toBe(true);
  });

  it('raises an army from its towns, feeds it from their stores, and sends the fighters home after', () => {
    const { sim, c, a, A, B } = setup(605);
    const before = a.pop;
    const w = declareWar(c, A, B, { reason: 'revenge' });
    const army = raiseArmy(c, A, w)!;
    expect(army.men).toBeGreaterThan(300);
    expect(a.pop).toBeLessThan(before);
    expect(army.supply).toBeGreaterThan(army.men);
    army.goal = 'home';
    armiesDay(c);
    expect(sim.armies!.includes(army)).toBe(false);
    expect(a.pop).toBeCloseTo(before, -1);
  });

  it('marches, fights and takes towns; peace cedes what it holds, with a truce', () => {
    const { sim, c, b, bt, A, B } = setup(607);
    bt.claimedBy = [A.id];
    declareWar(c, A, B, { reason: 'claim', town: bt });
    for (let d = 0; d < 360 * 6 && sim.wars![0].ended === undefined; d++) {
      armiesDay(c);
      sim.day++;
      if (sim.day % 30 === 0) warsMonth(c);
    }
    const w = sim.wars![0];
    expect(w.ended).toBeDefined();
    expect(w.outcome).toContain('won');
    expect(sim.battles!.length).toBeGreaterThan(0);
    if (sim.clans.includes(B) && overlordOf(sim, B.id) !== A.id) {
      // A partial win: what it took is ceded, and the loser keeps a claim to it.
      expect([bt.clan, b.clan]).toContain(A.id);
      const lost = [bt, b].find((s) => s.clan === A.id)!;
      expect(lost.claimedBy).toContain(B.id);
    } else expect(sim.events.some((e) => / has fallen to | has bowed to /.test(e.text))).toBe(true);
    if (sim.clans.includes(B)) expect(relationOf(sim, A.id, B.id)!.truceUntil!).toBeGreaterThan(sim.day);
    // Kept with the save.
    const back = unpackSim(JSON.parse(JSON.stringify(packSim(sim, env))), env)!;
    expect(back.wars!.length).toBe(1);
    expect(back.battles!.length).toBe(sim.battles!.length);
  });

  it('raises foot, archers and riders by what the realm knows, and keeps a full report of each battle', () => {
    const { sim, c, a, b, A, B } = setup(611);
    a.techs = [...(a.techs ?? []), 'bows', 'riding'];
    const w = declareWar(c, A, B, { reason: 'revenge' });
    const ours = raiseArmy(c, A, w)!;
    expect(ours.units!.archers!).toBeGreaterThan(ours.men * 0.15);
    expect(ours.units!.riders!).toBeGreaterThan(ours.men * 0.05);
    expect(ours.heroes![0].kind).toBe('general');
    b.warband = 400;
    const theirs = raiseArmy(c, B, w)!;
    // Bring them face to face.
    theirs.x = ours.x + 3;
    theirs.y = ours.y;
    armiesDay(c);
    const battle = sim.battles!.find((q) => q.report)!;
    expect(battle.report!.phases.map((p) => p.name)).toEqual(['Skirmish', 'Clash', 'Pursuit']);
    expect(battle.report!.sides[0].units.archers!).toBeGreaterThan(0);
    expect(battle.until!).toBeGreaterThan(sim.day);
    // Both hold where they are while the fighting lasts.
    const at = { x: ours.x, y: ours.y };
    sim.day++;
    armiesDay(c);
    if ((ours.engagedUntil ?? 0) > sim.day) expect({ x: ours.x, y: ours.y }).toEqual(at);
  });

  it('wears down an army that has no food and no land to forage', () => {
    const { c, A, B } = setup(609);
    const w = declareWar(c, A, B, { reason: 'revenge' });
    const army = raiseArmy(c, A, w)!;
    army.supply = 0;
    // Out at sea, far from anything (no forage, no towns of its own).
    army.x = 6000 + 9000;
    army.y = yAt(-12);
    const men = army.men;
    for (let d = 0; d < 20; d++) armiesDay(c);
    expect(army.men).toBeLessThan(men * 0.9);
  });
});

describe('phased battles', () => {
  /** A seeded random stream, so the counts below repeat. */
  const seeded = (seed: number) => () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const side = (o: Partial<Side>): Side => ({ label: 'side', heroes: [], morale: 1, might: 1, arms: 1, ranged: 1, defending: false, walls: 1, mountain: false, flies: false, specialistName: 'specialists', ...o, units: { foot: 0, archers: 0, riders: 0, specialists: 0, ...(o.units ?? { foot: 1000 }) } });
  const open: Ground = { name: 'on open ground', hills: 0, river: false, forest: false, marsh: false };
  const forest: Ground = { name: 'in the forest', hills: 0, river: false, forest: true, marsh: false };
  const wins = (g: Ground, a: () => Side, b: () => Side, n = 300) => {
    const r = seeded(7);
    let w = 0;
    for (let i = 0; i < n; i++) if (fight(r, g, a(), b()).winner === 0) w++;
    return w / n;
  };

  it('fights in three phases, with losses by kind', () => {
    const r = fight(seeded(1), open, side({ units: { foot: 600, archers: 300, riders: 100 } }), side({ units: { foot: 900 } }));
    expect(r.phases.map((p) => p.name)).toEqual(['Skirmish', 'Clash', 'Pursuit']);
    expect(r.lost[1].foot!).toBeGreaterThan(0);
    // Only the side with archers did harm before the clash.
    expect(total(r.phases[0].lost[1])).toBeGreaterThan(total(r.phases[0].lost[0]));
  });

  it('lets riders win on open ground more than in forest', () => {
    const riders = () => side({ units: { foot: 300, riders: 500 } });
    const foot = () => side({ units: { foot: 900 } });
    expect(wins(open, riders, foot)).toBeGreaterThan(wins(forest, riders, foot) + 0.2);
  });

  it('gives defenders the edge on hills, behind rivers and behind walls', () => {
    const att = () => side({ units: { foot: 1000 } });
    const flat = wins(open, att, () => side({ units: { foot: 900 }, defending: true }));
    const river = wins({ ...open, river: true, hills: 1 }, att, () => side({ units: { foot: 900 }, defending: true }));
    const walled = wins(open, att, () => side({ units: { foot: 900 }, defending: true, walls: 1.8 }));
    expect(river).toBeLessThan(flat - 0.15);
    expect(walled).toBeLessThan(flat - 0.3);
  });

  it('lets heroes lift their side, duel, fall, and rise', () => {
    const hero = (name: string, power: number): Hero => ({ name, kind: 'hero', power, born: 0, deeds: 0, female: false });
    const even = wins(open, () => side({}), () => side({}));
    const led = wins(open, () => side({ heroes: [hero('Ara', 5), hero('Bel', 4)] }), () => side({}));
    expect(led).toBeGreaterThan(even + 0.1);
    const r = seeded(3);
    let duels = 0;
    let fell = 0;
    let rose = 0;
    for (let i = 0; i < 200; i++) {
      const out = fight(r, open, side({ heroes: [hero('Ara', 3)] }), side({ heroes: [hero('Cor', 3)] }));
      if (out.notes.some((n) => n.includes('between the lines'))) duels++;
      fell += out.fallen[0].length + out.fallen[1].length;
      if (out.risen) rose++;
    }
    expect(duels).toBeGreaterThan(50);
    expect(fell).toBeGreaterThan(20);
    expect(rose).toBeGreaterThan(10);
  });

  it('cuts down a routed side with riders, while its own riders screen it', () => {
    const chased = (screen: number) => {
      const r = seeded(11);
      let lost = 0;
      for (let i = 0; i < 200; i++) {
        const out = fight(r, open, side({ units: { foot: 1500, riders: 600 } }), side({ units: { foot: 600 - screen, riders: screen } }));
        lost += total(out.phases[2].lost[1]);
      }
      return lost;
    };
    expect(chased(0)).toBeGreaterThan(chased(250) * 1.3);
  });
});

describe('sieges, occupation and conquest', () => {
  const farming = ['agriculture', 'husbandry', 'fishing'];
  const ctx = (sim: SimState): WarContext & PoliticsContext => {
    const c = {
      sim,
      env,
      lib,
      rand: testRand,
      dist: (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by),
      cellAt: cellOf,
      log: (text: string, x?: number, y?: number) => sim.events.push({ day: sim.day, text, x, y }),
      name: () => `N${sim.nextId++}`,
      lifespan: () => 70,
      might: () => 1,
      speed: () => 20,
      newClan: (from: Clan) => {
        const nc: Clan = { id: sim.nextId++, name: `Risen${sim.nextId}`, colour: '#000', species: from.species, race: from.race, culture: from.culture, founded: sim.day, parent: from.id, techs: [] };
        ensureRealm(c, nc);
        sim.clans.push(nc);
        return nc;
      },
    };
    return c;
  };
  const town = (sim: SimState, base: Settlement, dx: number, dy: number, pop: number): Settlement => {
    const st: Settlement = { ...base, id: sim.nextId++, name: `T${sim.nextId}`, kind: 'village', holyTo: [], x: base.x + dx, y: base.y + dy, pop, warband: pop * 0.1, economy: newEconomy(pop, 1, 6), techs: [...(base.techs ?? [])] };
    sim.settlements.push(st);
    return st;
  };
  const setup = (seed: number) => {
    const sim = newSim(env, seed);
    const a = addDawnCity(sim, env, lib, humanId(), 6000, yAt(-12), 3000, farming)!;
    const b = addDawnCity(sim, env, lib, elfId(), 6000, yAt(-14.5), 900, farming)!;
    a.economy!.stores = { ...a.economy!.stores, grain: 30000 };
    b.economy!.stores = { ...b.economy!.stores, grain: 5000 };
    a.warband = 900;
    b.warband = 90;
    const c = ctx(sim);
    nationsYear(c);
    const A = sim.clans.find((q) => q.id === a.clan)!;
    const B = sim.clans.find((q) => q.id === b.clan)!;
    A.realm!.gov = 'feudal-kingdom';
    B.realm!.gov = 'feudal-kingdom';
    return { sim, c, a, b, A, B };
  };

  it('gives towns walls by their size and knowledge', () => {
    const { a } = setup(701);
    const t = { ...a, techs: [] as string[] };
    expect(wallLevel(lib, { ...t, pop: 100 }, false)).toBe(0);
    expect(wallLevel(lib, { ...t, pop: 100 }, true)).toBe(1);
    expect(wallLevel(lib, { ...t, pop: 400 }, false)).toBe(1);
    expect(wallLevel(lib, { ...t, techs: ['fortification'] }, false)).toBe(2);
    expect(wallLevel(lib, { ...t, pop: 2000, techs: ['fortification', 'masonry'] }, false)).toBe(3);
  });

  it('besieges a walled town: cannon breach it and it is stormed; without engines it holds out longer', () => {
    const days = (engines: string[]) => {
      const { sim, c, a, b, A, B } = setup(703);
      b.techs = [...(b.techs ?? []), 'fortification', 'masonry'];
      a.techs = [...(a.techs ?? []), ...engines];
      const w = declareWar(c, A, B, { reason: 'revenge' });
      const army = raiseArmy(c, A, w)!;
      army.x = b.x;
      army.y = b.y;
      let d = 0;
      for (; d < 200 && !b.occupied; d++) {
        armiesDay(c);
        if (d === 3) expect(b.besieged?.by).toBe(army.id);
        sim.day++;
      }
      expect(sim.events.some((e) => e.text.includes('laid siege to'))).toBe(true);
      return d;
    };
    const cannon = days(['cannons']);
    expect(cannon).toBeLessThan(40);
    expect(days([])).toBeGreaterThan(cannon);
  });

  it('works a besieged town’s fields from within its walls only, and sends no caravans', () => {
    const { sim, b } = setup(705);
    b.besieged = { by: 1, since: 0 };
    stepDays(sim, env, lib, DAYS_PER_YEAR);
    expect(sim.caravans.some((v) => v.from === b.id)).toBe(false);
  });

  it('takes tribute from a vassal at a rate that follows the overlord’s mood: light for friends, crushing for an old enemy', () => {
    const { sim, c, a, b, A, B } = setup(711);
    const w = declareWar(c, A, B, { reason: 'revenge' });
    conquer(c, w, A, B, 'vassal');
    w.ended = sim.day;
    const key = A.id < B.id ? `${A.id}|${B.id}` : `${B.id}|${A.id}`;
    const rel = sim.realmRelations![key];
    const pact = rel.pacts.find((p) => p.kind === 'vassal')!;
    expect(pact.rate).toBe(0.1);
    // What it wants: a tenth or so with nothing remembered; more from an old enemy, less from a friend.
    rel.memory = 0;
    const plain = tributeWanted(sim, A, B);
    rel.memory = 0.8;
    expect(tributeWanted(sim, A, B)).toBeLessThan(plain);
    rel.memory = -0.9;
    const grim = tributeWanted(sim, A, B);
    expect(grim).toBeGreaterThan(0.4);
    // Paid each year to the overlord's capital, the rate climbing toward what it wants.
    const had = Object.values(a.economy!.stores).reduce((n, v) => n + v, 0);
    for (let y = 0; y < 6; y++) {
      rel.memory = -0.9;
      b.fed = 1;
      tributeYear(c);
    }
    expect(Object.values(a.economy!.stores).reduce((n, v) => n + v, 0)).toBeGreaterThan(had);
    expect(pact.paid).toBeGreaterThan(0);
    expect(pact.rate!).toBeGreaterThan(TRIBUTE_CRUSHING);
    expect(sim.events.some((e) => /crushing/.test(e.text))).toBe(true);
    // Crushing: it comes out of the food its people need.
    const grain = b.economy!.stores.grain ?? 0;
    b.economy!.stores.grain = 4000;
    tributeYear(c);
    expect(b.economy!.stores.grain).toBeLessThanOrEqual(4000 * (1 - TRIBUTE_CRUSHING) + 1);
    expect(grain).toBeGreaterThanOrEqual(0);
  });

  it('holds a ward as a guarantee: the giver thinks hard before striking, and pays for it if it does', () => {
    const { sim, c, A, B } = setup(721);
    const key = A.id < B.id ? `${A.id}|${B.id}` : `${B.id}|${A.id}`;
    const rel = (sim.realmRelations![key] ??= { opinion: 0, memory: 0, pacts: [] });
    B.realm!.family = [{ name: 'Little', house: B.realm!.ruler.house, female: true, born: sim.day - 3 * DAYS_PER_YEAR }];
    const pact: RealmRelation['pacts'][number] = { kind: 'peace', since: sim.day };
    rel.pacts.push(pact);
    expect(sendWard(c, B, A, pact)).toBe(true);
    expect(pact.ward?.name).toBe('Little');
    expect(B.realm!.family!.some((k) => k.name === 'Little')).toBe(false);
    expect(sim.events.some((e) => /to be raised at the court of/.test(e.text))).toBe(true);
    // Against a realm holding its ward, war is far less likely (the strong realm's child held by the weak).
    for (const t of sim.settlements.filter((q) => q.clan === B.id)) t.claimedBy = [A.id];
    const free = warOutlook(c, A, B)!;
    expect(free.chance).toBeGreaterThan(0);
    const other: RealmRelation['pacts'][number] = { kind: 'trade', since: sim.day, ward: { name: 'Hostage', house: A.realm!.ruler.house, female: false, born: sim.day, from: A.id, since: sim.day } };
    rel.pacts.push(other);
    expect(warOutlook(c, A, B)!.chance).toBeCloseTo(free.chance * 0.25, 6);
    rel.pacts = rel.pacts.filter((q) => q !== other);
    // It strikes anyway, at a host that thinks ill of it: the ward is put to death.
    rel.opinion = -0.5;
    noteAttack(sim, lib, (text) => sim.events.push({ day: sim.day, text }), B.id, A.id);
    expect(pact.ward).toBeUndefined();
    expect(sim.events.some((e) => /has been put to death/.test(e.text))).toBe(true);
    expect(rel.memory).toBeLessThan(-0.4);
  });

  it('sends a ward home grown and fond of its hosts; on the throne, it holds them dear', () => {
    const { sim, c, A, B } = setup(723);
    const key = A.id < B.id ? `${A.id}|${B.id}` : `${B.id}|${A.id}`;
    const rel = (sim.realmRelations![key] ??= { opinion: 0.3, memory: 0, pacts: [] });
    const pact: RealmRelation['pacts'][number] = { kind: 'peace', since: sim.day };
    rel.pacts.push(pact);
    pact.ward = { name: 'Grown', house: B.realm!.ruler.house, female: false, born: sim.day - 20 * DAYS_PER_YEAR, from: B.id, since: sim.day - 6 * DAYS_PER_YEAR };
    B.realm!.ruler.born = sim.day - 30 * DAYS_PER_YEAR;
    politicsYear(c);
    const back = B.realm!.family!.find((k) => k.name === 'Grown');
    expect(back?.fondOf).toBe(A.id);
    expect(sim.events.some((e) => /has come home/.test(e.text))).toBe(true);
    // The old ruler dies; the ward, the eldest, takes the throne and holds its hosts dear.
    B.realm!.family = [back!];
    B.realm!.ruler.born = sim.day - 69 * DAYS_PER_YEAR;
    const mem = rel.memory;
    for (let y = 0; y < 60 && B.realm!.ruler.name !== 'Grown'; y++) {
      B.realm!.family = (B.realm!.family ?? []).filter((k) => k.name === 'Grown');
      if (!B.realm!.family.length) B.realm!.family = [back!];
      politicsYear(c);
    }
    expect(B.realm!.ruler.name).toBe('Grown');
    {
      expect(sim.events.some((e) => /raised as a ward at the court of/.test(e.text))).toBe(true);
      expect(rel.memory).toBeGreaterThan(mem);
    }
  });

  it('presses a claim by marriage when the moment is right: a child on the other throne, itself far the greater', () => {
    const { sim, c, A, B } = setup(725);
    const key = A.id < B.id ? `${A.id}|${B.id}` : `${B.id}|${A.id}`;
    const rel = (sim.realmRelations![key] ??= { opinion: 0, memory: 0, pacts: [] });
    for (const x of [A, B]) x.realm!.gov = 'feudal-kingdom';
    rel.pacts.push({ kind: 'marriage', since: sim.day });
    for (let y = 0; y < 300 && !(B.realm!.claimants ?? []).some((q) => q.why === 'marriage'); y++) {
      // A child keeps the throne (rulers here live on), and the realms stay cool.
      B.realm!.ruler.born = sim.day - 5 * DAYS_PER_YEAR;
      A.realm!.ruler.born = sim.day - 30 * DAYS_PER_YEAR;
      rel.opinion = 0.1;
      politicsYear(c);
      sim.day += DAYS_PER_YEAR;
    }
    const q = (B.realm!.claimants ?? []).find((x) => x.why === 'marriage');
    expect(q?.hostedBy).toBe(A.id);
    expect(q?.house).toBe(A.realm!.ruler.house);
    expect(hasPact(sim, A.id, B.id, 'marriage')).toBe(false);
    expect(sim.events.some((e) => /to press a claim to its throne by marriage/.test(e.text))).toBe(true);
    // A war for the throne is now on the table.
    expect(warOutlook(c, A, B)?.reason).toBe('throne');
  });

  it('lays an embargo on a hated neighbour (its allies joining), cutting their trade, and lifts it when tempers cool', () => {
    const { sim, c, a, A, B } = setup(731);
    // An ally of A's beside them, with a capital of its own.
    const C = c.newClan(A);
    C.realm!.gov = 'feudal-kingdom';
    const ct = town(sim, a, 150, 0, 800);
    ct.clan = C.id;
    C.realm!.capital = ct.id;
    const k = (x: number, y: number) => (x < y ? `${x}|${y}` : `${y}|${x}`);
    sim.realmRelations![k(A.id, C.id)] = { opinion: 0.6, memory: 0.3, pacts: [{ kind: 'defence', since: sim.day }] };
    sim.realmRelations![k(C.id, B.id)] = { opinion: -0.3, memory: -0.2, pacts: [] };
    const rel: RealmRelation = (sim.realmRelations![k(A.id, B.id)] = { opinion: -0.6, memory: -0.5, pacts: [{ kind: 'trade', since: sim.day }] });
    for (let y = 0; y < 30 && !rel.embargo?.by.includes(A.id); y++) {
      rel.opinion = -0.6;
      embargoGiftsYear(c);
    }
    expect(rel.embargo?.by).toContain(A.id);
    expect(embargoed(sim, A.id, B.id)).toBe(true);
    expect(tradeFactor(sim, A.id, B.id)).toBe(0);
    expect(rel.pacts.some((p) => p.kind === 'trade')).toBe(false);
    expect(sim.realmRelations![k(C.id, B.id)].embargo?.by).toContain(C.id);
    expect(sim.events.some((e) => /laid an embargo on/.test(e.text))).toBe(true);
    expect(sim.events.some((e) => /joins its ally/.test(e.text))).toBe(true);
    // Tempers cool: lifted two years on.
    sim.day += 3 * DAYS_PER_YEAR;
    rel.opinion = 0.1;
    embargoGiftsYear(c);
    expect(rel.embargo?.by.includes(A.id) ?? false).toBe(false);
    expect(sim.events.some((e) => /lifted its embargo/.test(e.text))).toBe(true);
  });

  it('sends gifts to buy off a far stronger neighbour, remembered by their worth', () => {
    const { sim, c, a, b, A, B } = setup(733);
    const k = A.id < B.id ? `${A.id}|${B.id}` : `${B.id}|${A.id}`;
    const rel: RealmRelation = (sim.realmRelations![k] = { opinion: -0.2, memory: 0, pacts: [] });
    b.economy!.stores = { ...b.economy!.stores, [env.resInfo.find((r) => r.category === 'Metal')!.id]: 5000 };
    const had = Object.values(a.economy!.stores).reduce((n, v) => n + v, 0);
    for (let y = 0; y < 40 && !rel.lastGift; y++) {
      rel.opinion = -0.2;
      embargoGiftsYear(c);
    }
    expect(rel.lastGift?.by).toBe(B.id);
    expect(rel.lastGift!.worth).toBeGreaterThan(0);
    expect(rel.memory).toBeGreaterThan(0);
    expect(Object.values(a.economy!.stores).reduce((n, v) => n + v, 0)).toBeGreaterThan(had);
    expect(sim.events.some((e) => /to keep its armies from its borders/.test(e.text))).toBe(true);
  });

  it('exchanges knowledge between friendly realms far apart: each capital teaches the other’s towns, arms only between allies', () => {
    const { sim, c, a, b, A, B } = setup(741);
    for (const x of [A, B]) {
      const cu = cultureOf(sim, x.culture)!;
      if (!cu.behaviours.includes('envoys')) cu.behaviours.push('envoys');
    }
    sim.routes = [];
    a.techs = [...new Set([...(a.techs ?? []), 'writing', 'stone-tools', 'bows'])];
    b.techs = (b.techs ?? []).filter((t) => !['writing', 'bows'].includes(t)).concat(['stone-tools', 'fire']);
    b.techs = [...new Set(b.techs)];
    // Something only b knows, so both have something to teach.
    b.techs.push('pottery');
    a.techs = a.techs.filter((t) => t !== 'pottery');
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(220);
    const chance = (id: string) => techOutlook(sim, env, lib, { settlement: b.id }).find((o) => o.tech.id === id);
    const before = chance('writing');
    expect(before?.how ?? 'discover').toBe('discover');
    const key = A.id < B.id ? `${A.id}|${B.id}` : `${B.id}|${A.id}`;
    const rel: RealmRelation = (sim.realmRelations![key] ??= { opinion: 0.5, memory: 0.3, pacts: [] });
    for (let y = 0; y < 80 && !hasPact(sim, A.id, B.id, 'knowledge'); y++) {
      rel.opinion = 0.5;
      rel.pacts = rel.pacts.filter((p) => p.kind === 'knowledge');
      politicsYear(c);
    }
    expect(hasPact(sim, A.id, B.id, 'knowledge')).toBe(true);
    expect(sim.events.some((e) => /Scholars of/.test(e.text))).toBe(true);
    // Now a's capital teaches b, far off.
    const after = chance('writing');
    expect(after?.how).toBe('learn');
    expect(after!.chance).toBeGreaterThan(before?.chance ?? 0);
    // The arts of war: not taught without a defensive pact; taught with one.
    const bows = () => techOutlook(sim, env, lib, { settlement: b.id }).find((o) => o.tech.id === 'bows');
    expect(bows()?.how ?? 'discover').toBe('discover');
    rel.pacts.push({ kind: 'defence', since: sim.day });
    expect(bows()?.how).toBe('learn');
  });

  it('keeps opinions between far realms that have dealt with each other, and spreads word of a bad realm to those that never met it', () => {
    const { sim, c, a, A, B } = setup(751);
    // A third realm far off (well beyond contact), that knows A a little.
    const C = c.newClan(A);
    C.realm!.gov = 'feudal-kingdom';
    const ct = town(sim, a, 1500, 0, 800);
    ct.clan = C.id;
    C.realm!.capital = ct.id;
    const k = (x: number, y: number) => (x < y ? `${x}|${y}` : `${y}|${x}`);
    // A has old dealings with C (far off) and hates B, its neighbour, who has broken treaties.
    sim.realmRelations![k(A.id, C.id)] = { opinion: 0.1, memory: 0.1, pacts: [] };
    sim.realmRelations![k(A.id, B.id)] = { opinion: -0.9, memory: -1, pacts: [] };
    B.realm!.betrayals = 2;
    expect(relationOf(sim, C.id, B.id)).toBeUndefined();
    for (let y = 0; y < 25; y++) {
      sim.realmRelations![k(A.id, B.id)].memory = -1;
      sim.realmRelations![k(A.id, C.id)].memory = Math.max(0.1, sim.realmRelations![k(A.id, C.id)].memory);
      politicsYear(c);
    }
    // A and C, far apart, still think of each other (their dealings).
    expect(relationOf(sim, A.id, C.id)).toBeDefined();
    expect(relationOf(sim, A.id, C.id)!.heard).toBeUndefined();
    // C has heard of B, ill: by report.
    const cb = relationOf(sim, C.id, B.id)!;
    expect(cb.heard).toBe(true);
    expect(cb.opinion).toBeLessThan(-0.1);
    expect(cb.pacts).toEqual([]);
    // Shown from −100 to +100.
    expect(opinionText(0.456)).toBe('+46');
    expect(opinionText(-1)).toBe('-100');
    expect(opinionText(0)).toBe('0');
  });

  it('swallows a vassal bled white, and frees a long-loyal one', () => {
    {
      const { sim, c, b, A, B } = setup(713);
      const bt = town(sim, b, 60, 0, 300);
      const w = declareWar(c, A, B, { reason: 'revenge' });
      conquer(c, w, A, B, 'vassal');
      w.ended = sim.day;
      const key = A.id < B.id ? `${A.id}|${B.id}` : `${B.id}|${A.id}`;
      for (let y = 0; y < 40 && sim.clans.includes(B); y++) {
        const rel = sim.realmRelations![key];
        if (rel) {
          rel.memory = -1;
          rel.opinion = -0.8;
          const p = rel.pacts.find((q) => q.kind === 'vassal');
          if (p) p.rate = 0.5;
        }
        b.fed = 0.5;
        bt.fed = 0.5;
        tributeYear(c);
      }
      expect(sim.clans.includes(B)).toBe(false);
      expect(b.clan).toBe(A.id);
      expect(sim.events.some((e) => /Starved and broken/.test(e.text))).toBe(true);
    }
    {
      const { sim, c, A, B } = setup(715);
      const w = declareWar(c, A, B, { reason: 'revenge' });
      conquer(c, w, A, B, 'vassal');
      w.ended = sim.day;
      sim.day += 40 * DAYS_PER_YEAR;
      const key = A.id < B.id ? `${A.id}|${B.id}` : `${B.id}|${A.id}`;
      for (let y = 0; y < 80 && overlordOf(sim, B.id) !== undefined; y++) {
        const rel = sim.realmRelations![key];
        rel.memory = 0.8;
        rel.opinion = 0.7;
        tributeYear(c);
      }
      expect(overlordOf(sim, B.id)).toBeUndefined();
      expect(sim.events.some((e) => /released its faithful/.test(e.text))).toBe(true);
    }
  });

  it('lets a weak realm buy peace with tribute from a far stronger one that bears it ill will; it stops paying once strong', () => {
    const { sim, c, b, A, B } = setup(717);
    const key = A.id < B.id ? `${A.id}|${B.id}` : `${B.id}|${A.id}`;
    for (let y = 0; y < 200 && tributeLordOf(sim, B.id) === undefined; y++) {
      sim.realmRelations![key] = { ...(sim.realmRelations![key] ?? { memory: 0, pacts: [] }), opinion: -0.4 };
      tributeYear(c);
    }
    expect(tributeLordOf(sim, B.id)).toBe(A.id);
    expect(sim.events.some((e) => /offered it tribute for peace/.test(e.text))).toBe(true);
    // The overlord leaves its tributary be (no war for its towns); the tributary is free in other wars.
    expect(warOutlook(c, A, B)).toBeNull();
    expect(overlordOf(sim, B.id)).toBeUndefined();
    // Grown strong, it refuses.
    b.warband = 100000;
    tributeYear(c);
    expect(tributeLordOf(sim, B.id)).toBeUndefined();
    expect(sim.events.some((e) => /refuse its tribute/.test(e.text))).toBe(true);
  });

  it('settles a conquered realm’s ruling family by each fate', () => {
    for (const fate of ['princes', 'vassal', 'killed', 'exile'] as const) {
      const { sim, c, b, A, B } = setup(707);
      const bt = town(sim, b, 60, 0, 300);
      // A friend to shelter an exile.
      const friend = addTribe(sim, env, lib, humanId(), 6400, yAt(-14), -1, 300)!;
      const F = sim.clans.find((q) => q.id === friend.clan)!;
      sim.realmRelations![F.id < B.id ? `${F.id}|${B.id}` : `${B.id}|${F.id}`] = { opinion: 0.5, memory: 0.2, pacts: [] };
      const house = B.realm!.ruler.house;
      const w = declareWar(c, A, B, { reason: 'revenge' });
      conquer(c, w, A, B, fate);
      if (fate === 'vassal') {
        expect(overlordOf(sim, B.id)).toBe(A.id);
        expect(b.clan).toBe(B.id);
        // A vassal goes to war only against its overlord, to throw it off.
        expect(warOutlook(c, B, A)?.reason ?? null).not.toBe('revenge');
      } else {
        expect(sim.clans.includes(B)).toBe(false);
        expect([b.clan, bt.clan]).toEqual([A.id, A.id]);
      }
      if (fate === 'princes') {
        expect(b.prince).toBe(house);
        expect(A.realm!.highPrinces![0].house).toBe(house);
      }
      if (fate === 'exile') {
        const q = A.realm!.claimants!.find((x) => x.why === 'exile')!;
        expect(q.hostedBy).toBe(F.id);
        // Its host may go to war to put it back on the throne.
        expect(warOutlook(c, F, A)?.reason).toBe('throne');
      }
    }
  });

  it('lets high princes rise again and restore their realm', () => {
    const { sim, c, b, A, B } = setup(709);
    const bt = town(sim, b, 60, 0, 600);
    const w = declareWar(c, A, B, { reason: 'revenge' });
    conquer(c, w, A, B, 'princes');
    w.ended = sim.day;
    const house = A.realm!.highPrinces![0].house;
    for (let y = 0; y < 300 && b.clan === A.id; y++) {
      for (const s of [b, bt]) {
        s.control = 0.1;
        s.warband = 400;
      }
      politicsYear(c);
    }
    expect(b.clan).not.toBe(A.id);
    expect(sim.clans.find((q) => q.id === b.clan)!.realm!.ruler.house).toBe(house);
  });
});

describe('claiming land', () => {
  it('claims a band of land round a tribe as it walks, not a thin line', () => {
    const sim = newSim(env, 801);
    const t = addTribe(sim, env, lib, humanId(), 6000, yAt(-12), -1, 200)!;
    transferAll(sim, env, t.clan, -1);
    const start = { x: t.x, y: t.y };
    t.summer = t.winter = { x: t.x + 400, y: t.y };
    t.target = { x: t.x + 400, y: t.y };
    stepDays(sim, env, lib, 20);
    const walked = Math.hypot(t.x - start.x, t.y - start.y);
    expect(walked).toBeGreaterThan(150);
    const owned = [...sim.owner].filter((o) => o === t.clan).length;
    // A line would be about one point per step of the grid; a band is several points wide.
    expect(owned).toBeGreaterThan((walked / env.step) * 2.5);
  });
});

describe('natural borders', () => {
  it('claims up to a river, not over it, when ranging round', () => {
    const sim = newSim(env, 803);
    const t = addTribe(sim, env, lib, humanId(), 6000, yAt(-12), -1, 200)!;
    transferAll(sim, env, t.clan, -1);
    // A river running north–south a little east of the tribe.
    const river: number[] = [];
    for (let k = 0; k < env.n; k++) {
      const x = env.x0 + (k % env.w) * env.step;
      const y = env.y0 + ((k / env.w) | 0) * env.step;
      if (Math.abs(x - (t.x + env.step * 1.5)) < env.step / 2 && Math.abs(y - t.y) < 300 && !env.fresh[k]) river.push(k);
    }
    for (const k of river) env.fresh[k] = 1;
    try {
      t.summer = t.winter = { x: t.x, y: t.y };
      t.target = null;
      stepDays(sim, env, lib, 45);
      let near = 0;
      let beyond = 0;
      for (let k = 0; k < env.n; k++) {
        if (sim.owner[k] !== t.clan) continue;
        const x = env.x0 + (k % env.w) * env.step;
        if (x < t.x + env.step) near++;
        if (x > t.x + env.step * 2.2) beyond++;
      }
      expect(near).toBeGreaterThan(3);
      expect(beyond).toBe(0);
    } finally {
      for (const k of river) env.fresh[k] = 0;
    }
  });

  it('traces one shared border between two realms, and closed outlines for each', () => {
    const w = 12;
    const hh = 8;
    const land = new Uint8Array(w * hh).fill(1);
    // A sea strip along the bottom.
    for (let i = 0; i < w; i++) land[(hh - 1) * w + i] = 0;
    const owner = new Int32Array(w * hh).map((_, k) => (land[k] ? (k % w < 6 ? 0 : 1) : -1));
    const bm = borderMap({ w, h: hh, wrap: false, land, owner, occupied: new Set(), F: 2, fineLand: null });
    const shared = bm.chains.filter((c) => (c.left === 0 && c.right === 1) || (c.left === 1 && c.right === 0));
    expect(shared.length).toBe(1);
    expect(bm.chains.some((c) => c.left === -2 || c.right === -2)).toBe(true);
    for (const who of [0, 1]) {
      const rings = bm.rings.get(who)!;
      expect(rings.length).toBe(1);
      const r = rings[0];
      expect(Math.hypot(r[0] - r[r.length - 2], r[1] - r[r.length - 1])).toBeLessThan(1e-6);
    }
  });
});

describe('land by province', () => {
  let penv: Env;
  beforeAll(() => {
    const pm = generateProvinces(surface, settings, cl, { sizeMi: 120, seaFactor: 3 });
    penv = buildEnv(cl, lib, surface, pm);
  }, 60000);
  const wholeProvinces = (sim: SimState) => {
    const P = penv.prov;
    for (let p = 0; p < P.count; p++) for (let q = P.start[p]; q < P.start[p + 1]; q++) if (sim.owner[P.cells[q]] !== sim.provOwner![p]) return false;
    return true;
  };
  it('has the generator’s provinces on the climate’s points', () => {
    expect(penv.prov.real).toBe(true);
    expect(penv.prov.count).toBeGreaterThan(100);
    let mapped = 0;
    let land = 0;
    for (let k = 0; k < penv.n; k++) if (penv.land[k]) {
      land++;
      if (penv.prov.of[k] >= 0 && penv.prov.kind[penv.prov.of[k]] !== PK.sea) mapped++;
    }
    expect(mapped / land).toBeGreaterThan(0.99);
  });
  it('lets a walking tribe claim whole provinces: the one it is in and those round it', () => {
    const sim = newSim(penv, 811);
    const t = addTribe(sim, penv, lib, humanId(), 6000, yAt(-12), -1, 200)!;
    t.summer = t.winter = { x: t.x + 400, y: t.y };
    t.target = { x: t.x + 400, y: t.y };
    stepDays(sim, penv, lib, 20);
    expect(wholeProvinces(sim)).toBe(true);
    const here = provAt(penv, t.x, t.y);
    expect(sim.provOwner![here]).toBe(t.clan);
    const P = penv.prov;
    let round = 0;
    for (let q = P.nbStart[here]; q < P.nbStart[here + 1]; q++) if (sim.provOwner![P.nb[q]] === t.clan) round++;
    expect(round).toBeGreaterThanOrEqual(2);
    // Never water or impassable peaks.
    for (let p = 0; p < P.count; p++) if (P.kind[p] !== PK.land) expect(sim.provOwner![p]).toBe(-1);
  });
  it('runs for years holding land by province, with one seat to a province', () => {
    const sim = newSim(penv, 812);
    placeStart(sim, penv, lib, [{ race: humanId(), tribes: 6 }, { race: elfId(), tribes: 0, start: 'dawn', cityPop: 1500 }], cl.zone);
    stepDays(sim, penv, lib, DAYS_PER_YEAR * 12);
    expect(wholeProvinces(sim)).toBe(true);
    expect(sim.provOwner!.some((o) => o >= 0)).toBe(true);
    const seats = new Map<number, number>();
    for (const st of sim.settlements) if (!st.ruined && st.seat) {
      const p = provAt(penv, st.x, st.y);
      seats.set(p, (seats.get(p) ?? 0) + 1);
    }
    expect([...seats.values()].every((n) => n === 1)).toBe(true);
    // (No village cap now: tiers and room. No two market towns or bigger within 10 km.)
    const towns = sim.settlements.filter((st) => !st.ruined && !st.layer && tierOf(st) >= 2);
    for (const a of towns) for (const b of towns) if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(9.9);
    // Saved and back: the same holders by province.
    const back = unpackSim(JSON.parse(JSON.stringify(packSim(sim, penv))), penv)!;
    expect(Array.from(back.provOwner!)).toEqual(Array.from(sim.provOwner!));
    expect(wholeProvinces(back)).toBe(true);
  }, 120000);
  it('brings a save from before provinces onto them: each province to whoever held most of it', () => {
    const sim = newSim(env, 813);
    const t = addTribe(sim, env, lib, humanId(), 6000, yAt(-12), -1, 200)!;
    stepDays(sim, env, lib, 30);
    const packed = packSim(sim, env);
    expect(packed.provIds).toBeUndefined();
    const back = unpackSim(JSON.parse(JSON.stringify(packed)), penv)!;
    expect(wholeProvinces(back)).toBe(true);
    expect(back.provOwner![provAt(penv, t.x, t.y)]).toBe(t.clan);
  });
  it('finds ways province to province, round impassable ground, and by sea for those who sail', () => {
    const P = penv.prov;
    const land = [...Array(P.count).keys()].filter((p) => P.kind[p] === PK.land);
    const west = land.reduce((a, b) => (P.x[b] < P.x[a] ? b : a));
    const east = land.reduce((a, b) => (P.x[b] > P.x[a] ? b : a));
    const route = provinceRoute(penv, west, east)!;
    expect(route.length).toBeGreaterThan(3);
    for (let i = 0; i < route.length; i++) {
      expect(P.kind[route[i]]).toBe(PK.land);
      if (i) expect(Array.from(P.nb.subarray(P.nbStart[route[i - 1]], P.nbStart[route[i - 1] + 1]))).toContain(route[i]);
    }
    // Roads follow it: the path's points are land, and run through the provinces on the way.
    const cells = pathCells(penv, P.x[west], P.y[west], P.x[east], P.y[east], (x, y) => provAt(penv, x, y) >= 0 ? Math.round((y - penv.y0) / penv.step) * penv.w + Math.round((((x - penv.x0) / penv.step) % penv.w + penv.w) % penv.w) : -1);
    expect(cells.length).toBeGreaterThan(5);
    for (const k of cells) expect(penv.land[k]).toBe(1);
    const visited = new Set(cells.map((k) => P.of[k]));
    expect(route.filter((p) => visited.has(p)).length / route.length).toBeGreaterThan(0.6);
    // An army heads for the next province on the way.
    const next = nextWaypoint(penv, P.x[west], P.y[west], P.x[east], P.y[east]);
    expect(next.x).toBeCloseTo(P.x[route[1]], 3);
    // Two coasts far apart: by sea the way takes to the water.
    const coastal = land.filter((p) => Array.from(P.nb.subarray(P.nbStart[p], P.nbStart[p + 1])).some((q) => P.kind[q] === PK.sea));
    const north = coastal.reduce((a, b) => (P.y[b] < P.y[a] ? b : a));
    const south = coastal.reduce((a, b) => (P.y[b] > P.y[a] ? b : a));
    const plan = routePlan(penv, P.x[north], P.y[north], P.x[south], P.y[south], true);
    expect(plan.seaKm).toBeGreaterThan(0);
    expect(routePlan(penv, P.x[north], P.y[north], P.x[south], P.y[south]).seaKm).toBe(0);
  });
});

describe('mana in the simulation', () => {
  it('lets a town on strong mana that charts ley lines raise a mage tower, a new node', () => {
    const anchorAt = { x: 6000, y: yAt(-12) };
    const tree: Surface = { strokes: [...surface.strokes, { ...brushDefaults('treeAnchor'), id: 9001, pts: [anchorAt.x, anchorAt.y] } as Stroke], nextId: 9002 };
    const menv = buildEnv(cl, lib, tree);
    expect(menv.manaLand.anchor).not.toBeNull();
    const sim = newSim(menv, 901);
    const city = addDawnCity(sim, menv, lib, humanId(), anchorAt.x + 40, anchorAt.y, 2000, ['ley-mapping'])!;
    expect(manaAtPlace(sim, menv, city.x, city.y)).toBeGreaterThan(TOWER_MANA);
    const before = manaNow(sim, menv);
    for (let y = 0; y < 30 && city.tower === undefined; y++) manaYear({ sim, env: menv, lib, rand: testRand, log: () => {} });
    expect(city.tower).toBeDefined();
    const { nodes } = manaLinesNow(sim, menv);
    expect(nodes.some((n) => n.kind === 'tower')).toBe(true);
    // The new node changes the mana (worked out again).
    expect(manaNow(sim, menv)).not.toBe(before);
    // Without the knowledge, no tower.
    const sim2 = newSim(menv, 902);
    const other = addDawnCity(sim2, menv, lib, humanId(), anchorAt.x + 40, anchorAt.y, 2000, [])!;
    for (let y = 0; y < 30; y++) manaYear({ sim: sim2, env: menv, lib, rand: testRand, log: () => {} });
    expect(other.tower).toBeUndefined();
  });
});

describe('rifts', () => {
  const anchorAt = { x: 6000, y: yAt(-12) };
  const tree: Surface = { strokes: [...surface.strokes, { ...brushDefaults('treeAnchor'), id: 9001, pts: [anchorAt.x, anchorAt.y] } as Stroke], nextId: 9002 };
  let renv: Env;
  beforeAll(() => {
    renv = buildEnv(cl, lib, tree);
  });
  const rc = (sim: SimState) => ({ sim, env: renv, lib, rand: testRand, dist: (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by), log: (text: string, x?: number, y?: number) => sim.events.push({ day: sim.day, text, x, y }), name: () => `R${sim.nextId}` });
  it('opens a permanent rift where mana runs dense and nothing draws on it', () => {
    const sim = newSim(renv, 951);
    for (let y = 0; y < 60 && !(sim.rifts ?? []).some((r) => r.permanent); y++) {
      sim.day += DAYS_PER_YEAR;
      riftsYear(rc(sim));
    }
    const r = (sim.rifts ?? []).find((q) => q.permanent)!;
    expect(r).toBeDefined();
    expect(manaAtPlace(sim, renv, r.x, r.y)).toBeGreaterThanOrEqual(PERMANENT_MANA - 0.01);
    expect(RIFT_KINDS.some((k) => k.id === r.kind)).toBe(true);
  });
  it('opens no new rift while they are held off', () => {
    const sim = newSim(renv, 951);
    sim.riftsHeld = true;
    for (let y = 0; y < 60; y++) {
      sim.day += DAYS_PER_YEAR;
      riftsYear(rc(sim));
    }
    expect(sim.rifts ?? []).toHaveLength(0);
  });
  it('opens short-lived rifts where corruption runs high, and closes them again', () => {
    const sim = newSim(env, 952);
    sim.corruption = new Float32Array(env.n);
    const k = [...env.land.keys()].find((q) => env.land[q] && env.mzone[q] === 0)!;
    for (let d = -3; d <= 3; d++) sim.corruption[k + d] = 0.95;
    let opened: Rift | undefined;
    for (let y = 0; y < 40 && !opened; y++) {
      sim.day += DAYS_PER_YEAR;
      for (let d = -3; d <= 3; d++) sim.corruption[k + d] = 0.95;
      riftsYear({ ...rc(sim), env });
      opened = (sim.rifts ?? []).find((r) => !r.permanent);
    }
    expect(opened).toBeDefined();
    expect(sim.events.some((e) => e.text.includes('corruption'))).toBe(true);
    // Corruption gathers round it too, and in time it closes.
    expect(sim.corruption.some((v) => v > 0.05)).toBe(true);
    for (let y = 0; y < 8; y++) {
      sim.day += DAYS_PER_YEAR;
      riftsYear({ ...rc(sim), env });
    }
    expect((sim.rifts ?? []).some((r) => r.id === opened!.id)).toBe(false);
  });
  it('is worked by the realm holding its land: an encampment brings in goods and keeps it down', () => {
    const sim = newSim(env, 953);
    const k = [...env.land.keys()].find((q) => env.land[q] && env.mzone[q] === 0 && env.fresh[q] === 0)!;
    const x = env.x0 + (k % env.w) * env.step;
    const y = env.y0 + Math.floor(k / env.w) * env.step;
    const town = addDawnCity(sim, env, lib, humanId(), x + 60, y, 1500, ['rift-lore'])!;
    const p = provAt(env, x, y);
    setHolder(sim, env, p, town.clan);
    const held: Rift = { id: 1, name: 'Held rift', kind: 'deep', x, y, permanent: true, opened: 0, strength: 0.5, water: false, holder: -1, hold: 'none', gathered: {}, lastYield: {} };
    const k2 = [...env.land.keys()].reverse().find((q) => env.land[q] && env.mzone[q] === 0)!;
    const wild: Rift = { ...held, id: 2, name: 'Wild rift', x: env.x0 + (k2 % env.w) * env.step, y: env.y0 + Math.floor(k2 / env.w) * env.step, gathered: {}, lastYield: {} };
    setHolder(sim, env, provAt(env, wild.x, wild.y), -1);
    sim.rifts = [held, wild];
    for (let yr = 0; yr < 6; yr++) {
      sim.day += DAYS_PER_YEAR;
      riftsYear({ ...rc(sim), env });
    }
    expect(held.holder).toBe(town.clan);
    expect(held.hold).toBe('encampment');
    expect((held.gathered['rift-iron'] ?? 0) + (held.gathered['mana-crystal'] ?? 0)).toBeGreaterThan(10);
    expect(town.economy!.stores['rift-iron'] ?? 0).toBeGreaterThan(5);
    expect(wild.hold).toBe('none');
    expect(wild.strength).toBeGreaterThan(held.strength);
    // Kept with the world.
    const back = unpackSim(JSON.parse(JSON.stringify(packSim(sim, env))), env)!;
    expect(back.rifts?.length).toBe(sim.rifts!.length);
    expect(back.rifts![0].gathered['rift-iron']).toBeCloseTo(held.gathered['rift-iron'], 3);
  });
});

describe('rift breaks, monster tides and hordes', () => {
  const mctx = (sim: SimState) => ({
    sim,
    env,
    lib,
    rand: testRand,
    dist: (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by),
    cellAt: cellOf,
    log: (text: string, x?: number, y?: number) => sim.events.push({ day: sim.day, text, x, y }),
    name: () => `N${sim.nextId++}`,
    lifespan: () => 70,
    might: () => 1,
    speed: () => 20,
  });
  const spot = (pred: (k: number) => boolean) => {
    const k = [...env.land.keys()].find((q) => env.land[q] && env.mzone[q] === 0 && pred(q))!;
    return { x: env.x0 + (k % env.w) * env.step, y: env.y0 + Math.floor(k / env.w) * env.step };
  };
  const rift = (x: number, y: number, o: Partial<Rift> = {}): Rift => ({ id: 77, name: 'Test rift', kind: 'ember', x, y, permanent: true, opened: 0, strength: 1, water: false, holder: -1, hold: 'none', gathered: {}, lastYield: {}, ...o });
  it('breaks a rift with nothing holding it into a monster tide that spreads and overruns towns', () => {
    const sim = newSim(env, 961);
    const at = spot((q) => (q % env.w) > 20 && (q % env.w) < env.w - 20);
    const weak = addDawnCity(sim, env, lib, humanId(), at.x + env.step, at.y, 300, [])!;
    weak.kind = 'village';
    weak.warband = 10;
    sim.rifts = [rift(at.x, at.y)];
    monstersMonth(mctx(sim));
    expect(sim.tides?.length).toBe(1);
    expect(sim.events.some((e) => e.text.includes('broke with nothing to hold it'))).toBe(true);
    for (let m = 0; m < 24; m++) {
      sim.day += 30;
      monstersMonth(mctx(sim));
    }
    expect(sim.tides![0]?.provinces.length ?? 0).toBeGreaterThan(1);
    expect(weak.ruined).toBe(true);
    expect(sim.events.some((e) => e.text.includes('overrun'))).toBe(true);
  });
  it('holds the rifts off when asked: none opens, none breaks, and no tide comes out', () => {
    const sim = newSim(env, 963);
    const at = spot((q) => (q % env.w) > 20 && (q % env.w) < env.w - 20);
    const weak = addDawnCity(sim, env, lib, humanId(), at.x + env.step, at.y, 300, [])!;
    weak.kind = 'village';
    weak.warband = 10;
    sim.rifts = [rift(at.x, at.y)];
    sim.riftsHeld = true;
    stepDays(sim, env, lib, 360 * 2);
    expect(sim.tides ?? []).toHaveLength(0);
    expect(weak.ruined).toBe(false);
    // It never even came to a test of what holds it.
    expect(sim.rifts![0].lastStand).toBeUndefined();
    // Saved held; and let go again, a rift at breaking point with nothing holding it breaks.
    expect(unpackSim(JSON.parse(JSON.stringify(packSim(sim, env))), env)!.riftsHeld).toBe(true);
    sim.riftsHeld = false;
    Object.assign(sim.rifts![0], { strength: 1, hold: 'none', holder: -1 });
    stepDays(sim, env, lib, 30);
    expect(sim.tides?.length).toBe(1);
  }, 120000);
  it('halts the hordes already out while the rifts are held off, and lets them go on after', () => {
    const sim = newSim(env, 964);
    const at = spot((q) => (q % env.w) > 20 && (q % env.w) < env.w - 20);
    sim.rifts = [rift(at.x, at.y)];
    monstersMonth(mctx(sim));
    for (let m = 0; m < 24 && !sim.hordes?.length; m++) {
      sim.day += 30;
      monstersMonth(mctx(sim));
    }
    const hd = sim.hordes![0];
    expect(hd).toBeDefined();
    addDawnCity(sim, env, lib, humanId(), hd.x + 150, hd.y, 300, []);
    sim.riftsHeld = true;
    const was = { x: hd.x, y: hd.y };
    stepDays(sim, env, lib, 20);
    expect(sim.hordes![0]).toBe(hd);
    expect([hd.x, hd.y]).toEqual([was.x, was.y]);
    sim.riftsHeld = false;
    stepDays(sim, env, lib, 5);
    expect(!sim.hordes!.includes(hd) || hd.x !== was.x || hd.y !== was.y).toBe(true);
  }, 120000);
  it('lets a strong encampment hold a breaking rift, pushing it back', () => {
    const sim = newSim(env, 962);
    const at = spot(() => true);
    const town = addDawnCity(sim, env, lib, humanId(), at.x + env.step * 2, at.y, 3000, [])!;
    town.warband = 2500;
    const r = rift(at.x, at.y, { holder: town.clan, hold: 'soldiers' });
    sim.rifts = [r];
    monstersMonth(mctx(sim));
    expect(sim.tides?.length ?? 0).toBe(0);
    expect(r.strength).toBeLessThan(1);
    expect(town.warband).toBeLessThan(2500);
  });
  it('sends hordes out of a lasting tide that raze towns, and lets realms beat a tide back until it ebbs', () => {
    const sim = newSim(env, 963);
    const at = spot((q) => (q % env.w) > 30 && (q % env.w) < env.w - 30);
    sim.rifts = [rift(at.x, at.y)];
    monstersMonth(mctx(sim));
    const tide = sim.tides![0];
    tide.strength = 1500;
    tide.nextHorde = sim.day;
    // A town some way off, in the horde's reach.
    const far = addDawnCity(sim, env, lib, humanId(), at.x + 200, at.y, 400, [])!;
    far.warband = 20;
    sim.day += 30;
    monstersMonth(mctx(sim));
    expect(sim.hordes?.length).toBe(1);
    const horde = sim.hordes![0];
    for (let d = 0; d < 40 && !far.ruined; d++) hordesDay(mctx(sim));
    expect(far.ruined).toBe(true);
    expect(horde.razed).toContain(far.name);
    // Saved with the world.
    const back = unpackSim(JSON.parse(JSON.stringify(packSim(sim, env))), env)!;
    expect(back.tides?.length).toBe(sim.tides!.length);
    expect(back.hordes?.length).toBe(sim.hordes!.length);
    // A strong realm holding the land beats a small tide back until it ebbs.
    const sim2 = newSim(env, 964);
    sim2.rifts = [rift(at.x, at.y, { permanent: false })];
    monstersMonth(mctx(sim2));
    const t2 = sim2.tides![0];
    t2.strength = 200;
    sim2.rifts = [];
    const guard = addDawnCity(sim2, env, lib, humanId(), at.x + 150, at.y, 4000, [])!;
    guard.warband = 3000;
    for (const id of t2.provinces) setHolder(sim2, env, env.prov.ids.indexOf(id), guard.clan);
    for (let m = 0; m < 24 && sim2.tides!.length; m++) {
      sim2.day += 30;
      monstersMonth(mctx(sim2));
    }
    expect(sim2.tides!.length).toBe(0);
    expect(sim2.events.some((e) => e.text.includes('ebbed away'))).toBe(true);
  });
});
