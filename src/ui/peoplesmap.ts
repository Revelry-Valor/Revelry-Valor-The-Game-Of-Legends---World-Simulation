import type { Env } from '../sim/env';
import type { Attraction } from '../sim/attraction';
import { cultureOf } from '../sim/culture';
import { cultureColour } from '../sim/cultureChange';
import type { Pop } from '../sim/pops';
import type { SimState } from '../sim/state';
import { provAt } from '../sim/land';

/** The Peoples tab's map pictures and their colours (density, cultures, food), for peoples.ts. */

export const SQ_MI = 0.386102;
export const SQ_KM_PER_SQ_MI = 2.589988;
export const perSqMi = (v: number) => (v >= 10 ? Math.round(v).toLocaleString() : v >= 1 ? v.toFixed(1) : v.toFixed(2));
/** People per square mile at which the density map is fullest (it grades on a log scale below). */
export const DENSITY_TOP = 20;
/** The population brush's density steps (people per sq mi): none, the wild, and farming country from thin to crowded. */
export const DENSITY_PICKS: [number, string][] = [[0, 'None (clear)'], [0.2, 'Wilderness'], [1, 'Sparse'], [3, 'Thin'], [8, 'Settled'], [20, 'Farmed'], [45, 'Dense'], [90, 'Crowded']];
/** And below which it shows nothing. */
export const DENSITY_FLOOR = 0.005;
/** A place's attraction for a race, part by part (attraction.ts). */
export function attractionText(a: Attraction): string {
  const n = (v: number) => v.toFixed(2);
  if (a.off) return `off limits: ${a.off}`;
  const pulls = [`food ${n(a.food)}`, a.prefer ? `preferences ${a.prefer > 0 ? '+' : ''}${n(a.prefer)}` : '', a.resources ? `resources +${n(a.resources)}` : '', a.trade ? `trade +${n(a.trade)}` : '', a.mana ? `mana ${a.mana > 0 ? '+' : ''}${n(a.mana)}` : ''].filter(Boolean).join(' + ');
  return `${n(a.score)} = water ${n(a.water)} (${a.waterWhy}) × climate ${n(a.climate)}${a.harsh.length ? ` (${a.harsh.join(', ')})` : ''} × (${pulls})`;
}
/** The heat map's colour for so many people per square mile (null: too few to show): pale yellow through orange and red to deep purple, on a log scale. */
export function densityColour(per: number): string | null {
  if (per < DENSITY_FLOOR) return null;
  const ramp = [[255, 238, 150], [250, 160, 60], [220, 60, 50], [110, 20, 90]];
  const t = Math.max(0, Math.min(0.999, Math.log(per / DENSITY_FLOOR) / Math.log(DENSITY_TOP / DENSITY_FLOOR)));
  const sc = t * (ramp.length - 1);
  const i = Math.floor(sc);
  const f = sc - i;
  const c = ramp[i].map((x, q) => Math.round(x + (ramp[i + 1][q] - x) * f));
  return `rgba(${c[0]},${c[1]},${c[2]},${((110 + 130 * t) / 255).toFixed(3)})`;
}
/** The food map's colour for so many people a square mile the land could feed: brown (poor) through yellow to deep green (rich), to about 155 a square mile (60 a km²). */
export function foodColour(perSqMi: number): string | null {
  if (perSqMi < 0.5) return null;
  const ramp = [[150, 100, 60], [225, 200, 90], [140, 190, 80], [30, 110, 50]];
  const t = Math.max(0, Math.min(0.999, perSqMi / 155));
  const sc = t * (ramp.length - 1);
  const i = Math.floor(sc);
  const f = sc - i;
  const c = ramp[i].map((x, q) => Math.round(x + (ramp[i + 1][q] - x) * f));
  return `rgba(${c[0]},${c[1]},${c[2]},0.72)`;
}
/**
 * The population of each province, per square mile: the families living in the wild there, and
 * the people of its villages, towns and tribes (everyone, or one race).
 */
export function provincePopulation(s: SimState, e: Env, which: string): Float32Array {
  const P = e.prov;
  const people = new Float32Array(P.count);
  const maps = which === 'total' ? Object.values(s.density ?? {}) : s.density?.[which] ? [s.density[which]] : [];
  for (let p = 0; p < P.count; p++) for (let q = P.start[p]; q < P.start[p + 1]; q++) for (const D of maps) people[p] += D[P.cells[q]] ?? 0;
  const mine = (race: string) => which === 'total' || race === which;
  for (const st of s.settlements) {
    if (st.ruined || st.layer || !mine(st.race)) continue;
    const p = provAt(e, st.x, st.y);
    if (p >= 0) people[p] += st.pop;
  }
  for (const t of s.tribes) {
    if (!mine(t.race)) continue;
    const p = provAt(e, t.x, t.y);
    if (p >= 0) people[p] += t.pop;
  }
  for (let p = 0; p < P.count; p++) people[p] = P.area[p] > 0 ? (people[p] / P.area[p]) * SQ_KM_PER_SQ_MI : 0;
  return people;
}
/** Who lives in each province, by culture: its wild folk and the pops of its settlements and tribes (people). */
export function provinceCultures(s: SimState, e: Env): Map<number, Map<string, number>> {
  const out = new Map<number, Map<string, number>>();
  const add = (p: number, culture: string, n: number) => {
    if (p < 0 || n <= 0 || !culture) return;
    let m = out.get(p);
    if (!m) out.set(p, (m = new Map()));
    m.set(culture, (m.get(culture) ?? 0) + n);
  };
  const P = e.prov;
  for (let p = 0; p < P.count; p++) for (const q of s.country?.[String(P.ids[p])] ?? []) add(p, q.culture, q.n);
  const holder = (x: number, y: number, culture: string, pop: number, pops?: Pop[]) => {
    const p = provAt(e, x, y);
    if (pops?.length) for (const q of pops) add(p, q.culture, q.n);
    else add(p, culture, pop);
  };
  for (const st of s.settlements) if (!st.ruined && !st.layer) holder(st.x, st.y, st.culture, st.pop, st.pops);
  for (const t of s.tribes) holder(t.x, t.y, t.culture, t.pop, t.pops);
  return out;
}
/** A province's colour on the map of cultures: its cultures' colours blended by their shares (null: nobody). */
export function cultureFill(s: SimState, by: Map<string, number> | undefined): string | null {
  if (!by) return null;
  let all = 0;
  const rgb = [0, 0, 0];
  for (const [id, n] of by) {
    const cu = cultureOf(s, id);
    if (!cu) continue;
    const hex = cultureColour(s, cu).replace('#', '');
    for (let i = 0; i < 3; i++) rgb[i] += parseInt(hex.slice(i * 2, i * 2 + 2), 16) * n;
    all += n;
  }
  if (all <= 0) return null;
  return `rgba(${rgb.map((v) => Math.round(v / all)).join(',')},0.6)`;
}
/** The wilderness density as a picture over the climate grid (for a world without provinces yet). */
export function drawDensity(s: SimState, e: Env, which: string): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = e.w;
  cv.height = e.h;
  const g = cv.getContext('2d')!;
  const img = g.createImageData(e.w, e.h);
  const maps = which === 'total' ? Object.values(s.density ?? {}) : s.density?.[which] ? [s.density[which]] : [];
  const ramp = [[255, 238, 150], [250, 160, 60], [220, 60, 50], [110, 20, 90]];
  for (let k = 0; k < e.n; k++) {
    let v = 0;
    for (const D of maps) v += D[k];
    const per = (v / e.cellArea) * SQ_KM_PER_SQ_MI;
    if (per < DENSITY_FLOOR) continue;
    // Log scale from DENSITY_FLOOR to DENSITY_TOP people per sq mi.
    const t = Math.max(0, Math.min(0.999, Math.log(per / DENSITY_FLOOR) / Math.log(DENSITY_TOP / DENSITY_FLOOR)));
    const sc = t * (ramp.length - 1);
    const i = Math.floor(sc);
    const f = sc - i;
    const c = ramp[i].map((x, q) => x + (ramp[i + 1][q] - x) * f);
    img.data.set([c[0], c[1], c[2], Math.round(110 + 130 * t)], k * 4);
  }
  g.putImageData(img, 0, 0);
  return cv;
}
