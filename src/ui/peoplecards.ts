import type { Library } from '../core/library';
import type { Env } from '../sim/env';
import { isFood, NEEDS, resInfoOf } from '../sim/economy';
import { baseWorth } from '../sim/trade';
import { bestWay, buildCost, knows, WAYS } from '../sim/ways';
import { closeLand, raceInfo, settlementTier, techOutlook } from '../sim/sim';
import { hasArchive, keepers } from '../sim/tech';
import { countyKey } from '../sim/ledger';
import { countyNear } from '../core/counties';
import { cultureOf, localText, MAX_TRADITIONS } from '../sim/culture';
import { acceptance, acceptanceWord, cultureColour } from '../sim/cultureChange';
import { familyOf } from '../sim/sister';
import { STANCE_WORDS } from '../sim/identity';
import { langName, languageOf, speakers } from '../sim/languages';
import { bundleOf, familyName, levelOf, similarity, TRAITS, treeNearness } from '../sim/traits';
import type { Army, Battle, Clan, LiveCulture, LiveFaith, LiveLanguage, RealmRelation, TradeRoute, War } from '../sim/state';
import type { Pop } from '../sim/pops';
import { kindName, total, UNIT_KINDS } from '../sim/battle';
import { govOf, preferredGov, realmName, rulerTitle } from '../sim/nations';
import { chainOf, lordTitle, NATURES, RATE_MAX, RATE_MIN, setLord, titleName, topRank } from '../sim/court';
import { chronicle, countyStory, lordStory, settlementStory } from '../sim/chronicle';
import { openChronicle, type ChronicleFocus } from './chronicle';
import { boatKm, capacityOf, routeFlows, traderWhere } from '../sim/traders';
import { opinionText, opinionWord, PACT_NAMES, relationOf } from '../sim/politics';
import { faithColour, faithOf, ORGANIZATION_WORDS, realmFaith } from '../sim/faith';
import { activeWars, overlordOf, REASON_WORDS, sideOf, tributariesOf, tributeLordOf, TRIBUTE_CRUSHING, vassalsOf, warOutlook, type WarContext } from '../sim/wars';
import { cultureFx } from '../sim/culture';
import { techTiers } from '../core/library';
import { dateText, DAYS_PER_YEAR, yearOf, type Settlement, type SetupRow, type SimState } from '../sim/state';
import { h, toast } from './dom';
import { HOLD_NAMES, type Rift } from '../sim/rifts';
import type { Horde } from '../sim/monsters';
import type { PeoplesDeps } from './peoples';

/** What is selected on the Peoples tab (its cards open): a settlement, a realm, a lord in its court, a battle report, a trade road. */
export interface Selection {
  settlement: number | null;
  realm: number | null;
  lord: number | null;
  battle: number | null;
  route: number | null;
}

/** What the cards work from: the tab's state and its ways to redraw. */
export interface CardContext {
  d: PeoplesDeps;
  sim(): SimState | null;
  env(): Env | null;
  lib(): Library;
  picked: Selection;
  render(): void;
  cellOf(x: number, y: number): number;
}

/**
 * The Peoples tab's cards (settlements, realms and their courts, wars and battles, trade roads,
 * faiths, cultures and tongues, knowledge, markets), for peoples.ts.
 */
export function peopleCards(cx: CardContext) {
  const d = cx.d;
  const picked = cx.picked;
  const clanOf = (id: number) => cx.sim()?.clans.find((c) => c.id === id);
  /** Two realms' dealings in a line: their treaties (tribute rates, shared roads, wards), any embargo, and a recent gift. */
  const relText = (rel: RealmRelation): string => {
    const nm = (id: number) => (clanOf(id) ? realmName(cx.lib(), clanOf(id)!) : 'a fallen realm');
    const parts = rel.pacts.map((p) => `${PACT_NAMES[p.kind]}${p.rate !== undefined ? ` ${Math.round(p.rate * 100)}%` : ''}${p.roads ? ' (shared roads and bridges)' : ''}${p.ward ? ` (ward: ${p.ward.name}, of ${nm(p.ward.from)})` : ''}`);
    if (rel.embargo) parts.push(`Embargo, laid by ${rel.embargo.by.map(nm).join(' and ')} in Y${yearOf(rel.embargo.since)}`);
    if (rel.lastGift && (cx.sim()?.day ?? 0) - rel.lastGift.day < 5 * DAYS_PER_YEAR) parts.push(`Gifts from ${nm(rel.lastGift.by)} worth ${rel.lastGift.worth.toLocaleString()} in Y${yearOf(rel.lastGift.day)}`);
    return parts.join(' · ');
  };
  const raceName = (id: string) => {
    for (const s of cx.lib().species) {
      const r = s.races.find((q) => q.id === id);
      if (r) return r.name === s.name ? r.name : `${r.name} (${s.name})`;
    }
    return id;
  };

  const VERB: Record<string, string> = { Logged: 'Logging', Mined: 'Mining', Quarried: 'Quarrying', Gathered: 'Gathering', Farmed: 'Growing', Fished: 'Fishing', Herded: 'Herding', Hunted: 'Hunting', Crafted: 'Making' };
  /** A settlement's work, stores and harvest (units: one feeds one person for a month). */
  const economyCard = (st: Settlement, needPer: number): HTMLElement => {
    const e = st.economy!;
    const name = (id: string) => resInfoOf(cx.env()!, id)?.name ?? id;
    const jobName = (key: string) =>
      key.startsWith('farm:') ? `Farming ${name(key.slice(5)).toLowerCase()}` : key.startsWith('herd:') ? 'Herding' : key.startsWith('fish:') ? 'Fishing' : key === 'gather' ? 'Gathering wild food' : key === 'hunt' ? 'Hunting' : `${VERB[resInfoOf(cx.env()!, key)?.source ?? ''] ?? 'Working'} ${name(key).toLowerCase()}`;
    const jobs = Object.entries(e.jobs).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
    const need = st.pop * needPer;
    const food = Object.entries(e.stores).filter(([id]) => isFood(cx.env()!, id)).sort((a, b) => b[1] - a[1]);
    const foodUnits = food.reduce((n, [, v]) => n + v, 0);
    const other = Object.entries(e.stores).filter(([id]) => !isFood(cx.env()!, id)).sort((a, b) => b[1] - a[1]).slice(0, 8);
    const yearWord = (y: number) => (y < 0.6 ? 'a failed harvest' : y < 0.9 ? 'a poor year' : y > 1.15 ? 'a good year' : 'an ordinary year');
    const u = (v: number) => Math.round(v).toLocaleString();
    return h('div', { class: 'tribe-card small econ' },
      h('div', { class: 'econ-head' }, 'Work'),
      jobs.length ? h('ul', { class: 'econ-list' }, ...jobs.map(([k, n]) => h('li', {}, h('span', {}, jobName(k)), h('span', { class: 'num' }, `${n}`)))) : h('div', { class: 'muted' }, 'Idle.'),
      (e.farmers ?? 0) > 0 && !jobs.some(([k]) => k.startsWith('farm:')) ? h('div', { class: 'muted' }, `${e.farmers} farmers work the fields in the growing season.`) : null,
      h('div', { class: 'econ-head' }, 'Food'),
      h('div', {}, `${u(foodUnits)} units in store: ${foodUnits >= need ? `about ${Math.floor(foodUnits / Math.max(1, need))} months` : 'less than a month'} of food.`),
      food.length ? h('ul', { class: 'econ-list' }, ...food.slice(0, 6).map(([id, v]) => h('li', {}, h('span', {}, name(id)), h('span', { class: 'num' }, u(v))))) : null,
      e.crop > 0 ? h('div', {}, `Growing: ${name(e.cropId).toLowerCase()}, about ${u(e.crop)} units so far.`) : null,
      e.harvest ? h('div', {}, `Last harvest: ${u(e.harvest.units)} units of ${name(e.cropId || '').toLowerCase() || 'crops'}, ${yearWord(e.harvest.year)} (Y${yearOf(e.harvest.day)}).`) : null,
      h('div', { class: 'econ-head' }, 'Other stores'),
      other.length ? h('ul', { class: 'econ-list' }, ...other.map(([id, v]) => h('li', {}, h('span', {}, name(id)), h('span', { class: 'num' }, u(v))))) : h('div', { class: 'muted' }, 'Nothing else kept.'),
      h('div', {}, `Needs beyond food (${NEEDS.map((n) => n.name.toLowerCase()).join(', ')}): ${Math.round(e.comfort * 100)}% met.`),
      ...marketPart(st),
      h('div', { class: 'muted' }, 'Units: one unit of a food feeds one person for a month.'),
    );
  };
  /** What a settlement knows of building ways, what it could build and what that costs, and what it keeps. */
  const waysCard = (st: Settlement): HTMLElement => {
    const L = cx.lib();
    const s = cx.sim()!;
    const e = cx.env()!;
    const mi = e.step * 0.621;
    const best = bestWay(L, st);
    const techName = (id: string) => L.techs.find((t) => t.id === id)?.name ?? id;
    const kindName = (k: string) => (k === 'wood' ? 'wood' : k === 'stone' ? 'stone' : resInfoOf(e, k)?.name.toLowerCase() ?? k);
    const costText = (c: Record<string, number>) => Object.entries(c).map(([k, v]) => `${(v * 1.609).toFixed(1)} ${kindName(k)}`).join(', ');
    let kept = 0;
    const upkeep: Record<string, number> = {};
    for (let k = 0; k < e.n; k++) {
      if (s.wayKeeper[k] !== st.id || s.way[k] < 2) continue;
      kept++;
      for (const [kind, v] of Object.entries(buildCost(s.way[k], best.tech))) upkeep[kind] = (upkeep[kind] ?? 0) + v * e.step * WAYS[s.way[k]].upkeep;
    }
    return h('div', { class: 'tribe-card small econ' },
      h('div', { class: 'econ-head' }, 'Ways'),
      h('div', {}, best.tier >= 2 ? `Can build: ${WAYS[best.tier].name.toLowerCase()} (${techName(best.tech)}), along its busy trade routes, a few stretches a year.` : 'Can build: trails only (worn by use). Better ways need know-how:'),
      h('ul', { class: 'econ-list' }, ...WAYS.slice(2).map((w) => {
        const tech = w.techs.find((t) => knows(L, st, t)) ?? w.techs[0];
        const ok = w.techs.some((t) => knows(L, st, t));
        return h('li', {}, h('span', {}, `${ok ? '✓' : '·'} ${w.name}`), h('span', { class: 'muted' }, `${techName(tech)}; per mile ${costText(buildCost(w.tier, tech))}; upkeep ${Math.round(w.upkeep * 100)}% a year`));
      })),
      h('div', {}, kept ? `Keeps about ${Math.round(kept * mi)} miles of built ways; upkeep a year: ${Object.entries(upkeep).map(([k, v]) => `${Math.round(v)} ${kindName(k)}`).join(', ')}. Unpaid, they fall back a tier.` : 'Keeps no built ways.'),
    );
  };
  /** Which culture a race will live by: its Library culture, or a folk culture grown from its homeland. */
  const startCultureText = (raceId: string): string => {
    const L = cx.lib();
    const sp = L.species.find((q) => q.races.some((r) => r.id === raceId));
    const made = L.cultures.find((c) => c.races.includes(raceId)) ?? (sp ? L.cultures.find((c) => c.species.includes(sp.id)) : undefined);
    return made ? `Culture: ${made.name} (from the Library).` : 'Culture: a folk culture will grow from its homeland and way of life (make one in the Library to choose it yourself).';
  };
  /** A realm: its government (parts), ruler, capital, centralization and how firmly it holds each town. */
  /** A realm's law on its land: the races kept out, and the author's hand to open or close it. */
  const landLaw = (cn: Clan): HTMLElement => {
    const s = cx.sim()!;
    const r = cn.realm!;
    const shut = r.closedTo ?? [];
    const others = [...new Set([...Object.keys(s.density ?? {}), ...s.clans.map((q) => q.race)])].filter((q) => q !== cn.race);
    const set = (race: string, close: boolean) => {
      closeLand(s, cn.id, race, close);
      d.changed();
      cx.render();
    };
    return h('div', {},
      h('div', { class: 'econ-head' }, 'Its land'),
      shut.length
        ? h('ul', { class: 'econ-list' }, ...shut.map((q) => h('li', {}, h('span', {}, `Closed to the ${raceName(q.race)}`, h('span', { class: 'muted' }, ` (since year ${yearOf(q.since)}${q.byHand ? ', by your hand' : ''})`)), h('button', { type: 'button', class: 'ghost small', onclick: () => set(q.race, false) }, 'Open'))))
        : h('div', { class: 'muted' }, 'Open to all: any people’s families may settle in its land.'),
      others.filter((q) => !shut.some((c) => c.race === q)).length
        ? h('div', { class: 'field-row small' }, h('select', { 'aria-label': 'Close its land to', onchange: (e: Event) => { const v = (e.target as HTMLSelectElement).value; if (v) set(v, true); } },
            h('option', { value: '' }, 'Close its land to…'),
            ...others.filter((q) => !shut.some((c) => c.race === q)).map((q) => h('option', { value: q }, `the ${raceName(q)}`))))
        : null,
      h('div', { class: 'muted' }, 'Families of a race it is closed to don’t spread into its provinces (those already there stay). A realm wary of others closes its land on its own once a race’s families are a good share of its countryside; one you open stays open.'),
    );
  };
  /** A settlement's holders, from its own up to the ruler (court.ts), with each one's nature and rate. */
  /** The chronicle window, for all or for one place, lord or realm; an event clicked selects the settlement it happened at. */
  const showChronicle = (focus?: ChronicleFocus) => {
    if (!cx.sim()?.started) {
      toast('Start the peoples (Peoples tab) to begin their chronicle.');
      return;
    }
    openChronicle({
      sim: () => cx.sim()!,
      realms: () => cx.sim()!.clans.filter((q) => q.realm).map((q) => ({ id: q.id, name: realmName(cx.lib(), q) })),
      goto: (x, y) => {
        const near = cx.sim()!.settlements.filter((q) => !q.layer).map((q) => ({ q, d: Math.hypot(q.x - x, q.y - y) })).sort((a, b) => a.d - b.d)[0];
        if (!near || near.d > 15) return;
        picked.settlement = near.q.id;
        picked.realm = null;
        cx.render();
        d.redraw();
      },
    }, focus);
  };
  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast('Copied as text.');
    } catch {
      toast('The browser would not copy it.');
    }
  };
  /** A settlement's story in prose, what has befallen it lately, and its county's story (chronicle.ts). */
  const storyPart = (st: Settlement): HTMLElement | null => {
    const s = cx.sim()!;
    if (!s.started || !cx.env()) return null;
    const e = cx.env()!;
    const L = cx.lib();
    const story = settlementStory(s, e, L, st);
    const ci = e.pmap && !st.layer ? countyNear(e.pmap, st.x, st.y) : -1;
    const cstory = ci >= 0 ? countyStory(s, e, L, ci) : [];
    const key = ci >= 0 ? countyKey(e, ci) : '';
    const cname = key && s.titles?.[`c:${key}`] ? titleName(s, e, `c:${key}`) : 'its county';
    const recent = chronicle(s, { names: [st.name] }).slice(-6).reverse();
    return h('div', { class: 'story' },
      h('div', { class: 'econ-head' }, 'Its story'),
      ...story.map((p) => h('p', {}, p)),
      recent.length ? h('ul', { class: 'event-log small' }, ...recent.map((ev) => h('li', {}, h('span', { class: 'muted' }, `Y${yearOf(ev.day)}: `), ev.text))) : null,
      h('div', { class: 'field-row small' },
        h('button', { type: 'button', class: 'ghost small', onclick: () => showChronicle({ label: st.name, filter: { names: [st.name] }, intro: story }) }, 'Its chronicle'),
        key ? h('button', { type: 'button', class: 'ghost small', onclick: () => showChronicle({ label: cname, filter: { county: key }, intro: cstory }) }, 'Its county’s chronicle') : null,
        h('button', { type: 'button', class: 'ghost small', onclick: () => void copyText([...story, ...(cstory.length ? ['', ...cstory] : [])].join('\n\n')) }, 'Copy its story'),
      ),
      cstory.length ? h('div', { class: 'econ-head' }, 'Its county') : null,
      ...cstory.map((p) => h('p', {}, p)),
    );
  };
  const holdersLine = (st: Settlement): HTMLElement | null => {
    const chain = chainOf(cx.sim()!, cx.lib(), st);
    if (!chain.length) return null;
    const order = chain[0].who?.order;
    const good = order && order.settlement === st.id ? (order.good === 'food' ? 'grow more food' : `work ${cx.env()?.resInfo.find((r) => r.id === order.good)?.name.toLowerCase() ?? order.good}`) : '';
    return h('div', {},
      h('span', { class: 'muted' }, 'Held by '),
      chain.map((c) => `${c.title}${c.who ? ` (${NATURES[c.who.nature]?.label.toLowerCase() ?? c.who.nature}, takes ${Math.round(c.rate * 100)}%)` : ` (takes ${Math.round(c.rate * 100)}%)`}`).join(', under '),
      good ? h('span', { class: 'muted' }, `. Ordered to ${good} since year ${yearOf(order!.since)} (besides its needs and its county's role).`) : '.',
      st.patron && st.patron.until > cx.sim()!.day
        ? h('div', { class: 'muted' }, `Scholars are kept here by ${st.patron.by < 0 ? 'the crown' : (() => { const l = cx.sim()!.lords?.find((q) => q.id === st.patron!.by); return l ? `${l.name} of the house of ${l.house}` : 'a patron'; })()}: it learns half as fast again.`)
        : null,
      st.besieged ? h('div', { class: 'muted' }, 'Under siege: its county deals stand but nothing gets through, no caravans come, and it pays no taxes.') : null,
    );
  };
  /** A realm's court (court.ts): its lords from the great lords down to the counties, each with their nature and rate, set by hand. */
  const courtPart = (cn: Clan): HTMLElement | null => {
    const s = cx.sim()!;
    const L = cx.lib();
    const r = cn.realm!;
    const lords = (s.lords ?? []).filter((l) => l.clan === cn.id);
    if (!lords.length && !r.taxed) return null;
    const ranked = lords.map((l) => ({ l, rank: topRank(s, l.id) })).sort((a, b) => b.rank - a.rank || (b.l.income ?? 0) - (a.l.income ?? 0));
    const shown = ranked.filter((x) => x.rank >= 2).slice(0, 12);
    const count = (k: number) => ranked.filter((x) => x.rank === k).length;
    const redo = () => {
      d.changed();
      cx.render();
    };
    const rateBox = (v: number, set: (v: number) => void) =>
      h('input', { type: 'number', class: 'small-num', min: String(RATE_MIN * 100), max: String(RATE_MAX * 100), step: '5', value: String(Math.round(v * 100)), 'aria-label': 'Rate (%)', title: 'What they take from those below them (10–60%)', onchange: (e: Event) => set(Number((e.target as HTMLInputElement).value) / 100) });
    return h('div', {},
      h('div', { class: 'econ-head' }, 'Its court'),
      h('div', {}, `${rulerTitle(L, cn)} ${r.ruler.name} takes `, rateBox(r.rate ?? RATE_MIN, (v) => { r.rate = Math.max(RATE_MIN, Math.min(RATE_MAX, v)); redo(); }), `% from those below${r.taxed ? `; last year ${Math.round(r.taxed).toLocaleString()} in taxes reached the crown` : ''}${r.spent ? `, which spent ${Math.round(r.spent).toLocaleString()} on royal roads and scholars` : ''}${r.treasury !== undefined ? `; its treasury holds ${Math.round(r.treasury).toLocaleString()}` : ''}.`),
      h('div', { class: 'muted' }, [4, 3, 2, 1].map((k) => (count(k) ? `${count(k)} ${lordTitle(L, cn, k, false).toLowerCase()}${count(k) === 1 ? '' : 's'}` : '')).filter(Boolean).join(', ') || 'No lords yet: the land is given out at the next year’s court.'),
      shown.length
        ? h('ul', { class: 'econ-list court-list' }, ...shown.map(({ l, rank }) => h('li', {},
            h('div', { class: 'clickable', title: 'Their story', onclick: () => { picked.lord = picked.lord === l.id ? null : l.id; cx.render(); } }, `${lordTitle(L, cn, rank, l.female)} ${l.name}`, h('span', { class: 'muted' }, ` of the house of ${l.house}, ${Math.floor((s.day - l.born) / 360)}${l.general ? ', a general' : ''}${l.income ? `; took ${Math.round(l.income).toLocaleString()}, paid ${Math.round(l.paid ?? 0).toLocaleString()}` : ''}${l.spent ? `, spent ${Math.round(l.spent).toLocaleString()} on works and scholars` : ''}; worth ${Math.round(l.wealth).toLocaleString()}`)),
            h('div', { class: 'court-ctl' },
              h('select', { 'aria-label': 'Nature', onchange: (e: Event) => { setLord(s, l.id, { nature: (e.target as HTMLSelectElement).value }); redo(); } }, ...Object.entries(NATURES).map(([k, n]) => h('option', { value: k, ...(k === l.nature ? { selected: '' } : {}) }, n.label))),
              rateBox(l.rate, (v) => { setLord(s, l.id, { rate: v }); redo(); }),
              '%',
              h('label', { class: 'small', title: 'Kept by your hand: never dies, and keeps their land' }, h('input', { type: 'checkbox', ...(l.kept ? { checked: '' } : {}), onchange: (e: Event) => { setLord(s, l.id, { kept: (e.target as HTMLInputElement).checked }); redo(); } }), ' keep'),
            ),
            picked.lord === l.id && cx.env()!
              ? (() => {
                  const story = lordStory(s, cx.env()!, L, l);
                  const label = `${lordTitle(L, cn, rank, l.female)} ${l.name}`;
                  const recent = chronicle(s, { names: [l.name] }).slice(-5).reverse();
                  return h('div', { class: 'story small' },
                    ...story.map((p) => h('p', {}, p)),
                    recent.length ? h('ul', { class: 'event-log small' }, ...recent.map((ev) => h('li', {}, h('span', { class: 'muted' }, `Y${yearOf(ev.day)}: `), ev.text))) : null,
                    h('div', { class: 'field-row small' },
                      h('button', { type: 'button', class: 'ghost small', onclick: () => showChronicle({ label, filter: { names: [l.name] }, intro: story }) }, 'Their chronicle'),
                      h('button', { type: 'button', class: 'ghost small', onclick: () => void copyText(story.join('\n\n')) }, 'Copy their story'),
                    ),
                  );
                })()
              : null,
          )))
        : null,
      ranked.filter((x) => x.rank >= 2).length > 12 ? h('div', { class: 'muted' }, `…and ${ranked.filter((x) => x.rank >= 2).length - 12} more.`) : null,
      h('div', { class: 'muted' }, 'Each lord takes their rate of what those below them take in, up to the crown; people pay their own holder. A lord’s nature sets their rate (10–60%) and their orders: the greedy, ambitious and industrious have their county’s seat work the good its land is richest in; the just, generous and cautious have it grow more food when it goes short. An order is worked besides the settlement’s needs and its county’s role, never in their place. Lords who value learning (ambitious, industrious, just, generous, pious) spend a tenth of their wealth a year on scholars at their seat, which learns half as fast again; the crown does the same at the capital. A county’s roads and bridges take materials from all its settlements, paid for by its lord (royal roads by the crown). Land passes to an heir where the realm hands land down, else back to the liege; conquered land goes to the general who took it.'),
    );
  };
  const realmCard = (cn: Clan): HTMLElement => {
    const L = cx.lib();
    const s = cx.sim()!;
    const r = cn.realm;
    const g = r ? govOf(L, r.gov) : undefined;
    const towns = s.settlements.filter((q) => !q.ruined && q.clan === cn.id).sort((a, b) => (b.control ?? 0) - (a.control ?? 0) || b.pop - a.pop);
    const tribes = s.tribes.filter((t) => t.clan === cn.id);
    const capital = towns.find((q) => q.id === r?.capital);
    const pref = preferredGov(s, L, cn.culture);
    const pg = pref.gov ? govOf(L, pref.gov) : undefined;
    const age = r ? Math.floor((s.day - r.ruler.born) / 360) : 0;
    const part = (label: string, v: string | string[] | undefined) => (v && (!Array.isArray(v) || v.length) ? h('li', {}, h('span', { class: 'muted' }, label), h('span', {}, Array.isArray(v) ? v.join(', ') : v)) : null);
    const pct = (v: number) => `${Math.round(v * 100)}%`;
    return h('div', { class: 'tribe-card small realm-card' },
      h('div', {}, h('span', { class: 'swatch', style: `background:${cn.colour}` }), h('b', {}, realmName(L, cn)), ` · ${raceName(cn.race)}`),
      cultureLine(cn.culture),
      (() => {
        const f = realmFaith(s, cn);
        return f ? h('div', {}, h('span', { class: 'swatch', style: `background:${faithColour(s, f)}` }), `Faith: the ${f.name}`, h('span', { class: 'muted' }, ` (${({ Tolerant: 'tolerates other faiths', Accepting: 'accepts other faiths', Wary: 'wary of other faiths', Intolerant: 'presses its faith on others', Hostile: 'persecutes other faiths' } as Record<string, string>)[f.tolerance] ?? ''})`)) : null;
      })(),
      ...(s.champions ?? []).filter((ch) => ch.clan === cn.id).map((ch) => h('div', {}, `Champion of ${L.gods.find((g) => g.id === ch.god)?.name ?? 'a god'}: ${ch.name} (its warriors fight the harder)`)),
      r ? h('div', {}, `${rulerTitle(L, cn)} ${r.ruler.name} of the house of ${r.ruler.house}, ${age} years old, ruling since year ${yearOf(r.ruler.since)}${r.reigns > 1 ? ` (reign ${r.reigns} of this realm)` : ''}.`) : null,
      s.started ? h('div', { class: 'field-row small' }, h('button', { type: 'button', class: 'ghost small', onclick: () => showChronicle({ label: realmName(L, cn), filter: { clan: cn.id } }) }, 'Its chronicle')) : null,
      h('div', {}, capital ? `Capital: ${capital.name}. ` : 'No capital: its tribes move with the seasons. ', `${towns.length} town${towns.length === 1 ? '' : 's'}, ${tribes.length} tribe${tribes.length === 1 ? '' : 's'}.`),
      g ? h('div', { class: 'econ-head' }, `Government: ${g.name}${r ? ` (since year ${yearOf(r.since)})` : ''}`) : null,
      g ? h('ul', { class: 'econ-list' }, part('Head', g.head), part('Ruling class', g.ruling), part('Land held by', g.land), part('Succession', g.succession), part('Legitimacy', g.legitimacy), part('Army', g.army), part('Law', g.law)) : null,
      h('div', { class: 'muted' }, pg ? `Its culture prefers: ${pg.name}${pref.hold ? ` (${pref.hold.toLowerCase()})` : ' (free to change)'}.` : 'Its culture has no preferred government: its conditions lead it (size, way of life, trade, the ways of rule it has learned).'),
      r && cultureOf(cx.sim()!, cn.culture) ? h('div', {}, `Its culture: the ${cultureOf(cx.sim()!, cn.culture)!.name}${r.accepted?.length ? `; also counts as its own the ${r.accepted.map((id) => cultureOf(cx.sim()!, id)?.name ?? '?').join(', the ')}` : ''}`, h('span', { class: 'muted' }, ' — accepted peoples share its privileges, so their elites have reason to take up its ways.')) : null,
      r ? h('div', {}, `Centralization: ${pct(r.centralization)}`, h('span', { class: 'muted' }, ' — how far its orders are felt; raised by writing, records, taxes, riders and roads.')) : null,
      r ? landLaw(cn) : null,
      r ? courtPart(cn) : null,
      towns.length > 1 ? h('div', { class: 'econ-head' }, 'How firmly it holds its towns') : null,
      towns.length > 1 ? h('ul', { class: 'econ-list' }, ...towns.slice(0, 12).map((q) => h('li', { class: 'clickable', onclick: () => { picked.settlement = q.id; picked.realm = null; cx.render(); d.redraw(); } }, h('span', {}, q.name, q.id === r?.capital ? h('span', { class: 'muted' }, ' (capital)') : null, q.culture !== cn.culture && cultureOf(s, q.culture) ? h('span', { class: 'muted' }, ` · ${cultureOf(s, q.culture)!.name}`) : null), h('span', { class: 'num' }, pct(q.control ?? 0))))) : null,
      towns.length > 12 ? h('div', { class: 'muted' }, `…and ${towns.length - 12} more.`) : null,
      ...politicsPart(cn, towns),
      ...warPart(cn),
    );
  };
  /** A realm's wars, and the realms it may go to war with (the reason, and the chance each year). */
  const warPart = (cn: Clan): (HTMLElement | null)[] => {
    const s = cx.sim()!;
    const L = cx.lib();
    if (!s.started) return [];
    const wars = activeWars(s).filter((w) => sideOf(w, cn.id));
    const c = warContextUI();
    const outlook = s.clans
      .filter((o) => o !== cn)
      .map((o) => ({ o, w: warOutlook(c, cn, o) }))
      .filter((x) => x.w && x.w.chance > 0.001)
      .sort((a, b) => b.w!.chance - a.w!.chance)
      .slice(0, 4);
    const heroes = cn.realm?.heroes ?? [];
    const lord = overlordOf(s, cn.id);
    const payLord = tributeLordOf(s, cn.id);
    const vassals = vassalsOf(s, cn.id).map((v) => clanOf(v)).filter((q): q is Clan => !!q);
    const payers = tributariesOf(s, cn.id).map((v) => clanOf(v)).filter((q): q is Clan => !!q);
    const princes = cn.realm?.highPrinces ?? [];
    // The tribute between two realms (its rate, what was paid last year, how it weighs).
    const tribute = (a: number, b: number) => relationOf(s, a, b)?.pacts.find((p) => p.kind === 'vassal' || p.kind === 'tributary');
    const rateText = (p: ReturnType<typeof tribute>) => (p ? `${Math.round((p.rate ?? 0.1) * 100)}% of what it can spare${(p.rate ?? 0.1) >= TRIBUTE_CRUSHING ? ', crushing: out of its own food' : ''}${p.paid ? `; last year worth ${p.paid.toLocaleString()}` : ''}` : '');
    return [
      lord !== undefined && clanOf(lord) ? h('div', {}, `A vassal of ${realmName(L, clanOf(lord)!)}: it pays tribute (${rateText(tribute(cn.id, lord))}) and follows it to war.`) : null,
      payLord !== undefined && clanOf(payLord) ? h('div', {}, `Pays tribute to ${realmName(L, clanOf(payLord)!)} (${rateText(tribute(cn.id, payLord))}), otherwise free.`) : null,
      vassals.length ? h('div', {}, `Vassals: ${vassals.map((v) => `${realmName(L, v)} (${Math.round((tribute(cn.id, v.id)?.rate ?? 0.1) * 100)}%)`).join(', ')}.`) : null,
      payers.length ? h('div', {}, `Tributaries: ${payers.map((v) => `${realmName(L, v)} (${Math.round((tribute(cn.id, v.id)?.rate ?? 0.1) * 100)}%)`).join(', ')}.`) : null,
      lord !== undefined || payLord !== undefined || vassals.length || payers.length ? h('div', { class: 'muted' }, 'Tribute starts at a tenth and follows the overlord’s mood: lighter for a people it thinks well of, heavier for an old enemy (wars, raids and risings remembered), up to three fifths, enough to starve it out and take it. Heavy tribute breeds resentment and risings; a tributary grown strong stops paying; a long-loyal one may be set free.') : null,
      princes.length ? h('div', { class: 'econ-head' }, 'High princes') : null,
      princes.length ? h('ul', { class: 'econ-list' }, ...princes.map((p) => h('li', {}, h('span', {}, `${p.name} of the house of ${p.house}`), h('span', { class: 'muted' }, `once ${p.was}, since Y${yearOf(p.since)}`)))) : null,
      heroes.length ? h('div', { class: 'econ-head' }, 'Heroes and generals at home') : null,
      heroes.length ? h('ul', { class: 'econ-list' }, ...heroes.map((hr) => h('li', {}, h('span', {}, hr.name, h('span', { class: 'muted' }, ` · ${hr.kind}`)), h('span', { class: 'muted' }, `${'★'.repeat(Math.max(1, Math.min(5, hr.power)))} · ${hr.deeds} deed${hr.deeds === 1 ? '' : 's'}`)))) : null,
      wars.length ? h('div', { class: 'econ-head' }, 'At war') : null,
      ...wars.map((w) => h('div', {}, `${w.name}: ${sideOf(w, cn.id) === 'attackers' ? 'attacking' : 'defending'}, war score ${Math.round(w.score)}`)),
      outlook.length && !wars.length ? h('div', { class: 'econ-head' }, 'Might go to war with') : null,
      ...(!wars.length ? outlook.map(({ o, w }) => h('div', { class: 'muted' }, `${realmName(L, o)}: ${REASON_WORDS[w!.reason]}, ${Math.round(w!.chance * 1000) / 10}% a year (odds ${w!.odds.toFixed(1)} to 1)`)) : []),
    ];
  };
  /** A realm's family, claimants, factions and relations with other realms. */
  const politicsPart = (cn: Clan, towns: Settlement[]): (HTMLElement | null)[] => {
    const L = cx.lib();
    const s = cx.sim()!;
    const r = cn.realm;
    if (!r || !s.started) return [];
    const yrs = (born: number) => Math.floor((s.day - born) / 360);
    const fam = r.family ?? [];
    const claims = r.claimants ?? [];
    const restless = towns.filter((q) => (q.unrest ?? 0) > 0).sort((a, b) => (b.unrest ?? 0) - (a.unrest ?? 0));
    const rels = Object.entries(s.realmRelations ?? {})
      .map(([k, rel]) => {
        const [a, b] = k.split('|').map(Number);
        const other = a === cn.id ? b : b === cn.id ? a : -1;
        const oc = clanOf(other);
        return oc ? { oc, rel } : null;
      })
      .filter((x): x is NonNullable<typeof x> => !!x)
      .sort((a, b) => b.rel.pacts.length - a.rel.pacts.length || b.rel.opinion - a.rel.opinion);
    const why = { heir: 'a passed-over heir', 'true line': 'the true line, put aside', marriage: 'by marriage', exile: 'driven out, in exile' } as const;
    return [
      fam.length ? h('div', { class: 'econ-head' }, 'The royal family') : null,
      fam.length ? h('ul', { class: 'econ-list' }, ...fam.map((k) => h('li', {}, h('span', {}, `${k.name} of ${k.house}`), h('span', { class: 'muted' }, `${k.female ? 'daughter' : 'son'}, ${yrs(k.born)}`)))) : null,
      claims.length ? h('div', { class: 'econ-head' }, 'Claimants to the throne') : null,
      claims.length ? h('ul', { class: 'econ-list' }, ...claims.map((q) => h('li', {}, h('span', {}, `${q.name} of ${q.house}`, h('span', { class: 'muted' }, ` · ${why[q.why]}${q.hostedBy !== undefined && clanOf(q.hostedBy) ? ` with ${realmName(L, clanOf(q.hostedBy)!)}` : ''}`)), h('span', { class: 'num' }, `${Math.round(q.backing * 100)}% backing`)))) : null,
      restless.length ? h('div', { class: 'econ-head' }, 'Discontented towns (a faction may rise)') : null,
      restless.length ? h('ul', { class: 'econ-list' }, ...restless.slice(0, 8).map((q) => h('li', {}, h('span', {}, q.name), h('span', { class: 'muted' }, `loyalty ${Math.round((q.loyalty ?? 0) * 100)}%, ${q.unrest} yr${q.unrest === 1 ? '' : 's'}`)))) : null,
      r.betrayals ? h('div', { class: 'muted' }, `It has broken ${r.betrayals} treat${r.betrayals === 1 ? 'y' : 'ies'} without cause; everyone remembers.`) : null,
      rels.length ? h('div', { class: 'econ-head' }, 'Relations with other realms') : null,
      rels.length
        ? h('ul', { class: 'econ-list' }, ...rels.slice(0, 10).map(({ oc, rel }) => h('li', {},
            h('span', {}, h('span', { class: 'swatch', style: `background:${oc.colour}` }), realmName(L, oc), relText(rel) ? h('div', { class: 'muted' }, relText(rel)) : null, (rel.hostileUntil ?? -1) > s.day ? h('div', { class: 'muted' }, 'Takes up a quarrel against it') : null),
            h('span', { class: 'muted', title: 'Opinion, from −100 (hatred) to +100 (fast friends); 0 is no dealings at all' }, `${opinionWord(rel.opinion)} (${opinionText(rel.opinion)})${rel.heard ? ', by report' : ''}`))))
        : null,
    ];
  };
  const armyLine = (a: Army): string => {
    const s = cx.sim()!;
    const cn = clanOf(a.clan);
    const tgt = s.settlements.find((q) => q.id === a.target);
    const foe = (s.armies ?? []).find((q) => q.id === a.target);
    const doing = a.goal === 'home' ? 'going home' : a.siege ? `besieging ${tgt?.name ?? '?'} (${a.siege.days} days${a.siege.breach ? `, walls ${Math.round(a.siege.breach * 100)}% breached` : ''})` : foe ? `marching to meet the ${foe.name}` : tgt ? `marching on ${tgt.name}` : 'holding';
    const mix = a.units ? ` (${UNIT_KINDS.filter((k) => (a.units![k] ?? 0) >= 1).map((k) => `${Math.round(a.units![k] ?? 0).toLocaleString()} ${kindName(k, a.specialists)}`).join(', ')})` : '';
    const heroes = (a.heroes ?? []).slice(1).map((h) => h.name);
    const fighting = (a.engagedUntil ?? -1) > s.day ? '; fighting a battle' : '';
    return `The ${a.name} (${cn ? realmName(cx.lib(), cn) : '?'}): ${Math.round(a.men).toLocaleString()}${mix} under ${a.general}${heroes.length ? ` with ${heroes.join(', ')}` : ''}${fighting}, morale ${Math.round(a.morale * 100)}%, food for ${Math.max(0, Math.round((a.supply / Math.max(1, a.men)) * 30))} days; ${doing}`;
  };
  /** How war looks from a realm: its enemies, and the realms it may go to war with (and why). */
  const warContextUI = (): WarContext => {
    const s = cx.sim()!;
    const L = cx.lib();
    return {
      sim: s,
      env: cx.env()!,
      lib: L,
      rand: () => 0.5,
      dist: (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by),
      cellAt: (x, y) => cx.cellOf(x, y),
      log: () => {},
      name: () => '',
      lifespan: () => 70,
      might: (race, culture) => (raceInfo(L, race, culture, s.cultures)?.might ?? 1) * cultureFx(s, culture).fight,
      speed: (race, culture) => (raceInfo(L, race, culture, s.cultures)?.speed ?? 15) * 0.9,
    };
  };
  /**
   * A trade road's card (traders.ts): its treaties, its stops (each with the goods coming in and
   * going out a month and the traders there now, and the other roads that meet there), and its
   * traders (their house and home, people, beasts and wagons, what they carry, wealth and round).
   */
  const routeCard = (r: TradeRoute): HTMLElement => {
    const s = cx.sim()!;
    const e = cx.env()!;
    const byId = new Map(s.settlements.map((q) => [q.id, q]));
    const traders = (s.traders ?? []).filter((t) => t.route === r.id);
    const flows = routeFlows(s, r);
    const where = new Map(traders.map((t) => [t.id, traderWhere(s, r, t)]));
    const goods = (o: Record<string, number>) => Object.entries(o).filter(([, v]) => v >= 0.05).sort((a, b) => b[1] - a[1]).map(([g, v]) => `${resInfoOf(e, g)?.name.toLowerCase() ?? g} ${v >= 10 ? Math.round(v) : v.toFixed(1)}`).join(', ');
    const name = (id: number) => byId.get(id)?.name ?? 'a place now gone';
    // Treaties between the realms along it.
    const clans = [...new Set(r.stops.map((id) => byId.get(id)?.clan).filter((q): q is number => q !== undefined))];
    const treaties: string[] = [];
    for (let i = 0; i < clans.length; i++)
      for (let j = i + 1; j < clans.length; j++) {
        const rel = relationOf(s, clans[i], clans[j]);
        if (!rel) continue;
        const [a, b] = [clanOf(clans[i]), clanOf(clans[j])];
        if (!a || !b) continue;
        const kinds = rel.pacts.map((p) => p.kind);
        if (rel.embargo) treaties.push(`${realmName(cx.lib(), a)} and ${realmName(cx.lib(), b)}: an embargo (no trade between them)`);
        if (kinds.length) treaties.push(`${realmName(cx.lib(), a)} and ${realmName(cx.lib(), b)}: ${kinds.map((k) => (k === 'trade' ? 'a trade treaty (tolls halved)' : `a ${k} pact`)).join(', ')}`);
      }
    const close = h('button', { type: 'button', class: 'ghost small', onclick: () => { picked.route = null; cx.render(); d.redraw(); } }, 'Close');
    return h('div', { class: 'tribe-card small route-card' },
      h('div', {}, h('strong', {}, r.name.charAt(0).toUpperCase() + r.name.slice(1)), h('span', { class: 'muted' }, ` · since year ${yearOf(r.since)} · ${Math.round((r.km[r.km.length - 1] ?? 0) * 0.621)} miles${r.boat ? ` (${Math.round(boatKm(e, r) * 0.621)} by river)` : ''} · ${r.stops.length} stops`)),
      h('div', { class: 'muted' }, clans.length > 1 ? (treaties.length ? `Treaties: ${treaties.join('; ')}.` : 'No treaties between the realms along it: a market of another realm takes a toll of a twentieth.') : 'Within one realm: no tolls.'),
      h('div', { class: 'econ-head' }, 'Stops'),
      h('ul', { class: 'econ-list' }, ...r.stops.map((id) => {
        const st = byId.get(id);
        const f = flows.get(id) ?? { in: {}, out: {} };
        const here = traders.filter((t) => where.get(t.id)?.at === id);
        const others = (s.tradeRoutes ?? []).filter((q) => q.id !== r.id && q.stops.includes(id));
        const clan = st ? clanOf(st.clan) : undefined;
        return h('li', { class: 'route-stop' },
          h('div', {}, h('span', { class: 'link', onclick: () => { if (st) { picked.settlement = st.id; picked.realm = null; cx.render(); d.redraw(); } } }, name(id)), clan ? h('span', { class: 'muted' }, ` · ${realmName(cx.lib(), clan)}`) : null),
          goods(f.in) ? h('div', { class: 'muted' }, `In a month: ${goods(f.in)}`) : null,
          goods(f.out) ? h('div', { class: 'muted' }, `Out a month: ${goods(f.out)}`) : null,
          here.length ? h('div', {}, `Here now: ${here.map((t) => `the ${t.house} traders`).join(', ')}`) : null,
          others.length ? h('div', {}, h('span', { class: 'muted' }, 'Also on: '), ...others.flatMap((q, i) => [i ? ', ' : '', h('span', { class: 'link', onclick: () => { picked.route = q.id; cx.render(); d.redraw(); } }, q.name)])) : null,
        );
      })),
      h('div', { class: 'econ-head' }, `Traders (${traders.length})`),
      traders.length
        ? h('ul', { class: 'econ-list' }, ...traders.map((t) => {
            const w = where.get(t.id);
            const turn = t.turn !== undefined ? name(r.stops[t.turn]) : '';
            return h('li', { class: 'route-stop' },
              h('div', {}, h('b', {}, `The ${t.house} traders`), h('span', { class: 'muted' }, ` of ${name(t.home)}, since year ${yearOf(t.since)}`)),
              h('div', { class: 'muted' }, `${t.porters} porters, ${t.animals} pack animals${t.wagons ? ', wagons' : ''}: they carry ${Math.round(capacityOf(t))} loads. Worth ${Math.round(t.wealth).toLocaleString()}.`),
              t.legs.length ? h('div', { class: 'muted' }, `A round of ${t.round} days out to ${turn} and back: ${goods(t.legs[0].buy) || 'nothing'} out${t.legs.length > 1 && t.legs[t.legs.length - 1].stop === t.home ? `, ${goods(t.legs[t.legs.length - 1].sell)} back` : ''} (each trip).`) : h('div', { class: 'muted' }, 'Nothing pays on the road this quarter.'),
              h('div', {}, w?.at !== null && w?.at !== undefined ? `Now at ${name(w.at)}.` : 'Now on the road.'),
            );
          }))
        : h('div', { class: 'muted' }, 'No traders on it now: it is let go after a year without.'),
      close,
    );
  };
  /** A battle's report: the sides by kind of fighter, their heroes, each phase, and how it ended (once the fighting is over). */
  const battleReport = (b: Battle): HTMLElement => {
    const s = cx.sim()!;
    const r = b.report;
    const war = (s.wars ?? []).find((w) => w.id === b.war);
    const going = (b.until ?? b.day) > s.day;
    const head = h('div', {}, h('strong', {}, b.name), h('span', { class: 'muted' }, ` · ${war?.name ?? ''} · ${dateText(b.day)}${r ? ` · ${r.ground}` : ''}`));
    const close = h('button', { type: 'button', class: 'ghost small', onclick: () => { picked.battle = null; cx.render(); } }, 'Close');
    if (!r) return h('div', { class: 'tribe-card small battle-report' }, head, h('div', {}, `${b.a.army} (${b.a.men}) against ${b.b.army} (${b.b.men}): ${clanOf(b.winner)?.name ?? '?'} won; ${b.a.lost} and ${b.b.lost} fell.`), close);
    const n = (v: number | undefined) => Math.round(v ?? 0).toLocaleString();
    const kinds = UNIT_KINDS.filter((k) => (r.sides[0].units[k] ?? 0) >= 1 || (r.sides[1].units[k] ?? 0) >= 1);
    const lostBy = (i: 0 | 1, k: (typeof UNIT_KINDS)[number]) => r.phases.reduce((m, p) => m + (p.lost[i][k] ?? 0), 0);
    return h('div', { class: 'tribe-card small battle-report' },
      head,
      h('table', { class: 'clan-table small' },
        h('thead', {}, h('tr', {}, h('th', {}, ''), ...r.sides.map((sd) => h('th', {}, h('span', { class: 'swatch', style: `background:${clanOf(sd.clan)?.colour ?? '#888'}` }), sd.label)))),
        h('tbody', {},
          ...kinds.map((k) => h('tr', {}, h('td', {}, kindName(k, r.sides[0].units.specialists ? r.sides[0].specialists : r.sides[1].specialists)), ...([0, 1] as const).map((i) => h('td', { class: 'num' }, going ? n(r.sides[i].units[k]) : `${n(r.sides[i].units[k])} (−${n(lostBy(i, k))})`)))),
          h('tr', {}, h('td', {}, h('b', {}, 'All')), ...([0, 1] as const).map((i) => h('td', { class: 'num' }, h('b', {}, going ? n(total(r.sides[i].units)) : `${n(total(r.sides[i].units))} (−${n(r.phases.reduce((m, p) => m + total(p.lost[i]), 0))})`)))),
          h('tr', {}, h('td', {}, 'Heroes'), ...r.sides.map((sd) => h('td', {}, sd.heroes.join(', ') || '—'))),
        ),
      ),
      going
        ? h('p', { class: 'muted' }, 'The armies are still fighting. The full report comes when the fighting stops.')
        : h('div', {},
            ...r.phases.map((p) => h('div', {}, h('span', { class: 'econ-head' }, `${p.name}: `), p.text)),
            ...r.notes.map((t) => h('div', { class: 'muted' }, t)),
            h('div', {}, h('b', {}, r.outcome)),
          ),
      close,
    );
  };
  /** A war: its sides, reason, score and weariness, armies and latest battles. */
  const warCard = (w: War): HTMLElement => {
    const L = cx.lib();
    const s = cx.sim()!;
    const side = (ids: number[]) => ids.map((id) => clanOf(id)).filter((q): q is Clan => !!q);
    const names = (ids: number[]) => side(ids).map((q) => h('span', {}, h('span', { class: 'swatch', style: `background:${q.colour}` }), realmName(L, q), ` (weariness ${Math.round((w.weariness[q.id] ?? 0) * 100)}%)`));
    const armies = (s.armies ?? []).filter((a) => a.war === w.id);
    const battles = (s.battles ?? []).filter((b) => b.war === w.id).slice(-5).reverse();
    const lead = w.score >= 15 ? 'the attackers lead' : w.score <= -15 ? 'the defenders lead' : 'neither side leads';
    const goal = s.settlements.find((q) => q.id === w.goalTown);
    return h('details', { class: 'culture-card small', open: w.ended === undefined },
      h('summary', {}, h('strong', {}, w.name), h('span', { class: 'muted' }, ` · Y${yearOf(w.started)}${w.ended !== undefined ? `–${yearOf(w.ended)}` : ', going on'}`)),
      h('div', { class: 'tribe-card econ' },
        h('div', {}, `Why: ${REASON_WORDS[w.reason]}${goal ? ` (${goal.name})` : ''}${w.goalHouse ? ` (the house of ${w.goalHouse})` : ''}.`),
        h('div', {}, h('b', {}, 'Attackers: '), ...names(w.attackers)),
        h('div', {}, h('b', {}, 'Defenders: '), ...names(w.defenders)),
        w.ended === undefined ? h('div', {}, `War score ${w.score >= 0 ? '+' : ''}${Math.round(w.score)}: ${lead}. ${w.battles} battle${w.battles === 1 ? '' : 's'}; fallen: ${w.losses.attackers.toLocaleString()} attackers, ${w.losses.defenders.toLocaleString()} defenders.`) : h('div', {}, w.outcome ?? ''),
        armies.length ? h('div', { class: 'econ-head' }, 'Armies in the field') : null,
        armies.length ? h('ul', { class: 'econ-list' }, ...armies.map((a) => h('li', {}, h('span', {}, armyLine(a))))) : null,
        battles.length ? h('div', { class: 'econ-head' }, 'Latest battles') : null,
        battles.length ? h('ul', { class: 'econ-list' }, ...battles.map((b) => h('li', { class: 'clickable', title: 'Show the battle report', onclick: () => { picked.battle = b.id; cx.render(); document.querySelector('.battle-report')?.scrollIntoView({ block: 'nearest' }); } }, h('span', {}, `${b.name} (Y${yearOf(b.day)})`), h('span', { class: 'muted' }, (b.until ?? b.day) > s.day ? 'fighting…' : `${clanOf(b.winner)?.name ?? '?'} won · ${b.a.lost}/${b.b.lost} fell`)))) : null,
      ),
    );
  };
  const faithLine = (id: string | undefined, shift?: { to: string; progress: number }): HTMLElement | null => {
    const f = faithOf(cx.sim()!, id);
    if (!f) return null;
    return h('div', {}, h('span', { class: 'swatch', style: `background:${faithColour(cx.sim()!, f)}` }), `Faith: the ${f.name}`, shift && faithOf(cx.sim()!, shift.to) ? h('span', { class: 'muted' }, ` · being drawn to the ${faithOf(cx.sim()!, shift.to)!.name} (${Math.round(shift.progress * 100)}%)`) : null);
  };
  /** A faith: what it believes, how organized and fervent it is, its holy sites and gods, and who follows it. */
  const faithCard = (f: LiveFaith): HTMLElement => {
    const L = cx.lib();
    const s = cx.sim()!;
    const towns = s.settlements.filter((q) => !q.ruined && q.faith === f.id);
    const tribes = s.tribes.filter((t) => t.faith === f.id);
    const people = towns.reduce((n, q) => n + q.pop, 0) + tribes.reduce((n, t) => n + t.pop, 0);
    const realms = s.clans.filter((q) => realmFaith(s, q) === f);
    const seat = s.settlements.find((q) => q.id === f.seat);
    const gods = f.gods.map((id) => L.gods.find((g) => g.id === id)?.name ?? id);
    return h('details', { class: 'culture-card small' },
      h('summary', {}, h('span', { class: 'swatch', style: `background:${faithColour(s, f)}` }), h('strong', {}, f.name), ` · ${Math.round(people).toLocaleString()} people`, h('span', { class: 'muted' }, ` · ${towns.length} settlements, ${tribes.length} tribes`)),
      h('div', { class: 'tribe-card econ' },
        h('div', {}, f.source ? `From the Library${f.hold ? ` (${f.hold.toLowerCase()} for its followers)` : ''}.` : f.blend ? `A blend of the ${f.blend.map((id) => faithOf(s, id)?.name ?? 'old faiths').join(' and the ')}, born year ${yearOf(f.founded)}.` : f.parent ? `Broke from the ${faithOf(s, f.parent)?.name ?? 'old faith'} in year ${yearOf(f.founded)}.` : 'The folk belief of its people’s homeland.'),
        h('div', {}, `Belief: ${f.nature.join(', ') || '—'} · Leads: ${f.leader || '—'} · Other faiths: ${f.tolerance.toLowerCase()}`),
        h('div', {}, `Organization: ${ORGANIZATION_WORDS[f.organization]}${seat ? `, seated at ${seat.name}` : ''}`),
        h('div', {}, `Fervour: ${Math.round(f.fervour * 100)}%`, h('span', { class: 'muted' }, ' — rises with holy sites held and the gods’ deeds; falls with losses, and in an old great hierarchy.')),
        h('div', { class: 'econ-head' }, 'Tenets'),
        f.tenets.length
          ? h('ul', { class: 'econ-list' }, ...f.tenets.map((t) => {
              const tn = L.tenets.find((q) => q.id === t.id);
              return h('li', { title: tn?.effects ?? '' }, h('span', {}, tn?.name ?? t.id), h('span', { class: 'muted' }, tn?.levels[t.level]?.name ?? ''));
            }))
          : h('div', { class: 'muted' }, 'None.'),
        h('div', { class: 'econ-head' }, 'Holy sites'),
        f.holySites.length ? h('ul', { class: 'econ-list' }, ...f.holySites.map((hs) => h('li', {}, h('span', {}, hs.name), h('span', { class: 'muted' }, `${hs.kind}${hs.held ? '' : ' · lost'}`)))) : h('div', { class: 'muted' }, 'None.'),
        h('div', {}, gods.length ? `Gods: ${gods.join(', ')}` : 'No gods named (make gods in the Library and give them to a faith, or favour a people with them).'),
        realms.length ? h('div', {}, `The faith of: ${realms.map((q) => realmName(L, q)).join(', ')}`) : null,
      ),
    );
  };
  /** The gods: who they watch over, their champions, and what they have done lately. */
  const godsPart = (): (HTMLElement | null)[] => {
    const L = cx.lib();
    const s = cx.sim()!;
    const worshipped = L.gods.filter((g) => (s.faiths ?? []).some((f) => f.gods.includes(g.id)));
    if (!worshipped.length) return [];
    const off = s.gods && !s.gods.active;
    return [
      h('h3', {}, 'The gods'),
      off ? h('p', { class: 'muted small' }, 'Religion is belief only in this world (World settings): the gods do not act.') : null,
      ...worshipped.map((g) => {
        const champs = (s.champions ?? []).filter((ch) => ch.god === g.id);
        const last = s.godActs?.[g.id];
        const deeds = s.events.filter((e) => e.text.startsWith(g.name)).slice(-3).reverse();
        return h('div', { class: 'tribe-card small' },
          h('div', {}, h('strong', {}, g.name), g.titles ? h('span', { class: 'muted' }, `, ${g.titles}`) : null, g.domains.length ? h('span', { class: 'muted' }, ` · ${g.domains.join(', ')}`) : null),
          h('div', {}, `Worshipped by: ${(s.faiths ?? []).filter((f) => f.gods.includes(g.id)).map((f) => f.name).join(', ')}`),
          h('div', { class: 'muted' }, last !== undefined ? `Last acted in year ${yearOf(last)}.` : 'Has not acted yet.'),
          champs.length ? h('div', {}, `Champions: ${champs.map((ch) => `${ch.name} (${clanOf(ch.clan) ? realmName(L, clanOf(ch.clan)!) : '?'})`).join(', ')}`) : null,
          deeds.length ? h('ul', { class: 'econ-list' }, ...deeds.map((e) => h('li', {}, h('span', { class: 'muted' }, `Y${yearOf(e.day)}: ${e.text}`)))) : null,
        );
      }),
    ];
  };
  /** Who a place's people are: its pops, biggest first. */
  const popsTable = (pops: Pop[]): HTMLElement => {
    const s = cx.sim()!;
    const CLS: Record<string, string> = { elite: 'Elite', middle: 'Middle', commoner: 'Commoner' };
    const all = pops.reduce((n, q) => n + q.n, 0) || 1;
    return h('details', { class: 'pops' },
      h('summary', {}, `Its people: ${pops.filter((q) => q.n >= 1).length} group${pops.filter((q) => q.n >= 1).length === 1 ? '' : 's'}`),
      h('table', { class: 'pops-table' },
        h('tr', {}, ...['People', 'Race', 'Culture', 'Speaks', 'Goods and homes', 'Faith', 'Class', 'Stance'].map((t) => h('th', {}, t))),
        ...[...pops].filter((q) => q.n >= 1).sort((a, b) => b.n - a.n).map((q) => h('tr', {},
          h('td', {}, `${Math.round(q.n).toLocaleString()} (${Math.round((q.n / all) * 100)}%)`),
          h('td', {}, raceName(q.race)),
          h('td', {}, cultureOf(s, q.culture)?.name ?? '—'),
          h('td', {}, q.language ? langName(s, q.language) : '—'),
          h('td', {}, cultureOf(s, q.material || q.culture)?.name ?? '—'),
          h('td', {}, faithOf(s, q.faith)?.name ?? '—'),
          h('td', {}, CLS[q.cls]),
          h('td', {}, q.stance ? STANCE_WORDS[q.stance] : ''),
        )),
      ),
    );
  };
  const cultureLine = (id: string, st?: Settlement): HTMLElement | null => {
    const cu = cultureOf(cx.sim()!, id);
    // A town's own version of its culture: what it adds or drops by its life there.
    const here = st ? localText(cx.sim()!, cx.lib(), st) : '';
    return cu ? h('div', {}, `Culture: ${cu.name}${cu.source ? '' : ' (folk)'}`, here ? h('span', { class: 'muted', title: 'This town’s own version of its culture: traditions it has taken up or let go by its life there (still the same culture).' }, ` (here: ${here})`) : null) : null;
  };
  /** How a culture sees the others it knows (acceptance). */
  const acceptancePart = (cu: LiveCulture): HTMLElement[] => {
    const s = cx.sim()!;
    const known = (s.cultures ?? []).filter((o) => o !== cu && s.relations?.[cu.id < o.id ? `${cu.id}|${o.id}` : `${o.id}|${cu.id}`] && (s.settlements.some((q) => !q.ruined && q.culture === o.id) || s.tribes.some((t) => t.culture === o.id)));
    if (!known.length) return [];
    return [
      h('div', { class: 'econ-head' }, 'How it sees others'),
      h('ul', { class: 'econ-list' }, ...known.map((o) => {
        const v = acceptance(s, cu.id, o.id);
        return h('li', {}, h('span', {}, `The ${o.name}`), h('span', { class: 'muted' }, `${acceptanceWord(v)} (${v >= 0 ? '+' : ''}${v.toFixed(2)})`));
      })),
    ];
  };
  /** A culture: pillars, traditions (with their degree, and whether they are rising or fading), behaviours, and its people. */
  /** What a culture's people have grown used to in hard country (adapt.ts). */
  const adaptPart = (cu: LiveCulture): HTMLElement[] => {
    const a = cu.adapt;
    const names = { heat: 'heat', cold: 'cold', wet: 'endless rain', dry: 'dry country', altitude: 'heights' } as const;
    const gained = a ? (Object.keys(names) as (keyof typeof names)[]).filter((k) => a[k] >= 0.05) : [];
    if (!gained.length) return [];
    return [
      h('div', { class: 'econ-head' }, 'Grown used to'),
      h('div', {}, gained.map((k) => `${names[k]} +${a![k].toFixed(1)}`).join(' · ')),
      h('div', { class: 'muted' }, 'Tolerance its people have gained over the generations by living where their race once found it too hard (up to two levels; adaptable races such as humans adapt three times as fast). Their kin elsewhere bear no more than before.'),
    ];
  };
  /** A culture's traits (traits.ts): its family and level, core and regional traits, how fast each changes, and the cultures most like it. */
  const traitsPart = (cu: LiveCulture): (HTMLElement | null)[] => {
    const L = cx.lib();
    const s = cx.sim()!;
    const all = s.cultures ?? [];
    const b = bundleOf(L, cu);
    const tn = (id: string) => L.traditions.find((t) => t.id === id)?.name ?? id;
    const row = (label: string, value: string) => h('div', {}, h('span', { class: 'muted' }, `${label}: `), value || '—');
    const living = all.filter((q) => q !== cu && (s.settlements.some((st) => !st.ruined && st.culture === q.id) || s.tribes.some((t) => t.culture === q.id)));
    const near = living.map((q) => ({ q, v: similarity(L, all, cu, q) })).sort((x, y) => y.v - x.v).slice(0, 3);
    const tie = (q: LiveCulture) => (q.id === cu.parent ? 'its parent' : q.parent === cu.id ? 'grown from it' : q.parent && q.parent === cu.parent ? 'a sister' : treeNearness(all, cu, q) > 0 ? 'same family' : '');
    return [
      h('div', {}, `${levelOf(cu) === 'subculture' ? 'A subculture' : 'A culture'} of ${familyName(all, cu)}.`),
      h('div', { class: 'econ-head' }, 'Core traits (who they are)'),
      row('Language', (() => {
        const l = languageOf(s, b.language);
        const up = l?.parent ? languageOf(s, l.parent) : undefined;
        return `${langName(s, b.language)}${up ? ` (grown from ${up.name})` : ''}`;
      })()),
      row('Religion', faithOf(s, b.religion)?.name ?? ''),
      row('Values', `${b.values || '—'}; ${b.fighting ? b.fighting.toLowerCase() : 'who fights unsettled'}`),
      row('Law', b.law),
      row('Kinship', b.kinship),
      row('Customs', b.customs.map(tn).join(', ')),
      h('div', { class: 'econ-head' }, 'Way of life (varies by region)'),
      row('Ways', [...b.ways.map(tn), ...cu.lifestyles.filter((l) => !b.ways.some((w) => tn(w).startsWith(l)))].join(', ')),
      row('Builds with', b.material.building),
      row('Wears', b.material.dress),
      row('Eats', b.material.food),
      h('div', { class: 'muted small' }, `How fast each changes: ${TRAITS.map((t) => `${t.name.toLowerCase()} ${t.speed}`).join('; ')}.`),
      near.length ? h('div', {}, h('span', { class: 'muted' }, 'Most alike: '), near.map(({ q, v }) => `${q.name} ${Math.round(v * 100)}%${tie(q) ? ` (${tie(q)})` : ''}`).join(', ')) : null,
    ];
  };
  /** Every tongue, as family trees: languages, their dialects and daughters, with their speakers; ended ones dimmed. */
  const languagesCard = (): HTMLElement => {
    const s = cx.sim()!;
    const langs = s.languages ?? [];
    const spk = speakers(s);
    const kids = (id: string) => langs.filter((l) => l.parent === id);
    const line = (l: LiveLanguage, depth: number): HTMLElement[] => {
      const n = Math.round(spk.get(l.id) ?? 0);
      const what = l.kind === 'dialect' ? 'dialect' : l.parents && l.parents.length > 1 ? `creole of ${l.parents.map((id) => langName(s, id)).join(' and ')}` : depth ? 'language' : 'language family';
      const row = h('div', { class: l.ended !== undefined ? 'muted' : '', style: `padding-left:${depth * 14}px` },
        `${depth ? '└ ' : ''}${l.name}`,
        h('span', { class: 'muted' }, ` · ${what}${l.ended !== undefined ? `, no longer spoken (since year ${yearOf(l.ended)})` : ` · ${n.toLocaleString()} speakers`}${depth ? ` · since year ${yearOf(l.founded)}` : ''}`),
      );
      return [row, ...kids(l.id).flatMap((k) => line(k, depth + 1))];
    };
    const roots = langs.filter((l) => !l.parent || !langs.some((q) => q.id === l.parent));
    return h('details', { class: 'culture-card small' },
      h('summary', {}, `${langs.filter((l) => l.ended === undefined).length} tongues spoken · ${roots.length} famil${roots.length === 1 ? 'y' : 'ies'}`),
      h('div', { class: 'tribe-card econ' }, ...roots.flatMap((r) => line(r, 0)),
        h('div', { class: 'muted small' }, 'A region far from its heartland comes to speak a dialect; a people grown apart makes it a language of its own; peoples blending make a creole. Children take up the tongue most spoken round them.')),
    );
  };
  const cultureCard = (cu: LiveCulture): HTMLElement => {
    const L = cx.lib();
    const s = cx.sim()!;
    const people = s.settlements.filter((q) => !q.ruined && q.culture === cu.id).reduce((n, q) => n + q.pop, 0) + s.tribes.filter((t) => t.culture === cu.id).reduce((n, t) => n + t.pop, 0);
    const places = s.settlements.filter((q) => !q.ruined && q.culture === cu.id).length;
    const roaming = s.tribes.filter((t) => t.culture === cu.id).length;
    const trad = (id: string) => L.traditions.find((t) => t.id === id);
    const held = cu.traditions.filter((t) => t.level >= 0);
    const forming = cu.traditions.filter((t) => t.level < 0 && t.progress > 0.2);
    const trend = (p: number) => (p > 0.25 ? ' · deepening' : p < -0.25 ? ' · fading' : '');
    const sample = cu.sounds.split(/\s+/).filter(Boolean).slice(0, 6).join(' ');
    return h('details', { class: 'culture-card small' },
      h('summary', {}, h('span', { class: 'swatch', style: `background:${cultureColour(s, cu)}` }), h('strong', {}, cu.name), ` · ${Math.round(people).toLocaleString()} people`, h('span', { class: 'muted' }, ` · ${places} settlements, ${roaming} tribes`)),
      h('div', { class: 'tribe-card econ' },
        h('div', {}, cu.source ? 'From the Library.' : cu.blend ? `A blend of the ${cu.blend.map((id) => cultureOf(s, id)?.name ?? '?').join(' and the ')}, born year ${yearOf(cu.founded)}.` : cu.parent ? `Grew apart from the ${cultureOf(s, cu.parent)?.name ?? '?'} in year ${yearOf(cu.founded)}.` : 'A folk culture, grown from its homeland and way of life.'),
        (() => {
          if (cu.sister?.length) return h('div', {}, `A sister culture of the ${cultureOf(s, cu.parent)?.name ?? '?'}: its region lived its own way (${cu.sister.map((k) => `${k[0] === '+' ? '+' : '−'} ${trad(k.slice(1))?.name ?? k.slice(1)}`).join(', ')}).`);
          return null;
        })(),
        (() => {
          const fam = familyOf(s.cultures ?? [], cu);
          if (!fam.kin.length) return null;
          return h('div', {}, `Family of the ${fam.root.name}: ${fam.kin.map((q) => q.name).join(', ')}`);
        })(),
        h('div', {}, `Heritage: ${cu.races.map(raceName).join(', ')}`),
        ...traitsPart(cu),
        sample ? h('div', { class: 'muted' }, `Its sounds: ${sample}`) : null,
        h('div', { class: 'econ-head' }, `Traditions (${held.length} of about ${MAX_TRADITIONS})`),
        held.length
          ? h('ul', { class: 'econ-list' }, ...held.map((t) => {
              const tr = trad(t.id);
              return h('li', { title: tr?.description ?? '' }, h('span', {}, tr?.name ?? t.id, t.hold ? h('span', { class: 'muted' }, ` (${t.hold.toLowerCase()})`) : null), h('span', { class: 'muted' }, `${tr?.levels[t.level]?.name ?? ''}${trend(t.progress)}`));
            }))
          : h('div', { class: 'muted' }, 'None yet.'),
        forming.length ? h('div', { class: 'muted' }, `Taking root: ${forming.map((t) => trad(t.id)?.name ?? t.id).join(', ')}.`) : null,
        cu.specialties.length ? h('div', {}, `Specialties: ${cu.specialties.map((q) => q.name).join(', ')}`) : null,
        ...acceptancePart(cu),
        ...adaptPart(cu),
        h('div', { class: 'econ-head' }, 'Learned behaviours'),
        h('div', {}, cu.behaviours.map((b) => L.behaviours.find((q) => q.id === b)?.name ?? b).join(', ') || 'None yet.'),
        h('div', { class: 'muted' }, 'Traditions are earned by living a certain way for generations (about twenty years a degree) and fade when that life ends; behaviours spread by practice and from neighbours.'),
      ),
    );
  };
  /** A race's starting knowledge beyond survival: a fold of checkboxes by field. */
  const startKnowledge = (row: SetupRow): HTMLElement => {
    const L = cx.lib();
    const chosen = new Set(row.techs ?? []);
    const fields = [...new Set(L.techs.filter((t) => !t.start).map((t) => t.field))];
    const summary = h('summary', {}, chosen.size ? `Knows beyond survival: ${chosen.size}` : 'Knows: survival only');
    return h('details', { class: 'start-know' }, summary,
      h('p', { class: 'muted' }, 'What its first tribes (and dawn city) know beyond gathering, hunting and simple fishing. Anything left out must be discovered or learned.'),
      ...fields.map((f) => h('div', { class: 'know-field' }, h('div', { class: 'econ-head' }, f),
        ...L.techs.filter((t) => !t.start && t.field === f).map((t) => h('label', { class: 'field-row' }, h('input', { type: 'checkbox', checked: chosen.has(t.id), onchange: (e: Event) => {
          if ((e.target as HTMLInputElement).checked) chosen.add(t.id);
          else chosen.delete(t.id);
          row.techs = [...chosen];
          summary.textContent = chosen.size ? `Knows beyond survival: ${chosen.size}` : 'Knows: survival only';
        } }), t.name)))),
    );
  };
  /** What a settlement (or a clan's tribes) knows, what it is likely to come to next, and (for trying things out) a way to give it a technology. */
  const knowledgeCard = (who: { st?: Settlement; clan?: number }): HTMLElement => {
    const L = cx.lib();
    const s = cx.sim()!;
    const st = who.st;
    const clan = s.clans.find((c) => c.id === (st ? st.clan : who.clan));
    const learned = (st ? st.techs : clan?.techs) ?? [];
    const techOf = (id: string) => L.techs.find((t) => t.id === id);
    const byField = new Map<string, string[]>();
    for (const id of learned) {
      const t = techOf(id);
      if (!t) continue;
      byField.set(t.field, [...(byField.get(t.field) ?? []), t.name]);
    }
    const next = techOutlook(s, cx.env()!, L, st ? { settlement: st.id } : { clan: clan?.id ?? -1 });
    const tiers = techTiers(L.techs);
    const deepest = Math.max(0, ...learned.map((id) => tiers.get(id) ?? 1));
    const archive = st ? hasArchive(L, st, s.day) : false;
    const teach = h('select', { 'aria-label': 'Technology to give' }, h('option', { value: '' }, 'Choose…'), ...L.techs.filter((t) => !t.start && !learned.includes(t.id)).sort((a, b) => a.field.localeCompare(b.field) || a.name.localeCompare(b.name)).map((t) => h('option', { value: t.id }, `${t.field}: ${t.name}`))) as HTMLSelectElement;
    const setTechs = (v: string[]) => {
      if (st) st.techs = v;
      else if (clan) clan.techs = v;
      d.changed();
      cx.render();
    };
    const pct = (p: number) => (p >= 0.095 ? `${Math.round(p * 100)}%` : p >= 0.01 ? `${(p * 100).toFixed(1)}%` : 'under 1%');
    return h('div', { class: 'tribe-card small econ' },
      h('div', { class: 'econ-head' }, st ? 'Knowledge' : 'Knowledge (its clan’s)'),
      learned.length
        ? h('ul', { class: 'econ-list' }, ...[...byField].map(([f, names]) => h('li', { class: 'know-row' }, h('span', { class: 'muted' }, f), h('span', {}, names.join(', ')))))
        : h('div', {}, 'Survival only: gathering, hunting and simple fishing.'),
      st && deepest > 0
        ? h('div', { class: 'muted' }, archive ? 'Its archive keeps what it knows from being forgotten.' : st.archiveBurnedUntil && st.archiveBurnedUntil > s.day ? 'Its archive was burned; what too few remember may be lost.' : `Its deepest knowledge needs about ${keepers(deepest)} people to keep alive without an archive, or neighbours who know it.`)
        : null,
      next.length ? h('div', {}, 'Likely next (chance a year):') : null,
      next.length ? h('ul', { class: 'econ-list' }, ...next.map((n) => h('li', {}, h('span', {}, `${n.tech.name}`, h('span', { class: 'muted' }, n.how === 'learn' ? ' (from those who know it)' : ' (finding it)')), h('span', { class: 'num' }, pct(n.chance))))) : null,
      h('div', { class: 'muted' }, 'To try things out, you can give a technology by hand.'),
      h('div', { class: 'teach-row' }, teach,
        h('button', { type: 'button', class: 'ghost small', onclick: () => { if (teach.value) setTechs([...learned, teach.value]); } }, 'Give'),
        learned.length ? h('button', { type: 'button', class: 'ghost small', onclick: () => setTechs(learned.slice(0, -1)) }, 'Take back the last') : null),
    );
  };
  /** The settlement's market: what is dear and cheap here, and its trade this past year. */
  const marketPart = (st: Settlement): HTMLElement[] => {
    const e = st.economy!;
    const p = e.prices ?? {};
    const name = (id: string) => resInfoOf(cx.env()!, id)?.name ?? id;
    const rel = (id: string) => p[id] / baseWorth(cx.env()!, id);
    const dear = Object.keys(p).filter((id) => rel(id) >= 1.6).sort((a, b) => rel(b) - rel(a)).slice(0, 5);
    const cheap = Object.keys(e.stores).filter((id) => p[id] && rel(id) <= 0.7).sort((a, b) => rel(a) - rel(b)).slice(0, 5);
    const fmt = (v: number) => (v >= 10 ? Math.round(v).toLocaleString() : v.toFixed(1));
    const row = (id: string) => h('li', {}, h('span', {}, name(id)), h('span', { class: 'num' }, `${fmt(p[id])} (×${rel(id).toFixed(1)})`));
    const partners = cx.sim()!.routes
      .filter((r) => r.a === st.id || r.b === st.id)
      .sort((a, b) => b.trips - a.trips)
      .slice(0, 4)
      .map((r) => `${cx.sim()!.settlements.find((q) => q.id === (r.a === st.id ? r.b : r.a))?.name ?? '?'} (${r.trips} trips)`);
    const t = e.traded;
    return [
      h('div', { class: 'econ-head' }, 'Market'),
      Object.keys(p).length
        ? h('div', { class: 'muted' }, 'Prices in the one currency (a unit of food at ease is about 1); ×: against its usual worth.')
        : h('div', { class: 'muted' }, 'Prices are set at the turn of the month.'),
      dear.length ? h('div', {}, 'Dear here (wanted):') : null,
      dear.length ? h('ul', { class: 'econ-list' }, ...dear.map(row)) : null,
      cheap.length ? h('div', {}, 'Cheap here (to spare):') : null,
      cheap.length ? h('ul', { class: 'econ-list' }, ...cheap.map(row)) : null,
      h('div', {}, t && t.caravans + t.in + t.out > 0 ? `Trade this year: ${t.caravans} caravan${t.caravans === 1 ? '' : 's'} sent; worth ${fmt(t.out)} out, ${fmt(t.in)} in (by barter).` : 'No trade this year.'),
      partners.length ? h('div', { class: 'muted' }, `Trades with: ${partners.join(', ')}.`) : null,
    ].filter(Boolean) as HTMLElement[];
  };
  const hordeLine = (hd: Horde) => {
    const target = cx.sim()?.settlements.find((q) => q.id === hd.target);
    return `${hd.name.charAt(0).toUpperCase() + hd.name.slice(1)}: about ${Math.round(hd.strength)} monsters${target ? `, marching on ${target.name}` : ''}${hd.razed.length ? `; has razed ${hd.razed.join(', ')}` : ''}`;
  };
  const riftLine = (r: Rift) => {
    const holder = r.holder >= 0 ? clanOf(r.holder) : undefined;
    const got = Object.entries(r.lastYield).filter(([, v]) => v >= 0.5).map(([id, v]) => `${Math.round(v)} ${resInfoOf(cx.env()!, id)?.name.toLowerCase() ?? id}`);
    return `${r.name} (${r.permanent ? 'permanent' : `short-lived, closing in year ${yearOf(r.closes ?? 0)}`}${r.water ? ', a spring' : ''}): strength ${Math.round(r.strength * 100)}%${r.strength >= 1 ? ' (at breaking point)' : ''}; ${holder ? `${realmName(cx.lib(), holder)}, ${HOLD_NAMES[r.hold].toLowerCase()}` : 'nobody holds it'}${got.length ? `; last year ${got.join(', ')}` : ''}`;
  };
  const settlementLine = (st: Settlement) => {
    const what = settlementTier(st).toLowerCase();
    if (st.ruined) return `Ruins of ${st.name} (${what})${st.holyTo.length ? `, holy to the ${st.holyTo.map(raceName).join(', ')}` : ''}`;
    const cn = clanOf(st.clan);
    const occ = st.occupied ? clanOf(st.occupied.by) : undefined;
    return `${st.name} (${what}${cn?.realm?.capital === st.id ? ', capital' : ''}, ${cn ? realmName(cx.lib(), cn) : '?'}${occ ? `; held by ${realmName(cx.lib(), occ)}` : ''}): ${Math.round(st.pop)} people, ${Math.round(Math.min(1, st.fed) * 100)}% fed${st.partOf !== undefined ? `; part of ${cx.sim()?.settlements.find((q) => q.id === st.partOf)?.name ?? '?'}` : ''}${st.holyTo.length ? `; holy to the ${st.holyTo.map(raceName).join(', ')}` : ''}`;
  };
  return { clanOf, relText, raceName, economyCard, waysCard, startCultureText, landLaw, showChronicle, copyText, storyPart, holdersLine, courtPart, realmCard, warPart, politicsPart, armyLine, warContextUI, routeCard, battleReport, warCard, faithLine, faithCard, godsPart, popsTable, cultureLine, acceptancePart, adaptPart, traitsPart, languagesCard, cultureCard, startKnowledge, knowledgeCard, marketPart, hordeLine, riftLine, settlementLine };
}
