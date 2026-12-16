import { beforeAll, describe, expect, it } from 'vitest';
import { computeClimate } from '../src/core/climate';
import { defaultLibrary, libraryFile, parseLibraryFile } from '../src/core/libstore';
import { brushDefaults, type BrushId, type Stroke, type Surface } from '../src/core/paint';
import { generateProvinces, PROVINCE_DEFAULTS } from '../src/core/provinces';
import { defaultSettings } from '../src/core/settings';
import { densityOf } from '../src/sim/density';
import { buildEnv, type Env } from '../src/sim/env';
import { attachProvinces } from '../src/sim/land';
import { newSim } from '../src/sim/sim';
import { provinceCountries, subraceFor, subracesYear, SUBRACE_GENERATIONS } from '../src/sim/subraces';

const settings = defaultSettings({ widthKm: 3000, heightKm: 2000, northLatitude: 45, seed: 12 });
const surface: Surface = { strokes: [], nextId: 1 };
const add = (brush: BrushId, pts: number[], o: Partial<Stroke> = {}) => surface.strokes.push({ ...brushDefaults(brush), id: surface.nextId++, pts, roughness: 0.2, ...o } as Stroke);
add('land', [1500, 1000], { size: 2200, roughness: 0.1 });
const ridge: number[] = [];
for (let y = 800; y <= 1200; y += 25) ridge.push(1700, y);
add('mountains', ridge, { size: 200, strength: 1 });
let env: Env;
beforeAll(() => {
  const cl = computeClimate(surface, settings);
  const pm = generateProvinces(surface, settings, cl, { sizeMi: PROVINCE_DEFAULTS.sizeMi, seaFactor: PROVINCE_DEFAULTS.seaFactor });
  env = buildEnv(cl, defaultLibrary(), surface, pm);
  attachProvinces(env, pm);
}, 120000);

const fill = (D: Float32Array, p: number, n: number) => {
  const P = env.prov;
  const land = [...P.cells.subarray(P.start[p], P.start[p + 1])].filter((k) => env.land[k]);
  for (const k of land) D[k] = n / land.length;
};
const nbs = (p: number) => [...env.prov.nb.subarray(env.prov.nbStart[p], env.prov.nbStart[p + 1])].filter((q) => env.prov.kind[q] === 0);
const years = (lifespan = 70) => Math.ceil(SUBRACE_GENERATIONS * Math.max(15, lifespan * 0.35)) + 1;

describe('sub-races (races, sub-races and the god’s hand, step 3)', () => {
  /** A land province, a neighbour of another kind of country, and the Human race. */
  const setup = () => {
    const lib = defaultLibrary();
    const human = lib.species.find((s) => s.name === 'Human')!.races[0];
    const C = provinceCountries(env);
    const P = env.prov;
    const p = [...Array(P.count).keys()].find((q) => P.kind[q] === 0 && C[q] && nbs(q).some((r) => C[r] && C[r] !== C[q]) && nbs(q).every((r) => C[r]))!;
    const other = nbs(p).find((r) => C[r] !== C[p])!;
    return { lib, human, C, p, other, sim: newSim(env, 1) };
  };

  it('turns a group living apart in another kind of country, for about five generations, into that country’s sub-race', () => {
    const { lib, human, C, p, other, sim } = setup();
    sim.raceHome = { [human.id]: C[other] };
    const D = densityOf(sim, env, human.id);
    fill(D, p, 500);
    const log: string[] = [];
    for (let y = 0; y < years() - 2; y++) subracesYear(sim, env, lib, (t) => log.push(t));
    expect(lib.species.find((s) => s.name === 'Human')!.races.some((r) => r.origin)).toBe(false);
    for (let y = 0; y < 3; y++) subracesYear(sim, env, lib, (t) => log.push(t));
    const sub = lib.species.find((s) => s.name === 'Human')!.races.find((r) => r.origin)!;
    expect(sub).toBeDefined();
    expect(sub.origin!.parent).toBe(human.id);
    expect(`${sub.origin!.zone}|${sub.origin!.band}`).toBe(C[p]);
    expect(sub.name).toMatch(/Human/);
    expect(sub.living.ranges.temp).toBeDefined();
    // Its people are the sub-race now.
    expect(D.reduce((a, b) => a + b, 0)).toBe(0);
    expect(sim.density![sub.id].reduce((a, b) => a + b, 0)).toBeCloseTo(500, 0);
    expect(log.some((t) => /grown apart/.test(t))).toBe(true);
    // Another group in that kind of country becomes the same sub-race; one living where its parent is at home goes back.
    expect(subraceFor(sim, env, lib, human.id, C[p])!.id).toBe(sub.id);
    expect(subraceFor(sim, env, lib, sub.id, C[other])!.id).toBe(human.id);
  });

  it('leaves a group in contact with plenty of its kin as it is', () => {
    const { lib, human, C, p, other, sim } = setup();
    sim.raceHome = { [human.id]: C[other] };
    const D = densityOf(sim, env, human.id);
    fill(D, p, 500);
    fill(D, other, 2000);
    for (let y = 0; y < years() + 5; y++) subracesYear(sim, env, lib, () => {});
    expect(lib.species.find((s) => s.name === 'Human')!.races.some((r) => r.origin)).toBe(false);
  });

  it('changes the part of a group living apart, and keeps the provinces bordering its kin as they are (the meeting zone)', () => {
    const lib = defaultLibrary();
    const human = lib.species.find((s) => s.name === 'Human')!.races[0];
    const C = provinceCountries(env);
    const P = env.prov;
    // p borders its kin's country o; r, of p's kind, is one further in (not bordering o).
    let pick: { p: number; r: number; o: number } | null = null;
    for (let p = 0; p < P.count && !pick; p++) {
      if (P.kind[p] !== 0 || !C[p]) continue;
      const o = nbs(p).find((q) => C[q] && C[q] !== C[p]);
      const r = nbs(p).find((q) => C[q] === C[p] && o !== undefined && !nbs(q).includes(o));
      if (o !== undefined && r !== undefined) pick = { p, r, o };
    }
    const { p, r, o } = pick!;
    const sim = newSim(env, 2);
    sim.raceHome = { [human.id]: C[o] };
    const D = densityOf(sim, env, human.id);
    fill(D, o, 2000);
    fill(D, p, 400);
    fill(D, r, 400);
    for (let y = 0; y < years() + 2; y++) subracesYear(sim, env, lib, () => {});
    const sub = lib.species.find((s) => s.name === 'Human')!.races.find((q) => q.origin)!;
    expect(sub).toBeDefined();
    const inP = (race: string, q: number) => [...P.cells.subarray(P.start[q], P.start[q + 1])].reduce((a, k) => a + (sim.density![race]?.[k] ?? 0), 0);
    expect(inP(sub.id, r)).toBeCloseTo(400, 0);
    expect(inP(human.id, p)).toBeCloseTo(400, 0);
    expect(inP(human.id, o)).toBeCloseTo(2000, 0);
  });

  it('takes a Library race’s home from where most of its people first live, and keeps a sub-race through saving the library', () => {
    const { lib, human, C, p, sim } = setup();
    fill(densityOf(sim, env, human.id), p, 500);
    subracesYear(sim, env, lib, () => {});
    expect(sim.raceHome![human.id]).toBe(C[p]);
    const sub = subraceFor(sim, env, lib, human.id, '3|2')!;
    expect(sub.origin).toEqual({ parent: human.id, zone: 3, band: 2, year: 1 });
    expect(sub.name).toBe('Mountain Human');
    const back = parseLibraryFile(libraryFile(lib)).species.find((s) => s.name === 'Human')!.races.find((r) => r.id === sub.id)!;
    expect(back.origin).toEqual(sub.origin);
  });
});
