import { countiesOf, countyNear } from '../core/counties';
import type { Library } from '../core/library';
import { chainOf, lordTitle, NATURES, rankOf, titleName, topRank } from './court';
import { countyUse, settlementMakes } from './countyroom';
import { cultureOf } from './culture';
import type { Env } from './env';
import { resInfoOf } from './economy';
import { holderOf } from './land';
import { countyKey } from './ledger';
import { rulerTitle } from './nations';
import { yearOf, type Lord, type Settlement, type SimEvent, type SimState } from './state';
import { tierName } from './tiers';
import { baseWorth } from './trade';

/**
 * The chronicle (REDESIGN.md, "The county economy", stage 5): the world's events kept as lore.
 *
 * Each event is tagged as it happens: what kind it is (court, war, trade, rule, faith, learning,
 * people, ways), whether it is major (a reign, a war, a fall, a founding, a first discovery), the
 * county it happened in and the realm that held the land then. Far more are kept than before (the
 * minor ones go first), so a realm's or a county's story can be read back as a chronicle, filtered,
 * and copied out as text. Settlements, counties and lords each have a short story in prose, from
 * what they are now and what has happened to them.
 */

export const KINDS: { id: string; label: string; re: RegExp }[] = [
  { id: 'war', label: 'War', re: /\b(war|siege|besieg|surrender|took [A-Z]|army|armies|battle|raid|overrun|garrison|fallen to|broke and|beat off|rose and threw|destroyed|sabotage|spy)\b/i },
  { id: 'court', label: 'Court', re: /\b(granted|has died|goes back to their liege|has ordered|given out the land|market on the road|of the house of)\b/ },
  { id: 'rule', label: 'Rule', re: /\b(rules now|capital|throne|treaty|pact|vassal|tribute|embargo|ward|swore|bowed|claimant|high prince|is now the|government|realm)\b/i },
  { id: 'trade', label: 'Trade', re: /\b(trade|traders|caravan|has taken up [a-z]+ for its county)\b/i },
  { id: 'faith', label: 'Faith', re: /\b(faith|god|gods|temple|priest|holy|prophecy|omens|miracle|blessed|champion|walked among)\b/i },
  { id: 'learning', label: 'Learning', re: /\b(discovered|forgotten|took up|scholars|mage tower)\b/i },
  { id: 'ways', label: 'Roads', re: /\b(road|railway|bridge|track|ways|tunnel|disrepair)\b/i },
  { id: 'people', label: 'Peoples', re: /\b(founded|settled|village|grown into|grown over|dwindled|tribe|culture|people|language|speech|blended|race|rift|monster|ruins)\b/i },
];
/** A reign, a war, a fall, a founding, a first: the stuff of annals. */
const MAJOR = /(rules now|declared war|War[^.]* has ended\.|took [A-Z]|surrendered|has fallen|is no more|laid siege|the first in the world|has a new capital|Civil war|has grown into a (city|great city)|was destroyed|left in ruins|has given out the land|granted the duchy|for taking it|a new house|now have a head of faith|has grown into a language|have blended|made a|broke its treaty)/;

export const kindOf = (text: string): string => KINDS.find((k) => k.re.test(text))?.id ?? 'other';
export const isMajor = (text: string): boolean => MAJOR.test(text);

/** Events kept in all; past this the oldest minor ones go first. */
export const EVENTS_KEEP = 4000;

/** Tag an event as it is logged: its kind, whether it is major, and (with counties) its county and the realm holding the land. */
export function tagEvent(sim: SimState, env: Env | undefined, e: SimEvent): void {
  e.kind = kindOf(e.text);
  if (isMajor(e.text)) e.major = true;
  if (!env?.pmap || e.x === undefined || e.y === undefined) return;
  const ci = countyNear(env.pmap, e.x, e.y);
  if (ci < 0) return;
  e.county = countyKey(env, ci);
  const clan = holderOf(sim, countiesOf(env.pmap).counties[ci].province);
  if (clan >= 0) e.clan = clan;
}

/** Keep the log within bounds: the oldest minor events go first, then the oldest of all (a couple of hundred at a time, so it isn't trimmed at every event). */
export function keepEvents(sim: SimState): void {
  if (sim.events.length <= EVENTS_KEEP) return;
  const over = sim.events.length - (EVENTS_KEEP - 200);
  let dropped = 0;
  sim.events = sim.events.filter((e) => {
    if (dropped < over && !e.major) {
      dropped++;
      return false;
    }
    return true;
  });
  if (sim.events.length > EVENTS_KEEP) sim.events.splice(0, sim.events.length - EVENTS_KEEP);
}

export interface ChronicleFilter {
  clan?: number;
  county?: string;
  kinds?: string[];
  /** Words to look for (all of them). */
  text?: string;
  /** Names any one of which the event mentions (a settlement's, a lord's). */
  names?: string[];
  from?: number;
  to?: number;
  major?: boolean;
}

const mentions = (text: string, name: string) => new RegExp(`(^|[^A-Za-z])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^A-Za-z]|$)`).test(text);

/** The events that pass a filter, oldest first. */
export function chronicle(sim: SimState, f: ChronicleFilter): SimEvent[] {
  const words = (f.text ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  return sim.events.filter((e) => {
    if (f.clan !== undefined && e.clan !== f.clan) return false;
    if (f.county !== undefined && e.county !== f.county) return false;
    if (f.kinds?.length && !f.kinds.includes(e.kind ?? kindOf(e.text))) return false;
    if (f.major && !(e.major ?? isMajor(e.text))) return false;
    if (f.from !== undefined && yearOf(e.day) < f.from) return false;
    if (f.to !== undefined && yearOf(e.day) > f.to) return false;
    if (words.length) {
      const t = e.text.toLowerCase();
      if (!words.every((w) => t.includes(w))) return false;
    }
    if (f.names?.length && !f.names.some((n) => mentions(e.text, n))) return false;
    return true;
  });
}

/** A chronicle as plain text (Markdown): a title, then the events year by year. */
export function chronicleText(events: SimEvent[], title: string, intro: string[] = []): string {
  const out = [`# ${title}`, ''];
  for (const p of intro) out.push(p, '');
  let year = -1;
  for (const e of events) {
    const y = yearOf(e.day);
    if (y !== year) {
      if (year >= 0) out.push('');
      out.push(`## Year ${y}`, '');
      year = y;
    }
    out.push(`- ${e.major ? '**' : ''}${e.text}${e.major ? '**' : ''}`);
  }
  if (!events.length) out.push('Nothing is recorded.');
  return out.join('\n') + '\n';
}

// ---------------------------------------------------------------------------------------------
// Stories in prose

const raceName = (lib: Library, id: string) => lib.species.flatMap((s) => s.races).find((r) => r.id === id)?.name ?? id;
const goodName = (env: Env, id: string) => resInfoOf(env, id)?.name.toLowerCase() ?? id;
const list = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
const article = (w: string) => (/^[aeiou]/i.test(w) ? 'an' : 'a');
/** What a settlement makes most of in a year, by worth. */
function mainGoods(env: Env, st: Settlement, n = 3): string[] {
  return Object.entries(settlementMakes(st))
    .map(([id, v]) => ({ id, w: v * baseWorth(env, id) }))
    .sort((a, b) => b.w - a.w)
    .slice(0, n)
    .map((g) => goodName(env, g.id));
}
const nameOf = (sim: SimState, id: number) => sim.settlements.find((q) => q.id === id)?.name ?? 'a place now gone';

/** A settlement's story: what it is, who holds it, what it makes and trades, and what has befallen it. */
export function settlementStory(sim: SimState, env: Env, lib: Library, st: Settlement): string[] {
  const out: string[] = [];
  const cu = cultureOf(sim, st.culture);
  const tier = tierName(st).toLowerCase();
  const clan = sim.clans.find((q) => q.id === st.clan);
  if (st.ruined) out.push(`${st.name} lies in ruins${st.ruinedOn >= 0 ? `, abandoned in year ${yearOf(st.ruinedOn)}` : ''}. It was founded in year ${yearOf(st.founded)}.`);
  else
    out.push(
      `${st.name} is ${article(tier)} ${tier} of about ${Math.round(st.pop).toLocaleString()} people (${raceName(lib, st.race)}${cu ? `, of the ${cu.name}` : ''}), founded in year ${yearOf(st.founded)}${st.villageSince !== undefined ? ` (a village from year ${yearOf(st.villageSince)})` : ''}${clan?.realm?.capital === st.id ? `, and the capital of its realm` : ''}.`,
    );
  if (!st.ruined) {
    const chain = chainOf(sim, lib, st);
    if (env.pmap && !st.layer) {
      const ci = countyNear(env.pmap, st.x, st.y);
      const key = ci >= 0 ? `c:${countyKey(env, ci)}` : '';
      const cname = key && sim.titles?.[key] ? titleName(sim, env, key) : 'its county';
      if (chain.length) out.push(`It stands in ${cname}, held by ${chain.map((c) => c.title).join(', under ')}.`);
    }
    const goods = mainGoods(env, st);
    const order = (sim.lords ?? []).find((l) => l.order?.settlement === st.id)?.order;
    const deals = Object.values(sim.ledger ?? {}).flatMap((b) => b.deals);
    const buys = deals.filter((d) => d.to === st.id).map((d) => `${goodName(env, d.good)} from ${nameOf(sim, d.from)}`);
    const sells = deals.filter((d) => d.from === st.id).map((d) => `${goodName(env, d.good)} to ${nameOf(sim, d.to)}`);
    const roads = (sim.tradeRoutes ?? []).filter((r) => r.stops.includes(st.id));
    const mine = (sim.traders ?? []).filter((t) => t.home === st.id);
    const gateOf = Object.values(sim.ledger ?? {}).some((b) => b.gate === st.id);
    const trade = [
      goods.length ? `It lives most by ${list(goods)}.` : '',
      order ? `Its lord has ordered it to ${order.good === 'food' ? 'grow more food' : `work ${goodName(env, order.good)}`}.` : '',
      st.economy?.focus ? `Its county has it make ${goodName(env, st.economy.focus)}, which the county is short of.` : '',
      buys.length ? `It buys ${list(buys.slice(0, 3))}.` : '',
      sells.length ? `It sells ${list(sells.slice(0, 3))}.` : '',
      gateOf ? `It is its county's market on the road${roads.length ? `, a stop on ${list(roads.slice(0, 3).map((r) => r.name))}${roads.length > 3 ? ` and ${roads.length - 3} more` : ''}` : ''}.` : '',
      mine.length ? `${mine.length === 1 ? `The ${mine[0].house} traders are` : `${mine.length} trading houses are`} based here.` : '',
    ].filter(Boolean);
    if (trade.length) out.push(trade.join(' '));
    const now = [
      st.besieged ? `It is under siege, cut off from its county since year ${yearOf(st.besieged.since)}.` : '',
      st.patron && st.patron.until > sim.day ? `Scholars are kept here by ${st.patron.by < 0 ? 'the crown' : (sim.lords ?? []).find((l) => l.id === st.patron!.by)?.name ?? 'a patron'}.` : '',
    ].filter(Boolean);
    if (now.length) out.push(now.join(' '));
  }
  return out;
}

/** A county's story: its land, its lord, its settlements, its market and trade, and what it makes. */
export function countyStory(sim: SimState, env: Env, lib: Library, ci: number): string[] {
  if (!env.pmap) return [];
  const cm = countiesOf(env.pmap);
  const c = cm.counties[ci];
  const u = countyUse(sim, env);
  const cu = u?.use[ci];
  if (!c || !cu) return [];
  const key = countyKey(env, ci);
  const t = sim.titles?.[`c:${key}`];
  const clan = sim.clans.find((q) => q.id === holderOf(sim, c.province));
  const out: string[] = [];
  const name = t ? titleName(sim, env, `c:${key}`) : `A county of ${Math.round(c.area).toLocaleString()} square miles`;
  out.push(`${name.charAt(0).toUpperCase()}${name.slice(1)}: ${Math.round(c.area).toLocaleString()} square miles, room for ${c.room} (${Math.min(c.room, Math.round(cu.used))} taken)${clan ? `, in the land of ${clan.name}` : ', held by no realm'}.`);
  const seat = t?.seat !== undefined ? sim.settlements.find((q) => q.id === t.seat) : undefined;
  if (seat) {
    const chain = chainOf(sim, lib, seat);
    if (chain.length) out.push(`It is held by ${chain.map((x) => x.title).join(', under ')}.`);
  }
  const towns = [...cu.towns].sort((a, b) => b.pop - a.pop);
  if (towns.length || cu.sites.length)
    out.push(`${towns.length ? `Its settlements: ${list(towns.map((q) => `${q.name} (${tierName(q).toLowerCase()}, ${Math.round(q.pop).toLocaleString()})`))}.` : 'It has no settlement of its own.'}${cu.sites.length ? ` ${cu.sites.length} farm village${cu.sites.length === 1 ? '' : 's'} work its land.` : ''}`);
  const book = sim.ledger?.[key];
  const gate = book?.gate !== undefined ? sim.settlements.find((q) => q.id === book.gate) : undefined;
  if (book) {
    const roads = gate ? (sim.tradeRoutes ?? []).filter((r) => r.stops.includes(gate.id)) : [];
    const bought = towns.reduce((m, t) => m + (t.imports?.boughtLast ?? 0), 0);
    out.push(`${gate ? `Its market is at ${gate.name}, on the road. ` : ''}${book.deals.length} deal${book.deals.length === 1 ? '' : 's'} stand between its settlements; the county has taken ${Math.round(book.wealth).toLocaleString()} in fees.${roads.length ? ` It trades by ${list(roads.slice(0, 3).map((r) => r.name))}.` : ''}${bought > 0 ? ` Its towns buy about ${Math.round(bought / 12).toLocaleString()} people's food a month from the country at market.` : ''}${Object.keys(book.short).length ? ` It has gone short of ${list(Object.keys(book.short))}.` : ''}`);
  }
  const made: Record<string, number> = {};
  for (const q of towns) for (const [id, v] of Object.entries(settlementMakes(q))) made[id] = (made[id] ?? 0) + v * baseWorth(env, id);
  const top = Object.entries(made).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([id]) => goodName(env, id));
  if (top.length) out.push(`It lives most by ${list(top)}.`);
  return out;
}

/** A lord's story: who they are, what they hold, under whom and over whom, and how they rule. */
export function lordStory(sim: SimState, env: Env, lib: Library, l: Lord): string[] {
  const clan = sim.clans.find((q) => q.id === l.clan);
  const held = Object.entries(sim.titles ?? {}).filter(([, t]) => t.holder === l.id).sort((a, b) => rankOf(b[0]) - rankOf(a[0]));
  const rank = topRank(sim, l.id);
  const title = lordTitle(lib, clan, rank, l.female);
  const age = Math.floor((sim.day - l.born) / 360);
  const nature = NATURES[l.nature]?.label.toLowerCase() ?? l.nature;
  const out: string[] = [];
  out.push(`${title} ${l.name} of the house of ${l.house}, ${age} years old, ${article(nature)} ${nature} ${l.female ? 'woman' : 'man'}${l.general ? ', a general given land for taking it' : ''}, holding land since year ${yearOf(l.since)}.`);
  if (held.length) out.push(`${l.female ? 'She' : 'He'} holds ${list(held.map(([k]) => titleName(sim, env, k)))}.`);
  const top = held[0]?.[1];
  let liege = '';
  for (let up = top?.liege ?? ''; up; up = sim.titles?.[up]?.liege ?? '') {
    const h = sim.titles?.[up]?.holder;
    if (h === undefined || h === l.id) continue;
    const ll = h >= 0 ? sim.lords?.find((q) => q.id === h) : undefined;
    liege = ll ? `${lordTitle(lib, clan, topRank(sim, ll.id), ll.female)} ${ll.name}` : '';
    break;
  }
  if (!liege && clan?.realm) liege = `${rulerTitle(lib, clan)} ${clan.realm.ruler.name}`;
  const mine = new Set(held.map(([k]) => k));
  const vassals = new Set(Object.values(sim.titles ?? {}).filter((t) => mine.has(t.liege) && t.holder >= 0 && t.holder !== l.id).map((t) => t.holder));
  out.push(`${l.female ? 'She' : 'He'} answers to ${liege || 'no one'}${vassals.size ? `, and ${vassals.size} lord${vassals.size === 1 ? '' : 's'} answer to ${l.female ? 'her' : 'him'}` : ''}. ${l.female ? 'She' : 'He'} takes ${Math.round(l.rate * 100)}% from those below${l.income ? `; last year ${l.female ? 'she' : 'he'} took in ${Math.round(l.income).toLocaleString()} and paid on ${Math.round(l.paid ?? 0).toLocaleString()}` : ''}${l.spent ? `, and spent ${Math.round(l.spent).toLocaleString()} on works and scholars` : ''}. ${l.female ? 'Her' : 'His'} wealth stands at ${Math.round(l.wealth).toLocaleString()}.`);
  if (l.order) out.push(`${l.female ? 'She' : 'He'} has ordered ${nameOf(sim, l.order.settlement)} to ${l.order.good === 'food' ? 'grow more food' : `work ${goodName(env, l.order.good)}`} since year ${yearOf(l.order.since)}.`);
  if (l.kept) out.push('Kept by your hand.');
  return out;
}
