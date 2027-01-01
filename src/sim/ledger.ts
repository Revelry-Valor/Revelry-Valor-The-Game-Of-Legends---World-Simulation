import { countiesOf, countyNear } from '../core/counties';
import { countyUse } from './countyroom';
import { FOOD_WORTH, STOCK_MONTHS } from './catchment';
import { isFood, NEEDS, PROVISIONS, resInfoOf } from './economy';
import { landCell, type Env } from './env';
import type { ResInfo } from './env';
import type { Settlement, SimState } from './state';
import { baseWorth, spareAll } from './trade';

/**
 * The county ledger and market (REDESIGN.md, "Counties", step 4, stage 1).
 *
 * The county holds the books, kept by settlement: each settlement's section is its own (what it
 * makes, set once by a scan, economy.ts `scanRates`; its stores; what it has earned). Every quarter
 * the county's market meets: settlements short of food or a need (fuel, clothing, building, salt)
 * make standing deals with neighbours who have them to spare, value for value: paid in a good the
 * seller lacks, else in coin. The seller earns from it (first hand); the county takes a tenth (second
 * hand). A deal runs month by month until the next quarter's check keeps it, changes it or ends it;
 * a seller lost (ruined, gone, unable to supply) ends it at once, and its buyer looks again. A
 * shortage no one in the county can meet two quarters running gives the settlement best placed for
 * it that role (it scans again, putting hands to it). A settlement under siege is cut off: its deals
 * stand but nothing moves until the siege ends, and it makes no new ones.
 */

/** The county's share of what its settlements sell one another. */
export const MARKET_FEE = 0.1;
/** Months of a good a settlement wants in hand before it buys, and keeps before it sells. */
const WANT_MONTHS = 2;
const KEEP_MONTHS = 4;

export interface Deal {
  /** Seller and buyer (settlement ids), the good and how much a month, at what price (worth a unit). */
  from: number;
  to: number;
  good: string;
  perMonth: number;
  price: number;
  /** Paid in a good (how much a month), else in coin. */
  pay?: { good: string; perMonth: number };
  since: number;
}

export interface CountyBook {
  /** What the county has taken from its market. */
  wealth: number;
  deals: Deal[];
  /** Quarters each need has gone short with no one to sell it. */
  short: Record<string, number>;
  /** Its market on the road (settlement id): the one through which its trade with other counties goes. */
  gate?: number;
}

/** A county's key in the books: its province's id and its place among the province's counties. */
export function countyKey(env: Env, county: number): string {
  if (!env.pmap) return '';
  const cm = countiesOf(env.pmap);
  const c = cm.counties[county];
  return `${env.pmap.provinces[c.province].id}:${cm.byProvince[c.province].indexOf(county)}`;
}

/** What a settlement must have each month, by kind: food, and each need beyond it. */
function wants(st: Settlement, need: number): { key: string; match: (r: ResInfo) => boolean; perMonth: number }[] {
  return [
    { key: 'food', match: (r) => !!r.food, perMonth: st.pop * need },
    ...NEEDS.map((n) => ({ key: n.name, match: n.match, perMonth: n.per * st.pop })),
  ];
}
const held = (env: Env, st: Settlement, match: (r: ResInfo) => boolean) => Object.entries(st.economy?.stores ?? {}).reduce((n, [id, v]) => n + ((resInfoOf(env, id) && match(resInfoOf(env, id)!)) ? v : 0), 0);
const made = (env: Env, st: Settlement, match: (r: ResInfo) => boolean) => Object.entries(st.economy?.rates ?? {}).reduce((n, [id, v]) => n + ((resInfoOf(env, id) && match(resInfoOf(env, id)!)) ? v : 0), 0);

/** A month of the counties' standing deals: goods to the buyers, pay to the sellers, the county's fee. */
export function dealsMonth(sim: SimState): void {
  const byId = new Map(sim.settlements.map((s) => [s.id, s]));
  for (const book of Object.values(sim.ledger ?? {})) {
    book.deals = book.deals.filter((d) => {
      const a = byId.get(d.from);
      const b = byId.get(d.to);
      if (!b || b.ruined || !b.economy) return false;
      // Either under siege: nothing gets through, but the deal stands until the siege ends.
      if (a?.besieged || b.besieged) return true;
      // The seller lost, or out of it: the deal ends now; the buyer looks again.
      if (!a || a.ruined || !a.economy || (a.economy.stores[d.good] ?? 0) < d.perMonth) {
        b.economy.rescan = true;
        return false;
      }
      a.economy.stores[d.good] -= d.perMonth;
      b.economy.stores[d.good] = (b.economy.stores[d.good] ?? 0) + d.perMonth;
      const worth = d.perMonth * d.price;
      if (d.pay && (b.economy.stores[d.pay.good] ?? 0) >= d.pay.perMonth) {
        b.economy.stores[d.pay.good] -= d.pay.perMonth;
        a.economy.stores[d.pay.good] = (a.economy.stores[d.pay.good] ?? 0) + d.pay.perMonth * (1 - MARKET_FEE);
      } else {
        b.economy.wealth = (b.economy.wealth ?? 0) - worth;
        a.economy.wealth = (a.economy.wealth ?? 0) + worth * (1 - MARKET_FEE);
      }
      book.wealth += worth * MARKET_FEE;
      return true;
    });
  }
}

/**
 * Each month, the country's food at market (the market half of each town's catchment, catchment.ts):
 * a town buys what the country offers it, only to keep its stores at half a year's food (a grain
 * town a year's). It pays in the goods it can spare, at its own prices (the country taking no more
 * than half of what it can spare of any one thing), then in coin; it gets only what it can pay for.
 * Its county takes a tenth of the worth. What it bought and paid are kept with its imports.
 */
export function countryMonth(sim: SimState, env: Env, need: (st: Settlement) => number): void {
  for (const st of sim.settlements) {
    const im = st.imports;
    const e = st.economy;
    if (!im?.market || !e || st.ruined) continue;
    const S = e.stores;
    let food = 0;
    for (const [id, v] of Object.entries(S)) if (isFood(env, id)) food += v;
    const per = Math.max(1, st.pop * need(st));
    const offered = Math.min(im.market, Math.max(0, per * (im.deal ? STOCK_MONTHS * 2 : STOCK_MONTHS) - food));
    if (offered <= 0) continue;
    const spare = spareAll(env, st, need(st));
    const goods: [string, number][] = [];
    let worth = 0;
    for (const [id, v] of Object.entries(spare)) {
      if (isFood(env, id) || v <= 0) continue;
      goods.push([id, v * 0.5]);
      worth += v * 0.5 * (e.prices?.[id] ?? baseWorth(env, id));
    }
    const coin = Math.max(0, e.wealth ?? 0);
    const due = offered * FOOD_WORTH;
    const inGoods = Math.min(due, worth);
    const inCoin = Math.min(due - inGoods, coin);
    const pay = inGoods + inCoin;
    if (pay <= 0) continue;
    if (inGoods > 0) for (const [id, v] of goods) S[id] = Math.max(0, (S[id] ?? 0) - (v * inGoods) / worth);
    if (inCoin > 0) e.wealth = coin - inCoin;
    const bought = pay / FOOD_WORTH;
    S[PROVISIONS] = (S[PROVISIONS] ?? 0) + bought;
    im.bought = (im.bought ?? 0) + bought;
    im.paid = (im.paid ?? 0) + pay;
    const ci = !st.layer ? countyOf(env, st) : -1;
    const book = ci >= 0 ? sim.ledger?.[countyKey(env, ci)] : undefined;
    if (book) book.wealth += pay * MARKET_FEE;
  }
}

/**
 * Each quarter, each county's market: its deals reviewed, new deals for what its settlements are
 * short of, and roles given for shortages no one can meet. `need` is each settlement's food a person a
 * month; `best` finds where a settlement could make a good (its best land for it, 0 none).
 */
export function countyQuarter(sim: SimState, env: Env, need: (st: Settlement) => number, best: (st: Settlement, match: (r: ResInfo) => boolean) => { id: string; v: number }, log: (text: string, x?: number, y?: number) => void): void {
  const u = countyUse(sim, env);
  if (!u) return;
  const books = (sim.ledger ??= {});
  const seen = new Set<string>();
  u.use.forEach((cu, ci) => {
    const towns = cu.towns.filter((t) => t.economy && !t.ruined);
    if (!towns.length) return;
    const key = countyKey(env, ci);
    seen.add(key);
    const book = (books[key] ??= { wealth: 0, deals: [], short: {} });
    const ids = new Set(towns.map((t) => t.id));
    // Hungry through the quarter: its rates are set again.
    for (const t of towns) if (t.fed < 0.85) t.economy!.rescan = true;
    // ---- The deals reviewed: kept while the seller still has it to spare and the buyer still needs it.
    const wantOf = (t: Settlement, kind: string) => wants(t, need(t)).find((w) => w.key === kind)!;
    book.deals = book.deals.filter((d) => {
      const a = towns.find((t) => t.id === d.from);
      const b = towns.find((t) => t.id === d.to);
      if (!a || !b || !ids.has(d.from)) return false;
      // Suspended by a siege: kept as it is.
      if (a.besieged || b.besieged) return true;
      const r = resInfoOf(env, d.good);
      if (!r) return false;
      const kind = r.food ? 'food' : NEEDS.find((n) => n.match(r))?.name ?? '';
      if (!kind) return false;
      const wb = wantOf(b, kind);
      const wa = wantOf(a, kind);
      const stillShort = held(env, b, wb.match) < wb.perMonth * (WANT_MONTHS + 1) || made(env, b, wb.match) < wb.perMonth;
      const stillSpare = made(env, a, wa.match) - wa.perMonth + held(env, a, wa.match) / 6 > d.perMonth * 0.5;
      return stillShort && stillSpare;
    });
    // ---- New deals for what is short.
    for (const kind of ['food', ...NEEDS.map((n) => n.name)]) {
      const buyers = towns
        .filter((t) => !t.besieged)
        .map((t) => {
          const w = wantOf(t, kind);
          const gap = w.perMonth - made(env, t, w.match) + Math.max(0, w.perMonth * WANT_MONTHS - held(env, t, w.match)) / 3;
          const dealt = book.deals.filter((d) => d.to === t.id && resInfoOf(env, d.good) && w.match(resInfoOf(env, d.good)!)).reduce((n, d) => n + d.perMonth, 0);
          return { t, w, gap: gap - dealt };
        })
        .filter((b) => b.gap > 0.01)
        .sort((a, b) => b.gap - a.gap);
      if (!buyers.length) {
        delete book.short[kind];
        continue;
      }
      let met = false;
      for (const buyer of buyers) {
        const sellers = towns
          .filter((t) => t !== buyer.t && !t.besieged)
          .map((t) => {
            const w = wantOf(t, kind);
            const promised = book.deals.filter((d) => d.from === t.id && resInfoOf(env, d.good) && w.match(resInfoOf(env, d.good)!)).reduce((n, d) => n + d.perMonth, 0);
            const spare = made(env, t, w.match) - w.perMonth + Math.max(0, held(env, t, w.match) - w.perMonth * KEEP_MONTHS) / 6 - promised;
            // Its main good of that kind.
            const good = Object.entries(t.economy!.stores).filter(([id, v]) => v > 0 && resInfoOf(env, id) && w.match(resInfoOf(env, id)!)).sort((a, b) => b[1] - a[1])[0]?.[0];
            return { t, spare, good };
          })
          .filter((s) => s.good && s.spare > 0.01)
          .sort((a, b) => b.spare - a.spare);
        let gap = buyer.gap;
        for (const s of sellers) {
          if (gap <= 0.01) break;
          const perMonth = Math.min(gap, s.spare);
          // Dear where the county is short, at its worth where there is plenty.
          const price = baseWorth(env, s.good!) * (1 + Math.min(1, buyer.gap / Math.max(0.01, buyer.w.perMonth)) * 0.5);
          // Paid in a good the buyer has to spare and the seller lacks, value for value; else in coin.
          const offer = Object.entries(buyer.t.economy!.stores)
            .filter(([id, v]) => v > 0 && id !== s.good && !isFood(env, id) && !(s.t.economy!.stores[id] > 0) && !NEEDS.some((n) => resInfoOf(env, id) && n.match(resInfoOf(env, id)!)))
            .sort((a, b) => b[1] * baseWorth(env, b[0]) - a[1] * baseWorth(env, a[0]))[0];
          const worth = perMonth * price;
          const pay = offer && offer[1] / 6 >= worth / baseWorth(env, offer[0]) ? { good: offer[0], perMonth: worth / baseWorth(env, offer[0]) } : undefined;
          book.deals.push({ from: s.t.id, to: buyer.t.id, good: s.good!, perMonth, price, ...(pay ? { pay } : {}), since: sim.day });
          gap -= perMonth;
          met = true;
        }
      }
      // ---- Short with no one to sell it, quarter after quarter: the best placed takes it up.
      if (met) {
        delete book.short[kind];
        continue;
      }
      book.short[kind] = (book.short[kind] ?? 0) + 1;
      if (book.short[kind] < 2) continue;
      const match = NEEDS.find((n) => n.name === kind)?.match ?? ((r: ResInfo) => !!r.food);
      let pick: { t: Settlement; id: string; v: number } | null = null;
      for (const t of towns) {
        const b = best(t, match);
        if (b.id && (!pick || b.v > pick.v)) pick = { t, ...b };
      }
      if (!pick) continue;
      pick.t.economy!.focus = pick.id;
      pick.t.economy!.rescan = true;
      book.short[kind] = 0;
      log(`${pick.t.name} has taken up ${resInfoOf(env, pick.id)?.name.toLowerCase() ?? pick.id} for its county, short of it.`, pick.t.x, pick.t.y);
    }
  });
  for (const key of Object.keys(books)) if (!seen.has(key)) delete books[key];
}

/** The county a settlement stands in (−1 none). */
export function countyOf(env: Env, st: Settlement): number {
  return env.pmap ? countyNear(env.pmap, st.x, st.y) : -1;
}

/** Each county's settlements on the surface standing on their own (not joined to another), by county. */
export function countyTowns(sim: SimState, env: Env): Map<number, Settlement[]> {
  const out = new Map<number, Settlement[]>();
  if (!env.pmap) return out;
  for (const st of sim.settlements) {
    if (st.ruined || !st.economy || st.partOf !== undefined || st.layer) continue;
    const c = countyNear(env.pmap, st.x, st.y);
    if (c < 0) continue;
    const l = out.get(c);
    if (l) l.push(st);
    else out.set(c, [st]);
  }
  return out;
}

/** How well a settlement stands on the road: the way at its door, the trade routes through it, its size. */
export function roadScore(sim: SimState, env: Env, st: Settlement): number {
  const k = landCell(env, st.x, st.y);
  const way = k >= 0 ? sim.way[k] : 0;
  const routes = sim.routes.reduce((n, r) => n + (r.a === st.id || r.b === st.id ? 1 : 0), 0);
  const capital = sim.clans.some((q) => q.realm?.capital === st.id);
  return 1 + way * 3 + Math.min(5, routes) * 0.5 + (st.tier ?? 0) * 0.5 + (capital ? 1 : 0);
}

/**
 * Each county's gate (its market on the road), by county. Chosen when a county has none (or lost it);
 * with `review` (the yearly review) another settlement takes over only if it stands half as well
 * again on the road. Returns the counties' gates and the changes made at the review.
 */
export function gatesOf(sim: SimState, env: Env, groups: Map<number, Settlement[]>, review = false): { gates: Map<number, Settlement>; changed: { county: number; from: Settlement; to: Settlement }[] } {
  const books = (sim.ledger ??= {});
  const gates = new Map<number, Settlement>();
  const changed: { county: number; from: Settlement; to: Settlement }[] = [];
  for (const [ci, towns] of groups) {
    const key = countyKey(env, ci);
    const book = (books[key] ??= { wealth: 0, deals: [], short: {} });
    const cur = towns.find((t) => t.id === book.gate);
    let gate = cur;
    if (!cur || (review && towns.length > 1)) {
      let best = towns[0];
      let bv = -1;
      for (const t of towns) {
        const v = roadScore(sim, env, t);
        if (v > bv) [best, bv] = [t, v];
      }
      gate = cur && best !== cur && bv < roadScore(sim, env, cur) * 1.5 ? cur : best;
      if (cur && gate !== cur) changed.push({ county: ci, from: cur, to: gate });
      book.gate = gate.id;
    }
    gates.set(ci, gate!);
  }
  return { gates, changed };
}
