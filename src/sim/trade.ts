import { tradeFactor, relationOf } from './politics';
import type { Library } from '../core/library';
import { landCell, type Env } from './env';
import { isFood, NEEDS, resInfoOf } from './economy';
import type { RaceInfo } from './sim';
import type { Caravan, Settlement, SimState } from './state';
import { allRail, knows, pathCells, pathSpeed, TRAIN_COAL_PER_100KM, WAYS } from './ways';
import { AIR_PACE, nextWaypoint, routePlan, SHIP_PACE, type RoutePlan } from './routes';
import { stepCost, traderWay } from './roads';
import { note, townFx } from './culture';
import { acceptance, noteBetween } from './cultureChange';
import { countyAt } from '../core/counties';
import { countyKey, countyTowns, gatesOf, MARKET_FEE, type CountyBook, type TradeLink } from './ledger';

/**
 * Markets and trade (REDESIGN.md 8.4h, Phase 7 step 2).
 *
 * Each settlement has its own market: every good has a price there, in the one currency, set by
 * how much of it is kept against how much is wanted: dear in shortage, cheap in surplus. The
 * currency is the measure of worth everywhere; goods change hands by barter (coin comes with
 * minting and governments). A settlement sends a caravan when a partner within reach values its
 * surplus more than it does and has something to give back that it values more than the partner
 * does: both sides must gain. Caravans walk there and back, carrying more with pack animals.
 */

const CATEGORY_WORTH: Record<string, number> = { Food: 1, Plant: 1, Wood: 0.6, Stone: 0.5, 'Animal product': 1.5, Metal: 3, Mineral: 1, Gem: 8, Luxury: 4, 'Rift and mana': 10 };
const RARITY_WORTH: Record<string, number> = { Common: 1, Uncommon: 2, Rare: 5, 'Very rare': 15 };

/** What a unit of a good is worth where it is neither short nor plentiful. */
export function baseWorth(env: Env, id: string): number {
  const r = resInfoOf(env, id);
  if (!r) return 1;
  return (CATEGORY_WORTH[r.category] ?? 1) * (RARITY_WORTH[r.rarity] ?? 1);
}
/** Dear in shortage, cheap in plenty: months of it in store against the months a market likes to keep. */
const scarcity = (months: number, target: number) => Math.max(0.35, Math.min(4, Math.pow(target / Math.max(0.25, months), 0.6)));

/** How much of a good people want each month here (besides food). */
function desire(env: Env, id: string, pop: number): number {
  const r = resInfoOf(env, id);
  if (!r) return pop * 0.002;
  const nd = NEEDS.find((n) => n.match(r));
  if (nd) return nd.per * pop;
  return r.category === 'Luxury' || r.category === 'Gem' || r.category === 'Metal' ? pop * 0.003 : pop * 0.002;
}

/** Work out a settlement's prices from its stores. */
export function updatePrices(env: Env, st: Settlement, needPer: number): Record<string, number> {
  const e = st.economy!;
  const S = e.stores;
  const need = Math.max(1, st.pop * needPer);
  let food = 0;
  for (const [id, v] of Object.entries(S)) if (isFood(env, id)) food += v;
  const foodMonths = food / need;
  const prices: Record<string, number> = {};
  const ids = new Set([...env.resInfo.map((r) => r.id), ...Object.keys(S)]);
  for (const id of ids) {
    const r = resInfoOf(env, id);
    if (!r || r.source === 'Rift') continue;
    const base = baseWorth(env, id);
    if (r.food) {
      prices[id] = base * scarcity(foodMonths, 6);
      continue;
    }
    const nd = NEEDS.find((n) => n.match(r));
    if (nd) {
      // One need, many goods that meet it: what counts is how much of all of them is kept.
      let have = 0;
      for (const q of env.resInfo) if (!q.food && nd.match(q)) have += S[q.id] ?? 0;
      prices[id] = base * scarcity(have / Math.max(0.01, nd.per * st.pop), 6);
      continue;
    }
    prices[id] = base * scarcity((S[id] ?? 0) / Math.max(0.01, desire(env, id, st.pop)), 12);
  }
  e.prices = prices;
  return prices;
}

/** How much a settlement can spare of everything it keeps (worked out at once: totals by need). */
export function spareAll(env: Env, st: Settlement, needPer: number): Record<string, number> {
  const S = st.economy?.stores ?? {};
  const res = st.economy?.reserve ?? {};
  let food = 0;
  const byNeed = NEEDS.map(() => 0);
  const needOf = new Map<string, number>();
  for (const [id, v] of Object.entries(S)) {
    const r = resInfoOf(env, id);
    if (!r) continue;
    if (r.food) food += v;
    else {
      const i = NEEDS.findIndex((n) => n.match(r));
      needOf.set(id, i);
      if (i >= 0) byNeed[i] += v;
    }
  }
  const out: Record<string, number> = {};
  for (const [id, v] of Object.entries(S)) {
    const r = resInfoOf(env, id);
    if (!r) continue;
    const kept = (res[id] ?? 0) + (r.category === 'Wood' ? res.wood ?? 0 : 0) + (r.category === 'Stone' ? res.stone ?? 0 : 0);
    const have = v - kept;
    if (have <= 0) continue;
    let spare: number;
    if (r.food) spare = Math.min(have, food - st.pop * needPer * 5);
    else {
      const i = needOf.get(id) ?? -1;
      spare = i >= 0 ? Math.min(have, byNeed[i] - NEEDS[i].per * st.pop * 8) : have - desire(env, id, st.pop) * 6;
    }
    if (spare > 0) out[id] = spare;
  }
  return out;
}

/** How much of a good a settlement can spare: what is over a good stock to keep. */
export function surplus(env: Env, st: Settlement, needPer: number, id: string): number {
  const S = st.economy?.stores ?? {};
  const r = resInfoOf(env, id);
  if (!r) return 0;
  // Materials kept back for its ways are not for trade.
  const res = st.economy?.reserve ?? {};
  const kept = (res[id] ?? 0) + (r.category === 'Wood' ? res.wood ?? 0 : 0) + (r.category === 'Stone' ? res.stone ?? 0 : 0);
  const have = (S[id] ?? 0) - kept;
  if (have <= 0) return 0;
  if (r.food) {
    let food = 0;
    for (const [q, v] of Object.entries(S)) if (isFood(env, q)) food += v;
    return Math.max(0, Math.min(have, food - st.pop * needPer * 5));
  }
  const nd = NEEDS.find((n) => n.match(r));
  if (nd) {
    let total = 0;
    for (const q of env.resInfo) if (!q.food && nd.match(q)) total += S[q.id] ?? 0;
    return Math.max(0, Math.min(have, total - nd.per * st.pop * 8));
  }
  return Math.max(0, have - desire(env, id, st.pop) * 6);
}

export interface TradeContext {
  sim: SimState;
  env: Env;
  lib: Library;
  info: (t: { race: string; culture: string }) => RaceInfo | null;
  dist: (ax: number, ay: number, bx: number, by: number) => number;
  /** Can people of this race be at this place (land, mountains they can cross)? */
  passableAt: (ri: RaceInfo, x: number, y: number) => boolean;
  cellAt: (x: number, y: number) => number;
  rand: () => number;
  log: (text: string, x?: number, y?: number) => void;
}

/** How readily two settlements trade (0 never, 1 freely): kin freely, wary peoples less, never with a grudge or an open fight. */
export function willingness(c: TradeContext, a: Settlement, b: Settlement): number {
  if (a.clan === b.clan) return 1;
  const { sim, lib } = c;
  if (sim.grudges.some((g) => (g.race === a.race && g.against === b.race) || (g.race === b.race && g.against === a.race))) return 0;
  // Fighting each other now.
  const fighting = (x: Settlement, y: Settlement) => sim.sorties.some((s) => s.clan === x.clan && sim.tribes.find((t) => t.id === s.target)?.clan === y.clan) || sim.sorties.some((s) => s.clan === x.clan && s.targetKind === 'settlement' && s.target === y.id);
  if (fighting(a, b) || fighting(b, a)) return 0;
  const sa = lib.species.find((s) => s.id === a.species);
  const other = lib.species.find((s) => s.id === b.species);
  const att = sa?.profile.attitudes.find((x) => x.species === other?.name)?.attitude || sa?.profile.attitude || 'Wary';
  let w = att === 'Welcoming' ? 1 : att === 'Indifferent' ? 0.7 : 0.4;
  if (a.species === b.species) w = Math.max(w, 0.8);
  if (a.culture && a.culture === b.culture) w = Math.min(1, w * 1.2);
  // Its culture: traders and the hospitable deal readily with other peoples; xenophobes and the closed hardly.
  else w = Math.min(1, w * townFx(sim, a).trade * (1 + 0.3 * acceptance(sim, a.culture, b.culture)));
  // Their realms: opinion, and a trade agreement.
  return Math.min(1, w * tradeFactor(sim, a.clan, b.clan));
}

/** Goods a partner should give back for a cargo: what it can spare that home values more, worth (at its own prices) a little under what it receives. */
function barterReturn(env: Env, home: Settlement, partner: Settlement, partnerSpare: Record<string, number>, cargo: Record<string, number>, capacity: number): Record<string, number> {
  const pH = home.economy?.prices ?? {};
  const pP = partner.economy?.prices ?? {};
  let worth = 0;
  for (const [id, u] of Object.entries(cargo)) worth += u * (pP[id] ?? baseWorth(env, id));
  worth *= 0.9;
  const offers = Object.keys(partnerSpare)
    .filter((id) => !(id in cargo) && (pP[id] ?? 0) > 0)
    .map((id) => ({ id, ratio: (pH[id] ?? baseWorth(env, id)) / pP[id], spare: partnerSpare[id] }))
    .filter((o) => o.spare > 0.5 && o.ratio > 1.15)
    .sort((a, b) => b.ratio - a.ratio);
  const out: Record<string, number> = {};
  let room = capacity;
  for (const o of offers) {
    if (worth <= 0.01 || room <= 0.01) break;
    const u = Math.min(o.spare, room, worth / pP[o.id]);
    if (u < 0.5) continue;
    out[o.id] = u;
    room -= u;
    worth -= u * pP[o.id];
  }
  return out;
}

const CARRY_PERSON = 2;
const CARRY_ANIMAL = 6;

/** The points between two settlements (they don't move, so worked out once). */
const paths = new WeakMap<SimState, Map<string, number[]>>();
function pathBetween(c: TradeContext, a: Settlement, b: Settlement): number[] {
  let m = paths.get(c.sim);
  if (!m) paths.set(c.sim, (m = new Map()));
  const key = `${a.id}:${b.id}`;
  let p = m.get(key);
  if (!p) m.set(key, (p = pathCells(c.env, a.x, a.y, b.x, b.y, c.cellAt)));
  return p;
}
/** The way by sea between two coastal settlements (kept like the paths), if it goes by sea at all. */
const seaPlans = new WeakMap<SimState, Map<string, RoutePlan>>();
function seaPlanBetween(c: TradeContext, a: Settlement, b: Settlement): RoutePlan {
  let m = seaPlans.get(c.sim);
  if (!m) seaPlans.set(c.sim, (m = new Map()));
  const key = `${a.id}:${b.id}`;
  let p = m.get(key);
  if (!p) m.set(key, (p = routePlan(c.env, a.x, a.y, b.x, b.y, true)));
  return p;
}
const coastal = (c: TradeContext, st: Settlement) => {
  const k = landCell(c.env, st.x, st.y);
  return k >= 0 && !!c.env.coast[k];
};

/**
 * The counties' markets on the road (stage 2): with counties, trade between counties goes through
 * each county's gate. Keyed by gate id: the county's settlements and its book. Worked out once a day.
 */
interface Markets {
  /** Each county's gate, by county. */
  gates: Map<number, Settlement>;
  members: Map<number, Settlement[]>;
  book: Map<number, CountyBook>;
}
const marketCache = new WeakMap<SimState, { day: number; m: Markets }>();
function marketsOf(c: TradeContext, review = false): Markets | null {
  const { sim, env } = c;
  if (!env.pmap) return null;
  const hit = marketCache.get(sim);
  if (hit && hit.day === sim.day && !review) return hit.m;
  const groups = countyTowns(sim, env);
  const { gates, changed } = gatesOf(sim, env, groups, review);
  for (const ch of changed) c.log(`${ch.to.name} has become its county's market on the road, in place of ${ch.from.name}.`, ch.to.x, ch.to.y);
  const m: Markets = { gates, members: new Map(), book: new Map() };
  for (const [ci, g] of gates) {
    m.members.set(g.id, groups.get(ci)!);
    m.book.set(g.id, sim.ledger![countyKey(env, ci)]);
  }
  marketCache.set(sim, { day: sim.day, m });
  return m;
}

/** What a gate's county can spare, all its settlements together. */
function countySpare(c: TradeContext, members: Settlement[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const st of members) {
    const ri = c.info(st);
    if (!ri) continue;
    for (const [id, u] of Object.entries(spareAll(c.env, st, ri.need))) out[id] = (out[id] ?? 0) + u;
  }
  return out;
}

/**
 * Goods leaving through a county's gate: taken from its settlements by what each can spare. The
 * gate buys them at its own price (they earn from it, second hand); the county takes its fee.
 */
function drawFromCounty(c: TradeContext, m: Markets | null, gate: Settlement, id: string, units: number): void {
  const members = m?.members.get(gate.id);
  const ge = gate.economy!;
  if (!members || members.length < 2) {
    ge.stores[id] = Math.max(0, (ge.stores[id] ?? 0) - units);
    return;
  }
  const sp = members.map((st) => {
    const ri = c.info(st);
    return ri ? surplus(c.env, st, ri.need, id) : 0;
  });
  const total = sp.reduce((a, b) => a + b, 0);
  if (total <= 0) {
    ge.stores[id] = Math.max(0, (ge.stores[id] ?? 0) - units);
    return;
  }
  const price = ge.prices?.[id] ?? baseWorth(c.env, id);
  const book = m!.book.get(gate.id);
  members.forEach((st, i) => {
    const take = Math.min(units * (sp[i] / total), st.economy!.stores[id] ?? 0);
    if (take <= 0) return;
    st.economy!.stores[id] -= take;
    if (st === gate) return;
    const worth = take * price;
    ge.wealth = (ge.wealth ?? 0) - worth;
    st.economy!.wealth = (st.economy!.wealth ?? 0) + worth * (1 - MARKET_FEE);
    if (book) book.wealth += worth * MARKET_FEE;
  });
}

/** A gate's standing trade out (it has at most one), if any. */
const linkFrom = (sim: SimState, id: number) => sim.links?.find((l) => l.a === id);

/** Each month: settlements look for a good trade, and send a caravan if one is worth the road. */
export function tradeMonth(c: TradeContext): void {
  const { sim, env } = c;
  // A village joined to a town trades through the town (its goods are the town's).
  const live = sim.settlements.filter((s) => !s.ruined && s.economy && s.partOf === undefined);
  // Each settlement takes its turn every third month: it sets its prices and looks for a trade
  // (caravans take months on the road anyway). Partners' markets are read as they were last set,
  // or set now if they never were.
  const month = Math.floor(sim.day / 30);
  const turn = (st: Settlement) => (st.id + month) % 3 === 0;
  const spare = new Map<Settlement, Record<string, number>>();
  // With counties, only each county's gate trades with other counties (the sky and the deep as before).
  const markets = marketsOf(c);
  const trades = (st: Settlement) => !markets || !!st.layer || markets.members.has(st.id);
  const ready = (st: Settlement) => {
    if (spare.has(st)) return spare.get(st)!;
    const ri = c.info(st);
    if (!ri) return {};
    if (turn(st) || !st.economy!.prices) updatePrices(env, st, ri.need);
    const members = markets?.members.get(st.id);
    const sp = members && members.length > 1 ? countySpare(c, members) : spareAll(env, st, ri.need);
    spare.set(st, sp);
    return sp;
  };
  for (const st of live) if (turn(st)) ready(st);
  // How far the fastest way anywhere lets a caravan go (to skip partners plainly out of reach).
  let fastest = 1;
  for (let k = 0; k < sim.way.length; k++) if (sim.way[k]) fastest = Math.max(fastest, WAYS[sim.way[k]].speed);
  for (const a of live) {
    // A besieged town sends no caravans.
    if (!turn(a) || a.pop < 50 || a.besieged || !trades(a) || sim.caravans.some((v) => v.from === a.id)) continue;
    // A standing trade: to the same partner with the same goods, no looking about.
    const link = markets && !a.layer ? linkFrom(sim, a.id) : undefined;
    const ra = c.info(a);
    if (!ra) continue;
    const pA = a.economy!.prices ?? {};
    // Pack animals, where beasts that carry loads live round it.
    const k = landCell(env, a.x, a.y);
    const animalsHere = k >= 0 && env.beastInfo.some((b) => b.haul && (env.beastK[b.id]?.[k] ?? 0) > 0.2);
    const speed = ra.speed * (animalsHere ? 0.9 : 0.8);
    // Wagons where it knows the wheel carry half as much again.
    const wagons = knows(c.lib, a, 'carts') || knows(c.lib, a, 'wheel');
    const workers = Math.round(a.pop * ra.workShare) - (a.economy!.away ?? 0);
    const people = Math.max(3, Math.min(40, Math.round(workers * 0.08)));
    if (workers < people * 3) continue;
    const animals = animalsHere ? people * 2 : 0;
    const baseCapacity = (people * CARRY_PERSON + animals * CARRY_ANIMAL) * (wagons ? 1.5 : 1);
    let best: { b: Settlement; cargo: Record<string, number>; gain: number; worth: number; train: boolean; coal: number; ship: boolean; air: boolean } | null = null;
    // Towns that know airships fly their goods straight through the open air (the canopy's and sky
    // layers' air provinces), to towns with sky docks or airships of their own. A town on a sky
    // island trades only by air: by airship, or on its people's wings.
    const flies = knows(c.lib, a, 'airships') || knows(c.lib, a, 'mana-airships');
    const winged = ra.flies;
    const aloft = (st: Settlement) => !!st.layer && st.layer.startsWith('sky');
    // Coastal towns that know sailing may send their goods by ship, through the sea provinces.
    const sails = env.prov.real && coastal(c, a) && knows(c.lib, a, 'sailing');
    for (const b of link ? live.filter((q) => q.id === link.b) : live) {
      // A town under siege takes in no caravans.
      if (b === a || !trades(b) || b.besieged) continue;
      const d = c.dist(a.x, a.y, b.x, b.y);
      if (d > speed * Math.max(fastest, sails ? SHIP_PACE : 1, flies ? AIR_PACE : 1) * 25) continue;
      const docks = flies && (knows(c.lib, b, 'sky-docks') || knows(c.lib, b, 'airships') || knows(c.lib, b, 'mana-airships'));
      // To or from the islands: by air only.
      if ((aloft(a) || aloft(b)) && !docks && !winged) continue;
      // Days on the road, faster along trails, roads and railways; up to about 25 days away.
      const cells = pathBetween(c, a, b);
      let days = d / (speed * pathSpeed(sim, cells, env.fresh));
      let ship = false;
      let air = false;
      if (docks) {
        const ad = d / (speed * AIR_PACE);
        if (ad < days || aloft(a) || aloft(b)) [days, air] = [ad, true];
      } else if (winged && (aloft(a) || aloft(b))) [days, air] = [d / (speed * 1.5), true];
      if (!air && sails && coastal(c, b)) {
        const sp = seaPlanBetween(c, a, b);
        // A seafaring town's ships go faster (its own version of its culture).
        const sd = sp.landKm / speed + sp.seaKm / (speed * SHIP_PACE * townFx(sim, a).sail);
        if (sp.seaKm > 0 && sd < days) [days, ship] = [sd, true];
      }
      if (days > 25) continue;
      // A train, where the whole way is railway and there is coal to burn there and back.
      const coal = (2 * d * TRAIN_COAL_PER_100KM) / 100;
      const train = !ship && !air && allRail(sim, cells) && (a.economy!.stores.coal ?? 0) >= coal + 1;
      const capacity = baseCapacity * (train ? 10 : 1);
      const w = willingness(c, a, b);
      if (w <= 0) continue;
      const rb = c.info(b);
      if (!rb) continue;
      ready(b);
      const pB = b.economy!.prices ?? {};
      const cost = 1.15 + 0.02 * days;
      // What to take: its surplus, where the partner values it most against home.
      const sA = ready(a);
      const goods = Object.keys(sA)
        .map((id) => ({ id, ratio: (pB[id] ?? 0) / (pA[id] ?? Infinity), spare: sA[id] }))
        .filter((g) => g.spare > 0.5 && (link?.out.length ? link.out.includes(g.id) && g.ratio > 1 : g.ratio > cost))
        .sort((x, y) => y.ratio - x.ratio);
      if (!goods.length) continue;
      const cargo: Record<string, number> = {};
      let room = capacity;
      for (const g of goods.slice(0, 3)) {
        const u = Math.min(g.spare, room);
        if (u < 0.5) continue;
        cargo[g.id] = u;
        room -= u;
        if (room <= 0.5) break;
      }
      // Barter: the partner must have something to give back that home values more.
      const back = barterReturn(env, a, b, ready(b), cargo, capacity);
      let given = 0;
      for (const [id, u] of Object.entries(cargo)) given += u * (pA[id] ?? 0);
      let got = 0;
      for (const [id, u] of Object.entries(back)) got += u * (pA[id] ?? baseWorth(env, id));
      const gain = (got / cost - given) * w;
      if (gain > (link ? 0 : 2) && (!best || gain > best.gain)) best = { b, cargo, gain, worth: given, train, coal, ship, air };
    }
    if (!best) {
      if (link) link.fails++;
      continue;
    }
    // Between counties' gates, the trade stands: the next trips go the same way.
    if (link) {
      if (!link.out.length) link.out = Object.keys(best.cargo);
    } else if (markets && !a.layer && !best.b.layer) (sim.links ??= []).push({ a: a.id, b: best.b.id, out: Object.keys(best.cargo), back: [], since: sim.day, trips: 0, fails: 0 });
    // Off it goes.
    for (const [id, u] of Object.entries(best.cargo)) drawFromCounty(c, markets, a, id, u);
    if (best.train) a.economy!.stores.coal -= best.coal;
    a.economy!.away = (a.economy!.away ?? 0) + people;
    const cv: Caravan = { id: sim.nextId++, from: a.id, to: best.b.id, clan: a.clan, x: a.x, y: a.y, leg: 'out', cargo: best.cargo, people, animals, speed, worth: best.worth, started: sim.day, ...(best.train ? { train: true } : {}), ...(best.ship ? { ship: true } : {}), ...(best.air ? { air: true } : {}) };
    // Over land, the way it walks: the route's, or (while the route is young) one of its own (roads.ts).
    if (!cv.ship && !cv.air) {
      const [x, y] = a.id < best.b.id ? [a.id, best.b.id] : [best.b.id, a.id];
      // A train keeps to the railway.
      const way = best.train ? pathBetween(c, a, best.b) : traderWay(sim, env, sim.routes.find((r) => r.a === x && r.b === y), landCell(env, a.x, a.y), landCell(env, best.b.x, best.b.y), `s${a.id}`, `s${best.b.id}`);
      if (way && way.length > 1) {
        cv.path = way;
        cv.at = 0;
      }
    }
    sim.caravans.push(cv);
    traded(a, sim.day).out += best.worth;
    traded(a, sim.day).caravans++;
  }
}

function traded(st: Settlement, day: number) {
  const e = st.economy!;
  if (!e.traded || day - e.traded.since >= 360) e.traded = { out: 0, in: 0, caravans: 0, since: day };
  return e.traded;
}

/**
 * A day's walk along a caravan's way (out toward the far end, home toward the start): each point
 * it comes onto is worn. Returns whether it has reached the end of its leg.
 */
function walkPath(c: TradeContext, cv: Caravan): boolean {
  const { sim, env } = c;
  const P = cv.path!;
  const dir = cv.leg === 'out' ? 1 : -1;
  const end = dir > 0 ? P.length - 1 : 0;
  let pos = Math.max(0, Math.min(P.length - 1, cv.at ?? (dir > 0 ? 0 : end)));
  let budget = cv.speed;
  const wear = (cv.people + cv.animals) / 10;
  while (budget > 0) {
    const i = dir > 0 ? Math.floor(pos) : Math.ceil(pos);
    if (i === end) {
      pos = end;
      break;
    }
    const j = i + dir;
    const cost = stepCost(sim, env, P[i], P[j]);
    // The way has gone (flooded, or the land changed): it stops where it is.
    if (!Number.isFinite(cost)) break;
    const need = cost * (1 - Math.abs(pos - i));
    if (budget >= need) {
      budget -= need;
      pos = j;
      sim.traffic[P[j]] += wear;
    } else {
      pos += (dir * budget) / Math.max(cost, 1e-6);
      budget = 0;
    }
  }
  cv.at = pos;
  // Where it is: between the points it is walking between.
  const i = Math.floor(pos);
  const f = pos - i;
  const a = P[i];
  const b = P[Math.min(P.length - 1, i + 1)];
  const ax = env.x0 + (a % env.w) * env.step;
  const ay = env.y0 + Math.floor(a / env.w) * env.step;
  let dx = env.x0 + (b % env.w) * env.step - ax;
  if (env.wrapKm && Math.abs(dx) > env.wrapKm / 2) dx -= Math.sign(dx) * env.wrapKm;
  cv.x = ax + dx * f;
  cv.y = ay + (env.y0 + Math.floor(b / env.w) * env.step - ay) * f;
  if (env.wrapKm) cv.x = ((cv.x % env.wrapKm) + env.wrapKm) % env.wrapKm;
  return pos === end;
}

/** Each day: caravans walk on (round whatever blocks the way), barter on arrival, and come home. */
export function caravansDay(c: TradeContext): void {
  const { sim, env } = c;
  for (const cv of [...sim.caravans]) {
    const home = sim.settlements.find((s) => s.id === cv.from);
    const there = sim.settlements.find((s) => s.id === cv.to);
    const goal = cv.leg === 'out' ? there : home;
    const ri = home ? c.info(home) : null;
    if (!home || !ri) {
      sim.caravans = sim.caravans.filter((q) => q !== cv);
      continue;
    }
    if (!goal || (cv.leg === 'out' && goal.ruined)) {
      cv.leg = 'home';
      continue;
    }
    // On its way over land, point to point: wearing it as it goes, slower on rough ground and at fords.
    if (cv.path && !cv.ship && !cv.air) {
      if (walkPath(c, cv)) {
        if (cv.leg === 'out') arriveThere(c, cv, home, goal);
        else arriveHome(c, cv, home);
      } else if (sim.day - cv.started > 200) {
        if (cv.leg === 'out') cv.leg = 'home';
        else arriveHome(c, cv, home);
      }
      continue;
    }
    // Feet on the ground: the way gets worn.
    const k = c.cellAt(cv.x, cv.y);
    if (k >= 0 && env.land[k]) sim.traffic[k] += (cv.people + cv.animals) / 10;
    const d = c.dist(cv.x, cv.y, goal.x, goal.y);
    // Faster along the way it is on (or under sail).
    const step = cv.air ? cv.speed * AIR_PACE : cv.ship ? cv.speed * SHIP_PACE * townFx(sim, home).sail : cv.speed * (k >= 0 ? WAYS[sim.way[k]].speed : 1);
    if (d > step && cv.air) {
      // Aloft: straight through the open air, over land and sea alike.
      let dx = goal.x - cv.x;
      if (env.wrapKm && Math.abs(dx) > env.wrapKm / 2) dx -= Math.sign(dx) * env.wrapKm;
      cv.x += (dx * step) / d;
      cv.y += ((goal.y - cv.y) * step) / d;
      if (env.wrapKm) cv.x = ((cv.x % env.wrapKm) + env.wrapKm) % env.wrapKm;
      continue;
    }
    if (d > step && cv.ship) {
      // Under sail: straight from one sea province's middle to the next.
      const way = nextWaypoint(env, cv.x, cv.y, goal.x, goal.y, true);
      let dx = way.x - cv.x;
      if (env.wrapKm && Math.abs(dx) > env.wrapKm / 2) dx -= Math.sign(dx) * env.wrapKm;
      const dw = Math.hypot(dx, way.y - cv.y);
      const f = dw > step ? step / dw : 1;
      cv.x = cv.x + dx * f;
      cv.y = cv.y + (way.y - cv.y) * f;
      if (env.wrapKm) cv.x = ((cv.x % env.wrapKm) + env.wrapKm) % env.wrapKm;
      if (sim.day - cv.started > 200) {
        if (cv.leg === 'out') cv.leg = 'home';
        else arriveHome(c, cv, home);
      }
      continue;
    }
    if (d > step) {
      // Province to province on land (routes.ts).
      const way = nextWaypoint(env, cv.x, cv.y, goal.x, goal.y);
      let dx = way.x - cv.x;
      if (env.wrapKm && Math.abs(dx) > env.wrapKm / 2) dx -= Math.sign(dx) * env.wrapKm;
      const a0 = Math.atan2(way.y - cv.y, dx);
      let moved = false;
      for (const turn of [0, 0.5, -0.5, 1, -1, 1.5, -1.5]) {
        const nx = cv.x + Math.cos(a0 + turn) * step;
        const ny = cv.y + Math.sin(a0 + turn) * step;
        if (c.passableAt(ri, nx, ny)) {
          cv.x = env.wrapKm ? ((nx % env.wrapKm) + env.wrapKm) % env.wrapKm : nx;
          cv.y = ny;
          moved = true;
          break;
        }
      }
      // Lost the way, or gone on too long: turn for home (or, already going home, arrive as best it can).
      if (!moved || sim.day - cv.started > 200) {
        if (cv.leg === 'out') cv.leg = 'home';
        else arriveHome(c, cv, home);
      }
      continue;
    }
    if (cv.leg === 'out') arriveThere(c, cv, home, goal);
    else arriveHome(c, cv, home);
  }
}

function arriveThere(c: TradeContext, cv: Caravan, home: Settlement, b: Settlement): void {
  const { sim, env } = c;
  const ra = c.info(home);
  const rb = c.info(b);
  if (!ra || !rb || !b.economy || b.besieged) {
    cv.leg = 'home';
    return;
  }
  // Under an embargo now (laid while it was on the road): turned away at the gate.
  if (home.clan !== b.clan && relationOf(sim, home.clan, b.clan)?.embargo) {
    cv.leg = 'home';
    return;
  }
  updatePrices(env, b, rb.need);
  updatePrices(env, home, ra.need);
  const markets = marketsOf(c);
  const link = markets && !home.layer && !b.layer ? sim.links?.find((l) => l.a === home.id && l.b === b.id) : undefined;
  const members = markets?.members.get(b.id);
  let offer = members && members.length > 1 ? countySpare(c, members) : spareAll(env, b, rb.need);
  if (link?.back.length) offer = Object.fromEntries(Object.entries(offer).filter(([id]) => link.back.includes(id)));
  const back = barterReturn(env, home, b, offer, cv.cargo, (cv.people * CARRY_PERSON + cv.animals * CARRY_ANIMAL) * (knows(c.lib, home, 'carts') || knows(c.lib, home, 'wheel') ? 1.5 : 1) * (cv.train ? 10 : 1));
  // Nothing to be had for it now (things changed on the road): no deal; the goods go home again.
  if (!Object.keys(back).length) {
    if (link) link.fails++;
    cv.leg = 'home';
    return;
  }
  const pB = b.economy.prices ?? {};
  let worthIn = 0;
  for (const [id, u] of Object.entries(cv.cargo)) {
    b.economy.stores[id] = (b.economy.stores[id] ?? 0) + u;
    worthIn += u * (pB[id] ?? 0);
  }
  let worthOut = 0;
  for (const [id, u] of Object.entries(back)) {
    drawFromCounty(c, markets, b, id, u);
    worthOut += u * (pB[id] ?? 0);
  }
  traded(b, sim.day).in += worthIn;
  traded(b, sim.day).out += worthOut;
  const what = (o: Record<string, number>) => Object.keys(o).map((id) => resInfoOf(env, id)?.name.toLowerCase() ?? id).join(' and ') || 'nothing';
  // The route: the first trade along it is news.
  const [x, y] = home.id < b.id ? [home.id, b.id] : [b.id, home.id];
  let route = sim.routes.find((r) => r.a === x && r.b === y);
  if (!route) {
    route = { a: x, b: y, trips: 0, worth: 0, last: sim.day, ...(cv.path ? { path: cv.path, scouted: 1 } : {}) };
    sim.routes.push(route);
    const ca = sim.clans.find((q) => q.id === home.clan)?.name;
    const cb = sim.clans.find((q) => q.id === b.clan)?.name;
    if (!link) c.log(`Traders from ${home.name} reached ${b.name}${home.clan !== b.clan ? ` (clan ${ca ?? '?'} with clan ${cb ?? '?'})` : ''}: ${what(cv.cargo)} for ${what(back)}.`, b.x, b.y);
  }
  if (link) {
    if (!link.back.length) {
      link.back = Object.keys(back);
    }
    link.trips++;
  }
  route.trips++;
  if (home.culture !== b.culture) {
    note(sim, home.culture, 'foreignTrade');
    note(sim, b.culture, 'foreignTrade');
    noteBetween(sim, home.culture, b.culture, 'trades');
  }
  route.worth += worthIn;
  route.last = sim.day;
  cv.cargo = back;
  cv.leg = 'home';
}

function arriveHome(c: TradeContext, cv: Caravan, home: Settlement): void {
  const { sim, env } = c;
  const e = home.economy;
  if (e) {
    const p = e.prices ?? {};
    for (const [id, u] of Object.entries(cv.cargo)) {
      e.stores[id] = (e.stores[id] ?? 0) + u;
      traded(home, sim.day).in += u * (p[id] ?? baseWorth(env, id));
    }
    e.away = Math.max(0, (e.away ?? 0) - cv.people);
  }
  sim.caravans = sim.caravans.filter((q) => q !== cv);
}

/**
 * The yearly review of the standing trades between counties: each county's gate looked at again,
 * a trade whose gate has changed handed to the new one, and each trade kept, changed or ended. One that failed more often than it went has its goods picked
 * afresh; one between peoples no longer willing ends. One unused two years running ends.
 */
export function linksYear(c: TradeContext): void {
  const { sim } = c;
  const m = marketsOf(c, true);
  if (!m || !sim.links?.length) {
    if (!m) sim.links = [];
    return;
  }
  const byId = new Map(sim.settlements.map((q) => [q.id, q]));
  const gateFor = (id: number) => {
    if (m.members.has(id)) return id;
    // Its county's gate now, if it still stands.
    const st = byId.get(id);
    if (!st || st.layer) return -1;
    return m.gates.get(countyAt(c.env.pmap!, st.x, st.y))?.id ?? -1;
  };
  const name = (id: number) => byId.get(id)?.name ?? 'a lost town';
  const kept: TradeLink[] = [];
  for (const l of sim.links) {
    const a = gateFor(l.a);
    const b = gateFor(l.b);
    const sa = byId.get(a);
    const sb = byId.get(b);
    const year = sim.day - l.since >= 360;
    // A trade unused a year is let lie; unused a second year running, it ends.
    l.idle = year && l.trips === 0 ? (l.idle ?? 0) + 1 : 0;
    const dead = !sa || !sb || a === b || kept.some((k) => k.a === a) || willingness(c, sa, sb) <= 0 || l.idle >= 2;
    if (dead) {
      // Only a trade that was known (it stood a year) is news when it ends.
      if (l.told) c.log(`The standing trade between ${name(l.a)} and ${name(l.b)} has ended.`, byId.get(l.b)?.x, byId.get(l.b)?.y);
      continue;
    }
    [l.a, l.b] = [a, b];
    // A trade that has stood its first year, and gone, is news (the many that come to nothing pass quietly).
    if (!l.told && year && l.trips > 0) {
      l.told = true;
      const goods = (ids: string[]) => ids.map((id) => resInfoOf(c.env, id)?.name.toLowerCase() ?? id).join(' and ') || 'what they can';
      c.log(`${name(l.a)} and ${name(l.b)}, the markets of their counties, have a standing trade: ${goods(l.out)} for ${goods(l.back)}.`, byId.get(l.b)?.x, byId.get(l.b)?.y);
    }
    // More came to nothing than went well: the goods are picked afresh.
    if (l.fails > l.trips) [l.out, l.back] = [[], []];
    l.trips = 0;
    l.fails = 0;
    kept.push(l);
  }
  sim.links = kept;
}
