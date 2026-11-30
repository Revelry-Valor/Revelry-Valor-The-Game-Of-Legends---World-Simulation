import type { Env } from './env';
import { findWay, stepCost } from './roads';
import type { SimState } from './state';

/**
 * Marching on the roads (REDESIGN.md 8.0, roads; the designer's ask): armies and tribes on the
 * move take the easiest way over the land, the way traders do (roads.ts), not a straight line or
 * province to province. On a trail, road or railway the going is faster and rough ground matters
 * less, so they keep to the ways where those help and strike off across country where they don't.
 * Their way is worked out when they set off, and again when where they are going moves (an army
 * they hunt) or every so often (new roads, a bridge washed out).
 */

/** Something walking a way: its position, and the points of its way and how far along it is. */
export interface Marcher {
  x: number;
  y: number;
  /** Its way (climate points), how far along (an index, fractional between points), where the way ends, and the day it was worked out. */
  way?: number[];
  wayAt?: number;
  wayTo?: [number, number];
  wayDay?: number;
}

/** Its way is worked out again when the goal has moved this far from where the way ends (km), or after this many days. */
export const REPLAN_KM = 25;
export const REPLAN_DAYS = 60;

export interface MarchContext {
  sim: SimState;
  env: Env;
  /** The climate point at a place (on the land: a town by the sea uses the land beside it). */
  cellAt(x: number, y: number): number;
  dist(ax: number, ay: number, bx: number, by: number): number;
}

const xOf = (env: Env, k: number) => env.x0 + (k % env.w) * env.step;
const yOf = (env: Env, k: number) => env.y0 + Math.floor(k / env.w) * env.step;

/** Forget its way (it stopped, or is going somewhere else entirely). */
export function stopMarch(m: Marcher): void {
  delete m.way;
  delete m.wayAt;
  delete m.wayTo;
  delete m.wayDay;
}

/**
 * One day's march toward a goal, with `km` of going on open lowland (the way's ground and ways
 * spend it faster or slower). Returns 'there' once it has reached the goal, 'walking' while on
 * its way, and 'no way' when no way over the land is found (the caller moves it as before).
 */
export function marchDay(c: MarchContext, m: Marcher, gx: number, gy: number, km: number): 'there' | 'walking' | 'no way' {
  const { sim, env } = c;
  if (c.dist(m.x, m.y, gx, gy) <= km) {
    m.x = gx;
    m.y = gy;
    stopMarch(m);
    return 'there';
  }
  // Off its way (moved by something else: a retreat, a hand on the map): work it out again too.
  const onWay = () => {
    const at = m.way![Math.max(0, Math.min(m.way!.length - 1, Math.round(m.wayAt ?? 0)))];
    return c.dist(m.x, m.y, xOf(env, at), yOf(env, at)) <= Math.max(REPLAN_KM, env.step * 1.5);
  };
  const stale = !m.way || !m.wayTo || c.dist(m.wayTo[0], m.wayTo[1], gx, gy) > REPLAN_KM || sim.day - (m.wayDay ?? -1e9) > REPLAN_DAYS || !onWay();
  if (stale) {
    const from = c.cellAt(m.x, m.y);
    const to = c.cellAt(gx, gy);
    const found = from >= 0 && to >= 0 ? findWay(sim, env, from, to) : null;
    if (!found || found.cells.length < 2) {
      stopMarch(m);
      return 'no way';
    }
    m.way = found.cells;
    m.wayAt = 0;
    m.wayTo = [gx, gy];
    m.wayDay = sim.day;
  }
  const P = m.way!;
  let pos = Math.max(0, Math.min(P.length - 1, m.wayAt ?? 0));
  let budget = km;
  const end = P.length - 1;
  while (budget > 0 && pos < end) {
    const i = Math.floor(pos);
    const cost = stepCost(sim, env, P[i], P[i + 1]);
    // The way has gone (the land changed): work it out again tomorrow.
    if (!Number.isFinite(cost)) {
      stopMarch(m);
      return 'walking';
    }
    const need = cost * (1 - (pos - i));
    if (budget >= need) {
      budget -= need;
      pos = i + 1;
    } else {
      pos += budget / Math.max(cost, 1e-6);
      budget = 0;
    }
  }
  m.wayAt = pos;
  // Where it is: between the points it walks between; past the way's end, straight on to the goal.
  const i = Math.floor(pos);
  const f = pos - i;
  const a = P[i];
  const b = P[Math.min(end, i + 1)];
  let dx = xOf(env, b) - xOf(env, a);
  if (env.wrapKm && Math.abs(dx) > env.wrapKm / 2) dx -= Math.sign(dx) * env.wrapKm;
  m.x = xOf(env, a) + dx * f;
  m.y = yOf(env, a) + (yOf(env, b) - yOf(env, a)) * f;
  if (pos >= end && budget > 0) {
    const d = c.dist(m.x, m.y, gx, gy);
    if (d <= budget) {
      m.x = gx;
      m.y = gy;
      stopMarch(m);
      return 'there';
    }
    let ex = gx - m.x;
    if (env.wrapKm && Math.abs(ex) > env.wrapKm / 2) ex -= Math.sign(ex) * env.wrapKm;
    m.x += (ex * budget) / d;
    m.y += ((gy - m.y) * budget) / d;
  }
  if (env.wrapKm) m.x = ((m.x % env.wrapKm) + env.wrapKm) % env.wrapKm;
  return 'walking';
}
