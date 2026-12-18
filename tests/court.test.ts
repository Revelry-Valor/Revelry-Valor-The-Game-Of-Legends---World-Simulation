import { beforeAll, describe, expect, it } from 'vitest';
import { computeClimate } from '../src/core/climate';
import { countiesOf } from '../src/core/counties';
import { brushDefaults, type BrushId, type Stroke, type Surface } from '../src/core/paint';
import { generateProvinces, PROVINCE_DEFAULTS, type ProvinceMap } from '../src/core/provinces';
import { defaultSettings } from '../src/core/settings';
import { defaultLibrary } from '../src/core/libstore';
import type { Library } from '../src/core/library';
import { buildEnv, type Env } from '../src/sim/env';
import { addDawnCity, newSim } from '../src/sim/sim';
import { bindProvinces, setHolder } from '../src/sim/land';
import { chainOf, courtYear, NATURES, PATRON_SHARE, payWorks, RATE_MAX, RATE_MIN, rateOf, setLord, type CourtContext } from '../src/sim/court';
import { payFrom } from '../src/sim/ways';
import { countryFaithYear, countryYear, FAITH_PULL, paintCountry, sharesOf } from '../src/sim/pops';
import { chronicle, chronicleText, countyStory, EVENTS_KEEP, isMajor, keepEvents, kindOf, lordStory, settlementStory, tagEvent } from '../src/sim/chronicle';
import { countyAt } from '../src/core/counties';
import { chanceOf, type TechContext } from '../src/sim/tech';
import { countyKey } from '../src/sim/ledger';
import { baseWorth } from '../src/sim/trade';
import type { Clan, Economy, Settlement, SimEvent, SimState } from '../src/sim/state';

const settings = defaultSettings({ widthKm: 3000, heightKm: 2000, northLatitude: 45, seed: 12 });
const surface: Surface = { strokes: [], nextId: 1 };
const add = (brush: BrushId, pts: number[], o: Partial<Stroke> = {}) => surface.strokes.push({ ...brushDefaults(brush), id: surface.nextId++, pts, roughness: 0.2, ...o } as Stroke);
add('land', [1500, 1000], { size: 2200, roughness: 0.1 });
let pm: ProvinceMap;
let env: Env;
let lib: Library;
beforeAll(() => {
  const cl = computeClimate(surface, settings);
  pm = generateProvinces(surface, settings, cl, { sizeMi: PROVINCE_DEFAULTS.sizeMi, seaFactor: PROVINCE_DEFAULTS.seaFactor });
  lib = defaultLibrary();
  env = buildEnv(cl, lib, surface, pm);
}, 180000);

const econ = (made: Record<string, number>): Economy => ({ stores: { grain: 5000 }, jobs: {}, made, crop: 0, cropId: '', harvest: null, comfort: 1, rates: {}, scan: { day: 0, pop: 300, tier: 0, techs: 0, besieged: false } });

/** A feudal realm with a town in the first county of each of `n` provinces near the middle (the first its capital), and a second town in the capital's county. */
function realm(n: number, gov = 'feudal-kingdom') {
  const cm = countiesOf(pm);
  const sim = newSim(env, 3);
  bindProvinces(sim, env);
  const provs = [...new Set(cm.counties.filter((c) => c.spots.length >= 4).map((c) => c.province))]
    .sort((a, b) => Math.hypot(env.prov.x[a] - 1500, env.prov.y[a] - 1000) - Math.hypot(env.prov.x[b] - 1500, env.prov.y[b] - 1000))
    .slice(0, n);
  const human = lib.species.find((s) => s.name === 'Human')!.races[0].id;
  const first = cm.counties[cm.byProvince[provs[0]].find((ci) => cm.counties[ci].spots.length >= 4)!];
  const cap = addDawnCity(sim, env, lib, human, first.spots[0], first.spots[1], 2000)!;
  cap.economy = econ({ grain: 100 });
  const clan = sim.clans.find((q) => q.id === cap.clan)!;
  clan.realm = { gov, since: 0, capital: cap.id, centralization: 0.5, ruler: { name: 'Aldric', house: 'Aldric', female: false, born: -30 * 360, since: 0 }, reigns: 1, family: [{ name: 'Beren', house: 'Aldric', female: false, born: -20 * 360 }] };
  const towns: Settlement[] = [cap];
  const mk = (x: number, y: number, name: string, pop: number) => {
    const st: Settlement = { ...cap, id: sim.nextId++, name, kind: 'village', holyTo: [], x, y, pop, economy: econ({ grain: 20 }) };
    sim.settlements.push(st);
    towns.push(st);
    return st;
  };
  mk(first.spots[2], first.spots[3], 'Hamlet', 200);
  provs.forEach((p, i) => {
    setHolder(sim, env, p, clan.id);
    if (i === 0) return;
    const c = cm.counties[cm.byProvince[p].find((ci) => cm.counties[ci].spots.length >= 4)!];
    mk(c.spots[0], c.spots[1], `Town${i}`, 500 + i);
  });
  return { sim, clan, cap, towns, provs, cm };
}

const ctx = (sim: SimState, log: string[], o: Partial<CourtContext> = {}): CourtContext => {
  let k = 0;
  const food = env.resInfo.find((r) => r.food)!.id;
  const rich = env.resInfo.find((r) => !r.food)!.id;
  return {
    sim,
    env,
    lib,
    rand: () => 0.5,
    name: () => `Name${k++}`,
    lifespan: () => 70,
    log: (t) => log.push(t),
    best: (_st, match) => ({ id: match({ food: true } as never) ? food : rich, v: 1 }),
    ...o,
  };
};

describe('lords and the court (stage 3)', () => {
  it('builds the chain of land: the ruler keeps the capital’s province, lords for the rest, a holder for a second town', () => {
    const { sim, clan, cap, towns, provs } = realm(3);
    const log: string[] = [];
    courtYear(ctx(sim, log));
    const t = sim.titles!;
    expect(t[`p:${pm.provinces[provs[0]].id}`].holder).toBe(-1);
    for (const p of provs.slice(1)) expect(t[`p:${pm.provinces[p].id}`].holder).toBeGreaterThanOrEqual(0);
    // The capital's county is the ruler's (its seat); the second town there has a holder of its own.
    const hamlet = towns.find((q) => q.name === 'Hamlet')!;
    expect(t[`t:${hamlet.id}`].holder).toBeGreaterThanOrEqual(0);
    expect(Object.entries(t).find(([k, q]) => k.startsWith('c:') && q.seat === cap.id)![1].holder).toBe(-1);
    // At the start, the family first: the ruler's kin holds a province.
    expect(sim.lords!.some((l) => l.name === 'Beren' && l.house === 'Aldric')).toBe(true);
    expect(log.some((x) => /has given out the land of the realm/.test(x))).toBe(true);
    // The chain above the second town reaches the ruler.
    const chain = chainOf(sim, lib, hamlet);
    expect(chain[0].title).toMatch(/^(Knight|Dame) /);
    expect(chain[chain.length - 1].title).toBe('King Aldric');
    // The same land next year: the same lords.
    const before = JSON.stringify(sim.titles);
    courtYear(ctx(sim, log));
    expect(JSON.stringify(sim.titles)).toBe(before);
    void clan;
  });

  it('has great lords once a realm has six provinces, each over the provinces nearest them', () => {
    const { sim, provs } = realm(11);
    courtYear(ctx(sim, []));
    const duchies = Object.keys(sim.titles!).filter((k) => k.startsWith('d:'));
    expect(duchies.length).toBe(2);
    const under = provs.map((p) => sim.titles![`p:${pm.provinces[p].id}`].liege);
    expect(under.filter((l) => l === '').length).toBeGreaterThan(0);
    expect(under.filter((l) => l.startsWith('d:')).length).toBeGreaterThan(0);
  });

  it('taxes up the chain: people pay their holder, each holder their liege’s rate, the rest to the ruler', () => {
    const { sim, clan, towns } = realm(2);
    courtYear(ctx(sim, []));
    const town = towns.find((q) => q.name === 'Town1')!;
    const holder = sim.lords!.find((l) => l.id === sim.titles![Object.keys(sim.titles!).find((k) => k.startsWith('c:') && sim.titles![k].seat === town.id)!].holder)!;
    const worth = 20 * 12 * baseWorth(env, 'grain');
    expect(holder.income).toBeCloseTo(worth * holder.rate, 3);
    expect(holder.paid).toBeCloseTo(holder.income! * RATE_MIN, 3);
    expect(clan.realm!.taxed!).toBeGreaterThan(0);
    expect(town.economy!.wealth!).toBeCloseTo(-worth * holder.rate, 3);
  });

  it('gives conquered land to the general who took it', () => {
    const { sim, provs } = realm(2);
    courtYear(ctx(sim, []));
    // Another realm takes the second province.
    const other = { ...sim.clans[0], id: 99, name: 'Foe' } as Clan;
    other.realm = { gov: 'feudal-kingdom', since: 0, capital: -1, centralization: 0.5, ruler: { name: 'Gorm', house: 'Gorm', female: false, born: -30 * 360, since: 0 }, reigns: 1, heroes: [{ name: 'Hald Ironside', kind: 'general', power: 3, born: -25 * 360, deeds: 2, female: false }] };
    sim.clans.push(other);
    // Its army in the field, by the land it took, led by another general.
    sim.armies = [{ clan: 99, x: env.prov.x[provs[1]], y: env.prov.y[provs[1]], heroes: [{ name: 'Sigrun Bold', kind: 'general', power: 4, born: -30 * 360, deeds: 5, female: true }] } as never];
    setHolder(sim, env, provs[1], 99);
    const log: string[] = [];
    courtYear(ctx(sim, log));
    const t = sim.titles![`p:${pm.provinces[provs[1]].id}`];
    expect(t.clan).toBe(99);
    const lord = sim.lords!.find((l) => l.id === t.holder)!;
    expect(lord.name).toBe('Sigrun Bold');
    expect(lord.general).toBe(true);
    expect(log.some((x) => /for taking it/.test(x))).toBe(true);
  });

  it('passes a dead lord’s land to their heir where land is handed down, else back to their liege', () => {
    for (const [gov, heir] of [['feudal-kingdom', true], ['empire', false]] as const) {
      const { sim, provs } = realm(2, gov);
      courtYear(ctx(sim, []));
      const key = `p:${pm.provinces[provs[1]].id}`;
      const old = sim.lords!.find((l) => l.id === sim.titles![key].holder)!;
      old.born = -200 * 360;
      courtYear(ctx(sim, [], { rand: () => 0.3 }));
      const now = sim.lords!.find((l) => l.id === sim.titles![key].holder)!;
      expect(now.id).not.toBe(old.id);
      expect(now.house === old.house).toBe(heir);
    }
  });

  it('gives orders by a lord’s nature: the greedy work the richest good, the careful grow food when short', () => {
    const { sim, towns } = realm(2);
    courtYear(ctx(sim, []));
    const town = towns.find((q) => q.name === 'Town1')!;
    const key = Object.keys(sim.titles!).find((k) => k.startsWith('c:') && sim.titles![k].seat === town.id)!;
    const lord = sim.lords!.find((l) => l.id === sim.titles![key].holder)!;
    const log: string[] = [];
    setLord(sim, lord.id, { nature: 'greedy' });
    courtYear(ctx(sim, log));
    expect(town.economy!.order).toBe(env.resInfo.find((r) => !r.food)!.id);
    expect(log.some((x) => /has ordered Town1 to work/.test(x))).toBe(true);
    // Besides its county's role, never in its place.
    expect(town.economy!.focus).toBeUndefined();
    // The order stands: kept to, not given again, the next year.
    const n = log.length;
    courtYear(ctx(sim, log));
    expect(town.economy!.order).toBe(env.resInfo.find((r) => !r.food)!.id);
    expect(log.slice(n).some((x) => /has ordered/.test(x))).toBe(false);
    setLord(sim, lord.id, { nature: 'cautious' });
    town.fed = 0.8;
    courtYear(ctx(sim, log));
    expect(town.economy!.order).toBe('food');
    expect(log.some((x) => /has ordered Town1 to grow more food/.test(x))).toBe(true);
    // A lord who gives no orders: the settlement's own again.
    setLord(sim, lord.id, { nature: 'pious' });
    courtYear(ctx(sim, log));
    expect(town.economy!.order).toBeUndefined();
  });

  it('sets rates by nature within a tenth and three fifths, and lets the author set a lord by hand', () => {
    for (const n of Object.keys(NATURES)) {
      expect(rateOf(n)).toBeGreaterThanOrEqual(RATE_MIN);
      expect(rateOf(n, 0.05)).toBeLessThanOrEqual(RATE_MAX);
    }
    expect(rateOf('cruel')).toBeGreaterThan(rateOf('generous'));
    const { sim, provs } = realm(2);
    courtYear(ctx(sim, []));
    const lord = sim.lords!.find((l) => l.id === sim.titles![`p:${pm.provinces[provs[1]].id}`].holder)!;
    setLord(sim, lord.id, { rate: 0.9, kept: true });
    expect(lord.rate).toBe(RATE_MAX);
    // Kept: never dies.
    lord.born = -500 * 360;
    courtYear(ctx(sim, [], { rand: () => 0 }));
    expect(sim.lords!.some((l) => l.id === lord.id)).toBe(true);
    void countyKey;
  });

  it('takes no tax from a town under siege', () => {
    const { sim, towns } = realm(2);
    const town = towns.find((q) => q.name === 'Town1')!;
    town.besieged = { by: 1, since: 0 };
    courtYear(ctx(sim, []));
    const key = Object.keys(sim.titles!).find((k) => k.startsWith('c:') && sim.titles![k].seat === town.id)!;
    expect(sim.lords!.find((l) => l.id === sim.titles![key].holder)!.income).toBe(0);
    expect(town.economy!.wealth ?? 0).toBe(0);
  });

  it('has lords who value learning keep scholars at their seat, paid from their wealth', () => {
    const { sim, towns, cap, clan } = realm(2);
    courtYear(ctx(sim, []));
    const town = towns.find((q) => q.name === 'Town1')!;
    const key = Object.keys(sim.titles!).find((k) => k.startsWith('c:') && sim.titles![k].seat === town.id)!;
    const lord = sim.lords!.find((l) => l.id === sim.titles![key].holder)!;
    setLord(sim, lord.id, { nature: 'idle' });
    lord.wealth = 100;
    town.patron = undefined;
    courtYear(ctx(sim, []));
    expect(town.patron).toBeUndefined();
    setLord(sim, lord.id, { nature: 'pious' });
    const w = (lord.wealth = 100);
    courtYear(ctx(sim, []));
    const kept = town.patron as Settlement['patron'];
    expect(kept?.by).toBe(lord.id);
    // Still kept when the next year's learning comes round.
    expect(kept!.until).toBeGreaterThan(sim.day + 360);
    // A tenth of what they had (after the year's taxes came in and went up).
    expect(lord.spent).toBeCloseTo((w + lord.income! - lord.paid!) * PATRON_SHARE, 3);
    // The crown keeps scholars at the capital.
    clan.realm!.treasury = 500;
    courtYear(ctx(sim, []));
    expect(cap.patron?.by).toBe(-1);
  });

  it('learns half as fast again with a patron’s scholars, and counts the county’s settlements as kin teachers', () => {
    const { sim, towns } = realm(2);
    const [a, b] = towns;
    const t = lib.techs.find((q) => !q.start && !q.resources.length && !q.places.length)!;
    const holder = (st: Settlement) => ({ kind: 'settlement', id: st.id, name: st.name, race: st.race, x: st.x, y: st.y, pop: st.pop, techs: [] as string[], st, clan: st.clan, culture: st.culture });
    const h = holder(a);
    const teacher = { ...holder(b), clan: 77, culture: 'other', techs: [t.id] };
    const tc = (o: Partial<TechContext>): TechContext => ({ sim, env, lib, intelligence: () => 10, cellsNear: () => [], dist: () => 10, rand: () => 0.5, log: () => {}, ...o });
    const plain = chanceOf(tc({}), t, h as never, [teacher as never]);
    expect(plain.learn).toBeGreaterThan(0);
    const backed = chanceOf(tc({ patron: () => 1.5 }), t, h as never, [teacher as never]);
    expect(backed.learn).toBeCloseTo(plain.learn * 1.5, 6);
    expect(backed.discover).toBeCloseTo(plain.discover * 1.5, 6);
    // A stranger of another clan and culture, but of the same county: a kin teacher.
    const kin = chanceOf(tc({ countyOf: () => 4 }), t, h as never, [teacher as never]);
    expect(kin.learn).toBeGreaterThan(plain.learn);
  });

  it('builds a county’s works from all its settlements’ stores, its lord paying them, the crown for royal roads', () => {
    const { sim, towns, clan } = realm(2);
    courtYear(ctx(sim, []));
    const [builder, other] = [towns.find((q) => q.name === 'Town1')!, towns[0]];
    const stone = env.resInfo.find((r) => r.category === 'Stone')!.id;
    builder.economy!.stores = { [stone]: 2 };
    other.economy!.stores = { [stone]: 40 };
    // Not enough between them (the other gives at most half of what it keeps).
    expect(payFrom(env, builder, [other], { stone: 30 })).toBeNull();
    expect(other.economy!.stores[stone]).toBe(40);
    const taken = payFrom(env, builder, [other], { stone: 12 })!;
    expect(taken.get(builder)![stone]).toBe(2);
    expect(taken.get(other)![stone]).toBe(10);
    expect(other.economy!.stores[stone]).toBe(30);
    const key = Object.keys(sim.titles!).find((k) => k.startsWith('c:') && sim.titles![k].seat === builder.id)!;
    const lord = sim.lords!.find((l) => l.id === sim.titles![key].holder)!;
    const w0 = lord.wealth;
    const o0 = other.economy!.wealth ?? 0;
    payWorks(sim, env, builder, taken, false);
    expect(lord.wealth).toBeCloseTo(w0 - 12 * baseWorth(env, stone), 6);
    expect(other.economy!.wealth!).toBeCloseTo(o0 + 10 * baseWorth(env, stone), 6);
    const t0 = clan.realm!.treasury ?? 0;
    payWorks(sim, env, builder, taken, true);
    expect(clan.realm!.treasury!).toBeCloseTo(t0 - 12 * baseWorth(env, stone), 6);
    expect(lord.wealth).toBeCloseTo(w0 - 12 * baseWorth(env, stone), 6);
  });
});

describe('the chronicle (stage 5)', () => {
  it('tells the kind of an event, and whether it is major', () => {
    expect(kindOf('The Foe laid siege to Ford (the War of the Ford).')).toBe('war');
    expect(kindOf('Count Aldo has granted the county of Ford to Beren of the house of Aldric (a favourite).')).toBe('court');
    expect(kindOf('Ford discovered Writing, the first in the world.')).toBe('learning');
    expect(kindOf('Traders from Ford reached Saltmarsh: amber for copper.')).toBe('trade');
    expect(kindOf('Ford built a bridge on the way to Saltmarsh.')).toBe('ways');
    expect(isMajor('Ford discovered Writing, the first in the world.')).toBe(true);
    expect(isMajor('Baron Pedoma has ordered Pedohil to work silk.')).toBe(false);
    expect(isMajor('The War of Ford’s Conquest has ended. Ford is free.')).toBe(true);
    expect(isMajor('The standing trade between Ford and Saltmarsh has ended.')).toBe(false);
    expect(isMajor('Count Aldo has granted the lordship of Ford to Beren of the house of Aldric (a favourite).')).toBe(false);
    expect(isMajor('King Aldric has granted the duchy of Ford to Beren of the house of Aldric (a favourite).')).toBe(true);
  });

  it('keeps thousands of events, letting the oldest minor ones go first', () => {
    const sim = newSim(env, 1);
    sim.events = [{ day: 0, text: 'old and major', major: true }, ...Array.from({ length: EVENTS_KEEP + 5 }, (_, i) => ({ day: i, text: `minor ${i}` }))];
    keepEvents(sim);
    expect(sim.events.length).toBe(EVENTS_KEEP - 200);
    expect(sim.events[0].text).toBe('old and major');
    expect(sim.events[1].text).toBe('minor 206');
  });

  it('tags events with their county and the realm holding the land, and filters and writes them out', () => {
    const { sim, clan, cap, towns } = realm(2);
    courtYear(ctx(sim, []));
    const town = towns.find((q) => q.name === 'Town1')!;
    const ev = (day: number, text: string, at: Settlement) => {
      const e: SimEvent = { day, text, x: at.x, y: at.y };
      tagEvent(sim, env, e);
      sim.events.push(e);
      return e;
    };
    const e1 = ev(10, `${cap.name} discovered Writing, the first in the world.`, cap);
    ev(400, `Town1 built a bridge on the way to ${cap.name}.`, town);
    ev(800, 'The Foe laid siege to Town1.', town);
    expect(e1.clan).toBe(clan.id);
    expect(e1.county).toBe(countyKey(env, countyAt(pm, cap.x, cap.y)));
    expect(e1.major).toBe(true);
    expect(chronicle(sim, { clan: clan.id }).length).toBe(3);
    expect(chronicle(sim, { county: e1.county }).map((e) => e.text)).toEqual([e1.text]);
    expect(chronicle(sim, { kinds: ['war'] }).length).toBe(1);
    expect(chronicle(sim, { names: ['Town1'] }).length).toBe(2);
    expect(chronicle(sim, { text: 'bridge way' }).length).toBe(1);
    expect(chronicle(sim, { from: 2, to: 2 }).length).toBe(1);
    expect(chronicle(sim, { major: true }).length).toBe(2);
    const text = chronicleText(chronicle(sim, {}), 'The chronicle of the realm', ['A short realm.']);
    expect(text).toContain('# The chronicle of the realm');
    expect(text).toContain('## Year 1');
    expect(text).toContain('## Year 3');
    expect(text).toContain(`- **${e1.text}**`);
  });

  it('tells the story of a settlement, its county and its lord in prose', () => {
    const { sim, cap, towns } = realm(2);
    courtYear(ctx(sim, []));
    const town = towns.find((q) => q.name === 'Town1')!;
    const st = settlementStory(sim, env, lib, town);
    expect(st[0]).toMatch(/^Town1 is a .* of about 501 people \(Human/);
    expect(st.join(' ')).toMatch(/held by (Baron|Baroness|Count|Countess) .*, under King Aldric/);
    expect(st.join(' ')).toMatch(/It lives most by grain/);
    const ci = countyAt(pm, town.x, town.y);
    const cs = countyStory(sim, env, lib, ci);
    expect(cs[0]).toMatch(/^The county of Town1: [0-9,]+ square miles, room for/);
    expect(cs.join(' ')).toContain('Town1 (');
    const key = Object.keys(sim.titles!).find((k) => k.startsWith('c:') && sim.titles![k].seat === town.id)!;
    const lord = sim.lords!.find((l) => l.id === sim.titles![key].holder)!;
    const ls = lordStory(sim, env, lib, lord);
    expect(ls[0]).toContain(`${lord.name} of the house of ${lord.house}`);
    expect(ls.join(' ')).toMatch(/holds .*the county of Town1/);
    expect(ls.join(' ')).toMatch(/answers to (Count |Countess |King Aldric)/);
    void cap;
  });
});

describe('culture, faith and tongue by province (stage 7)', () => {
  /** A land province and a land neighbour, with wild folk of one race in each: the first of culture A, the second of B. */
  const two = () => {
    const sim = newSim(env, 5);
    const P = env.prov;
    let p = -1;
    let q = -1;
    for (let i = 0; i < P.count && p < 0; i++) {
      if (P.kind[i] !== 0) continue;
      for (let j = P.nbStart[i]; j < P.nbStart[i + 1]; j++) if (P.kind[P.nb[j]] === 0) [p, q] = [i, P.nb[j]];
    }
    const race = lib.species.find((s) => s.name === 'Human')!.races[0].id;
    const D = new Float32Array(env.n);
    const fill = (prov: number, n: number) => {
      const cells = [...P.cells.subarray(P.start[prov], P.start[prov + 1])].filter((k) => env.land[k]);
      for (const k of cells) D[k] = n / cells.length;
    };
    fill(p, 150);
    fill(q, 100);
    sim.density = { [race]: D };
    const key = (i: number) => String(P.ids[i]);
    sim.cultures = [{ id: 'A', name: 'Ash', language: 'Ashen' } as never, { id: 'B', name: 'Birch', language: 'Birchen' } as never];
    sim.country = {
      [key(p)]: [{ race, culture: 'A', language: 'Ashen', faith: 'f1', cls: 'commoner', n: 100 }],
      [key(q)]: [{ race, culture: 'B', language: 'Birchen', faith: 'f2', cls: 'commoner', n: 100 }],
    };
    return { sim, p, q, race, key };
  };
  const share = (sim: SimState, k: string, what: 'culture' | 'faith' | 'language', v: string) => sharesOf(sim.country![k], what).find(([x]) => x === v)?.[1] ?? 0;

  it('carries who the wild folk are with the families who move', () => {
    const { sim, p, q, race, key } = two();
    countryYear(sim, env, () => null, new Map([[`${race}|${q}|${p}`, 50]]));
    expect(share(sim, key(p), 'culture', 'B')).toBeCloseTo(50 / 150, 2);
    expect(share(sim, key(p), 'culture', 'A')).toBeCloseTo(100 / 150, 2);
    // Where none moved, the make-up stays.
    expect(share(sim, key(q), 'culture', 'B')).toBeCloseTo(1, 5);
  });

  it('keeps a locked province’s make-up as it is', () => {
    const { sim, p, q, race, key } = two();
    sim.provLock = { [key(p)]: true };
    countryYear(sim, env, () => null, new Map([[`${race}|${q}|${p}`, 50]]));
    expect(share(sim, key(p), 'culture', 'A')).toBeCloseTo(1, 5);
    sim.settlements.push({ id: 900, name: 'Shrine', x: env.prov.x[p], y: env.prov.y[p], pop: 1000, pops: [{ race, culture: 'A', language: 'Ashen', faith: 'f3', cls: 'commoner', n: 1000 }] } as never);
    countryFaithYear(sim, env, () => p);
    expect(share(sim, key(p), 'faith', 'f3')).toBe(0);
  });

  it('draws the wild folk toward their towns’ faiths, by how many the towns hold', () => {
    const { sim, p, race, key } = two();
    sim.settlements.push({ id: 900, name: 'Shrine', x: env.prov.x[p], y: env.prov.y[p], pop: 1000, pops: [{ race, culture: 'A', language: 'Ashen', faith: 'f3', cls: 'commoner', n: 1000 }] } as never);
    countryFaithYear(sim, env, (st) => (st.id === 900 ? p : -1));
    expect(share(sim, key(p), 'faith', 'f3')).toBeCloseTo((FAITH_PULL * 1000) / 1100, 4);
  });

  it('paints a share of a province’s wild folk with a culture (and its tongue), a faith or a tongue', () => {
    const { sim, p, key } = two();
    expect(paintCountry(sim, env, p, 'culture', 'B', 0.5)).toBe(true);
    expect(share(sim, key(p), 'culture', 'B')).toBeCloseTo(0.5, 5);
    expect(share(sim, key(p), 'language', 'Birchen')).toBeCloseTo(0.5, 5);
    paintCountry(sim, env, p, 'faith', 'f9', 1);
    expect(share(sim, key(p), 'faith', 'f9')).toBeCloseTo(1, 5);
    paintCountry(sim, env, p, 'language', 'Ashen', 1);
    expect(share(sim, key(p), 'language', 'Ashen')).toBeCloseTo(1, 5);
    expect(share(sim, key(p), 'culture', 'B')).toBeCloseTo(0.5, 5);
    expect(paintCountry(sim, env, -1 as never, 'faith', 'f9', 1)).toBe(false);
  });
});
