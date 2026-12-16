import type { Library, Race, Species } from '../core/library';
import { ZONE_INFO } from '../core/climate';
import { altPos, rainPos, readRange } from '../core/habitat';
import { provinceLiving } from './attraction';
import type { Env } from './env';
import type { ProvIndex } from './land';
import type { SimState } from './state';

/**
 * Sub-races (REDESIGN.md, "Races, sub-races and the god's hand", step 3).
 *
 * Each province is a kind of country: its climate zone (the 14 of the climate) and its altitude
 * band (lowland, highland, mountain). A race has a home country: for a race of the Library, where
 * most of its people first lived; for a sub-race, the country it grew up in.
 *
 * Where a group of a race lives in another kind of country (a run of neighbouring provinces of
 * that kind) and holds it for about five generations, the part of it living apart from its kin
 * grows apart into that country's sub-race: a new race of the same species in the world's Library,
 * its home that country. Contact is judged province by province: a province bordering its race's
 * people in other country stays in daily contact and keeps its race (the meeting zone, where
 * sub-races blend back, step 4); provinces further in live apart. If the race already has a
 * sub-race for that country, the group becomes that one. A group in a country an ancestor of its
 * race calls home goes back to being that ancestor. A small group hugging its kin never changes.
 */

/** Generations a group must hold a country, cut off, to grow apart; and a generation, as a share of the race's lifespan (at least 15 years). */
export const SUBRACE_GENERATIONS = 5;
const GENERATION_SHARE = 0.35;
/** People a group needs to grow apart; a province counts with at least this many of the race. */
const GROUP_MIN = 200;
const PROVINCE_MIN = 10;

export const BAND_NAMES = ['Lowland', 'Highland', 'Mountain'];
/** Short names of the climate zones, for sub-race names. */
const ZONE_WORDS = ['Rainforest', 'Monsoon', 'Savanna', 'Desert', 'Cold Desert', 'Steppe', 'Cold Steppe', 'Mediterranean', 'Subtropical', 'Oceanic', 'Continental', 'Boreal', 'Tundra', 'Ice'];

/** The altitude band of a mountain zone (0 lowland, 1–2 foothills and highlands, 3–4 high mountains and peaks). */
export const bandOf = (mz: number) => (mz <= 0 ? 0 : mz <= 2 ? 1 : 2);
export const countryKey = (zone: number, band: number) => `${zone}|${band}`;
const keyParts = (key: string) => key.split('|').map(Number) as [number, number];

/** Each province's kind of country (its most common climate zone and altitude band), worked out once. */
const countries = new WeakMap<ProvIndex, string[]>();
export function provinceCountries(env: Env): string[] {
  const P = env.prov;
  const hit = countries.get(P);
  if (hit) return hit;
  const out: string[] = [];
  for (let p = 0; p < P.count; p++) {
    const zc = new Map<number, number>();
    const bc = [0, 0, 0];
    for (let q = P.start[p]; q < P.start[p + 1]; q++) {
      const k = P.cells[q];
      if (!env.land[k]) continue;
      const z = env.zone?.[k] ?? -1;
      if (z >= 0) zc.set(z, (zc.get(z) ?? 0) + 1);
      bc[bandOf(env.mzone[k])]++;
    }
    const zone = [...zc.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? -1;
    const band = bc.indexOf(Math.max(...bc));
    out.push(zone < 0 ? '' : countryKey(zone, band));
  }
  countries.set(P, out);
  return out;
}

/** A race and its species, by id. */
function find(lib: Library, id: string): { sp: Species; race: Race } | null {
  for (const sp of lib.species) {
    const race = sp.races.find((r) => r.id === id);
    if (race) return { sp, race };
  }
  return null;
}
/** The races a race grew from, nearest first. */
function ancestors(lib: Library, race: Race): Race[] {
  const out: Race[] = [];
  let r: Race | undefined = race;
  for (let i = 0; i < 20 && r?.origin; i++) {
    r = find(lib, r.origin.parent)?.race;
    if (r) out.push(r);
  }
  return out;
}
/** A race's home country (a sub-race's own; a Library race's where most of its people first lived). */
export function homeOf(sim: SimState, race: Race): string {
  return race.origin ? countryKey(race.origin.zone, race.origin.band) : sim.raceHome?.[race.id] ?? '';
}

/** A sub-race's name: its country's word and its first ancestor's name (the author can rename it). */
function subraceName(lib: Library, root: Race, zone: number, band: number): string {
  const word = band > 0 ? BAND_NAMES[band] : ZONE_WORDS[zone] ?? ZONE_INFO[zone]?.name ?? 'New';
  const taken = new Set(lib.species.flatMap((s) => s.races.map((r) => r.name.toLowerCase())));
  let name = `${word} ${root.name}`;
  if (taken.has(name.toLowerCase())) name = `${word} ${root.name} (${ZONE_WORDS[zone] ?? 'other'})`;
  for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${word} ${root.name} ${n}`;
  return name;
}

/**
 * The race a group of `race` becomes in a country: an ancestor whose home it is, a sub-race the race
 * already has there, or a new sub-race (made now, in the Library, its habitat that country's).
 */
export function subraceFor(sim: SimState, env: Env, lib: Library, raceId: string, key: string, cells: ArrayLike<number> = []): Race | null {
  const f = find(lib, raceId);
  if (!f) return null;
  const { sp, race } = f;
  if (homeOf(sim, race) === key) return race;
  const back = ancestors(lib, race).find((a) => homeOf(sim, a) === key);
  if (back) return back;
  const [zone, band] = keyParts(key);
  const have = sp.races.find((r) => r.origin?.parent === race.id && r.origin.zone === zone && r.origin.band === band);
  if (have) return have;
  const root = [race, ...ancestors(lib, race)].pop()!;
  const copy: Race = JSON.parse(JSON.stringify(race));
  let id = `${root.id}~${zone}-${band}`;
  for (let n = 2; sp.races.some((r) => r.id === id); n++) id = `${root.id}~${zone}-${band}-${n}`;
  const year = Math.floor(sim.day / 360) + 1;
  const name = subraceName(lib, root, zone, band);
  const sub: Race = {
    ...copy,
    id,
    name,
    notes: `Grew apart from the ${race.name} living in ${band > 0 ? `${BAND_NAMES[band].toLowerCase()} ` : ''}${(ZONE_INFO[zone]?.name ?? 'other').toLowerCase()} country, in year ${year}.${copy.notes ? `\n${copy.notes}` : ''}`,
    origin: { parent: race.id, zone, band, year },
  };
  // Its habitat: the country it grew up in.
  const lv = cells.length ? provinceLiving(env, cells) : null;
  if (lv) {
    const range = (key: 'temp' | 'rain' | 'alt', lo: number, hi: number, out: number) => readRange({ min: lo - out, lo, hi, max: hi + out }, key)!;
    sub.living = {
      ...sub.living,
      ranges: {
        temp: range('temp', Math.round(lv.cold - 2), Math.round(lv.hot + 2), 6),
        rain: range('rain', Math.max(0, rainPos(Math.min(lv.wetSeason, lv.drySeason)) - 0.25), rainPos(Math.max(lv.wetSeason, lv.drySeason)) + 0.25, 1),
        alt: range('alt', Math.max(0, altPos(lv.heightKm) - 0.5), altPos(lv.heightKm) + 0.5, 1),
      },
    };
  }
  sp.races.push(sub);
  return sub;
}

/** Turn a race's people in some provinces into another race's: the families in the wild, the wild folk's make-up, towns and tribes. */
export function convertPeople(sim: SimState, env: Env, from: string, to: string, provs: Set<number>): number {
  const P = env.prov;
  let moved = 0;
  const D = sim.density?.[from];
  if (D) {
    const T = (sim.density![to] ??= new Float32Array(env.n));
    for (const p of provs) {
      for (let q = P.start[p]; q < P.start[p + 1]; q++) {
        const k = P.cells[q];
        if (D[k] <= 0) continue;
        T[k] += D[k];
        moved += D[k];
        D[k] = 0;
      }
    }
  }
  for (const p of provs) for (const q of sim.country?.[String(P.ids[p])] ?? []) if (q.race === from) q.race = to;
  const inProv = (x: number, y: number) => {
    const i = Math.round((x - env.x0) / env.step);
    const j = Math.round((y - env.y0) / env.step);
    const k = j >= 0 && j < env.h ? j * env.w + ((i % env.w) + env.w) % env.w : -1;
    return k >= 0 && provs.has(P.of[k]);
  };
  for (const st of sim.settlements) {
    if (st.ruined || st.layer || st.race !== from || !inProv(st.x, st.y)) continue;
    st.race = to;
    for (const q of st.pops ?? []) if (q.race === from) q.race = to;
    moved += st.pop;
  }
  for (const t of sim.tribes) {
    if (t.race !== from || !inProv(t.x, t.y)) continue;
    t.race = to;
    for (const q of t.pops ?? []) if (q.race === from) q.race = to;
    moved += t.pop;
  }
  return moved;
}

/** The people of each race by province: families in the wild, towns and tribes. */
export function peopleByRace(sim: SimState, env: Env): Map<string, Float64Array> {
  const P = env.prov;
  const byRace = new Map<string, Float64Array>();
  const add = (race: string, p: number, n: number) => {
    if (p < 0 || n <= 0) return;
    let a = byRace.get(race);
    if (!a) byRace.set(race, (a = new Float64Array(P.count)));
    a[p] += n;
  };
  for (const [race, D] of Object.entries(sim.density ?? {})) for (let k = 0; k < D.length; k++) if (D[k] > 0) add(race, P.of[k], D[k]);
  const provAt = (x: number, y: number) => {
    const i = Math.round((x - env.x0) / env.step);
    const j = Math.round((y - env.y0) / env.step);
    return j >= 0 && j < env.h ? P.of[j * env.w + ((i % env.w) + env.w) % env.w] : -1;
  };
  for (const st of sim.settlements) if (!st.ruined && !st.layer) add(st.race, provAt(st.x, st.y), st.pop);
  for (const t of sim.tribes) add(t.race, provAt(t.x, t.y), t.pop);
  return byRace;
}

/** Generations sub-races must live mixed in a province before they blend back; a race needs this share of its species' people there (and at least PROVINCE_MIN) to count as mixing. */
export const BLEND_GENERATIONS = 3;
const MIX_SHARE = 0.15;

/** The nearest race two races both grew from (one of them, if one grew from the other); null if none (two races of the Library). */
export function commonRace(lib: Library, a: string, b: string): Race | null {
  const fa = find(lib, a)?.race;
  const fb = find(lib, b)?.race;
  if (!fa || !fb) return null;
  const lineA = [fa, ...ancestors(lib, fa)];
  const idsB = new Set([fb, ...ancestors(lib, fb)].map((r) => r.id));
  return lineA.find((r) => idsB.has(r.id)) ?? null;
}

/**
 * Sub-races blending back (REDESIGN.md, "Races, sub-races and the god's hand", step 4): where
 * sub-races of one species live mixed in a province (each at least 15% of its species' people
 * there), year after year, about three generations on they blend into the nearest race they all
 * grew from (Highland Humans and Humans make Humans; two sub-races of Humans make Humans). Races
 * of the Library with no common ancestor never blend, nor do different species.
 */
export function blendYear(sim: SimState, env: Env, lib: Library, log: (text: string, x?: number, y?: number) => void): { into: string; from: string[]; p: number }[] {
  const P = env.prov;
  if (!P?.real) return [];
  const byRace = peopleByRace(sim, env);
  const years = (sim.blendYears ??= {});
  const seen = new Set<string>();
  const out: { into: string; from: string[]; p: number }[] = [];
  const speciesOf = new Map<string, string>();
  for (const sp of lib.species) for (const r of sp.races) speciesOf.set(r.id, sp.id);
  for (let p = 0; p < P.count; p++) {
    // The races of each species here.
    const bySp = new Map<string, [string, number][]>();
    for (const [race, a] of byRace) {
      if (a[p] < PROVINCE_MIN) continue;
      const sp = speciesOf.get(race);
      if (!sp) continue;
      (bySp.get(sp) ?? bySp.set(sp, []).get(sp)!).push([race, a[p]]);
    }
    for (const [sp, races] of bySp) {
      if (races.length < 2) continue;
      const all = races.reduce((n, [, v]) => n + v, 0);
      const mixing = races.filter(([, v]) => v >= all * MIX_SHARE).map(([r]) => r);
      if (mixing.length < 2) continue;
      // The race they all grew from (none: they don't blend).
      let into: Race | null = find(lib, mixing[0])?.race ?? null;
      for (const r of mixing.slice(1)) into = into ? commonRace(lib, into.id, r) : null;
      if (!into) continue;
      const key = `${sp}|${P.ids[p]}`;
      seen.add(key);
      years[key] = (years[key] ?? 0) + 1;
      const gen = Math.max(15, (into.lifespan ?? 70) * GENERATION_SHARE);
      if (years[key] < BLEND_GENERATIONS * gen) continue;
      const from = mixing.filter((r) => r !== into!.id);
      for (const r of from) convertPeople(sim, env, r, into.id, new Set([p]));
      delete years[key];
      out.push({ into: into.id, from, p });
      const names = from.map((r) => `the ${find(lib, r)?.race.name ?? r}`);
      log(`${names.join(' and ')} ${mixing.includes(into.id) ? `and the ${into.name} ` : ''}have lived mixed for generations: they are all ${into.name} now.`, P.x[p], P.y[p]);
    }
  }
  for (const key of Object.keys(years)) if (!seen.has(key)) delete years[key];
  return out;
}

/**
 * Once a year: each race's groups living in another kind of country than its home, cut off from
 * their kin, count the years; a group holding on there about five generations grows apart into
 * that country's sub-race (or goes back to an ancestor whose home it is). Returns what happened.
 */
export function subracesYear(sim: SimState, env: Env, lib: Library, log: (text: string, x?: number, y?: number) => void): { from: string; to: string; people: number }[] {
  const P = env.prov;
  if (!P?.real) return [];
  const country = provinceCountries(env);
  const done: { from: string; to: string; people: number }[] = [];
  const byRace = peopleByRace(sim, env);
  const home = (sim.raceHome ??= {});
  const years = (sim.subraceYears ??= {});
  const seen = new Set<string>();
  for (const [raceId, people] of byRace) {
    const f = find(lib, raceId);
    if (!f) continue;
    // A Library race's home: where most of its people live when first seen.
    if (!f.race.origin && !home[raceId]) {
      const by = new Map<string, number>();
      for (let p = 0; p < P.count; p++) if (people[p] > 0 && country[p]) by.set(country[p], (by.get(country[p]) ?? 0) + people[p]);
      const top = [...by.entries()].sort((a, b) => b[1] - a[1])[0];
      if (top) home[raceId] = top[0];
    }
    const own = homeOf(sim, f.race);
    if (!own) continue;
    const gen = Math.max(15, (f.race.lifespan ?? 70) * GENERATION_SHARE);
    const need = SUBRACE_GENERATIONS * gen;
    // Groups: runs of neighbouring provinces of one kind of country, not its home, with its people.
    const group = new Int32Array(P.count).fill(-1);
    let g = 0;
    for (let p = 0; p < P.count; p++) {
      if (group[p] >= 0 || people[p] < PROVINCE_MIN || !country[p] || country[p] === own) continue;
      const members: number[] = [];
      const stack = [p];
      group[p] = g;
      while (stack.length) {
        const u = stack.pop()!;
        members.push(u);
        for (let i = P.nbStart[u]; i < P.nbStart[u + 1]; i++) {
          const v = P.nb[i];
          if (group[v] < 0 && people[v] >= PROVINCE_MIN && country[v] === country[p]) {
            group[v] = g;
            stack.push(v);
          }
        }
      }
      g++;
      // Those living apart: provinces of the group not bordering its race's people in other country.
      const apart = members.filter((u) => {
        for (let i = P.nbStart[u]; i < P.nbStart[u + 1]; i++) {
          const v = P.nb[i];
          if (group[v] !== group[p] && people[v] >= PROVINCE_MIN) return false;
        }
        return true;
      });
      const pop = apart.reduce((a, q) => a + people[q], 0);
      if (pop < GROUP_MIN) continue;
      let held = 0;
      for (const u of apart) {
        const key = `${raceId}|${P.ids[u]}`;
        seen.add(key);
        years[key] = (years[key] ?? 0) + 1;
        held += years[key] * people[u];
      }
      if (held / pop < need) continue;
      // Grown apart: that country's sub-race (or an ancestor's home).
      const cells: number[] = [];
      for (const u of apart) for (let q = P.start[u]; q < P.start[u + 1]; q++) if (env.land[P.cells[q]]) cells.push(P.cells[q]);
      const to = subraceFor(sim, env, lib, raceId, country[p], cells);
      if (!to || to.id === raceId) continue;
      const moved = convertPeople(sim, env, raceId, to.id, new Set(apart));
      for (const u of apart) delete years[`${raceId}|${P.ids[u]}`];
      done.push({ from: raceId, to: to.id, people: moved });
      const big = apart.reduce((a, b) => (people[b] > people[a] ? b : a));
      log(`The ${f.race.name} living in ${(to.origin ? `${BAND_NAMES[to.origin.band].toLowerCase()} ${(ZONE_INFO[to.origin.zone]?.name ?? '').toLowerCase()}` : 'that')} country have grown apart over ${Math.round(held / pop)} years: they are the ${to.name} now.`, P.x[big], P.y[big]);
    }
  }
  for (const key of Object.keys(years)) if (!seen.has(key)) delete years[key];
  return done;
}
