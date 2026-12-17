import { beforeAll, describe, expect, it } from 'vitest';
import { computeClimate } from '../src/core/climate';
import { defaultLibrary } from '../src/core/libstore';
import { brushDefaults, type BrushId, type Stroke, type Surface } from '../src/core/paint';
import { generateProvinces, PROVINCE_DEFAULTS } from '../src/core/provinces';
import { defaultSettings } from '../src/core/settings';
import { densityMonth, densityOf, type DensityRace } from '../src/sim/density';
import { buildEnv, type Env } from '../src/sim/env';
import { attachProvinces, setHolder } from '../src/sim/land';
import { addDawnCity, breakOffTribes, closeLand, landLawsYear, newSim, pioneersYear, raceInfo, wantsOf } from '../src/sim/sim';
import { attraction } from '../src/sim/attraction';

const settings = defaultSettings({ widthKm: 3000, heightKm: 2000, northLatitude: 45, seed: 12 });
const surface: Surface = { strokes: [], nextId: 1 };
const add = (brush: BrushId, pts: number[], o: Partial<Stroke> = {}) => surface.strokes.push({ ...brushDefaults(brush), id: surface.nextId++, pts, roughness: 0.2, ...o } as Stroke);
add('land', [1500, 1000], { size: 2200, roughness: 0.1 });
let env: Env;
beforeAll(() => {
  const lib = defaultLibrary();
  const cl = computeClimate(surface, settings);
  const pm = generateProvinces(surface, settings, cl, { sizeMi: PROVINCE_DEFAULTS.sizeMi, seaFactor: PROVINCE_DEFAULTS.seaFactor });
  env = buildEnv(cl, lib, surface, pm);
  attachProvinces(env, pm);
}, 120000);

const race = (): DensityRace => ({ need: 1, births: 0, deaths: 0, attitude: 'Indifferent', species: 'a', live: (k) => (env.land[k] ? 1 : -1) });
const inP = (D: Float32Array, p: number) => {
  let s = 0;
  for (let q = env.prov.start[p]; q < env.prov.start[p + 1]; q++) s += D[env.prov.cells[q]];
  return s;
};
const fill = (D: Float32Array, p: number, n: number) => {
  const P = env.prov;
  const land = [...P.cells.subarray(P.start[p], P.start[p + 1])].filter((k) => env.land[k]);
  for (const k of land) D[k] = n / land.length;
};
const nbsOf = (p: number) => [...env.prov.nb.subarray(env.prov.nbStart[p], env.prov.nbStart[p + 1])].filter((q) => env.prov.kind[q] === 0);
const run = (seed: (D: Float32Array) => void, months: number, perPoint = 0) => {
  const sim = newSim(env, 3);
  const D = densityOf(sim, env, 'r');
  seed(D);
  const r = race();
  // Food enough everywhere that the seeded province is nearly full but fed.
  const food = perPoint || Math.max(...D) * 1.15;
  for (let m = 0; m < months; m++) densityMonth({ sim, env, left: new Float32Array(env.n).fill(food), race: () => r });
  return D;
};

describe('families spreading between provinces (evenly, from fuller into emptier)', () => {
  it('spreads from a crowded province into its empty neighbours, keeping the people, and evens out over time', () => {
    expect(env.prov.real).toBe(true);
    const P = env.prov;
    const p = [...Array(P.count).keys()].find((q) => P.kind[q] === 0 && nbsOf(q).length >= 4 && nbsOf(q).every((x) => nbsOf(x).length >= 3) && Math.abs(P.x[q] - 1500) < 300)!;
    const D = run((D) => fill(D, p, 20000), 12);
    const total = D.reduce((a, b) => a + b, 0);
    expect(total).toBeCloseTo(20000, -2);
    const nbs = nbsOf(p);
    for (const q of nbs) expect(inP(D, q)).toBeGreaterThan(50);
    expect(inP(D, p)).toBeLessThan(20000);
    // Further on, it is evener: the home province holds a smaller share.
    const later = run((D) => fill(D, p, 20000), 48);
    expect(inP(later, p)).toBeLessThan(inP(D, p));
  }, 120000);

  it('fills an empty province faster from two peopled neighbours than from one', () => {
    const P = env.prov;
    const q = [...Array(P.count).keys()].find((x) => P.kind[x] === 0 && Math.abs(P.x[x] - 1500) < 400 && nbsOf(x).length >= 4)!;
    const [a, b] = nbsOf(q);
    const one = run((D) => fill(D, a, 5000), 6);
    const two = run((D) => {
      fill(D, a, 5000);
      fill(D, b, 5000);
    }, 6);
    expect(inP(two, q)).toBeGreaterThan(inP(one, q) * 1.3);
  }, 120000);
});

describe('pioneers in dry country, and learning water skins (step 2)', () => {
  /** Two neighbouring provinces: one the race lives in, one of dry country it could learn. */
  const pair = () => {
    const P = env.prov;
    for (let p = 0; p < P.count; p++) {
      if (P.kind[p] !== 0 || Math.abs(P.x[p] - 1500) > 500) continue;
      for (const q of nbsOf(p)) if (q !== p) return { home: p, dry: q };
    }
    throw new Error('no pair');
  };
  const cellsOf = (p: number) => [...env.prov.cells.subarray(env.prov.start[p], env.prov.start[p + 1])].filter((k) => env.land[k]);
  const dryRace = (dryP: number, knows: boolean): DensityRace => ({
    ...race(),
    births: 0.05,
    deaths: 0.02,
    live: (k) => (!env.land[k] ? -1 : env.prov.of[k] === dryP ? -1 : 1),
    pioneer: (k) => !!env.land[k] && env.prov.of[k] === dryP,
    knows: () => knows,
  });
  const runR = (r: DensityRace, seed: (D: Float32Array) => void, months: number, food: number) => {
    const sim = newSim(env, 5);
    const D = densityOf(sim, env, 'r');
    seed(D);
    for (let m = 0; m < months; m++) densityMonth({ sim, env, left: new Float32Array(env.n).fill(food), race: () => r });
    return D;
  };

  it('lets pioneers live in dry country on hard terms (they are not wiped out), and those who know water skins live there as anywhere', () => {
    const { home, dry } = pair();
    const seed = (D: Float32Array) => fill(D, dry, 500);
    const pioneers = runR(dryRace(dry, false), seed, 24, 50);
    const knowing = runR(dryRace(dry, true), seed, 24, 50);
    const total = (D: Float32Array) => D.reduce((a, b) => a + b, 0);
    expect(total(pioneers)).toBeGreaterThan(300);
    expect(total(knowing)).toBeGreaterThan(total(pioneers));
    void home;
  }, 120000);

  it('sends pioneers into dry country far slower than those who know it', () => {
    const { home, dry } = pair();
    const seed = (D: Float32Array) => fill(D, home, 5000);
    const food = 5000 / cellsOf(home).length * 1.15;
    const slow = runR({ ...dryRace(dry, false), births: 0, deaths: 0 }, seed, 6, food);
    const fast = runR({ ...dryRace(dry, true), births: 0, deaths: 0 }, seed, 6, food);
    expect(inP(slow, dry)).toBeGreaterThan(0);
    expect(inP(fast, dry)).toBeGreaterThan(inP(slow, dry) * 2.5);
  }, 120000);

  it('teaches a culture water skins when its pioneers hold a dry province for years; then the dry country is livable to it', () => {
    const lib = defaultLibrary();
    const human = lib.species.find((s) => s.name === 'Human')!.races[0].id;
    const sim = newSim(env, 9);
    const P = env.prov;
    const w0 = wantsOf(env, raceInfo(lib, human)!);
    const kind = (p: number) => {
      let ok = 0;
      let dry = 0;
      for (const k of cellsOf(p)) {
        const a = attraction(env, w0, k);
        if (!a.off) ok++;
        else if (a.dryLearnable) dry++;
      }
      return { ok, dry };
    };
    const dryP = [...Array(P.count).keys()].find((p) => P.kind[p] === 0 && kind(p).dry > kind(p).ok && nbsOf(p).some((q) => kind(q).ok > 0))!;
    const homeP = nbsOf(dryP).find((q) => kind(q).ok > 0)!;
    const okCell = cellsOf(homeP).find((k) => !attraction(env, w0, k).off)!;
    const at = (k: number) => ({ x: env.x0 + (k % env.w) * env.step, y: env.y0 + Math.floor(k / env.w) * env.step });
    const city = addDawnCity(sim, env, lib, human, at(okCell).x, at(okCell).y, 800)!;
    const cu = sim.cultures!.find((c) => c.id === city.culture)!;
    expect(cu.ways?.dry).toBeUndefined();
    fill(densityOf(sim, env, human), dryP, 200);
    sim.country = { [String(P.ids[dryP])]: [{ race: human, culture: cu.id, language: '', faith: '', cls: 'commoner', n: 200 }] };
    const info = (t: { race: string; culture: string }) => raceInfo(lib, t.race, t.culture, sim.cultures);
    for (let y = 0; y < 4; y++) pioneersYear(sim, env, lib, info);
    expect(cu.ways?.dry).toBeUndefined();
    pioneersYear(sim, env, lib, info);
    expect(cu.ways?.dry).toBeDefined();
    expect(sim.clans.find((c) => c.id === city.clan)!.techs).toContain('water-skins');
    expect(sim.events.some((e) => /learned to live in dry country/.test(e.text))).toBe(true);
    // Its people now ask only what water skins give: the dry country is open to them.
    const w1 = wantsOf(env, raceInfo(lib, human, cu.id, sim.cultures)!);
    const dk = cellsOf(dryP).find((k) => attraction(env, w0, k).dryLearnable)!;
    expect(attraction(env, w1, dk).off).toBe('');
    // A culture whose clans learn water skins from others knows dry country too.
    const other: typeof cu = { ...cu, id: 'other' };
    delete other.ways;
    sim.cultures!.push(other);
    sim.clans.push({ ...sim.clans[0], id: 9999, culture: 'other', techs: ['water-skins'] });
    pioneersYear(sim, env, lib, info);
    expect(sim.cultures!.find((c) => c.id === 'other')!.ways?.dry).toBeDefined();
  }, 120000);
});

describe('too many for the land: tribes breaking off (step 3)', () => {
  const cellsOf = (p: number) => [...env.prov.cells.subarray(env.prov.start[p], env.prov.start[p + 1])].filter((k) => env.land[k]);
  it('reports a province with more people than it feeds and nowhere to spread as crowded (not one that can spread)', () => {
    const P = env.prov;
    const p = [...Array(P.count).keys()].find((q) => P.kind[q] === 0 && Math.abs(P.x[q] - 1500) < 400)!;
    const sim = newSim(env, 4);
    // No game: only the plant food given.
    for (const b of Object.keys(sim.beasts)) sim.beasts[b].fill(0);
    const D = densityOf(sim, env, 'r');
    fill(D, p, 3000);
    const food = (3000 / cellsOf(p).length) * 0.1;
    const seen: number[] = [];
    // Only this province is land it can live on: nowhere to go.
    const shut: DensityRace = { ...race(), live: (k) => (env.prov.of[k] === p && env.land[k] ? 1 : -1) };
    densityMonth({ sim, env, left: new Float32Array(env.n).fill(food), race: () => shut, crowded: (_r, q, n) => q === p && seen.push(n) });
    expect(seen.length).toBe(1);
    expect(seen[0]).toBeGreaterThan(300);
    // With empty land round it, they spread instead.
    const open: number[] = [];
    const sim2 = newSim(env, 4);
    for (const b of Object.keys(sim2.beasts)) sim2.beasts[b].fill(0);
    fill(densityOf(sim2, env, 'r'), p, 3000);
    densityMonth({ sim: sim2, env, left: new Float32Array(env.n).fill(food), race: () => race(), crowded: (_r, q, n) => q === p && open.push(n) });
    expect(open.length).toBe(0);
  }, 120000);

  it('sends the extra people off as a tribe of their clan and culture once crowded for months', () => {
    const lib = defaultLibrary();
    const human = lib.species.find((s) => s.name === 'Human')!.races[0].id;
    const P = env.prov;
    const p = [...Array(P.count).keys()].find((q) => P.kind[q] === 0 && Math.abs(P.x[q] - 1500) < 400)!;
    const sim = newSim(env, 11);
    const k0 = cellsOf(p)[0];
    const city = addDawnCity(sim, env, lib, human, env.x0 + (k0 % env.w) * env.step, env.y0 + Math.floor(k0 / env.w) * env.step, 800)!;
    const D = densityOf(sim, env, human);
    fill(D, p, 1000);
    sim.country = { [String(P.ids[p])]: [{ race: human, culture: city.culture, language: '', faith: '', cls: 'commoner', n: 1000 }] };
    const tribes = () => sim.tribes.length;
    const before = tribes();
    for (let m = 0; m < 5; m++) breakOffTribes(sim, env, lib, [{ race: human, p, surplus: 200 }]);
    expect(tribes()).toBe(before);
    // A month not crowded starts the count again.
    breakOffTribes(sim, env, lib, []);
    for (let m = 0; m < 5; m++) breakOffTribes(sim, env, lib, [{ race: human, p, surplus: 200 }]);
    expect(tribes()).toBe(before);
    breakOffTribes(sim, env, lib, [{ race: human, p, surplus: 200 }]);
    expect(tribes()).toBe(before + 1);
    const t = sim.tribes[sim.tribes.length - 1];
    expect(t.pop).toBe(200);
    expect(t.culture).toBe(city.culture);
    expect(t.clan).toBe(city.clan);
    expect(inP(D, p)).toBeCloseTo(800, 0);
    expect(sim.events.some((e) => /Too many for the land/.test(e.text))).toBe(true);
  }, 120000);
});

describe('a realm’s law keeping other races out of its land (step 5)', () => {
  it('stops families spreading into provinces whose holder has closed its land to their race', () => {
    const P = env.prov;
    const p = [...Array(P.count).keys()].find((q) => P.kind[q] === 0 && nbsOf(q).length >= 3 && Math.abs(P.x[q] - 1500) < 400)!;
    const [shut, open] = nbsOf(p);
    const sim = newSim(env, 6);
    const D = densityOf(sim, env, 'r');
    fill(D, p, 5000);
    const r = race();
    const food = Math.max(...D) * 1.15;
    for (let m = 0; m < 6; m++) densityMonth({ sim, env, left: new Float32Array(env.n).fill(food), race: () => r, closed: (_race, q) => q === shut });
    expect(inP(D, shut)).toBe(0);
    expect(inP(D, open)).toBeGreaterThan(10);
  }, 120000);

  it('has a wary settled realm close its land to a race whose families grow numerous there; one the author opens stays open', () => {
    const lib = defaultLibrary();
    const sp = lib.species.find((s) => s.name === 'Human')!;
    sp.profile.attitude = 'Wary';
    const human = sp.races[0].id;
    const elf = lib.species.find((s) => s.name === 'Elf')!.races[0].id;
    const P = env.prov;
    const p = [...Array(P.count).keys()].find((q) => P.kind[q] === 0 && Math.abs(P.x[q] - 1500) < 400)!;
    const sim = newSim(env, 12);
    const k0 = [...P.cells.subarray(P.start[p], P.start[p + 1])].find((k) => env.land[k])!;
    const city = addDawnCity(sim, env, lib, human, env.x0 + (k0 % env.w) * env.step, env.y0 + Math.floor(k0 / env.w) * env.step, 800)!;
    const clan = sim.clans.find((c) => c.id === city.clan)!;
    clan.realm!.gov = lib.governments.find((g) => g.land !== 'Clans and tribes')!.id;
    clan.realm!.capital = city.id;
    setHolder(sim, env, p, clan.id);
    const pops = (elves: number) => [{ race: human, culture: city.culture, language: '', faith: '', cls: 'commoner' as const, n: 1000 - elves }, { race: elf, culture: 'x', language: '', faith: '', cls: 'commoner' as const, n: elves }];
    sim.country = { [String(P.ids[p])]: pops(100) };
    landLawsYear(sim, env, lib);
    expect(clan.realm!.closedTo ?? []).toHaveLength(0);
    sim.country = { [String(P.ids[p])]: pops(250) };
    landLawsYear(sim, env, lib);
    expect(clan.realm!.closedTo?.map((q) => q.race)).toEqual([elf]);
    expect(sim.events.some((e) => /closes its land to the/.test(e.text))).toBe(true);
    // The author opens it: it stays open.
    closeLand(sim, clan.id, elf, false);
    landLawsYear(sim, env, lib);
    expect(clan.realm!.closedTo ?? []).toHaveLength(0);
    // And can close it by hand.
    closeLand(sim, clan.id, elf, true);
    expect(clan.realm!.closedTo?.[0].byHand).toBe(true);
  }, 120000);
});

describe('families sharing the wild food', () => {
  it('shares a point’s plants among the races there by what each needs, whichever is listed first', () => {
    const sim = newSim(env, 8);
    for (const b of Object.keys(sim.beasts)) sim.beasts[b].fill(0);
    const k = [...env.land.keys()].find((q) => env.land[q])!;
    const A = densityOf(sim, env, 'a');
    const B = densityOf(sim, env, 'b');
    A[k] = 100;
    B[k] = 100;
    const r = (): DensityRace => ({ need: 1, births: 0, deaths: 0, attitude: 'Welcoming', species: 's', live: (q) => (env.land[q] ? 1 : -1) });
    const ra = r();
    const rb = r();
    const left = new Float32Array(env.n);
    left[k] = 100;
    densityMonth({ sim, env, left, race: (id) => (id === 'a' ? ra : rb) });
    // Half fed each: the same hunger, so the same losses.
    expect(A.reduce((x, y) => x + y, 0)).toBeCloseTo(B.reduce((x, y) => x + y, 0), 1);
  });
});

describe('the countryside by province (counties step 3)', () => {
  const cellsOf = (p: number) => [...env.prov.cells.subarray(env.prov.start[p], env.prov.start[p + 1])].filter((k) => env.land[k]);
  const mid = () => [...Array(env.prov.count).keys()].find((q) => env.prov.kind[q] === 0 && Math.abs(env.prov.x[q] - 1500) < 300 && nbsOf(q).length >= 3)!;
  const quiet = () => {
    const sim = newSim(env, 21);
    for (const b of Object.keys(sim.beasts)) sim.beasts[b].fill(0);
    return sim;
  };
  /** Food only in one province: a month's plants for this many people. */
  const foodIn = (p: number, people: number) => {
    const left = new Float32Array(env.n);
    const cs = cellsOf(p);
    for (const k of cs) left[k] = people / cs.length;
    return left;
  };

  it('grows a province’s people toward what its food feeds, and holds them there', () => {
    const p = mid();
    const sim = quiet();
    const D = densityOf(sim, env, 'r');
    fill(D, p, 200);
    const r: DensityRace = { ...race(), births: 0.06, deaths: 0.02, live: (k) => (env.prov.of[k] === p ? 1 : -1) };
    for (let m = 0; m < 600; m++) densityMonth({ sim, env, left: foodIn(p, 1000), race: () => r });
    expect(inP(D, p)).toBeGreaterThan(800);
    expect(inP(D, p)).toBeLessThan(1300);
    // Laid only over its own land.
    for (let k = 0; k < env.n; k++) if (D[k] > 0) expect(env.prov.of[k]).toBe(p);
  }, 300000);

  it('shares a province’s food among its races by what each needs', () => {
    const p = mid();
    const sim = quiet();
    fill(densityOf(sim, env, 'a'), p, 600);
    fill(densityOf(sim, env, 'b'), p, 600);
    const only = (k: number) => (env.prov.of[k] === p ? 1 : -1);
    const ra: DensityRace = { ...race(), species: 's', attitude: 'Welcoming', live: only };
    const rb: DensityRace = { ...race(), species: 's', attitude: 'Welcoming', live: only };
    densityMonth({ sim, env, left: foodIn(p, 600), race: (id) => (id === 'a' ? ra : rb) });
    expect(inP(sim.density!.a, p)).toBeCloseTo(inP(sim.density!.b, p), 1);
    expect(inP(sim.density!.a, p)).toBeLessThan(600);
  }, 120000);

  it('grows or shrinks a province toward a capacity the author set, whatever its land feeds', () => {
    const p = mid();
    const sim = quiet();
    const D = densityOf(sim, env, 'r');
    fill(D, p, 2000);
    sim.provCap = { [String(env.prov.ids[p])]: 600 };
    const r: DensityRace = { ...race(), births: 0.06, deaths: 0.02, live: (k) => (env.prov.of[k] === p ? 1 : -1) };
    // Plenty of food on the land, but the capacity is 600.
    for (let m = 0; m < 240; m++) densityMonth({ sim, env, left: foodIn(p, 5000), race: () => r });
    expect(inP(D, p)).toBeGreaterThan(450);
    expect(inP(D, p)).toBeLessThan(800);
  }, 300000);

  it('keeps a locked province’s people as they are: no growth, no dying back, none spreading in or out', () => {
    const p = mid();
    const [q] = nbsOf(p);
    const sim = quiet();
    const D = densityOf(sim, env, 'r');
    fill(D, p, 500);
    fill(D, q, 5000);
    sim.provLock = { [String(env.prov.ids[p])]: true };
    const r: DensityRace = { ...race(), births: 0.06, deaths: 0.02 };
    for (let m = 0; m < 24; m++) densityMonth({ sim, env, left: new Float32Array(env.n).fill(0.1), race: () => r });
    expect(inP(D, p)).toBeCloseTo(500, 0);
    expect(inP(D, q)).toBeLessThan(5000);
  }, 120000);
});
