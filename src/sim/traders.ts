import { countyAt, countyNear } from '../core/counties';
import { note } from './culture';
import { noteBetween } from './cultureChange';
import { spotVoyage } from './countyroads';
import { payToll } from './court';
import { isFood, NEEDS, resInfoOf } from './economy';
import { countyKey, MARKET_FEE } from './ledger';
import { relationOf } from './politics';
import type { Settlement, SimState, Trader, TraderLeg, TradeRoute } from './state';
import { knows } from './tech';
import { baseWorth, CARRY_ANIMAL, CARRY_PERSON, countySpare, desire, marketsOf, traded, updatePrices, willingness, type Markets, type TradeContext } from './trade';
import { pathSpeed } from './ways';

/**
 * Trade roads and their traders (REDESIGN.md, "Rivers, counties, spots, paths and traders", step 4).
 *
 * No trader is moved about the map. A trade road is a line of stops (each county's market on the
 * road it passes through) over the spot network, from one market to another; roads join where they
 * share a stop. Each road has its traders: a merchant house of one of its markets, with its porters,
 * pack animals and wagons (so much it can carry), its wealth, and its round, planned at the quarterly
 * check: it loads what its county can spare that the markets further on pay more for, sells it stop
 * by stop where it is wanted, taking on there what home (or a market further on) wants with what it
 * earned, value for value, and turns back when its cargo is gone or it is as far out as it goes
 * (about 25 days), selling what it brought back at home. Each month it delivers by its round's
 * numbers (a month's share of a round): the goods are bought from and sold to the settlements of each
 * county, paid in coin; each county takes its fee; a market of another realm takes a toll for its
 * lord (halved under a trade treaty); a realm under embargo, or at odds, trades with it no more.
 * Where it is shown comes from its timetable. A trader that pays buys more animals, and a rich one
 * sets up another of its house on the road; one that loses two quarters running gives up; a road
 * with no traders for a year is let go.
 */

/** How far out a trader goes (days), and the share of a deal's worth a market of another realm takes as toll. */
export const RANGE_DAYS = 25;
export const TOLL = 0.05;
/** Boats' speed (km a day) down a river and up it (poled, towed or sailed against the stream). */
export const BOAT_DOWN_KM = 60;
export const BOAT_UP_KM = 20;
/** How much more a trader carries over the part of its road it goes by boat (a boat to every pack animal's load). */
const BOAT_CARRY = 3;
/** Days a trader spends at each stop. */
const STOP_DAYS = 1;
/** Prices further on must beat home's by this much to be worth the road. */
const MARGIN = 1.15;

/** The traders of a market's house at most (more for a bigger town). */
const maxTraders = (st: Settlement) => 1 + ((st.tier ?? 0) >= 2 ? 1 : 0) + ((st.tier ?? 0) >= 4 ? 1 : 0);

interface Stop {
  st: Settlement;
  members: Settlement[];
  spare: Record<string, number>;
  prices: Record<string, number>;
  pop: number;
  open: boolean;
}

/** What a trader can carry: porters and pack animals, wagons half as much again. */
export const capacityOf = (t: Pick<Trader, 'porters' | 'animals' | 'wagons'>) => (t.porters * CARRY_PERSON + t.animals * CARRY_ANIMAL) * (t.wagons ? 1.5 : 1);

/** A county's want of a good: what it would keep, less what its settlements hold. */
function wantOf(c: TradeContext, s: Stop, id: string): number {
  const r = resInfoOf(c.env, id);
  if (!r) return 0;
  const held = s.members.reduce((n, q) => n + (q.economy?.stores[id] ?? 0), 0);
  const need = c.info(s.st)?.need ?? 1;
  let target: number;
  if (r.food) {
    let food = 0;
    for (const q of s.members) for (const [g, v] of Object.entries(q.economy?.stores ?? {})) if (isFood(c.env, g)) food += v;
    return Math.max(0, s.pop * need * 5 - food);
  }
  const nd = NEEDS.find((n) => n.match(r));
  if (nd) target = nd.per * s.pop * 8;
  else target = desire(c.env, id, s.pop) * 6;
  return Math.max(0, target - held);
}

function stopOf(c: TradeContext, m: Markets, st: Settlement, home: Settlement, withSpare = true): Stop {
  const members = (m.members.get(st.id) ?? [st]).filter((q) => !q.ruined && q.economy);
  // Ruined or gone from the markets since: closed.
  if (st.ruined || !st.economy) return { st, members, spare: {}, prices: {}, pop: 0, open: false };
  const ri = c.info(st);
  const prices = ri ? updatePrices(c.env, st, ri.need) : st.economy.prices ?? {};
  // Closed: under siege, or its realm will not trade with the trader's.
  const open = !st.ruined && !st.besieged && !!st.economy && (st === home || willingness(c, home, st) > 0);
  return { st, members, spare: withSpare ? countySpare(c, members) : {}, prices, pop: members.reduce((n, q) => n + q.pop, 0), open };
}

/** A road's km from its start at each point of its way. */
function kmAlong(c: TradeContext, path: number[]): number[] {
  const { env } = c;
  const out = [0];
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    let dx = Math.abs((a % env.w) - (b % env.w));
    if (env.wrapKm) dx = Math.min(dx, env.w - dx);
    out.push(out[i - 1] + Math.hypot(dx, Math.floor(a / env.w) - Math.floor(b / env.w)) * env.step);
  }
  return out;
}

/** The point of a road's way nearest a place, at or after `from`. */
function nearestOn(c: TradeContext, path: number[], x: number, y: number, from: number): number {
  const { env } = c;
  let best = from;
  let bd = Infinity;
  for (let i = from; i < path.length; i++) {
    const k = path[i];
    const d = c.dist(env.x0 + (k % env.w) * env.step, env.y0 + Math.floor(k / env.w) * env.step, x, y);
    if (d < bd) [bd, best] = [d, i];
  }
  return best;
}

/** A new trade road between two markets: its way over the spot network, and a stop at each county market it passes. */
export function makeRoute(c: TradeContext, m: Markets, from: Settlement, to: Settlement): TradeRoute | null {
  const { sim, env } = c;
  const pm = env.pmap;
  if (!pm) return null;
  // By boat along the rivers where the market opening the road knows how.
  const boats = knows(c.lib, from, 'rafts') || knows(c.lib, from, 'sailing');
  const way = spotVoyage(sim, env, from.x, from.y, to.x, to.y, boats);
  if (!way || way.path.length < 2) return null;
  const path = way.path;
  const stops = [from.id];
  for (const k of path) {
    const ci = countyAt(pm, env.x0 + (k % env.w) * env.step, env.y0 + Math.floor(k / env.w) * env.step);
    const g = ci >= 0 ? m.gates.get(ci) : undefined;
    if (g && g !== to && !stops.includes(g.id)) stops.push(g.id);
  }
  stops.push(to.id);
  const byId = new Map(sim.settlements.map((q) => [q.id, q]));
  const at: number[] = [];
  let i = 0;
  for (const id of stops) {
    const st = byId.get(id)!;
    i = nearestOn(c, path, st.x, st.y, i);
    at.push(i);
  }
  at[at.length - 1] = path.length - 1;
  at[0] = 0;
  const km = kmAlong(c, path);
  const byBoat = way.boat.some((v) => v !== 0);
  const kmBoat = byBoat ? way.boat.reduce((n, v, q) => n + (v ? km[q + 1] - km[q] : 0), 0) : 0;
  const name = kmBoat > km[km.length - 1] * 0.5 ? `the river road from ${from.name} to ${to.name}` : `the road from ${from.name} to ${to.name}`;
  return { id: sim.nextId++, stops, path, at, km: at.map((q) => Math.round(km[q] * 10) / 10), ...(byBoat ? { boat: way.boat } : {}), since: sim.day, worth: 0, name };
}

/** How far of a trade road is by boat (km), all of it or between two of its points. */
export function boatKm(env: TradeContext['env'], r: TradeRoute, from = 0, to = r.path.length - 1): number {
  if (!r.boat) return 0;
  const km = kmAlong({ env } as TradeContext, r.path.slice(from, to + 1));
  let n = 0;
  for (let q = from; q < to; q++) if (r.boat[q]) n += km[q - from + 1] - km[q - from];
  return n;
}

/** Days for a trader over a stretch of its road, from one stop to another (faster on its tracks and roads; by boat faster downstream, slower up). */
function daysOver(c: TradeContext, r: TradeRoute, a: number, b: number, speed: number): number {
  const [i, j] = a < b ? [a, b] : [b, a];
  const cells = r.path.slice(r.at[i], r.at[j] + 1);
  if (!r.boat) return Math.abs(r.km[j] - r.km[i]) / Math.max(1, speed * pathSpeed(c.sim, cells, c.env.fresh));
  // Step by step: over land as ever, by boat with the stream or against it.
  const km = kmAlong(c, cells);
  const fwd = a < b ? 1 : -1;
  const land: number[] = [];
  let landKm = 0;
  let days = 0;
  for (let q = 0; q + 1 < cells.length; q++) {
    const m = r.boat[r.at[i] + q] ?? 0;
    const dk = km[q + 1] - km[q];
    if (!m) {
      landKm += dk;
      if (land[land.length - 1] !== cells[q]) land.push(cells[q]);
      land.push(cells[q + 1]);
    } else days += dk / (m * fwd > 0 ? BOAT_DOWN_KM : BOAT_UP_KM);
  }
  return days + (landKm > 0 ? landKm / Math.max(1, speed * pathSpeed(c.sim, land, c.env.fresh)) : 0);
}

/** A trader's speed (km a day): its people's, a little less loaded, more with pack animals. */
function speedOf(c: TradeContext, t: Trader, home: Settlement): number {
  return (c.info(home)?.speed ?? 20) * (t.animals > 0 ? 0.9 : 0.8);
}

/**
 * A trader's round on its road (per trip): what it loads at home, sells and buys at each stop on
 * the way out, where it turns back, and what it sells at home. Empty when nothing pays.
 */
export function planRound(c: TradeContext, m: Markets, t: Trader, r: TradeRoute, stopFor: (st: Settlement, home: Settlement) => Stop = (st, home) => stopOf(c, m, st, home)): void {
  const { sim, env } = c;
  const byId = new Map(sim.settlements.map((q) => [q.id, q]));
  const home = byId.get(t.home);
  const h = r.stops.indexOf(t.home);
  t.legs = [];
  if (!home || h < 0) return;
  const speed = speedOf(c, t, home);
  // More by boat: as much more as the share of its road it goes by water.
  const total = r.km[r.km.length - 1] || 1;
  const cap = capacityOf(t) * (1 + (BOAT_CARRY - 1) * Math.min(1, boatKm(c.env, r) / total));
  const H = stopFor(home, home);
  // The stops it can reach this way, within its range.
  const ahead: { s: Stop; idx: number; day: number }[] = [];
  for (let i = h + t.dir; i >= 0 && i < r.stops.length; i += t.dir) {
    const st = byId.get(r.stops[i]);
    if (!st) break;
    const day = daysOver(c, r, h, i, speed) + STOP_DAYS * Math.abs(i - h);
    if (day > RANGE_DAYS) break;
    ahead.push({ s: stopFor(st, home), idx: i, day });
  }
  if (!ahead.length) return;
  const priceAt = (s: Stop, id: string) => s.prices[id] ?? baseWorth(env, id);
  // Out: what home can spare that a stop further on pays well over home for, as much as they want of it.
  const offers = Object.entries(H.spare)
    .filter(([id, u]) => u > 0.5 && !!resInfoOf(env, id))
    .map(([id, u]) => {
      const open = ahead.filter((a) => a.s.open);
      const best = Math.max(0, ...open.map((a) => priceAt(a.s, id)));
      const want = open.filter((a) => priceAt(a.s, id) > priceAt(H, id) * MARGIN).reduce((n, a) => n + wantOf(c, a.s, id), 0);
      return { id, u, ratio: best / Math.max(1e-6, priceAt(H, id)), want };
    })
    .filter((o) => o.ratio > MARGIN && o.want > 0.5)
    .sort((a, b) => b.ratio - a.ratio);
  const cargo: Record<string, number> = {};
  let room = cap;
  for (const o of offers) {
    // Half what it can spare at a time, so a round never strips it bare.
    const u = Math.min(o.u * 0.5, o.want, room);
    if (u < 0.5) continue;
    cargo[o.id] = u;
    room -= u;
    if (room < 0.5) break;
  }
  if (!Object.keys(cargo).length) return;
  const legs: TraderLeg[] = [{ stop: home.id, day: 0, buy: { ...cargo }, sell: {} }];
  const back: Record<string, number> = {};
  let earned = 0;
  let turn = ahead[0];
  for (const a of ahead) {
    turn = a;
    const leg: TraderLeg = { stop: a.s.st.id, day: Math.round(a.day * 10) / 10, buy: {}, sell: {} };
    if (a.s.open) {
      // Sell where it pays.
      for (const [id, u] of Object.entries(cargo)) {
        if (u < 0.5 || priceAt(a.s, id) <= priceAt(H, id) * MARGIN) continue;
        const sell = Math.min(u, wantOf(c, a.s, id));
        if (sell < 0.5) continue;
        leg.sell[id] = sell;
        cargo[id] = u - sell;
        earned += sell * priceAt(a.s, id);
      }
      // Buy what home values well over here, with what it has earned, in the room it has.
      let carried = Object.values(cargo).reduce((n, v) => n + v, 0) + Object.values(back).reduce((n, v) => n + v, 0);
      const returns = Object.entries(a.s.spare)
        .filter(([id, u]) => u > 0.5 && !(id in cargo) && priceAt(H, id) > priceAt(a.s, id) * MARGIN && wantOf(c, H, id) > 0.5)
        .sort((x, y) => priceAt(H, y[0]) / priceAt(a.s, y[0]) - priceAt(H, x[0]) / priceAt(a.s, x[0]));
      for (const [id, u] of returns) {
        const afford = earned / priceAt(a.s, id);
        const buy = Math.min(u * 0.5, cap - carried, afford, wantOf(c, H, id) - (back[id] ?? 0));
        if (buy < 0.5) continue;
        leg.buy[id] = buy;
        back[id] = (back[id] ?? 0) + buy;
        earned -= buy * priceAt(a.s, id);
        carried += buy;
      }
    }
    if (Object.keys(leg.sell).length || Object.keys(leg.buy).length) legs.push(leg);
    // Its cargo gone: back home.
    if (Object.values(cargo).every((v) => v < 0.5)) break;
  }
  // Whatever is left unsold goes home again (it is not bought at home, then).
  for (const [id, u] of Object.entries(cargo)) if (u >= 0.5) legs[0].buy[id] -= u;
  for (const id of Object.keys(legs[0].buy)) if (legs[0].buy[id] < 0.5) delete legs[0].buy[id];
  if (!legs.some((l, i) => i > 0 && Object.keys(l.sell).length)) return;
  // Out and back (by boat, back may be quicker or slower than out).
  const roundDays = Math.max(4, Math.round(turn.day + daysOver(c, r, turn.idx, h, speed) + STOP_DAYS * Math.abs(turn.idx - h) + STOP_DAYS));
  if (Object.keys(back).length) legs.push({ stop: home.id, day: roundDays, buy: {}, sell: back });
  t.legs = legs;
  t.round = roundDays;
  t.turn = turn.idx;
}

/** How much of each good changes hands on a road each month, by stop (for its card): in (sold there) and out (bought there). */
export function routeFlows(sim: SimState, r: TradeRoute): Map<number, { in: Record<string, number>; out: Record<string, number> }> {
  const out = new Map<number, { in: Record<string, number>; out: Record<string, number> }>();
  for (const id of r.stops) out.set(id, { in: {}, out: {} });
  for (const t of sim.traders ?? []) {
    if (t.route !== r.id || !t.legs.length) continue;
    const f = 30 / t.round;
    for (const l of t.legs) {
      const row = out.get(l.stop);
      if (!row) continue;
      for (const [g, u] of Object.entries(l.sell)) row.in[g] = (row.in[g] ?? 0) + u * f;
      for (const [g, u] of Object.entries(l.buy)) row.out[g] = (row.out[g] ?? 0) + u * f;
    }
  }
  return out;
}

/** Where a trader is today by its timetable: a point of its road's way, and the stop it is at (if any). */
export function traderWhere(sim: SimState, r: TradeRoute, t: Trader): { k: number; at: number | null } {
  const h = r.stops.indexOf(t.home);
  const turn = t.turn ?? h;
  if (h < 0 || !t.legs.length || t.round <= 0) return { k: r.path[r.at[Math.max(0, h)]] ?? r.path[0], at: t.home };
  const phase = ((sim.day - t.start) % t.round + t.round) % t.round;
  const half = t.round / 2;
  // Out, then back, along the way between home and where it turns.
  const f = phase <= half ? phase / half : 1 - (phase - half) / half;
  const i = Math.round(r.at[h] + (r.at[turn] - r.at[h]) * f);
  const k = r.path[Math.max(0, Math.min(r.path.length - 1, i))];
  // At a stop: the one whose point it is on (within a point of the way).
  let at: number | null = null;
  for (let s = 0; s < r.stops.length; s++) if (Math.abs(r.at[s] - i) <= 1 && t.legs.some((l) => l.stop === r.stops[s])) at = r.stops[s];
  return { k, at };
}

/** Buy goods of a county for a trader: from its settlements by what each can spare, each paid at the market's price (less the county's fee). Returns what was had. */
function buyFrom(c: TradeContext, s: Stop, id: string, units: number, price: number, t: Trader): number {
  const have = s.members.map((q) => Math.max(0, (q.economy?.stores[id] ?? 0) - (q.economy?.reserve?.[id] ?? 0)));
  const total = have.reduce((a, b) => a + b, 0);
  const take = Math.min(units, total * 0.5);
  if (take <= 0) return 0;
  const book = c.sim.ledger?.[countyKeyOf(c, s.st)];
  s.members.forEach((q, i) => {
    const u = (take * have[i]) / total;
    if (u <= 0) return;
    q.economy!.stores[id] -= u;
    q.economy!.wealth = (q.economy!.wealth ?? 0) + u * price * (1 - MARKET_FEE);
  });
  if (book) book.wealth += take * price * MARKET_FEE;
  t.wealth -= take * price;
  return take;
}
/** A settlement's county key ('' outside any county). */
const countyKeyOf = (c: TradeContext, st: Settlement) => {
  const ci = c.env.pmap ? countyNear(c.env.pmap, st.x, st.y) : -1;
  return ci >= 0 ? countyKey(c.env, ci) : '';
};

/** The toll a market of another realm takes on a deal (halved under a trade treaty), none at home. */
function tollOf(sim: SimState, home: Settlement, st: Settlement): number {
  if (st.clan === home.clan) return 0;
  return relationOf(sim, home.clan, st.clan)?.pacts.some((p) => p.kind === 'trade') ? TOLL / 2 : TOLL;
}

/**
 * Each month: every trader delivers a month's share of its round (goods bought and sold, paid in
 * coin, fees and tolls taken), its road's way is worn by its people and beasts, and the roads'
 * records (sim.routes, for roads, learning and the cultures) are kept.
 */
export function tradersMonth(c: TradeContext): void {
  const { sim, env } = c;
  const m = marketsOf(c);
  if (!m || !sim.traders?.length) return;
  const byId = new Map(sim.settlements.map((q) => [q.id, q]));
  const routes = new Map((sim.tradeRoutes ?? []).map((r) => [r.id, r]));
  // Each market as it stands this month (its prices set once), shared by the traders who call there.
  const markets = new Map<number, Stop>();
  for (const t of sim.traders) {
    const r = routes.get(t.route);
    const home = byId.get(t.home);
    // Its home ruined since (it gives up at the next quarter).
    if (!r || !home || home.ruined || !home.economy || !t.legs.length) continue;
    const f = 30 / Math.max(1, t.round);
    const carried: Record<string, number> = {};
    const stop = (st: Settlement): Stop => {
      const base = markets.get(st.id) ?? markets.set(st.id, stopOf(c, m, st, st, false)).get(st.id)!;
      // Open to this trader: its realm will trade with the trader's.
      return { ...base, open: base.open && (st === home || willingness(c, home, st) > 0) };
    };
    let worth = 0;
    for (const l of t.legs) {
      const st = byId.get(l.stop);
      if (!st) continue;
      const s = stop(st);
      if (!s.open) {
        t.short = (t.short ?? 0) + 1;
        continue;
      }
      const toll = tollOf(sim, home, st);
      // Sold here.
      for (const [g, u] of Object.entries(l.sell)) {
        const units = Math.min(u * f, carried[g] ?? 0);
        if (units <= 0) continue;
        carried[g] -= units;
        const price = s.prices[g] ?? baseWorth(env, g);
        const value = units * price;
        st.economy!.stores[g] = (st.economy!.stores[g] ?? 0) + units;
        st.economy!.wealth = (st.economy!.wealth ?? 0) - value;
        const book = sim.ledger?.[countyKeyOf(c, st)];
        if (book) book.wealth += value * MARKET_FEE;
        if (toll) payToll(sim, env, st, value * toll);
        t.wealth += value * (1 - MARKET_FEE - toll);
        t.earned = (t.earned ?? 0) + value * (1 - MARKET_FEE - toll);
        traded(st, sim.day).in += value;
        worth += value;
      }
      // Bought here.
      for (const [g, u] of Object.entries(l.buy)) {
        const price = s.prices[g] ?? baseWorth(env, g);
        const got = buyFrom(c, s, g, u * f, price, t);
        if (got < u * f * 0.5) t.short = (t.short ?? 0) + 1;
        carried[g] = (carried[g] ?? 0) + got;
        t.earned = (t.earned ?? 0) - got * price;
        traded(st, sim.day).out += got * price;
      }
    }
    // Its people and beasts wear the way, there and back.
    const h = r.stops.indexOf(t.home);
    const turn = t.turn ?? h;
    const [i0, i1] = r.at[h] < r.at[turn] ? [r.at[h], r.at[turn]] : [r.at[turn], r.at[h]];
    const wear = ((t.porters + t.animals) / 10) * 2 * f;
    // (Not where it goes by boat.)
    for (let i = i0; i <= i1; i++) if (!r.boat || !r.boat[i - 1] || !r.boat[i]) sim.traffic[r.path[i]] += wear;
    // The roads' records, stop to stop along the stretch it travels.
    const [s0, s1] = h < turn ? [h, turn] : [turn, h];
    for (let s = s0; s < s1; s++) {
      const [a, b] = r.stops[s] < r.stops[s + 1] ? [r.stops[s], r.stops[s + 1]] : [r.stops[s + 1], r.stops[s]];
      let rec = sim.routes.find((q) => q.a === a && q.b === b);
      if (!rec) sim.routes.push((rec = { a, b, trips: 0, worth: 0, last: sim.day, path: r.path.slice(r.at[s], r.at[s + 1] + 1), scouted: 1 }));
      rec.trips += f;
      rec.worth += worth / Math.max(1, s1 - s0);
      rec.last = sim.day;
    }
    r.worth += worth;
    traded(home, sim.day).caravans += f;
  }
}

/**
 * Each quarter: traders plan their rounds again; those that pay grow (more animals, another of the
 * house on a rich road), those that lose two quarters running give up; markets with room for more
 * traders open new roads to the best market within reach; roads left with no traders a year are let go.
 */
export function tradersQuarter(c: TradeContext): void {
  const { sim, env } = c;
  const m = marketsOf(c);
  if (!m) return;
  const byId = new Map(sim.settlements.map((q) => [q.id, q]));
  const routes = (sim.tradeRoutes ??= []);
  const traders = (sim.traders ??= []);
  const gates = new Set(m.members.keys());
  const byRoute = new Map(routes.map((r) => [r.id, r]));
  // Each market as it stands this quarter (prices and what its county can spare, worked out once).
  const quarterly = new Map<number, Stop>();
  const stopFor = (st: Settlement, home: Settlement): Stop => {
    const base = quarterly.get(st.id) ?? quarterly.set(st.id, stopOf(c, m, st, st)).get(st.id)!;
    return { ...base, open: base.open && (st === home || willingness(c, home, st) > 0) };
  };
  // ---- The traders: kept, grown, or given up; their rounds planned again.
  const kept: Trader[] = [];
  // How many each market's house has (all of them, to hold the house to its number).
  const ofHome = new Map<number, number>();
  for (const t of traders) ofHome.set(t.home, (ofHome.get(t.home) ?? 0) + 1);
  for (const t of traders) {
    const r = byRoute.get(t.route);
    const home = byId.get(t.home);
    if (!r || !home || home.ruined || !gates.has(home.id) || r.stops.some((id) => !byId.get(id) || byId.get(id)!.ruined)) continue;
    const earned = t.earned ?? 0;
    t.fails = earned <= 0 ? t.fails + 1 : 0;
    if (t.fails >= 2 || (ofHome.get(t.home) ?? 0) > maxTraders(home)) {
      if (sim.day - t.since > 720) c.log(`The ${t.house} traders of ${home.name} have given up ${r.name}.`, home.x, home.y);
      ofHome.set(t.home, (ofHome.get(t.home) ?? 1) - 1);
      continue;
    }
    const cap = capacityOf(t);
    // A paying trader buys more pack animals (where beasts carry loads round home).
    if (earned > cap * 2 && t.wealth > cap * 20 && t.animals < t.porters * 4) {
      const more = Math.max(1, Math.round(t.porters * 0.5));
      t.animals += more;
      t.wealth -= more * 30;
    }
    t.earned = 0;
    t.short = 0;
    planRound(c, m, t, r, stopFor);
    kept.push(t);
    // A rich one sets up another of its house on the road.
    if (t.wealth > capacityOf(t) * 60 && (ofHome.get(t.home) ?? 0) < maxTraders(home)) {
      const n: Trader = { ...t, id: sim.nextId++, legs: [], wealth: t.wealth * 0.3, since: sim.day, start: sim.day, fails: 0, earned: 0, porters: Math.max(3, Math.round(t.porters * 0.6)), animals: Math.round(t.animals * 0.5) };
      t.wealth *= 0.7;
      planRound(c, m, n, r, stopFor);
      if (n.legs.length) {
        kept.push(n);
        ofHome.set(t.home, (ofHome.get(t.home) ?? 0) + 1);
      }
    }
  }
  sim.traders = kept;
  // ---- New roads: markets with room for more traders look to the best market within reach.
  const month = Math.floor(sim.day / 30);
  for (const g of m.members.keys()) {
    const home = byId.get(g);
    if (!home || home.ruined || home.besieged || home.pop < 50 || !home.economy) continue;
    // Each market looks once a year, its turn by its id.
    if ((home.id + Math.floor(month / 3)) % 4 !== 0) continue;
    if (sim.traders.filter((t) => t.home === g).length >= maxTraders(home)) continue;
    const ri = c.info(home);
    if (!ri) continue;
    const t0 = newTrader(c, home, 0, 1);
    const reach = speedOf(c, t0, home) * RANGE_DAYS;
    const H = stopFor(home, home);
    // The best market within reach by a rough reckoning of the trade (straight-line distance).
    let best: { st: Settlement; gain: number } | null = null;
    for (const o of m.members.keys()) {
      if (o === g) continue;
      const st = byId.get(o)!;
      const d = c.dist(home.x, home.y, st.x, st.y);
      if (d > reach * 0.8) continue;
      if (sim.traders.some((t) => t.home === g && byRoute.get(t.route)?.stops.includes(o))) continue;
      const S = stopFor(st, home);
      if (!S.open) continue;
      let gain = 0;
      for (const [id, u] of Object.entries(H.spare)) if (u > 0.5 && (S.prices[id] ?? 0) > (H.prices[id] ?? Infinity) * MARGIN) gain += Math.min(u, wantOf(c, S, id)) * ((S.prices[id] ?? 0) - (H.prices[id] ?? 0));
      gain /= 1 + d / 100;
      if (gain > 2 && (!best || gain > best.gain)) best = { st, gain };
    }
    if (!best) continue;
    // An old road between them, else a new one.
    let r = routes.find((q) => q.stops.includes(g) && q.stops.includes(best!.st.id));
    let fresh = false;
    if (!r) {
      r = makeRoute(c, m, home, best.st) ?? undefined;
      fresh = true;
    }
    if (!r) continue;
    const dir = r.stops.indexOf(best.st.id) > r.stops.indexOf(g) ? 1 : -1;
    const t = newTrader(c, home, r.id, dir as 1 | -1);
    planRound(c, m, t, r, stopFor);
    if (!t.legs.length) continue;
    if (fresh) {
      routes.push(r);
      byRoute.set(r.id, r);
      const what = (o: Record<string, number>) => Object.keys(o).map((id) => resInfoOf(env, id)?.name.toLowerCase() ?? id).join(' and ') || 'what they can';
      const backLeg = t.legs.length > 1 ? t.legs[t.legs.length - 1] : null;
      c.log(`A trade road opens from ${home.name} to ${best.st.name}${r.stops.length > 2 ? `, by way of ${r.stops.length - 2} market${r.stops.length === 3 ? '' : 's'}` : ''}: ${what(t.legs[0].buy)} out${backLeg && backLeg.stop === home.id ? `, ${what(backLeg.sell)} back` : ''}.`, home.x, home.y);
    }
    sim.traders.push(t);
    // Peoples who trade learn of each other.
    for (const id of r.stops) {
      const st = byId.get(id);
      if (st && st.culture !== home.culture) {
        note(sim, home.culture, 'foreignTrade');
        note(sim, st.culture, 'foreignTrade');
        noteBetween(sim, home.culture, st.culture, 'trades');
      }
    }
  }
  // ---- Roads with no traders a year are let go.
  for (const r of routes) {
    if (sim.traders.some((t) => t.route === r.id)) delete r.idleSince;
    else r.idleSince ??= sim.day;
  }
  sim.tradeRoutes = routes.filter((r) => r.idleSince === undefined || sim.day - r.idleSince < 360);
  for (const r of sim.tradeRoutes) r.worth *= 0.75;
}

/** A trader of a market's house: its porters, its pack animals where beasts carry loads round it, wagons where it knows the wheel. */
export function newTrader(c: TradeContext, home: Settlement, route: number, dir: 1 | -1): Trader {
  const { sim, env } = c;
  const ri = c.info(home);
  const workers = Math.round(home.pop * (ri?.workShare ?? 0.5));
  const porters = Math.max(3, Math.min(40, Math.round(workers * 0.08)));
  const k = Math.max(0, Math.min(env.n - 1, Math.round((home.y - env.y0) / env.step) * env.w + Math.round((home.x - env.x0) / env.step)));
  const beasts = env.beastInfo.some((b) => b.haul && (env.beastK[b.id]?.[k] ?? 0) > 0.2);
  const house = c.name ? c.name(home.culture) : home.name;
  return { id: sim.nextId++, route, home: home.id, dir, house, porters, animals: beasts ? porters * 2 : 0, wagons: knows(c.lib, home, 'carts') || knows(c.lib, home, 'wheel'), wealth: 20, legs: [], round: 30, start: sim.day, since: sim.day, fails: 0 };
}
