import { beforeAll, describe, expect, it } from 'vitest';
import { computeClimate } from '../src/core/climate';
import { defaultLibrary } from '../src/core/libstore';
import { brushDefaults, type BrushId, type Stroke, type Surface } from '../src/core/paint';
import { generateProvinces, PROVINCE_DEFAULTS } from '../src/core/provinces';
import { defaultSettings } from '../src/core/settings';
import { densityMonth, densityOf, type DensityRace } from '../src/sim/density';
import { buildEnv, type Env } from '../src/sim/env';
import { attachProvinces } from '../src/sim/land';
import { newSim } from '../src/sim/sim';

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
