import { countiesOf, countyNear } from '../core/counties';
import type { Library } from '../core/library';
import { countyUse, settlementMakes } from './countyroom';
import type { Env, ResInfo } from './env';
import { holderOf } from './land';
import { countyKey } from './ledger';
import { govOf, rulerTitle } from './nations';
import type { Clan, Lord, Settlement, SimState, Title } from './state';
import { baseWorth } from './trade';

/**
 * Lords and the court (REDESIGN.md, "The county economy", stage 3).
 *
 * A realm's land is held in a chain of titles: the ruler over great lords (duchies, a group of
 * provinces), lords (a province each), county lords (a county each) and holders (a town each). The
 * ruler holds the duchy of the capital directly, each lord holds the seat of the title above, and
 * the rest are granted: at the start to the ruler's family and favourites, conquered land to the
 * generals who took it, new land to favourites. A holder who dies passes their land to their heir
 * where the realm hands land down, else it goes back to their liege, who gives it out again.
 *
 * Once a year each holder takes their rate of what their settlements make (people pay their own
 * holder), and each pays their liege the liege's rate of what they took, up to the ruler's treasury.
 * A lord's nature sets their rate (10%–60%) and what orders they give their county: the greedy and
 * ambitious have it work the richest good its land holds; the careful have it grow more food when short.
 * An order is worked besides the settlement's needs and its county's role, never in their place.
 * Only counties with settlements or farm villages get a county lord; the rest are held by the lord
 * above. Without counties (no province map) there is no court.
 */

/** Each nature: its push on a lord's rate, the orders it gives, and whether it keeps scholars (patronage of learning). */
export const NATURES: Record<string, { label: string; rate: number; orders: 'rich' | 'food' | ''; learning: boolean }> = {
  greedy: { label: 'Greedy', rate: 0.2, orders: 'rich', learning: false },
  ambitious: { label: 'Ambitious', rate: 0.1, orders: 'rich', learning: true },
  industrious: { label: 'Industrious', rate: 0.05, orders: 'rich', learning: true },
  just: { label: 'Just', rate: 0, orders: 'food', learning: true },
  generous: { label: 'Generous', rate: -0.05, orders: 'food', learning: true },
  cautious: { label: 'Cautious', rate: 0, orders: 'food', learning: false },
  pious: { label: 'Pious', rate: 0.05, orders: '', learning: true },
  cruel: { label: 'Cruel', rate: 0.3, orders: '', learning: false },
  idle: { label: 'Idle', rate: 0.02, orders: '', learning: false },
};
/** Share of a patron's wealth spent each year on scholars for their seat (it learns half as fast again for a year). */
export const PATRON_SHARE = 0.1;
/** Wealth a patron needs before they keep scholars. */
const PATRON_MIN = 20;
/** How long scholars stay once paid: a year and a month, so the year's learning (which comes before the court each year) has them. */
const PATRON_DAYS = 390;
export const RATE_MIN = 0.1;
export const RATE_MAX = 0.6;
/** Provinces to a great lord's duchy (a realm needs six before it has any). */
const DUCHY_PROVINCES = 5;

/** Ranks: 1 a town's holder, 2 a county lord, 3 a lord (province), 4 a great lord (duchy), 5 the ruler. */
export const rankOf = (key: string) => (key.startsWith('t:') ? 1 : key.startsWith('c:') ? 2 : key.startsWith('p:') ? 3 : 4);

/** Titles by how the realm holds its land, from a great lord down to a town's holder. */
const TITLES: Record<string, [string, string][]> = {
  'Great lords with vassals (feudal)': [['Knight', 'Dame'], ['Baron', 'Baroness'], ['Count', 'Countess'], ['Duke', 'Duchess']],
  'Appointed governors': [['Reeve', 'Reeve'], ['Prefect', 'Prefect'], ['Governor', 'Governor'], ['Governor-general', 'Governor-general']],
  'The state directly': [['Steward', 'Steward'], ['Magistrate', 'Magistrate'], ['Governor', 'Governor'], ['Viceroy', 'Vicereine']],
  Temples: [['Prior', 'Prioress'], ['Abbot', 'Abbess'], ['Prelate', 'Prelate'], ['Archprelate', 'Archprelate']],
  'Free cities': [['Alderman', 'Alderwoman'], ['Burgomaster', 'Burgomaster'], ['Syndic', 'Syndic'], ['Grand syndic', 'Grand syndic']],
  'Clans and tribes': [['Headman', 'Headwoman'], ['Elder', 'Elder'], ['Clan head', 'Clan head'], ['Warlord', 'Warlord']],
};
/** A lord's title by their rank and their realm's way of holding land. */
export function lordTitle(lib: Library, clan: Clan | undefined, rank: number, female: boolean): string {
  const land = (clan?.realm && govOf(lib, clan.realm.gov)?.land) || 'Great lords with vassals (feudal)';
  const t = (TITLES[land] ?? TITLES['Great lords with vassals (feudal)'])[Math.max(0, Math.min(3, rank - 1))];
  return female ? t[1] : t[0];
}

/** Where land passes to an heir (else back to the liege). */
function heritable(lib: Library, clan: Clan | undefined): boolean {
  const g = clan?.realm ? govOf(lib, clan.realm.gov) : undefined;
  if (!g) return true;
  if (g.land === 'Appointed governors' || g.land === 'The state directly' || g.land === 'Temples') return false;
  return g.succession.startsWith('Hereditary') || g.land === 'Clans and tribes';
}

export interface CourtContext {
  sim: SimState;
  env: Env;
  lib: Library;
  rand: () => number;
  name: (cultureId: string) => string;
  lifespan: (raceId: string) => number;
  log: (text: string, x?: number, y?: number) => void;
  /** Where round a settlement the land is best for a good of that kind (by worth when `worth`), and it can work it. */
  best: (st: Settlement, match: (r: ResInfo) => boolean, worth?: boolean) => { id: string; v: number };
}

/** A lord's rate from their nature (and a little of their own). */
export const rateOf = (nature: string, own = 0) => Math.max(RATE_MIN, Math.min(RATE_MAX, 0.1 + (NATURES[nature]?.rate ?? 0) + own));

function newLord(c: CourtContext, clan: Clan, who?: { name: string; house: string; female: boolean; born: number }, general = false): Lord {
  const s = c.sim;
  const keys = Object.keys(NATURES);
  const nature = keys[Math.floor(c.rand() * keys.length)];
  const life = c.lifespan(clan.race);
  const lord: Lord = {
    id: s.nextId++,
    name: who?.name ?? c.name(clan.culture),
    house: who?.house ?? c.name(clan.culture),
    female: who?.female ?? c.rand() < 0.5,
    born: who?.born ?? s.day - Math.round(life * (0.2 + 0.25 * c.rand()) * 360),
    since: s.day,
    clan: clan.id,
    nature,
    rate: rateOf(nature, c.rand() * 0.05),
    wealth: 0,
    ...(general ? { general: true } : {}),
  };
  (s.lords ??= []).push(lord);
  return lord;
}

/** The holder of a title: a lord, or the ruler (−1). */
const holderName = (c: CourtContext, clan: Clan | undefined, holder: number, byId: Map<number, Lord>) => {
  if (holder < 0) return clan?.realm ? `${rulerTitle(c.lib, clan)} ${clan.realm.ruler.name}` : 'the ruler';
  const l = byId.get(holder);
  return l ? `${lordTitle(c.lib, clan, topRank(c.sim, l.id), l.female)} ${l.name}` : 'someone';
};
/** A lord's highest rank among their titles. */
export function topRank(sim: SimState, id: number): number {
  let r = 0;
  for (const [k, t] of Object.entries(sim.titles ?? {})) if (t.holder === id) r = Math.max(r, rankOf(k));
  return r;
}

/** A title's name for the log ("the county of Ford", "the duchy of Saltmarsh"). */
export function titleName(sim: SimState, env: Env, key: string): string {
  const t = sim.titles?.[key];
  const seat = t?.seat !== undefined ? sim.settlements.find((q) => q.id === t.seat) : undefined;
  const at = seat?.name ?? t?.place ?? '';
  const kind = key.startsWith('t:') ? 'the holding of' : key.startsWith('c:') ? 'the county of' : key.startsWith('p:') ? 'the lordship of' : 'the duchy of';
  void env;
  return `${kind} ${at || 'the wilds'}`;
}

/**
 * The year at court: the chain of land built and kept up for every realm, lords dying and their land
 * passing on, taxes up the chain, and lords' orders to their counties.
 */
export function courtYear(c: CourtContext): void {
  const { sim, env, lib } = c;
  if (!env.pmap) return;
  const pm = env.pmap;
  const cm = countiesOf(pm);
  const u = countyUse(sim, env);
  if (!u) return;
  const titles = (sim.titles ??= {});
  let lords = (sim.lords ??= []);
  const clans = new Map(sim.clans.map((q) => [q.id, q]));
  const byId = new Map(lords.map((l) => [l.id, l]));

  // ---- Deaths: a lord's land passes to their heir, or goes back to their liege.
  for (const l of [...lords]) {
    if (l.kept) continue;
    const clan = clans.get(l.clan);
    const life = c.lifespan(clan?.race ?? '');
    const age = (sim.day - l.born) / 360 / life;
    const p = 0.01 + Math.max(0, age - 0.55) * 0.8;
    if (c.rand() >= p) continue;
    const held = Object.entries(titles).filter(([, t]) => t.holder === l.id);
    const rank = held.reduce((r, [k]) => Math.max(r, rankOf(k)), 0);
    const was = `${lordTitle(lib, clan, rank, l.female)} ${l.name}`;
    if (clan && held.length && heritable(lib, clan)) {
      const heir = newLord(c, clan, { name: c.name(clan.culture), house: l.house, female: c.rand() < 0.5, born: sim.day - Math.round(life * (0.2 + 0.2 * c.rand()) * 360) });
      // Something of the parent in the child.
      if (c.rand() < 0.5) [heir.nature, heir.rate] = [l.nature, rateOf(l.nature, c.rand() * 0.05)];
      heir.wealth = l.wealth;
      for (const [, t] of held) t.holder = heir.id;
      byId.set(heir.id, heir);
      if (rank >= 3) c.log(`${was} of the house of ${l.house} has died; ${heir.name}, their child, holds ${titleName(sim, env, held.find(([k]) => rankOf(k) === rank)![0])} now.`);
    } else {
      // Back to the liege, who gives it out again below.
      for (const [k] of held) delete titles[k];
      if (rank >= 3) c.log(`${was} has died, and their land goes back to their liege.`);
    }
    byId.delete(l.id);
  }

  lords = sim.lords = lords.filter((l) => byId.has(l.id));

  // ---- The land each realm holds, county by county (only counties with people get a lord).
  const want = new Map<string, { clan: number; liege: string; seat?: number; place: string; x: number; y: number }>();
  type R = { clan: Clan; provs: Map<number, number[]>; capProv: number };
  const realms = new Map<number, R>();
  u.use.forEach((cu, ci) => {
    if (!cu.towns.length && !cu.sites.length) return;
    const p = cm.counties[ci].province;
    const holder = holderOf(sim, p);
    const clan = clans.get(holder);
    if (!clan?.realm) return;
    let r = realms.get(holder);
    if (!r) realms.set(holder, (r = { clan, provs: new Map(), capProv: -1 }));
    const l = r.provs.get(p);
    if (l) l.push(ci);
    else r.provs.set(p, [ci]);
  });
  const provId = (p: number) => pm.provinces[p].id;
  const px = (p: number) => env.prov.x[p];
  const py = (p: number) => env.prov.y[p];
  for (const [cid, r] of realms) {
    const cap = sim.settlements.find((q) => q.id === r.clan.realm!.capital && !q.ruined);
    const capCounty = cap ? cm.counties.findIndex((_, i) => u.use[i].towns.includes(cap)) : -1;
    r.capProv = capCounty >= 0 ? cm.counties[capCounty].province : [...r.provs.keys()][0];
    const provs = [...r.provs.keys()];
    // Duchies: a great lord to about five provinces, once a realm has six; seeds kept year to year.
    const target = provs.length >= DUCHY_PROVINCES + 1 ? Math.floor(provs.length / DUCHY_PROVINCES) : 0;
    const seeds = Object.entries(titles)
      .filter(([k, t]) => k.startsWith('d:') && t.clan === cid)
      .map(([k]) => Number(k.split(':')[2]))
      .map((id) => provs.find((p) => provId(p) === id))
      .filter((p): p is number => p !== undefined && p !== r.capProv);
    while (seeds.length < target) {
      let far = -1;
      let fd = -1;
      for (const p of provs) {
        if (p === r.capProv || seeds.includes(p)) continue;
        const d = Math.min(...[r.capProv, ...seeds].map((q) => Math.hypot(px(p) - px(q), py(p) - py(q))));
        if (d > fd) [far, fd] = [p, d];
      }
      if (far < 0) break;
      seeds.push(far);
    }
    const duchyKey = (p: number) => `d:${cid}:${provId(p)}`;
    for (const s of seeds) want.set(duchyKey(s), { clan: cid, liege: '', place: '', x: px(s), y: py(s) });
    for (const p of provs) {
      // Each province under the nearest seat: the capital's (the ruler's own), or a great lord's.
      let near = r.capProv;
      let nd = Math.hypot(px(p) - px(r.capProv), py(p) - py(r.capProv));
      for (const s of seeds) {
        const d = Math.hypot(px(p) - px(s), py(p) - py(s));
        if (d < nd) [near, nd] = [s, d];
      }
      const pk = `p:${provId(p)}`;
      const counties = r.provs.get(p)!;
      const biggest = (ci: number) => u.use[ci].towns.reduce<Settlement | undefined>((b, t) => (!b || t.pop > b.pop ? t : b), undefined);
      // Its seat: the county with the capital, else its biggest town.
      const seatCounty = counties.reduce((b, ci) => ((biggest(ci)?.pop ?? 0) + (ci === capCounty ? 1e9 : 0) > (biggest(b)?.pop ?? 0) + (b === capCounty ? 1e9 : 0) ? ci : b), counties[0]);
      want.set(pk, { clan: cid, liege: near === r.capProv ? '' : duchyKey(near), seat: biggest(seatCounty)?.id, place: '', x: px(p), y: py(p) });
      const pw = want.get(pk)!;
      if (pw.seat === undefined) pw.place = u.use[seatCounty].sites.reduce<{ name: string; pop: number } | undefined>((b, q) => (!b || q.site.pop > b.pop ? q.site : b), undefined)?.name ?? '';
      for (const ci of counties) {
        const ck = `c:${countyKey(env, ci)}`;
        const seatTown = biggest(ci);
        const village = u.use[ci].sites.reduce<{ name: string; pop: number } | undefined>((b, q) => (!b || q.site.pop > b.pop ? q.site : b), undefined);
        want.set(ck, { clan: cid, liege: pk, seat: seatTown?.id, place: seatTown ? '' : village?.name ?? '', x: cm.counties[ci].x, y: cm.counties[ci].y });
        for (const t of u.use[ci].towns) if (t !== seatTown && t.clan === cid) want.set(`t:${t.id}`, { clan: cid, liege: ck, seat: t.id, place: t.name, x: t.x, y: t.y });
      }
    }
  }
  // Duchy seats: the seat of their seed province.
  for (const [k, w] of want) if (k.startsWith('d:')) [w.seat, w.place] = [want.get(`p:${k.split(':')[2]}`)?.seat, want.get(`p:${k.split(':')[2]}`)?.place ?? ''];

  // ---- Titles no longer held by the realm: lost (conquered, given up, emptied).
  const conquered = new Set<string>();
  for (const [k, t] of Object.entries(titles)) {
    const w = want.get(k);
    if (w && w.clan === t.clan) continue;
    if (w && w.clan !== t.clan) conquered.add(k);
    delete titles[k];
  }
  // ---- Titles granted, from the top down: the seat of the title above goes to its holder.
  const firstYear = new Set<number>();
  for (const cid of realms.keys()) if (!Object.values(titles).some((t) => t.clan === cid)) firstYear.add(cid);
  const holderOfKey = (k: string) => (k ? titles[k]?.holder ?? -1 : -1);
  const landed = new Set(lords.map((l) => `${l.clan}:${l.name}`));
  const order = [...want.keys()].sort((a, b) => rankOf(b) - rankOf(a));
  for (const k of order) {
    const w = want.get(k)!;
    const t = titles[k];
    if (t) {
      t.liege = w.liege;
      if (w.seat !== undefined) t.seat = w.seat;
      else delete t.seat;
      if (w.place) t.place = w.place;
      else delete t.place;
      if (t.holder >= 0 && !byId.has(t.holder)) delete titles[k];
      else continue;
    }
    const clan = clans.get(w.clan)!;
    const liege = holderOfKey(w.liege);
    const parent = w.liege ? titles[w.liege] : undefined;
    // The seat of the title above stays with its holder (the ruler holds the capital's).
    const isSeat = rankOf(k) < 4 && (w.liege ? parent?.seat !== undefined && parent.seat === w.seat : k.startsWith('p:') && w.seat === clan.realm!.capital);
    let holder = isSeat ? liege : -2;
    let how = '';
    if (holder === -2) {
      const realm = clan.realm!;
      let who: { name: string; house: string; female: boolean; born: number } | undefined;
      let general = false;
      if (conquered.has(k)) {
        // The general who took it: of the realm's armies, the nearest first; else one at home.
        const inField = (sim.armies ?? [])
          .filter((a) => a.clan === w.clan)
          .sort((a, b) => Math.hypot(a.x - w.x, a.y - w.y) - Math.hypot(b.x - w.x, b.y - w.y))
          .flatMap((a) => a.heroes ?? []);
        const g = [...inField, ...(realm.heroes ?? [])].find((hr) => hr.kind === 'general' && !landed.has(`${w.clan}:${hr.name}`));
        if (g) {
          who = { name: g.name, house: g.name.split(' ').slice(-1)[0], female: g.female, born: g.born };
          general = true;
          how = 'for taking it';
        }
      } else if (firstYear.has(w.clan) && rankOf(k) >= 3) {
        const kin = (realm.family ?? []).find((f) => !landed.has(`${w.clan}:${f.name}`) && (sim.day - f.born) / 360 >= 14);
        if (kin) {
          who = kin;
          how = 'of the ruler’s family';
        }
      }
      const lord = newLord(c, clan, who, general);
      landed.add(`${w.clan}:${lord.name}`);
      byId.set(lord.id, lord);
      holder = lord.id;
      if (!how && !firstYear.has(w.clan)) how = 'a favourite';
    }
    titles[k] = { holder, clan: w.clan, liege: w.liege, since: sim.day, ...(w.seat !== undefined ? { seat: w.seat } : {}), ...(w.place ? { place: w.place } : {}) };
    if (holder >= 0 && !isSeat && (conquered.has(k) || (rankOf(k) >= 3 && !firstYear.has(w.clan)))) {
      const l = byId.get(holder)!;
      c.log(`${holderName(c, clan, liege, byId)} has granted ${titleName(sim, env, k)} to ${l.name} of the house of ${l.house}${how ? ` (${how})` : ''}.`, w.x, w.y);
    }
  }
  for (const cid of firstYear) {
    const clan = clans.get(cid)!;
    const n = Object.values(titles).filter((t) => t.clan === cid && t.holder >= 0).length;
    if (n) c.log(`${holderName(c, clan, -1, byId)} has given out the land of the realm to ${new Set(Object.values(titles).filter((t) => t.clan === cid && t.holder >= 0).map((t) => t.holder)).size} lords.`);
  }
  // Lords left with no land.
  const holding = new Set(Object.values(titles).map((t) => t.holder));
  sim.lords = lords.filter((l) => holding.has(l.id) || l.kept);
  for (const l of sim.lords) byId.set(l.id, l);

  // ---- Taxes: people pay their own holder; each holder pays their liege the liege's rate, up to the ruler.
  const rateOfHolder = (h: number, clan: number) => (h >= 0 ? byId.get(h)?.rate ?? RATE_MIN : clans.get(clan)?.realm?.rate ?? RATE_MIN);
  const income = new Map<number, number>();
  const treasury = new Map<number, number>();
  for (const l of sim.lords) [l.income, l.paid, l.spent] = [0, 0, 0];
  for (const cl of clans.values()) if (cl.realm) cl.realm.spent = 0;
  const settlementHolder = (st: Settlement): { h: number; clan: number } | null => {
    const t = titles[`t:${st.id}`];
    if (t) return { h: t.holder, clan: t.clan };
    const q = seatOf.get(st.id);
    return q ? { h: q.holder, clan: q.clan } : null;
  };
  const seatOf = new Map<number, Title>();
  for (const [k, q] of Object.entries(titles)) if (k.startsWith('c:') && q.seat !== undefined) seatOf.set(q.seat, q);
  for (const st of sim.settlements) {
    // A town under siege pays no one.
    if (st.ruined || !st.economy || st.layer || st.besieged) continue;
    const who = settlementHolder(st);
    if (!who) continue;
    let worth = 0;
    for (const [id, v] of Object.entries(settlementMakes(st))) worth += v * baseWorth(env, id);
    const tax = worth * rateOfHolder(who.h, who.clan);
    st.economy.wealth = (st.economy.wealth ?? 0) - tax;
    if (who.h >= 0) income.set(who.h, (income.get(who.h) ?? 0) + tax);
    else treasury.set(who.clan, (treasury.get(who.clan) ?? 0) + tax);
  }
  // Up the chain, the lowest first: each pays their liege.
  const topOf = new Map<number, [string, Title]>();
  for (const e of Object.entries(titles)) {
    const cur = topOf.get(e[1].holder);
    if (!cur || rankOf(e[0]) > rankOf(cur[0])) topOf.set(e[1].holder, e);
  }
  const ranked = [...sim.lords].sort((a, b) => rankOf(topOf.get(a.id)?.[0] ?? 't:') - rankOf(topOf.get(b.id)?.[0] ?? 't:'));
  for (const l of ranked) {
    const got = income.get(l.id) ?? 0;
    l.income = got;
    const top = topOf.get(l.id);
    let liege = -1;
    for (let up = top?.[1].liege ?? ''; up; up = titles[up]?.liege ?? '') {
      const h = titles[up]?.holder ?? -1;
      if (h !== l.id) {
        liege = h;
        break;
      }
    }
    const due = got * rateOfHolder(liege, l.clan);
    l.paid = due;
    l.wealth += got - due;
    if (liege >= 0) income.set(liege, (income.get(liege) ?? 0) + due);
    else treasury.set(l.clan, (treasury.get(l.clan) ?? 0) + due);
  }
  for (const [cid, v] of treasury) {
    const r = clans.get(cid)?.realm;
    if (r) [r.taxed, r.treasury] = [v, (r.treasury ?? 0) + v];
  }

  // ---- Patronage: lords who value learning keep scholars at their seat (a tenth of their wealth a
  // year); the crown keeps them at the capital. The seat learns half as fast again for the year (tech.ts).
  for (const [k, t] of Object.entries(titles)) {
    if (!k.startsWith('c:') || t.seat === undefined) continue;
    const st = sim.settlements.find((q) => q.id === t.seat && !q.ruined);
    if (!st) continue;
    if (t.holder >= 0) {
      const l = byId.get(t.holder);
      if (!l || !NATURES[l.nature]?.learning || l.wealth < PATRON_MIN) continue;
      const cost = l.wealth * PATRON_SHARE;
      [l.wealth, l.spent] = [l.wealth - cost, (l.spent ?? 0) + cost];
      st.patron = { by: l.id, until: sim.day + PATRON_DAYS };
    } else {
      const r = clans.get(t.clan)?.realm;
      if (!r || r.capital !== st.id || (r.treasury ?? 0) < PATRON_MIN) continue;
      const cost = r.treasury! * PATRON_SHARE;
      [r.treasury, r.spent] = [r.treasury! - cost, (r.spent ?? 0) + cost];
      st.patron = { by: -1, until: sim.day + PATRON_DAYS };
    }
  }

  // ---- Orders: each county lord sets their county's work by their nature (kept while they hold it).
  // A settlement whose lord no longer orders it is the county market's to set again.
  const orderedNow = new Set(sim.lords.filter((l) => l.order).map((l) => l.order!.settlement));
  for (const st of sim.settlements) if (st.economy?.order && !orderedNow.has(st.id)) [st.economy.order, st.economy.rescan] = [undefined, true];
  for (const [k, t] of Object.entries(titles)) {
    if (!k.startsWith('c:') || t.holder < 0 || t.seat === undefined) continue;
    const l = byId.get(t.holder)!;
    const kind = NATURES[l.nature]?.orders;
    const st = sim.settlements.find((q) => q.id === t.seat);
    if (!st?.economy || !kind) continue;
    // A standing order holds while the lord does (kept to, should anything have moved it).
    if (l.order && l.order.settlement === st.id) {
      if (st.economy.order !== l.order.good) [st.economy.order, st.economy.rescan] = [l.order.good, true];
      continue;
    }
    let good = '';
    if (kind === 'rich') good = c.best(st, (r) => !r.food, true).id;
    else if (st.fed < 0.95) good = 'food';
    if (!good) continue;
    l.order = { settlement: st.id, good, since: sim.day };
    st.economy.order = good;
    st.economy.rescan = true;
    const clan = clans.get(t.clan);
    c.log(`${lordTitle(lib, clan, topRank(sim, l.id), l.female)} ${l.name} has ordered ${st.name} to ${good === 'food' ? 'grow more food' : `work ${env.resInfo.find((r) => r.id === good)?.name.toLowerCase() ?? good}`}.`, st.x, st.y);
  }
}

/** The chain above a settlement: its holder, their liege, and so on up to the ruler. */
export function chainOf(sim: SimState, lib: Library, st: Settlement): { title: string; who: Lord | null; rate: number }[] {
  const titles = sim.titles ?? {};
  let key = titles[`t:${st.id}`] ? `t:${st.id}` : Object.keys(titles).find((k) => k.startsWith('c:') && titles[k].seat === st.id) ?? '';
  if (!key) return [];
  const byId = new Map((sim.lords ?? []).map((l) => [l.id, l]));
  const clan = sim.clans.find((q) => q.id === titles[key].clan);
  const out: { title: string; who: Lord | null; rate: number }[] = [];
  const seen = new Set<number>();
  for (; key; key = titles[key]?.liege ?? '') {
    const t = titles[key];
    if (!t || seen.has(t.holder)) continue;
    seen.add(t.holder);
    const l = t.holder >= 0 ? byId.get(t.holder) ?? null : null;
    if (l) out.push({ title: `${lordTitle(lib, clan, topRank(sim, l.id), l.female)} ${l.name} of the house of ${l.house}`, who: l, rate: l.rate });
  }
  if (clan?.realm) out.push({ title: `${rulerTitle(lib, clan)} ${clan.realm.ruler.name}`, who: null, rate: clan.realm.rate ?? RATE_MIN });
  return out;
}

/** Set a lord's nature or rate by hand (kept: their nature no longer sets their rate). */
export function setLord(sim: SimState, id: number, change: { nature?: string; rate?: number; kept?: boolean }): void {
  const l = sim.lords?.find((q) => q.id === id);
  if (!l) return;
  if (change.nature && NATURES[change.nature]) [l.nature, l.rate] = [change.nature, rateOf(change.nature)];
  if (change.rate !== undefined) l.rate = Math.max(RATE_MIN, Math.min(RATE_MAX, change.rate));
  if (change.kept !== undefined) l.kept = change.kept;
  if (l.order) l.order = undefined;
}

/**
 * A county's works (ways.ts: roads, bridges and their upkeep) paid for on the ledger: the materials
 * came from the county's settlements (`taken`), and its lord buys them at their worth (each
 * settlement earns from what it gave); royal roads, and a county the ruler holds, are paid by the
 * crown. Without a court the builder simply used its county's stores.
 */
export function payWorks(sim: SimState, env: Env, st: Settlement, taken: Map<Settlement, Record<string, number>>, royal: boolean): void {
  if (!env.pmap) return;
  let worth = 0;
  for (const [q, goods] of taken) {
    let w = 0;
    for (const [id, u] of Object.entries(goods)) w += u * baseWorth(env, id);
    if (q.economy) q.economy.wealth = (q.economy.wealth ?? 0) + w;
    worth += w;
  }
  const ci = countyNear(env.pmap, st.x, st.y);
  const t = ci >= 0 ? sim.titles?.[`c:${countyKey(env, ci)}`] : undefined;
  const realm = sim.clans.find((q) => q.id === (t?.clan ?? st.clan))?.realm;
  const lord = !royal && t && t.holder >= 0 ? sim.lords?.find((l) => l.id === t.holder) : undefined;
  if (lord) [lord.wealth, lord.spent] = [lord.wealth - worth, (lord.spent ?? 0) + worth];
  else if (realm && (royal || t)) [realm.treasury, realm.spent] = [(realm.treasury ?? 0) - worth, (realm.spent ?? 0) + worth];
}

/** A toll taken at a market of the realm (traders.ts): it goes to the lord of the market's county, or the crown. */
export function payToll(sim: SimState, env: Env, st: Settlement, worth: number): void {
  if (!env.pmap || worth <= 0) return;
  const ci = countyNear(env.pmap, st.x, st.y);
  const t = ci >= 0 ? sim.titles?.[`c:${countyKey(env, ci)}`] : undefined;
  const lord = t && t.holder >= 0 ? sim.lords?.find((l) => l.id === t.holder) : undefined;
  if (lord) lord.wealth += worth;
  else {
    const r = sim.clans.find((q) => q.id === (t?.clan ?? st.clan))?.realm;
    if (r) r.treasury = (r.treasury ?? 0) + worth;
  }
}
