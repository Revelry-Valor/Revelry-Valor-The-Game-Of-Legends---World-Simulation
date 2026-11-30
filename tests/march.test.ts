import { beforeAll, describe, expect, it } from 'vitest';
import { computeClimate } from '../src/core/climate';
import { defaultLibrary } from '../src/core/libstore';
import { brushDefaults, type BrushId, type Stroke, type Surface } from '../src/core/paint';
import { defaultSettings } from '../src/core/settings';
import { buildEnv, landCell, type Env } from '../src/sim/env';
import { marchDay, type Marcher } from '../src/sim/march';
import { newSim } from '../src/sim/sim';
import type { SimState } from '../src/sim/state';

const settings = defaultSettings({ widthKm: 3000, heightKm: 2000, northLatitude: 45, seed: 12 });
const surface: Surface = { strokes: [], nextId: 1 };
const add = (brush: BrushId, pts: number[], o: Partial<Stroke> = {}) => surface.strokes.push({ ...brushDefaults(brush), id: surface.nextId++, pts, roughness: 0.2, ...o } as Stroke);
add('land', [1500, 1000], { size: 2200, roughness: 0.1 });
let env: Env;
beforeAll(() => {
  env = buildEnv(computeClimate(surface, settings), defaultLibrary(), surface);
}, 60000);

const ctx = (sim: SimState) => ({ sim, env, cellAt: (x: number, y: number) => landCell(env, x, y), dist: (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by) });
const xOf = (k: number) => env.x0 + (k % env.w) * env.step;
const yOf = (k: number) => env.y0 + Math.floor(k / env.w) * env.step;
/** Days to march from one point to another at 20 km a day. */
const days = (sim: SimState, from: number, to: number, track?: (m: Marcher) => void) => {
  const m: Marcher = { x: xOf(from), y: yOf(from) };
  for (let d = 1; d <= 400; d++) {
    const r = marchDay(ctx(sim), m, xOf(to), yOf(to), 20);
    track?.(m);
    expect(r).not.toBe('no way');
    if (r === 'there') return d;
    sim.day++;
  }
  return Infinity;
};

describe('marching on the roads (armies and tribes)', () => {
  it('walks the easiest way over the land, and gets there faster where a road runs', () => {
    const sim = newSim(env, 1);
    const from = landCell(env, 1300, 1000);
    const to = landCell(env, 1700, 1000);
    const open = days(sim, from, to);
    expect(open).toBeGreaterThan(15);
    expect(open).toBeLessThan(30);
    // A paved road a little to the north, round a bend: they take it, and arrive sooner.
    const sim2 = newSim(env, 2);
    const w = env.w;
    const road: number[] = [];
    for (let i = 0; i <= 3; i++) road.push(from - i * w);
    for (let k = from - 3 * w; k <= to - 3 * w; k++) road.push(k);
    for (let i = 3; i >= 0; i--) road.push(to - i * w);
    for (const k of road) sim2.way[k] = 3;
    let onRoad = 0;
    let seen = 0;
    const fast = days(sim2, from, to, (m) => {
      seen++;
      if (sim2.way[landCell(env, m.x, m.y)] === 3) onRoad++;
    });
    expect(fast).toBeLessThan(open);
    expect(onRoad / seen).toBeGreaterThan(0.6);
  });

  it('works its way out again when the goal moves far, or it is moved off its way', () => {
    const sim = newSim(env, 3);
    const from = landCell(env, 1300, 1000);
    const m: Marcher = { x: xOf(from), y: yOf(from) };
    marchDay(ctx(sim), m, 1700, 1000, 20);
    const first = m.way!;
    // The goal moves 100 km: a new way.
    marchDay(ctx(sim), m, 1700, 1100, 20);
    expect(m.way).not.toBe(first);
    expect(m.wayTo).toEqual([1700, 1100]);
    // Dragged elsewhere: a new way from where it is now, not a jump back onto the old one.
    const way2 = m.way;
    m.x = 1300;
    m.y = 1300;
    marchDay(ctx(sim), m, 1700, 1100, 20);
    expect(m.way).not.toBe(way2);
    expect(Math.hypot(m.x - 1300, m.y - 1300)).toBeLessThan(30);
  });
});
