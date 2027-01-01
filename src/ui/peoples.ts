import type { Climate } from '../core/climate';
import { raceMissing, type Library } from '../core/library';
import type { Surface } from '../core/paint';
import type { World } from '../core/world';
import { attachLandAt, buildEnv, landCell, type Env } from '../sim/env';
import { attraction, hardBirths, hardDeaths, provinceAttraction, provinceLiving } from '../sim/attraction';
import { RAIN_NAMES, rainClass } from '../core/climate';
import { packSim, unpackSim, type PackedSim } from '../sim/pack';
import { resInfoOf } from '../sim/economy';
import { WAYS } from '../sim/ways';
import { addDawnCity, DAY_WALK, addTribe, populateProvince, attractionFor, wantsOf, clanLand, eligibleRaces, log, moveSettlement, moveTribe, newSim, placeStart, raceInfo, removeSettlement, removeTribe, settlementTier, stepDays } from '../sim/sim';
import { clanKnows } from '../sim/tech';
import { ALL_FOOD_TECH, foodTechFrom, provinceFood, provinceLand } from '../sim/food';
import { farmLayer, villagesOf } from '../sim/rural';
import { walkingNetwork } from '../sim/roads';
import { provinceCountries, subraceFor } from '../sim/subraces';
import { countyProduction, countyUse } from '../sim/countyroom';
import { countyKey } from '../sim/ledger';
import { countyAt } from '../core/counties';
import { drawsFood, farmShareOf, surplusGoesTo } from '../sim/catchment';
import { FARM_SHARE, INNER_RING_KM, MARKET, ringOf, tierName, tierOf, TOWN_FIELDS_KM } from '../sim/tiers';
import { cultureOf, localText } from '../sim/culture';
import { cultureColour } from '../sim/cultureChange';
import { coreDistanceOf, stageOf } from '../sim/drift';
import { identitySummary } from '../sim/identity';
import { snapshotAt } from '../sim/history';
import { openTimeline } from './timeline';
import { speechOf } from '../sim/languages';
import type { Clan, TradeRoute } from '../sim/state';
import { paintCountry, sharesOf } from '../sim/pops';
import { realmName, rulerTitle } from '../sim/nations';
import { chainOf, NATURES } from '../sim/court';
import type { ChronicleFocus } from './chronicle';
import { countyWalkLinks } from '../sim/countyroads';
import { traderWhere } from '../sim/traders';
import { PACT_NAMES } from '../sim/politics';
import { faithColour, faithOf, realmFaith } from '../sim/faith';
import { activeWars, WALL_NAMES, wallLevel } from '../sim/wars';
import { dateText, DAYS_PER_MONTH, monthOf, northernSummer, yearOf, type Settlement, type SetupRow, type SimState, type StartKind, type Tribe } from '../sim/state';
import { choice, h, numberField, toast } from './dom';
import type { MapOverlay } from './mapview';
import { holder, isOcc, occ, OUTSIDE, SEA, UNCLAIMED } from './borders';
import { assembleRings } from '../core/trace';
import type { ProvinceMap } from '../core/provinces';
import { attachProvinces, bindProvinces, PK, provAt, provincesNear } from '../sim/land';
import { manaAtPlace, manaLinesNow, manaNow } from '../sim/mana';
import { CORRUPTION_RIFT } from '../sim/rifts';
import { buildLayerLand, LAYER_NAMES } from '../sim/layers';
import { densityAt, totalsOver } from '../sim/density';
import type { LayerProvs } from '../sim/layerprovs';
import { tideAt } from '../sim/monsters';
import { manaWord } from '../core/mana';
import type { ManaState } from './mana';
import type { InfoItem, ResourceView } from './info';
import { peopleCards, type Selection } from './peoplecards';
import { SQ_MI, SQ_KM_PER_SQ_MI, perSqMi, DENSITY_PICKS, attractionText, densityColour, foodColour, provincePopulation, provinceCultures, cultureFill, drawDensity } from './peoplesmap';

/** Trade routes running along one way that make it a great trade artery (drawn gold edged in blue). */
const ARTERY = 3;

/**
 * The Peoples tab (Phase 6): choosing which races take part and placing their first tribes
 * (automatically, then moved, added or removed by hand), the time bar to run the world on, and
 * the map's layers for them: each clan's land, the tribes and their warbands, and where the
 * beasts are.
 */
export interface PeoplesDeps {
  world(): World;
  library(): Library;
  climate(): Climate | null;
  surface(): Surface;
  redraw(): void;
  changed(): void;
  /** Turn the map to a season (1 northern summer, −1 northern winter). */
  setSeason(season: 1 | -1): void;
  openLibrary(): void;
  /** Whether the climate is being worked out again (the land the peoples see may be out of date). */
  climateBusy(): boolean;
  /** The selected settlement or realm changed (or what it holds did). */
  selectionChanged?(): void;
  /** Open the Peoples tab (to show what the hand tool picked). */
  openPeoples?(): void;
  /** The wilderness density to show: 'off', 'total', or a race id. */
  density?(): string;
  /** Show the map's cultures (the population heat map's Cultures choice). */
  showCultures?(): void;
  /** The race whose attraction the map shows ('off' or a race id). */
  attraction?(): string;
  /** The other layers' provinces, as far as they have been made (the peoples hold them too). */
  layerProvinces?(): LayerProvs;
  /** The provinces (the peoples hold land by province), and opening the Provinces tab to make them. */
  provinces(): ProvinceMap | null;
  openProvinces?(): void;
}

export interface Peoples {
  panel: HTMLElement;
  /** Open the history of peoples (the timeline panel). */
  openHistory(): void;
  /** Open the chronicle (the world's events as annals), for all or for one place, lord or realm. */
  openChronicle(focus?: ChronicleFocus): void;
  bar: HTMLElement;
  overlay: MapOverlay;
  /** Whether the Peoples tab is open (the map's presses go to the peoples then). */
  setActive(on: boolean): void;
  /** The provinces were made, updated or removed. */
  provincesChanged(): void;
  /** The mana as the living peoples have it (their nodes added), or null when there are none. */
  manaState(): ManaState | null;
  /** What the peoples have in a province (by its index): holder, settlements, people, culture, faith, resources, roads. */
  provinceInfo(index: number): InfoItem[];
  climateChanged(): void;
  /** The simulation packed for saving (null if there is none). */
  pack(): PackedSim | null;
  /** The live simulation, for the other layers' views (their towns, tunnels and drifting islands); null when none. */
  live(): SimState | null;
  /** The races living in the wild (for the density map's choice). */
  densityRaces(): { id: string; name: string }[];
  /** Every race the simulation can use (for the Attraction view's choice). */
  attractionRaces(): { id: string; name: string }[];
  /** The selected settlement's or realm's resources (for the resource panel), or null. */
  resources(): ResourceView | null;
  dispose(): void;
}

const SPEEDS = [
  { value: '1', label: 'Day', days: 1 },
  { value: '7', label: 'Week', days: 7 },
  { value: '30', label: 'Month', days: 30 },
  { value: '360', label: 'Year', days: 360 },
];

export function createPeoples(d: PeoplesDeps): Peoples {
  /** The day the history of peoples is scrubbed to (the map's cultures as they were), or null. */
  let historyDay: number | null = null;
  let env: Env | null = null;
  let sim: SimState | null = null;
  let pending: PackedSim | null = d.world().sim ?? null;
  let gridProblem = false;
  let active = false;
  /** The realm (clan id) whose card is open, and the battle whose report is open. */
  /** A lord whose story is open in their realm's court list. */
  /** A trade road whose card is open (traders.ts). */
  const picked: Selection = { settlement: null, realm: null, lord: null, battle: null, route: null };
  let mode: 'select' | 'add' = 'select';
  let addRace = '';
  let addWhat: 'tribe' | 'dawn' | 'people' | 'lock' | 'cap' | 'culture' | 'faith' | 'language' = 'tribe';
  /** A race's "Place by hand" button is waiting for a click on the map (for one dawn city, then back to selecting). */
  let placeOnce = false;
  /** The make-up brush (stage 7): the culture (id), faith (id) or tongue (name) to paint, and the share of the wild folk it takes. */
  let addValue = '';
  let addShare = 1;
  const makeUp = () => addWhat === 'culture' || addWhat === 'faith' || addWhat === 'language';
  /** The lock brush locks (or, begun on a locked province, unlocks) for the whole stroke; the capacity brush sets this many (0: clears it). */
  let lockTo: boolean | null = null;
  let addCap = 1000;
  /** The population brush: people per province, whose people they are, the provinces painted this stroke, and a count of changes (for the heat map). */
  let addPeople = 500;
  /** Set by a number of people per province, or by a density (people per square mile, times each province's area). */
  let addBy: 'density' | 'count' = 'density';
  let addDensity = 5;
  let addPeopleClan: 'nearest' | 'selected' = 'nearest';
  /** The brush fits the chosen race to each province's country (its sub-race there, made if need be; subraces.ts). */
  let addFit = true;
  let painting: Set<number> | null = null;
  let paintRev = 0;
  let addClan: 'new' | 'selected' = 'new';
  let showLand = true;
  let showBeast = '';
  let showRes = '';
  let showTrade = true;
  let showWays = true;
  let landsBy: 'clan' | 'culture' | 'faith' = 'clan';
  let resDirty = true;
  let densityImg: HTMLCanvasElement | null = null;
  let densityFills: (string | null)[] = [];
  let attractFills: (string | null)[] = [];
  let attractPaths: Path2D[] = [];
  let attractPathsFor: unknown = null;
  let attractKey = '';
  let attractEnv: Env | null = null;
  let densityPaths: Path2D[] = [];
  let densityPathsFor: unknown = null;
  let densityKey = "";
  /** The population brush on a province (once a stroke): set its people of the chosen race. */
  const paintAt = (x: number, y: number) => {
    if (!painting || !ready()) return;
    const s = sim!;
    const e = env!;
    const p = provAt(e, x, y);
    if (p < 0 || painting.has(p)) return;
    painting.add(p);
    if (e.prov.kind[p] !== 0) return;
    const key = String(e.prov.ids[p]);
    if (addWhat === 'lock') {
      // Lock (or unlock, if the stroke began on a locked province): its people stay as they are.
      lockTo ??= !s.provLock?.[key];
      if (lockTo) (s.provLock ??= {})[key] = true;
      else if (s.provLock) delete s.provLock[key];
      paintRev++;
      d.redraw();
      return;
    }
    if (addWhat === 'culture' || addWhat === 'faith' || addWhat === 'language') {
      // Who its wild folk are: a share of them made of the chosen culture, faith or tongue.
      if (!paintCountry(s, e, p, addWhat, addValue, addShare) && !warned) {
        warned = true;
        toast('No one lives in the wild there to change (settlements keep their own people).');
      }
      paintRev++;
      d.changed();
      d.redraw();
      return;
    }
    if (addWhat === 'cap') {
      // Its capacity: how many people its land feeds (0 clears it, back to the land's own).
      if (addCap > 0) (s.provCap ??= {})[key] = addCap;
      else if (s.provCap) delete s.provCap[key];
      paintRev++;
      d.redraw();
      return;
    }
    const L = lib();
    const speciesOf = (race: string) => L.species.find((sp) => sp.races.some((r) => r.id === race))?.id ?? '';
    // Which race: the chosen one, or (fitting it to the land) its race for this kind of country.
    let race = addRace;
    if (addFit) {
      const C = provinceCountries(e);
      const base = L.species.flatMap((sp) => sp.races).find((r) => r.id === addRace);
      // A race first placed here calls this country home.
      if (base && !base.origin && !s.raceHome?.[addRace] && C[p]) (s.raceHome ??= {})[addRace] = C[p];
      const before = new Set(L.species.flatMap((sp) => sp.races.map((r) => r.id)));
      const cells = [...e.prov.cells.subarray(e.prov.start[p], e.prov.start[p + 1])].filter((k) => e.land[k]);
      // No race is made for a province its people couldn't live in (no fresh water, ground they can't cross).
      const att = attractionFor(e, L, addRace);
      if ((addBy === 'density' ? addDensity : addPeople) > 0 && !cells.some((k) => (att?.score(k) ?? -1) >= 0)) {
        if (!warned) {
          warned = true;
          toast(`The ${raceName(addRace)} can’t live in that province: no fresh water they can live by, or ground they can’t cross.`);
        }
        return;
      }
      const fit = C[p] ? subraceFor(s, e, L, addRace, C[p], cells) : null;
      if (fit) {
        race = fit.id;
        if (!before.has(fit.id)) {
          toast(`A new race: the ${fit.name}, grown from the ${raceName(addRace)} for this country (rename it in the Library).`);
          const w = d.world();
          if (!w.library) w.library = L;
        }
      }
    }
    // Whose people: the nearest clan of its species (by its towns and tribes), or the selected one's.
    let clan = -1;
    if (addPeopleClan === 'selected') clan = s.tribes.find((t) => t.id === picked.settlement)?.clan ?? s.settlements.find((q) => q.id === picked.settlement)?.clan ?? -1;
    else {
      let best = Infinity;
      const sp = speciesOf(race);
      for (const q of [...s.settlements.filter((st) => !st.ruined), ...s.tribes]) {
        if (q.race !== race && (!sp || q.species !== sp)) continue;
        const dd = Math.hypot(q.x - x, q.y - y);
        if (dd < best) [best, clan] = [dd, q.clan];
      }
    }
    if ((addBy === 'density' ? addDensity : addPeople) > 0 && clan < 0) {
      painting.clear();
      toast(addPeopleClan === 'selected' ? 'Select a tribe or town first: its clan’s people are the ones added.' : `Place a tribe or dawn city of the ${raceName(addRace)} first: the people added are its clan’s.`);
      painting = null;
      return;
    }
    const people = addBy === 'density' ? Math.round((addDensity * e.prov.area[p]) / SQ_KM_PER_SQ_MI) : addPeople;
    if ((addBy === 'density' ? addDensity : addPeople) > 0 && clan < 0) return;
    if (populateProvince(s, e, L, race, p, people, clan)) {
      paintRev++;
      landDirty = true;
      d.redraw();
    } else if ((addBy === 'density' ? addDensity : addPeople) > 0 && !warned) {
      warned = true;
      toast(`The ${raceName(race)} can’t live in that province: no fresh water they can live by, or ground they can’t cross.`);
    }
  };
  let warned = false;
  let resImg: HTMLCanvasElement | null = null;
  let follow = true;
  let playing = false;
  let speed = 30;
  let busy = false;
  let pxKm = 1;
  const draft = new Map<string, SetupRow>();
  /** Anyone left: tribes, or people in settlements. */
  const alive = () => !!sim && (sim.tribes.length > 0 || sim.settlements.some((q) => !q.ruined));

  const lib = () => d.library();
  const cl = () => d.climate();

  // ---------------------------------------------------------------------------------------------
  // The environment and the state

  /**
   * The other layers' land, read again when their painting changed (painting the Underdark, the
   * sky or the trees leaves the surface's climate, and so the rest of the environment, alone).
   */
  let layersFor: unknown = null;
  const freshLayers = () => {
    const c = cl();
    const strokes = d.surface().strokes;
    if (env) env.layerProv = d.layerProvinces?.();
    if (!env || !c || layersFor === strokes) return;
    env.layers = buildLayerLand(d.surface(), c);
    layersFor = strokes;
  };
  const climateChanged = () => {
    const c = cl();
    if (!c) return;
    env = buildEnv(c, lib(), d.surface(), d.provinces());
    // The painted land itself, so towns can stand right on the coast (as painted now).
    const ws = d.world().settings;
    attachLandAt(env, () => d.surface(), ws.seed, ws.edges === 'wrap' ? ws.widthKm : 0);
    layersFor = d.surface().strokes;
    if (!sim && pending) {
      sim = unpackSim(pending, env);
      if (!sim) {
        gridProblem = true;
        toast('The saved peoples were made on a map of another size; they could not be brought back. Start them again in the Peoples tab.');
      }
      pending = null;
    }
    if (sim && (sim.w !== env.w || sim.h !== env.h)) gridProblem = true;
    if (sim && !gridProblem) {
      bindProvinces(sim, env);
      // Beasts added to the library since: they start at home in their land.
      for (const b of env.beastInfo) if (!sim.beasts[b.id]) sim.beasts[b.id] = Float32Array.from(env.beastK[b.id], (v) => v * 0.9);
    }
    if (!sim) sim = newSim(env, d.world().settings.seed);
    landDirty = beastDirty = true;
    render();
    d.redraw();
  };
  const { clanOf, raceName, economyCard, waysCard, startCultureText, showChronicle, storyPart, holdersLine, realmCard, armyLine, routeCard, battleReport, warCard, faithLine, faithCard, godsPart, popsTable, cultureLine, languagesCard, cultureCard, startKnowledge, knowledgeCard, hordeLine, riftLine, settlementLine } = peopleCards({ d, sim: () => sim, env: () => env, lib: () => lib(), picked, render: () => render(), cellOf: (x, y) => cellOf(x, y) });
  const ready = () => !!(env && sim && !gridProblem && env.prov.real);
  /** New or updated provinces: the land is held by them from now on (each province's holder kept by its id). */
  const provincesChanged = () => {
    if (!env) return;
    attachProvinces(env, d.provinces());
    if (sim && !gridProblem) bindProvinces(sim, env);
    landDirty = true;
    render();
    d.redraw();
  };
  const cellOf = (x: number, y: number) => {
    if (!env) return -1;
    let i = Math.round((x - env.x0) / env.step);
    const j = Math.round((y - env.y0) / env.step);
    if (j < 0 || j >= env.h) return -1;
    if (i < 0 || i >= env.w) {
      if (!env.wrapKm) return -1;
      i = ((i % env.w) + env.w) % env.w;
    }
    return j * env.w + i;
  };

  // ---------------------------------------------------------------------------------------------
  // Running

  let frame = 0;
  let last = 0;
  let acc = 0;
  let lastSeason = 0;
  let panelTimer = 0;
  const afterStep = () => {
    if (!sim) return;
    landDirty = beastDirty = true;
    // A sub-race made (subraces.ts) lives in the world's own library: give the world one to keep it.
    const w = d.world();
    if (!w.library && lib().species.some((sp) => sp.races.some((r) => r.origin))) w.library = lib();
    if (picked.settlement !== null && !sim.tribes.some((t) => t.id === picked.settlement) && !sim.settlements.some((q) => q.id === picked.settlement)) picked.settlement = null;
    const season = northernSummer(sim.day) ? 1 : -1;
    if (follow && season !== lastSeason && !(playing && speed >= 360)) d.setSeason(season);
    lastSeason = season;
    d.changed();
    d.redraw();
    updateBar();
    if (!panelTimer) panelTimer = window.setTimeout(() => {
      panelTimer = 0;
      render();
    }, 300);
  };
  const tick = (now: number) => {
    if (!playing || !sim || !env) return;
    const dt = Math.min(0.25, (now - last) / 1000);
    last = now;
    acc += dt * speed;
    const n = Math.floor(acc);
    if (n > 0) {
      acc -= n;
      sim.gods = d.world().settings.gods ?? { active: true, activity: 50 };
      freshLayers();
      stepDays(sim, env, lib(), n);
      afterStep();
      if (!alive()) {
        playing = false;
        toast('No peoples are left.');
        updateBar();
        return;
      }
    }
    frame = requestAnimationFrame(tick);
  };
  const play = (on: boolean) => {
    if (!ready() || !alive()) {
      playing = false;
      updateBar();
      return;
    }
    playing = on;
    cancelAnimationFrame(frame);
    if (on) {
      last = performance.now();
      acc = 0;
      frame = requestAnimationFrame(tick);
    }
    updateBar();
    render();
  };
  /** Run on a stretch of time, a month at a time so the screen keeps up. */
  const skip = (days: number) => {
    if (!ready() || busy || !alive()) return;
    play(false);
    busy = true;
    let left = days;
    const slice = () => {
      const t0 = performance.now();
      while (left > 0 && performance.now() - t0 < 30) {
        const n = Math.min(DAYS_PER_MONTH, left);
        sim!.gods = d.world().settings.gods ?? { active: true, activity: 50 };
        freshLayers();
        stepDays(sim!, env!, lib(), n);
        left -= n;
      }
      afterStep();
      if (left > 0 && alive()) window.setTimeout(slice, 0);
      else {
        busy = false;
        updateBar();
        render();
      }
    };
    slice();
  };

  // ---------------------------------------------------------------------------------------------
  // The time bar

  const playBtn = h('button', { type: 'button', class: 'primary', onclick: () => play(!playing) }, 'Play');
  const dateEl = h('span', { class: 'sim-date' });
  const skipBtns = [
    { label: '+1 month', days: 30 },
    { label: '+1 year', days: 360 },
    { label: '+10 years', days: 3600 },
  ].map((s) => h('button', { type: 'button', class: 'ghost small', onclick: () => skip(s.days) }, s.label));
  const speedSeg = choice('Speed (a second)', SPEEDS.map(({ value, label }) => ({ value, label })), String(speed), (v) => {
    speed = Number(v);
  });
  // Rifts held off (no new rifts, none breaking, no monsters coming out), until let go again.
  const riftBtn = h('button', {
    type: 'button',
    class: 'ghost small',
    title: 'Hold off the rifts: while held, no new rift opens, none breaks, and monster tides neither spread nor send out hordes and hordes already out halt where they are. Rifts already open stay, and are still worked.',
    onclick: () => {
      if (!sim) return;
      sim.riftsHeld = !sim.riftsHeld;
      if (sim.riftsHeld) log(sim, 'The rifts are held off: none will open or break until they are let go.');
      else log(sim, 'The rifts are let go: they may open and break again.');
      d.changed();
      updateBar();
      render();
    },
  });
  const bar = h('div', { class: 'sim-bar', hidden: true }, playBtn, speedSeg, ...skipBtns, riftBtn, dateEl);
  const updateBar = () => {
    const has = ready() && alive();
    bar.hidden = !has && !active;
    playBtn.textContent = playing ? 'Pause' : 'Play';
    playBtn.disabled = !has || busy;
    skipBtns.forEach((b) => (b.disabled = !has || busy));
    riftBtn.textContent = sim?.riftsHeld ? 'Rifts: held off' : 'Rifts: on';
    riftBtn.setAttribute('aria-pressed', sim?.riftsHeld ? 'true' : 'false');
    riftBtn.disabled = !has || busy;
    dateEl.textContent = !sim ? '' : busy ? `${dateText(sim.day)} · running…` : dateText(sim.day);
  };

  // ---------------------------------------------------------------------------------------------
  // The map

  let landDirty = true;
  let beastDirty = true;
  let landImg: HTMLCanvasElement | null = null;
  /** Border lines (km): polylines along the natural edges of the realms' lands; and when the land was last drawn. */
  let borderChains: { pts: number[]; left: number; right: number; soft?: boolean }[] = [];
  let borderRings = new Map<number, number[][]>();
  /** Contested provinces, for hatching. */
  let disputed: { rings: number[][]; rgb: number[] }[] = [];
  let landBuilt = 0;
  let landColours = new Map<number, number[]>();
  let beastImg: HTMLCanvasElement | null = null;
  const hex = (c: string) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
  const fieldImage = (paint: (data: Uint8ClampedArray) => void): HTMLCanvasElement => {
    const cv = h('canvas', { width: env!.w, height: env!.h }) as HTMLCanvasElement;
    const g = cv.getContext('2d')!;
    const img = g.createImageData(env!.w, env!.h);
    paint(img.data);
    g.putImageData(img, 0, 0);
    return cv;
  };
  const drawLand = () => {
    const s = sim!;
    const e = env!;
    // Each clan's colour, or its culture's.
    const colours = new Map(s.clans.map((c) => {
      const cu = landsBy === 'culture' ? cultureOf(s, c.culture) : undefined;
      const fa = landsBy === 'faith' ? realmFaith(s, c) : undefined;
      return [c.id, hex(cu ? cultureColour(s, cu) : fa ? faithColour(s, fa) : c.colour)];
    }));
    // Provinces round towns held by an enemy (its owner's within about 30 miles): taken in the war.
    const P = e.prov;
    const pm = d.provinces();
    const taken = new Map<number, number>();
    for (const st of s.settlements) {
      if (!st.occupied || st.ruined) continue;
      for (const p of provincesNear(e, st.x, st.y, 50)) if (s.provOwner?.[p] === st.clan) taken.set(p, st.occupied.by);
    }
    // Each province's label for the borders (borders.ts): its holder (or its holder's land taken), unheld land, or water.
    const label = new Int32Array(P.count);
    for (let p = 0; p < P.count; p++) {
      const o = s.provOwner?.[p] ?? -1;
      label[p] = P.kind[p] === PK.sea || P.kind[p] === PK.lake || P.kind[p] === PK.river ? SEA : o < 0 ? UNCLAIMED : taken.has(p) ? occ(o) : o;
    }
    const held = (l: number) => l >= 0 || l <= -1000;
    // Borders run along the province outlines: every stretch between two different labels.
    const chains: { pts: number[]; left: number; right: number; soft?: boolean }[] = [];
    // Contested land (holding.ts): where two realms' people mix, the border between them is soft.
    const rivalOf = (p: number) => (p >= 0 && (s.provRivalUse?.[p] ?? 0) > 0 ? s.provRival?.[p] ?? -1 : -1);
    if (pm) for (const b of pm.borders) {
      const l = b.a < 0 ? OUTSIDE : label[b.a];
      const r = b.b < 0 ? OUTSIDE : label[b.b];
      if (l === r || (!held(l) && !held(r))) continue;
      const soft = (rivalOf(b.a) >= 0 && rivalOf(b.a) === r) || (rivalOf(b.b) >= 0 && rivalOf(b.b) === l);
      chains.push({ pts: b.pts, left: l, right: r, soft });
    }
    borderChains = chains;
    borderRings = assembleRings(chains, pm?.wrapKm ?? 0, !!pm?.wrapKm, held);
    // Contested provinces (another realm's people nearly as many there): lightly hatched in its colour.
    disputed = [];
    if (pm && s.provRival && s.provRivalUse) for (let p = 0; p < P.count; p++) {
      if (s.provRival[p] < 0 || s.provRivalUse[p] <= 0 || (s.provOwner?.[p] ?? -1) < 0) continue;
      disputed.push({ rings: pm.rings[p], rgb: hex(clanOf(s.provRival[p])?.colour ?? '#888888') });
    }
    landColours = colours;
    return h('canvas', { width: 1, height: 1 }) as HTMLCanvasElement;
  };

  const drawBeast = (id: string) => {
    const D = sim!.beasts[id];
    const e = env!;
    let max = 0;
    for (let k = 0; k < e.n; k++) max = Math.max(max, e.beastK[id]?.[k] ?? 0);
    return fieldImage((data) => {
      if (!D || !max) return;
      for (let k = 0; k < e.n; k++) {
        const v = D[k] / max;
        if (v <= 0.01) continue;
        // Pale yellow (few) to deep red (many).
        data.set([200 + 55 * (1 - v), 200 * (1 - v) + 30, 40, 40 + 110 * v], k * 4);
      }
    });
  };
  const drawRes = (id: string) => {
    const A = env!.res[id];
    return fieldImage((data) => {
      if (!A) return;
      for (let k = 0; k < env!.n; k++) {
        const v = Math.min(1, A[k]);
        if (v <= 0.01) continue;
        // Pale green (a little) to deep blue-green (plenty).
        data.set([150 - 130 * v, 210 - 60 * v, 120 + 40 * v, 60 + 150 * v], k * 4);
      }
    });
  };
  const overlay: MapOverlay = {
    get noPaint() {
      return active;
    },
    draw(g, at, scale, copies) {
      // Where a race would live (attraction.ts): each province coloured by how much it draws them;
      // off limits dark. Shown as soon as the land is known, before the peoples begin.
      const aShow = d.attraction?.() ?? 'off';
      const apm = d.provinces();
      if (aShow !== 'off' && env && apm && env.prov.real && env.prov.count === apm.rings.length) {
        const e0 = env;
        if (attractKey !== `${aShow}|${apm.rings.length}` || attractEnv !== e0) {
          const af = attractionFor(e0, lib(), aShow);
          attractFills = Array.from({ length: e0.prov.count }, (_, p) => {
            if (!af || e0.prov.kind[p] !== PK.land) return null;
            const pa = provinceAttraction(e0, af.wants, e0.prov.cells.subarray(e0.prov.start[p], e0.prov.start[p + 1]), af.score);
            if (!pa) return null;
            if (pa.off >= 0.5) return 'rgba(30,28,34,0.62)';
            // Red (poor) through yellow to green (much wanted).
            const t = Math.max(0, Math.min(1, pa.score / 1.4));
            const c = t < 0.5 ? [200, 60 + 340 * t, 50] : [200 - 300 * (t - 0.5), 230 - 40 * (t - 0.5), 50 + 40 * (t - 0.5)];
            return `rgba(${c.map((v) => Math.round(Math.max(0, Math.min(255, v)))).join(',')},0.55)`;
          });
          attractKey = `${aShow}|${apm.rings.length}`;
          attractEnv = e0;
        }
        if (attractPathsFor !== apm) {
          attractPaths = apm.rings.map((rings) => {
            const path = new Path2D();
            for (const r of rings) {
              path.moveTo(r[0], r[1]);
              for (let i = 2; i < r.length; i += 2) path.lineTo(r[i], r[i + 1]);
              path.closePath();
            }
            return path;
          });
          attractPathsFor = apm;
        }
        for (const c of copies) {
          const [ox, oy] = at(0, 0, c);
          g.save();
          g.translate(ox, oy);
          g.scale(scale, scale);
          attractFills.forEach((fill, p) => {
            if (!fill || !attractPaths[p]) return;
            g.fillStyle = fill;
            g.fill(attractPaths[p]);
          });
          g.restore();
        }
      }
      if (!ready()) return;
      const s = sim!;
      const e = env!;
      pxKm = 1 / scale;
      const blit = (img: HTMLCanvasElement, smooth = true) => {
        g.save();
        g.imageSmoothingEnabled = smooth;
        for (const c of copies) {
          const [sx, sy] = at(e.x0 - e.step / 2, e.y0 - e.step / 2, c);
          g.drawImage(img, sx, sy, e.w * e.step * scale, e.h * e.step * scale);
        }
        g.restore();
      };
      // The population heat map: each province coloured by the people living in it (everyone, or one race).
      const dShow = d.density?.() ?? 'off';
      const dpm = d.provinces();
      if (dShow !== 'off' && dpm && e.prov.real && e.prov.count === dpm.rings.length) {
        const key = `${dShow}|${s.day}|${s.settlements.length}|${historyDay}|${paintRev}`;
        if (key !== densityKey || !densityFills.length) {
          if (dShow === 'food') {
            // What each province's land can feed, fully farmed (people per square mile).
            const land = provinceLand(e);
            densityFills = Array.from({ length: e.prov.count }, (_, p) => (e.prov.kind[p] === PK.land && e.prov.area[p] > 0 ? foodColour((provinceFood(land[p], ALL_FOOD_TECH).total / e.prov.area[p]) * SQ_KM_PER_SQ_MI) : null));
          } else if (dShow === 'culture' && historyDay !== null) {
            // As it was on the day scrubbed in the history of peoples.
            const snap = snapshotAt(s, historyDay);
            const byId = new Map<number, string>();
            for (const [pid, cu] of Object.entries(snap?.provs ?? {})) byId.set(Number(pid), cu);
            densityFills = Array.from({ length: e.prov.count }, (_, p) => {
              const cu = byId.get(e.prov.ids[p]);
              return e.prov.kind[p] === PK.land && cu ? cultureFill(s, new Map([[cu, 1]])) : null;
            });
          } else if (dShow === 'culture') {
            const by = provinceCultures(s, e);
            densityFills = Array.from({ length: e.prov.count }, (_, p) => (e.prov.kind[p] === PK.land ? cultureFill(s, by.get(p)) : null));
          } else {
            const per = provincePopulation(s, e, dShow);
            densityFills = Array.from(per, (v, p) => (e.prov.kind[p] === PK.land ? densityColour(v) : null));
          }
          densityKey = key;
        }
        if (densityPathsFor !== dpm) {
          densityPaths = dpm.rings.map((rings) => {
            const path = new Path2D();
            for (const r of rings) {
              path.moveTo(r[0], r[1]);
              for (let i = 2; i < r.length; i += 2) path.lineTo(r[i], r[i + 1]);
              path.closePath();
            }
            return path;
          });
          densityPathsFor = dpm;
        }
        for (const c of copies) {
          const [ox, oy] = at(0, 0, c);
          g.save();
          g.translate(ox, oy);
          g.scale(scale, scale);
          densityFills.forEach((fill, p) => {
            if (!fill || !densityPaths[p]) return;
            g.fillStyle = fill;
            g.fill(densityPaths[p]);
          });
          g.restore();
        }
      } else if (dShow !== 'off' && s.density) {
        const key = `${dShow}|${s.day}|${paintRev}`;
        if (key !== densityKey || !densityImg) {
          densityImg = drawDensity(s, e, dShow);
          densityKey = key;
        }
        blit(densityImg);
      }
      if (showRes) {
        if (resDirty || !resImg) resImg = drawRes(showRes);
        resDirty = false;
        blit(resImg);
      }
      if (showBeast) {
        if (beastDirty || !beastImg) beastImg = drawBeast(showBeast);
        beastDirty = false;
        blit(beastImg);
      }
      if (showLand && s.clans.length) {
        // Rebuilt when the claims change (at most once a second while the years run).
        const now = performance.now();
        if (!landImg || (landDirty && (!playing || now - landBuilt > 1000))) {
          landImg = drawLand();
          landBuilt = now;
          landDirty = false;
        }
        blit(landImg, false);
        // Crusader Kings borders: no fill; a strip of each realm's colour just inside its border
        // (clipped to its own land, so it never crosses the line), then a solid black line on every
        // border, dashed where land has been taken in a war (whose strip is red).
        const selRealm = picked.realm ?? s.settlements.find((q) => q.id === picked.settlement)?.clan ?? s.tribes.find((t) => t.id === picked.settlement)?.clan ?? -1;
        const strip = Math.max(2.5, Math.min(5, e.step * scale * 0.5));
        const trace = (l: number[], c: number) => {
          for (let i = 0; i < l.length; i += 2) {
            const [x, y] = at(l[i], l[i + 1], c);
            if (i) g.lineTo(x, y);
            else g.moveTo(x, y);
          }
        };
        g.save();
        g.lineJoin = 'round';
        g.lineCap = 'round';
        for (const c of copies) {
          for (const [who, rings] of borderRings) {
            const o = holder(who);
            const chosen = o === selRealm;
            const rgb = isOcc(who) ? [205, 30, 30] : landColours.get(o) ?? [128, 128, 128];
            g.save();
            g.beginPath();
            for (const r of rings) {
              trace(r, c);
              g.closePath();
            }
            g.clip('evenodd');
            // A soft wash over the chosen realm, so it stands out.
            if (chosen) {
              g.fillStyle = `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.18)`;
              g.fill('evenodd');
            }
            g.strokeStyle = `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${chosen ? 1 : 0.85})`;
            g.lineWidth = (chosen ? strip * 2.2 : strip) * 2;
            g.stroke();
            g.restore();
          }
          // Contested provinces: lightly hatched in the colour of the other realm.
          for (const dp of disputed) {
            g.save();
            g.beginPath();
            let x0 = Infinity;
            let y0 = Infinity;
            let x1 = -Infinity;
            let y1 = -Infinity;
            for (const r of dp.rings) {
              trace(r, c);
              g.closePath();
              for (let i = 0; i < r.length; i += 2) {
                const [sx, sy] = at(r[i], r[i + 1], c);
                x0 = Math.min(x0, sx);
                x1 = Math.max(x1, sx);
                y0 = Math.min(y0, sy);
                y1 = Math.max(y1, sy);
              }
            }
            g.clip('evenodd');
            g.beginPath();
            for (let t = x0 - (y1 - y0); t < x1; t += 7) {
              g.moveTo(t, y1);
              g.lineTo(t + (y1 - y0), y0);
            }
            g.strokeStyle = `rgba(${dp.rgb[0]},${dp.rgb[1]},${dp.rgb[2]},0.35)`;
            g.lineWidth = 1.2;
            g.stroke();
            g.restore();
          }
          // The black lines (not along the map's own edge): firm, dashed round land taken in a war,
          // and faded where the border is contested.
          for (const style of ['firm', 'taken', 'soft'] as const) {
            g.beginPath();
            for (const ch of borderChains) {
              if (ch.left === OUTSIDE || ch.right === OUTSIDE) continue;
              const taken = holder(ch.left) >= 0 && holder(ch.left) === holder(ch.right);
              if ((taken ? 'taken' : ch.soft ? 'soft' : 'firm') !== style) continue;
              trace(ch.pts, c);
            }
            g.setLineDash(style === 'taken' ? [6, 4] : style === 'soft' ? [3, 4] : []);
            g.strokeStyle = style === 'soft' ? 'rgba(10,8,6,0.35)' : 'rgba(10,8,6,0.95)';
            g.lineWidth = style === 'soft' ? 1.2 : 1.6;
            g.stroke();
          }
        }
        g.restore();
      }
      g.save();
      // Where the selected tribe is heading, and its two grounds.
      const sel = s.tribes.find((t) => t.id === picked.settlement);
      for (const c of copies) {
        if (sel) {
          const [ax, ay] = at(sel.x, sel.y, c);
          g.setLineDash([4, 4]);
          g.strokeStyle = 'rgba(255,255,255,0.85)';
          g.lineWidth = 1.5;
          for (const [p, label] of [[sel.summer, 'S'], [sel.winter, 'W']] as const) {
            const [px, py] = at(p.x, p.y, c);
            g.beginPath();
            g.moveTo(ax, ay);
            g.lineTo(px, py);
            g.stroke();
            g.fillStyle = 'rgba(0,0,0,0.6)';
            g.font = 'bold 11px system-ui, sans-serif';
            g.fillText(label, px + 4, py - 4);
          }
          g.setLineDash([]);
        }
        // Ways: trails, cart tracks, paved roads and railways, joining neighbouring points that have them.
        if (showWays) {
          const W = e.w;
          const segs: [number, number, number][] = [];
          for (let k = 0; k < e.n; k++) {
            const t = s.way[k];
            if (!t) continue;
            const i = k % W;
            const j = (k / W) | 0;
            for (const [di, dj] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
              let ii = i + di;
              const jj = j + dj;
              if (jj < 0 || jj >= e.h) continue;
              if (ii >= W) {
                if (!e.wrapKm) continue;
                ii -= W;
              }
              const m = jj * W + ii;
              // Diagonals only where the straight neighbours don't already join them.
              if (di && dj && (s.way[j * W + ((i + di) % W)] || s.way[jj * W + i])) continue;
              if (s.way[m]) segs.push([k, m, Math.min(t, s.way[m])]);
            }
          }
          const P = (k: number): [number, number] => at(e.x0 + (k % W) * e.step, e.y0 + ((k / W) | 0) * e.step, c);
          for (const tier of [1, 2, 3, 4]) {
            const mine = segs.filter((q) => q[2] === tier);
            if (!mine.length) continue;
            const line = (width: number, colour: string, dash: number[] = [], round = false) => {
              g.strokeStyle = colour;
              g.lineWidth = width;
              g.setLineDash(dash);
              g.lineCap = round ? 'round' : 'butt';
              g.beginPath();
              for (const [a, b] of mine) {
                const [ax, ay] = P(a);
                let [bx, by] = P(b);
                // Across the wrap: draw toward the near copy.
                if (Math.abs(bx - ax) > e.step * scale * 2) bx = ax + Math.sign(bx - ax) * -e.step * scale;
                g.moveTo(ax, ay);
                g.lineTo(bx, by);
              }
              g.stroke();
            };
            // Each kind its own look: dirt ways in dots (a trail fine and sparse, a cart track
            // bigger and closer), paved roads in dashes, railways with their sleepers. Gold is
            // kept for trade routes.
            if (tier === 1) line(2.2, 'rgba(150,112,74,0.95)', [0.01, 6], true);
            else if (tier === 2) line(3.6, '#6e4320', [0.01, 4.5], true);
            else if (tier === 3) {
              line(5, 'rgba(40,36,30,0.85)', [9, 5]);
              line(3, '#e2ddd2', [9, 5]);
            } else {
              line(4, '#1c1c1c');
              line(4, '#f2f2f2', [1.5, 5]);
            }
          }
          g.setLineDash([]);
          g.lineCap = 'butt';
          // Bridges: a stone-coloured span with dark parapets.
          if (s.bridge) for (let k = 0; k < e.n; k++) {
            if (!s.bridge[k]) continue;
            const [bx, by] = P(k);
            g.fillStyle = '#cfc6b4';
            g.strokeStyle = 'rgba(20,20,20,0.9)';
            g.lineWidth = 1.5;
            g.beginPath();
            g.rect(bx - 5, by - 3, 10, 6);
            g.fill();
            g.stroke();
          }
        }
        // Spies on their way: a small dark figure, with a faint line to where they are going.
        for (const sp of s.spies ?? []) {
          const [sx, sy] = at(sp.x, sp.y, c);
          const to = s.settlements.find((q) => q.id === (sp.leg === 'out' ? sp.target : clanOf(sp.from)?.realm?.capital));
          if (to) {
            const [tx, ty] = at(to.x, to.y, c);
            g.strokeStyle = 'rgba(30,30,30,0.45)';
            g.lineWidth = 1;
            g.setLineDash([2, 3]);
            g.beginPath();
            g.moveTo(sx, sy);
            g.lineTo(tx, ty);
            g.stroke();
            g.setLineDash([]);
          }
          g.fillStyle = '#141414';
          g.strokeStyle = '#e8e2d0';
          g.lineWidth = 1;
          g.beginPath();
          g.arc(sx, sy, 3.5, 0, Math.PI * 2);
          g.fill();
          g.stroke();
        }
        // Towns held by an enemy: a striped ring in the occupier's colour.
        for (const st of s.settlements) {
          if (!st.occupied || st.ruined) continue;
          const [sx, sy] = at(st.x, st.y, c);
          g.lineWidth = 3;
          g.setLineDash([3, 3]);
          g.strokeStyle = clanOf(st.occupied.by)?.colour ?? '#000';
          g.beginPath();
          g.arc(sx, sy, 12, 0, Math.PI * 2);
          g.stroke();
          g.setLineDash([]);
        }
        // Towns under siege: a ring of the besiegers' colour, tight round the walls.
        for (const st of s.settlements) {
          if (!st.besieged || st.ruined) continue;
          const by = (s.armies ?? []).find((q) => q.id === st.besieged!.by);
          const [sx, sy] = at(st.x, st.y, c);
          g.strokeStyle = by ? clanOf(by.clan)?.colour ?? '#a00' : '#a00';
          g.lineWidth = 2;
          for (let i = 0; i < 10; i++) {
            const an = (i / 10) * Math.PI * 2;
            g.beginPath();
            g.arc(sx + Math.cos(an) * 15, sy + Math.sin(an) * 15, 2.2, 0, Math.PI * 2);
            g.stroke();
          }
        }
        // Battles of the last two years: crossed swords.
        for (const b of s.battles ?? []) {
          if (s.day - b.day > 720) continue;
          const [bx, by] = at(b.x, b.y, c);
          g.strokeStyle = 'rgba(20,20,20,0.9)';
          g.lineWidth = 3.5;
          for (const sgn of [1, -1]) {
            g.beginPath();
            g.moveTo(bx - 6 * sgn, by - 6);
            g.lineTo(bx + 6 * sgn, by + 6);
            g.stroke();
          }
          const fighting = (b.until ?? b.day) > s.day;
          if (fighting) {
            g.fillStyle = 'rgba(255,60,30,0.35)';
            g.beginPath();
            g.arc(bx, by, 13, 0, Math.PI * 2);
            g.fill();
          }
          g.strokeStyle = fighting || s.day - b.day < 60 ? '#ff5a3c' : '#d9d2c3';
          g.lineWidth = 1.6;
          for (const sgn of [1, -1]) {
            g.beginPath();
            g.moveTo(bx - 6 * sgn, by - 6);
            g.lineTo(bx + 6 * sgn, by + 6);
            g.stroke();
          }
        }
        // Armies: a banner in the realm's colour, with its strength, and a line to where it is going.
        for (const a of s.armies ?? []) {
          const [ax, ay] = at(a.x, a.y, c);
          const tgt = s.settlements.find((q) => q.id === a.target) ?? (s.armies ?? []).find((q) => q.id === a.target);
          if (tgt) {
            const [tx, ty] = at(tgt.x, tgt.y, c);
            g.strokeStyle = 'rgba(160,20,20,0.6)';
            g.lineWidth = 1.5;
            g.setLineDash([5, 4]);
            g.beginPath();
            g.moveTo(ax, ay);
            g.lineTo(tx, ty);
            g.stroke();
            g.setLineDash([]);
          }
          g.strokeStyle = '#111';
          g.lineWidth = 2;
          g.beginPath();
          g.moveTo(ax, ay + 6);
          g.lineTo(ax, ay - 16);
          g.stroke();
          g.fillStyle = clanOf(a.clan)?.colour ?? '#888';
          g.beginPath();
          g.moveTo(ax, ay - 16);
          g.lineTo(ax + 14, ay - 12);
          g.lineTo(ax, ay - 7);
          g.closePath();
          g.fill();
          g.lineWidth = 1;
          g.stroke();
          const label = a.men >= 1000 ? `${(a.men / 1000).toFixed(1)}k` : String(Math.round(a.men));
          g.font = 'bold 11px system-ui, sans-serif';
          g.lineWidth = 3;
          g.strokeStyle = 'rgba(0,0,0,0.8)';
          g.fillStyle = a.goal === 'home' ? '#cfcfcf' : '#fff';
          g.strokeText(label, ax + 4, ay + 4);
          g.fillText(label, ax + 4, ay + 4);
        }
        // Holy sites: a gold star (dimmed where the faith has lost it).
        for (const f of s.faiths ?? []) for (const hs of f.holySites) {
          const [hx, hy] = at(hs.x, hs.y, c);
          g.beginPath();
          for (let i = 0; i < 10; i++) {
            const a = -Math.PI / 2 + (i * Math.PI) / 5;
            const r = i % 2 ? 2.6 : 6;
            g.lineTo(hx + 12 + Math.cos(a) * r, hy - 10 + Math.sin(a) * r);
          }
          g.closePath();
          g.fillStyle = hs.held ? faithColour(s, f) : 'rgba(150,150,150,0.6)';
          g.fill();
          g.lineWidth = 1.2;
          g.strokeStyle = hs.held ? '#f2c230' : 'rgba(60,60,60,0.8)';
          g.stroke();
        }
        // Monster tides: the provinces they cover, shaded a dark, angry red.
        const pmap = d.provinces();
        if (pmap && e.prov.real) for (const t of s.tides ?? []) {
          g.save();
          g.beginPath();
          for (const id of t.provinces) {
            const pi = e.prov.ids.indexOf(id);
            for (const r of pmap.rings[pi] ?? []) {
              for (let i = 0; i < r.length; i += 2) {
                const [px, py] = at(r[i], r[i + 1], c);
                if (i) g.lineTo(px, py);
                else g.moveTo(px, py);
              }
              g.closePath();
            }
          }
          g.fillStyle = 'rgba(120,10,30,0.42)';
          g.fill('evenodd');
          g.strokeStyle = 'rgba(70,0,15,0.9)';
          g.lineWidth = 1.5;
          g.stroke();
          g.restore();
        }
        // Hordes: a black shield with a red alpha's mark, and its name.
        for (const hd of s.hordes ?? []) {
          const [hx, hy] = at(hd.x, hd.y, c);
          g.beginPath();
          g.arc(hx, hy, 8, 0, Math.PI * 2);
          g.fillStyle = '#1a0a0a';
          g.fill();
          g.strokeStyle = '#ff3a3a';
          g.lineWidth = 2;
          g.stroke();
          g.beginPath();
          g.moveTo(hx - 4, hy - 4);
          g.lineTo(hx + 4, hy + 4);
          g.moveTo(hx + 4, hy - 4);
          g.lineTo(hx - 4, hy + 4);
          g.stroke();
          g.font = 'bold 11px system-ui, sans-serif';
          g.fillStyle = '#ffd0d0';
          g.strokeStyle = 'rgba(0,0,0,0.8)';
          g.lineWidth = 3;
          g.strokeText(hd.alpha, hx + 11, hy + 4);
          g.fillText(hd.alpha, hx + 11, hy + 4);
        }
        // Rifts: a swirling violet eye, bigger the stronger; ringed by how it is held (dashed while short-lived).
        for (const r of s.rifts ?? []) {
          const [rx, ry] = at(r.x, r.y, c);
          const rad = 6 + 6 * r.strength;
          const grad = g.createRadialGradient(rx, ry, 1, rx, ry, rad);
          grad.addColorStop(0, '#fff2ff');
          grad.addColorStop(0.35, r.strength >= 1 ? '#ff3a6a' : '#c56cff');
          grad.addColorStop(1, 'rgba(60,10,90,0.85)');
          g.beginPath();
          g.arc(rx, ry, rad, 0, Math.PI * 2);
          g.fillStyle = grad;
          g.fill();
          g.setLineDash(r.permanent ? [] : [3, 3]);
          g.lineWidth = 2;
          g.strokeStyle = r.hold === 'encampment' ? '#f2c230' : r.hold === 'soldiers' ? '#d23a2a' : r.hold === 'parties' ? '#4fb3e8' : 'rgba(20,10,30,0.9)';
          g.stroke();
          g.setLineDash([]);
          if (r.water) {
            g.beginPath();
            g.arc(rx + rad * 0.8, ry + rad * 0.8, 3, 0, Math.PI * 2);
            g.fillStyle = '#5fc4ef';
            g.fill();
          }
        }
        // Trade routes in gold, while they are in use (a trip within the year), along the way their
        // traders take; where several routes run together (a great trade artery, a silk road),
        // gold edged in blue. Caravans on them.
        if (showTrade) {
          const load = new Map<number, number>();
          const segKey = (a: number, b: number) => (a < b ? a * e.n + b : b * e.n + a);
          const active = s.routes.filter((r) => s.day - r.last < 360);
          for (const r of active) if (r.path) for (let i = 1; i < r.path.length; i++) {
            const k = segKey(r.path[i - 1], r.path[i]);
            load.set(k, (load.get(k) ?? 0) + 1);
          }
          const XY = (k: number) => at(e.x0 + (k % e.w) * e.step, e.y0 + Math.floor(k / e.w) * e.step, c);
          const seg = (a: number, b: number) => {
            const [ax, ay] = XY(a);
            let [bx, by] = XY(b);
            if (Math.abs(bx - ax) > e.step * scale * 2) bx = ax + Math.sign(ax - bx) * e.step * scale;
            g.moveTo(ax, ay);
            g.lineTo(bx, by);
          };
          g.setLineDash([]);
          g.lineCap = 'round';
          g.lineJoin = 'round';
          // The arteries' blue edges first, then all the gold over them.
          g.beginPath();
          for (const [k, n] of load) if (n >= ARTERY) seg(Math.floor(k / e.n), k % e.n);
          g.strokeStyle = 'rgba(47,111,179,0.95)';
          g.lineWidth = 7;
          g.stroke();
          for (const major of [false, true]) {
            g.beginPath();
            for (const [k, n] of load) if ((n >= ARTERY) === major) seg(Math.floor(k / e.n), k % e.n);
            g.strokeStyle = major ? '#f0c040' : 'rgba(232,184,48,0.9)';
            g.lineWidth = major ? 3.5 : 2;
            g.stroke();
          }
          // Routes whose way is not known yet (by sea, or older ones): straight, thin, dashed gold.
          g.setLineDash([5, 4]);
          g.lineWidth = 1.5;
          g.strokeStyle = 'rgba(232,184,48,0.75)';
          g.beginPath();
          for (const r of active) {
            if (r.path && r.path.length > 1) continue;
            const a = s.settlements.find((q) => q.id === r.a);
            const b = s.settlements.find((q) => q.id === r.b);
            if (!a || !b) continue;
            const [ax, ay] = at(a.x, a.y, c);
            const [bx, by] = at(b.x, b.y, c);
            g.moveTo(ax, ay);
            g.lineTo(bx, by);
          }
          g.stroke();
          g.lineCap = 'butt';
          g.setLineDash([]);
          for (const cv of s.caravans) {
            const [sx, sy] = at(cv.x, cv.y, c);
            if (cv.air) {
              // An airship: a gasbag with a gondola beneath.
              g.beginPath();
              g.ellipse(sx, sy - 2, 7, 3.5, 0, 0, Math.PI * 2);
              g.fillStyle = '#e8dcc4';
              g.fill();
              g.strokeStyle = '#2a1a08';
              g.lineWidth = 1.2;
              g.stroke();
              g.fillStyle = '#6b4826';
              g.fillRect(sx - 2.5, sy + 1.5, 5, 2.5);
              continue;
            }
            g.fillStyle = cv.train ? '#222' : cv.ship ? '#f4f1e8' : '#c8913c';
            g.strokeStyle = '#2a1a08';
            g.lineWidth = 1.5;
            g.fillRect(sx - 3.5, sy - 3.5, 7, 7);
            g.strokeRect(sx - 3.5, sy - 3.5, 7, 7);
          }
          // Traders where their timetables put them (traders.ts).
          const roadsById = new Map((s.tradeRoutes ?? []).map((r) => [r.id, r]));
          for (const t of s.traders ?? []) {
            const r = roadsById.get(t.route);
            if (!r) continue;
            const { k } = traderWhere(s, r, t);
            const [sx, sy] = at(e.x0 + (k % e.w) * e.step, e.y0 + Math.floor(k / e.w) * e.step, c);
            g.fillStyle = t.route === picked.route ? '#f2c94c' : '#c8913c';
            g.strokeStyle = '#2a1a08';
            g.lineWidth = 1.5;
            g.fillRect(sx - 3.5, sy - 3.5, 7, 7);
            g.strokeRect(sx - 3.5, sy - 3.5, 7, 7);
          }
        }
        // Walking paths between villages and towns (roads.ts), beneath them, once zoomed in.
        if (scale >= 1.2) {
          const net = walkPaths(s, e);
          g.save();
          g.setLineDash([4, 3]);
          g.strokeStyle = 'rgba(120,86,48,0.7)';
          g.lineWidth = 1.2;
          g.beginPath();
          for (const p of net) {
            const [ax, ay] = at(p.a.x, p.a.y, c);
            const [bx, by] = at(p.b.x, p.b.y, c);
            if (Math.max(ax, bx) < -20 || Math.max(ay, by) < -20 || Math.min(ax, bx) > g.canvas.width + 20 || Math.min(ay, by) > g.canvas.height + 20) continue;
            g.moveTo(ax, ay);
            g.lineTo(bx, by);
          }
          g.stroke();
          g.restore();
        }
        // Village sites (rural.ts): small dots once zoomed in enough to tell them apart, named closer in.
        if (scale >= 1.2 && s.sites) {
          const holderColour = (pid: string) => {
            const p = e.prov.ids.indexOf(Number(pid));
            const o = p >= 0 ? s.provOwner?.[p] ?? -1 : -1;
            return (o >= 0 ? clanOf(o)?.colour : null) ?? '#9a7b4f';
          };
          g.save();
          g.font = '11px system-ui, sans-serif';
          for (const [pid, sites] of Object.entries(s.sites)) {
            const col = holderColour(pid);
            for (const v of sites) {
              const [sx, sy] = at(v.x, v.y, c);
              if (sx < -20 || sy < -20 || sx > g.canvas.width + 20 || sy > g.canvas.height + 20) continue;
              // A hamlet small, a village bigger, one outgrowing village size bigger still.
              const r = Math.max(3, Math.min(5, 2.5 + v.pop / 150));
              g.beginPath();
              g.arc(sx, sy, r, 0, Math.PI * 2);
              g.fillStyle = col;
              g.fill();
              g.lineWidth = 1.2;
              g.strokeStyle = 'rgba(255,248,230,0.9)';
              g.stroke();
              if (scale >= 4) {
                g.lineWidth = 3;
                g.strokeStyle = 'rgba(255,248,230,0.85)';
                g.strokeText(v.name, sx + r + 2, sy + 3);
                g.fillStyle = 'rgba(30,20,8,0.95)';
                g.fillText(v.name, sx + r + 2, sy + 3);
              }
            }
          }
          g.restore();
        }
        // Settlements: a house (a dawn city bigger, ringed in gold: holy); ruins grey and broken.
        for (const st of s.settlements) {
          const [sx, sy] = at(st.x, st.y, c);
          const r = st.kind === 'dawn' ? 9 : 5 + Math.min(3, Math.sqrt(st.pop) / 10);
          g.beginPath();
          g.moveTo(sx - r, sy + r * 0.8);
          g.lineTo(sx - r, sy - r * 0.2);
          g.lineTo(sx, sy - r);
          g.lineTo(sx + r, sy - r * 0.2);
          g.lineTo(sx + r, sy + r * 0.8);
          g.closePath();
          if (st.ruined) {
            g.setLineDash([3, 2]);
            g.fillStyle = 'rgba(120,120,120,0.55)';
          } else g.fillStyle = clanOf(st.clan)?.colour ?? '#888';
          g.fill();
          g.lineWidth = st.id === picked.settlement ? 3 : st.holyTo.length ? 2.5 : 1.5;
          g.strokeStyle = st.id === picked.settlement ? '#ffffff' : st.holyTo.length ? '#f2c230' : 'rgba(0,0,0,0.8)';
          g.stroke();
          g.setLineDash([]);
          // A town on another layer: a badge for where it is (▼ the Underdark, ♣ the canopy, ▲ a sky layer).
          if (st.layer) {
            const bx = sx - r - 2;
            const by = sy - r - 2;
            g.beginPath();
            g.arc(bx, by, 5.5, 0, Math.PI * 2);
            g.fillStyle = st.layer === 'underdark' ? '#3b2f28' : st.layer === 'canopy' ? '#2f6b2a' : '#3a6fa8';
            g.fill();
            g.strokeStyle = '#ffffff';
            g.lineWidth = 1;
            g.stroke();
            g.fillStyle = '#ffffff';
            g.font = 'bold 8px sans-serif';
            g.textAlign = 'center';
            g.textBaseline = 'middle';
            g.fillText(st.layer === 'underdark' ? '▼' : st.layer === 'canopy' ? '♣' : st.layer.slice(3), bx, by + 0.5);
            g.textAlign = 'start';
            g.textBaseline = 'alphabetic';
          }
          // A realm's capital: a crown above the house.
          const cap = !st.ruined && clanOf(st.clan)?.realm?.capital === st.id;
          if (cap) {
            const cy = sy - r - 3;
            g.beginPath();
            g.moveTo(sx - 5, cy);
            g.lineTo(sx - 5, cy - 6);
            g.lineTo(sx - 2.5, cy - 3);
            g.lineTo(sx, cy - 7);
            g.lineTo(sx + 2.5, cy - 3);
            g.lineTo(sx + 5, cy - 6);
            g.lineTo(sx + 5, cy);
            g.closePath();
            g.fillStyle = '#f2c230';
            g.fill();
            g.lineWidth = 1;
            g.strokeStyle = 'rgba(0,0,0,0.8)';
            g.stroke();
          }
          if (!st.ruined && st.fed < 0.8) {
            g.strokeStyle = '#ff4030';
            g.lineWidth = 1.5;
            g.beginPath();
            g.arc(sx, sy, r + 4, 0, Math.PI * 2);
            g.stroke();
          }
          if (st.kind === 'dawn' || scale > 0.12 || st.id === picked.settlement) {
            const label = st.ruined ? `${st.name} (ruins)` : st.name;
            g.font = st.kind === 'dawn' ? 'bold 12px system-ui, sans-serif' : '600 11px system-ui, sans-serif';
            g.lineWidth = 3;
            g.strokeStyle = 'rgba(0,0,0,0.75)';
            g.fillStyle = st.holyTo.length ? '#ffe28a' : '#fff';
            g.strokeText(label, sx + r + 4, sy + 4);
            g.fillText(label, sx + r + 4, sy + 4);
          }
        }
        // Warbands away: a diamond, with a line to where they are going.
        for (const so of s.sorties) {
          const [sx, sy] = at(so.x, so.y, c);
          const goal = so.leg === 'out' && so.targetKind === 'settlement' ? s.settlements.find((q) => q.id === so.target) : s.tribes.find((t) => t.id === (so.leg === 'out' ? so.target : so.tribe));
          if (goal) {
            const [gx, gy] = at(goal.x, goal.y, c);
            g.strokeStyle = so.leg === 'out' ? 'rgba(220,40,30,0.9)' : 'rgba(255,255,255,0.6)';
            g.lineWidth = 1.5;
            g.beginPath();
            g.moveTo(sx, sy);
            g.lineTo(gx, gy);
            g.stroke();
          }
          const r = 4 + Math.min(4, so.strength / 40);
          g.fillStyle = clanOf(so.clan)?.colour ?? '#888';
          g.strokeStyle = '#000';
          g.lineWidth = 1.5;
          g.beginPath();
          g.moveTo(sx, sy - r);
          g.lineTo(sx + r, sy);
          g.lineTo(sx, sy + r);
          g.lineTo(sx - r, sy);
          g.closePath();
          g.fill();
          g.stroke();
        }
        // Tribes: a dot in the clan's colour, bigger with more people.
        for (const t of s.tribes) {
          const [sx, sy] = at(t.x, t.y, c);
          const r = 4 + Math.min(6, Math.sqrt(t.pop) / 5);
          g.fillStyle = clanOf(t.clan)?.colour ?? '#888';
          g.strokeStyle = t.id === picked.settlement ? '#ffffff' : 'rgba(0,0,0,0.8)';
          g.lineWidth = t.id === picked.settlement ? 3 : 1.5;
          g.beginPath();
          g.arc(sx, sy, r, 0, Math.PI * 2);
          g.fill();
          g.stroke();
          if (t.fed < 0.8) {
            // Hungry: a red ring.
            g.strokeStyle = '#ff4030';
            g.lineWidth = 1.5;
            g.beginPath();
            g.arc(sx, sy, r + 3, 0, Math.PI * 2);
            g.stroke();
          }
          if (scale > 0.12 || t.id === picked.settlement) {
            g.font = '600 11px system-ui, sans-serif';
            g.lineWidth = 3;
            g.strokeStyle = 'rgba(0,0,0,0.7)';
            g.fillStyle = '#fff';
            g.strokeText(t.name, sx + r + 3, sy + 4);
            g.fillText(t.name, sx + r + 3, sy + 4);
          }
        }
      }
      g.restore();
    },
    down(x, y, pk) {
      if (!active || !ready()) return false;
      const s = sim!;
      let hit = tribeAt(x, y, pk);
      let hitCity = hit ? null : settlementAt(x, y, pk);
      // A dawn city right under the pointer is grabbed before a tribe camped by it.
      if (hit) {
        const city = settlementAt(x, y, pk);
        if (city?.kind === 'dawn' && !city.ruined && Math.hypot(city.x - x, city.y - y) < 7 * pk) [hit, hitCity] = [null, city];
      }
      // A battle on the map: open its report.
      if (!hit && !hitCity && s.started && mode === 'select') {
        const b = [...(s.battles ?? [])].reverse().find((q) => s.day - q.day <= 720 && Math.hypot(q.x - x, q.y - y) < pk * 9);
        if (b) {
          picked.battle = b.id;
          render();
          document.querySelector('.battle-report')?.scrollIntoView({ block: 'nearest' });
          return true;
        }
        // A trade road (where they are shown): its card.
        if (showTrade && env) {
          let best: TradeRoute | null = null;
          let bd = pk * 6;
          for (const r of s.tradeRoutes ?? [])
            for (const q of r.path) {
              const dd = Math.hypot(env.x0 + (q % env.w) * env.step - x, env.y0 + Math.floor(q / env.w) * env.step - y);
              if (dd < bd) [bd, best] = [dd, r];
            }
          if (best) {
            picked.route = best.id;
            render();
            document.querySelector('.route-card')?.scrollIntoView({ block: 'nearest' });
            return true;
          }
        }
        // A realm's land: select the realm (the map still pans).
        const k = cellOf(x, y);
        if (mode === 'select' && k >= 0 && s.owner[k] >= 0 && clanOf(s.owner[k])) {
          picked.realm = s.owner[k];
          picked.settlement = null;
          render();
          d.redraw();
          return false;
        }
      }
      if (mode === 'add' && (addWhat === 'lock' || addWhat === 'cap')) {
        painting = new Set();
        lockTo = null;
        paintAt(x, y);
        return true;
      }
      if (mode === 'add' && makeUp()) {
        if (!addValue) {
          toast('Choose what to paint first.');
          return true;
        }
        painting = new Set();
        warned = false;
        paintAt(x, y);
        return true;
      }
      if (mode === 'add' && addWhat === 'people') {
        if (!addRace) {
          toast('Choose which race to add first.');
          return true;
        }
        painting = new Set();
        warned = false;
        paintAt(x, y);
        return true;
      }
      if (mode === 'add' && !hit && !hitCity) {
        if (!addRace) {
          toast('Choose which race to add first.');
          return true;
        }
        const k = cellOf(x, y);
        if (k < 0 || !env!.land[k]) {
          toast(addWhat === 'dawn' ? 'A dawn city stands on land.' : 'Tribes are placed on land.');
          return true;
        }
        if (addWhat === 'dawn') {
          const row = draft.get(addRace);
          const st = addDawnCity(s, env!, lib(), addRace, x, y, row?.cityPop ?? 800, row?.techs ?? []);
          if (st) {
            // Kept where it was put when the rest is placed again automatically.
            if (row && !s.started) row.cityAt = { x: st.x, y: st.y };
            if (placeOnce) {
              placeOnce = false;
              mode = 'select';
            }
            picked.settlement = st.id;
            landDirty = true;
            d.changed();
            render();
          }
          return true;
        }
        const into = addClan === 'selected' ? s.tribes.find((t) => t.id === picked.settlement)?.clan ?? -1 : -1;
        const t = addTribe(s, env!, lib(), addRace, x, y, into, 150);
        if (t) {
          picked.settlement = t.id;
          landDirty = true;
          d.changed();
          render();
        }
        return true;
      }
      picked.settlement = hit?.id ?? hitCity?.id ?? null;
      render();
      d.redraw();
      // Grab it to move it (while setting up, or by hand in a running world; not one on another layer).
      dragFrom = { x, y, pk, moved: false };
      if (hit && mode === 'select') {
        dragging = hit;
        return true;
      }
      if (hitCity && mode === 'select' && !hitCity.layer && !hitCity.ruined) {
        draggingCity = hitCity;
        return true;
      }
      return !!(hit || hitCity);
    },
    drag(x, y) {
      if (painting) {
        paintAt(x, y);
        return;
      }
      const m = dragging ?? draggingCity;
      if (!m) return;
      // A click with a shaky hand is not a move.
      if (!dragFrom.moved && Math.hypot(x - dragFrom.x, y - dragFrom.y) < dragFrom.pk * 6) return;
      dragFrom.moved = true;
      m.x = x;
      m.y = y;
      d.redraw();
    },
    up(x, y) {
      if (painting) {
        const n = painting.size;
        painting = null;
        if (n) {
          d.changed();
          render();
        }
        return;
      }
      if ((dragging || draggingCity) && !dragFrom.moved) {
        dragging = draggingCity = null;
        return;
      }
      if (draggingCity && ready()) {
        const st = draggingCity;
        draggingCity = null;
        const k = cellOf(x, y);
        // On the painted land, right up to the coast (the climate's points are too coarse for that).
        if (env!.landAt ? env!.landAt(x, y) : k >= 0 && env!.land[k]) {
          moveSettlement(sim!, env!, lib(), st.id, x, y);
          // A dawn city moved while setting up: placed by hand from now on.
          const row = st.kind === 'dawn' && !sim!.started ? draft.get(st.holyTo[0] ?? st.race) : undefined;
          if (row) row.cityAt = { x: st.x, y: st.y };
        } else {
          toast(st.kind === 'dawn' ? 'A dawn city stands on land.' : 'Settlements stand on land.');
          moveSettlement(sim!, env!, lib(), st.id, cityFrom.x, cityFrom.y);
        }
        landDirty = true;
        d.changed();
        render();
        return;
      }
      if (!dragging || !ready()) return;
      const k = cellOf(x, y);
      if (k >= 0 && env!.land[k]) moveTribe(sim!, env!, lib(), dragging.id, x, y);
      else {
        toast('Tribes stay on land.');
        moveTribe(sim!, env!, lib(), dragging.id, tribeFrom.x, tribeFrom.y);
      }
      dragging = null;
      d.changed();
      render();
    },
    pick(x, y, pk) {
      if (!ready()) return false;
      const s = sim!;
      const t = tribeAt(x, y, pk);
      const st = t ? null : settlementAt(x, y, pk);
      const b = t || st ? undefined : [...(s.battles ?? [])].reverse().find((q) => s.day - q.day <= 720 && Math.hypot(q.x - x, q.y - y) < pk * 9);
      const k = cellOf(x, y);
      const realm = t || st || b || k < 0 || s.owner[k] < 0 ? null : clanOf(s.owner[k]);
      if (!t && !st && !b && !realm) return false;
      picked.settlement = t?.id ?? st?.id ?? null;
      picked.realm = realm ? realm.id : null;
      if (b) picked.battle = b.id;
      if (!active) d.openPeoples?.();
      render();
      d.redraw();
      // Bring its card into view in the panel.
      const name = t?.name ?? st?.name;
      if (name) requestAnimationFrame(() => [...panel.querySelectorAll('h3')].filter((x) => x.textContent === name).pop()?.scrollIntoView({ block: 'start' }));
      if (b) requestAnimationFrame(() => document.querySelector('.battle-report')?.scrollIntoView({ block: 'nearest' }));
      return true;
    },
    describe(x, y) {
      // The Attraction view's breakdown for the race shown, here.
      const pre: InfoItem[] = [];
      const aShow = d.attraction?.() ?? 'off';
      if (aShow !== 'off' && env) {
        const k = cellOf(x, y);
        const af = attractionFor(env, lib(), aShow);
        if (af && k >= 0 && env.land[k]) pre.push({ label: `Draws the ${raceName(aShow)}`, value: attractionText(attraction(env, af.wants, k)) });
      }
      if (!ready()) return pre.length ? pre : null;
      const s = sim!;
      const out: InfoItem[] = [...pre];
      const push = (label: string, value: string) => out.push({ label, value });
      // Families in the wild here.
      {
        const k = cellOf(x, y);
        if (k >= 0 && s.density) {
          const dz = densityAt(s, k);
          if (dz.total >= 0.5) {
            const per = (v: number) => (v / env!.cellArea) * SQ_KM_PER_SQ_MI;
            push('Wild folk', `about ${perSqMi(per(dz.total))} per sq mi (${Math.round(dz.total).toLocaleString()} here)${dz.byRace.length > 1 || dz.byRace[0]?.[0] ? ': ' + dz.byRace.map(([id, v]) => `${raceName(id)} ${Math.round((v / dz.total) * 100)}%`).join(', ') : ''}`);
          }
        }
      }
      // Its province: its people, their cultures, and what its land can feed.
      if (env?.prov.real) {
        const pi = provAt(env, x, y);
        if (pi >= 0) {
          const seen = new Set<string>();
          for (const it of api.provinceInfo(pi)) {
            if (!['People', 'Peoples', 'Farmland', 'Village sites', 'Can feed', 'Surplus'].includes(it.label) || seen.has(it.label)) continue;
            seen.add(it.label);
            out.push({ label: it.label === 'People' ? 'Province people' : it.label, value: it.value });
          }
          const key = String(env.prov.ids[pi]);
          if (s.provLock?.[key]) out.push({ label: 'Locked', value: 'by your hand: its people stay as they are, and who they are' });
          // Who its wild folk are (stage 7): cultures, faiths and tongues by share.
          const wild = s.country?.[key] ?? [];
          if (wild.length) {
            const top = (k: 'culture' | 'faith' | 'language', name: (v: string) => string) => sharesOf(wild, k).filter(([v]) => v).slice(0, 3).map(([v, f]) => `${name(v)} ${Math.round(f * 100)}%`).join(', ');
            const cu = top('culture', (v) => cultureOf(s, v)?.name ?? v);
            const fa = top('faith', (v) => s.faiths?.find((q) => q.id === v)?.name ?? v);
            const la = top('language', (v) => v);
            out.push({ label: 'Wild folk', value: [cu && `cultures ${cu}`, fa && `faiths ${fa}`, la && `tongues ${la}`].filter(Boolean).join('; ') || 'none known' });
          }
          if (s.provCap?.[key] !== undefined) out.push({ label: 'Capacity', value: `set by your hand: its land feeds ${s.provCap[key].toLocaleString()} people` });
          // Its county: who stands there, the room they take, and what its settlements produce (counties.ts).
          if (env.pmap) {
            const ci = countyAt(env.pmap, x, y);
            const u = ci >= 0 ? countyUse(s, env) : null;
            if (u && ci >= 0) {
              const cu = u.use[ci];
              const room = u.cm.counties[ci].room;
              out.push({ label: 'County holds', value: `${cu.towns.length} settlement${cu.towns.length === 1 ? '' : 's'} and ${cu.sites.length} farm village${cu.sites.length === 1 ? '' : 's'}; room ${Math.min(room, Math.round(cu.used))} of ${room} used` });
              const made = countyProduction(s, env).get(ci);
              const top = made ? Object.entries(made).sort((a, b) => b[1] - a[1]).slice(0, 6) : [];
              if (top.length) out.push({ label: 'County produces', value: `a year: ${top.map(([id, v]) => `${resInfoOf(env!, id)?.name ?? id} ${Math.round(v).toLocaleString()}`).join(', ')}` });
              // Who holds it (court.ts): its seat's chain of holders.
              const seatT = Object.entries(s.titles ?? {}).find(([k]) => k === `c:${countyKey(env!, ci)}`)?.[1];
              const seatSt = seatT?.seat !== undefined ? s.settlements.find((q) => q.id === seatT.seat) : undefined;
              if (seatSt) {
                const chain = chainOf(s, lib(), seatSt);
                if (chain.length) out.push({ label: 'County held by', value: chain.map((c) => `${c.title}${c.who ? ` (${NATURES[c.who.nature]?.label.toLowerCase() ?? c.who.nature}, ${Math.round(c.rate * 100)}%)` : ''}`).join(' → ') });
              }
              // Its market (ledger.ts): the settlement on the road, the market's takings and deals, the country's food sold to its towns, its trade roads.
              const book = s.ledger?.[countyKey(env, ci)];
              const gate = book?.gate !== undefined ? s.settlements.find((q) => q.id === book.gate && !q.ruined) : undefined;
              if (book && gate) {
                const roads = (s.tradeRoutes ?? []).filter((r) => r.stops.includes(gate.id));
                out.push({ label: 'County market', value: `${gate.name} on the road; ${book.deals.length} deal${book.deals.length === 1 ? '' : 's'} standing, ${Math.round(book.wealth).toLocaleString()} taken in fees` });
                const country = u.use[ci].towns.reduce((m, t) => [m[0] + (t.imports?.boughtLast ?? 0), m[1] + (t.imports?.paidLast ?? 0)], [0, 0]);
                if (country[0] > 0) out.push({ label: 'Food from the country', value: `its towns bought ${Math.round(country[0] / 12).toLocaleString()} people\u2019s food a month last year at market, paying ${Math.round(country[1] / 12).toLocaleString()} a month` });
                if (roads.length) out.push({ label: 'Trade roads', value: roads.slice(0, 4).map((r) => `${r.name} (${r.stops.length} stops, ${(s.traders ?? []).filter((t) => t.route === r.id).length} traders)`).join('; ') + (roads.length > 4 ? `; and ${roads.length - 4} more` : '') });
              }
            }
          }
        }
      }
      // A village site under the cursor (rural.ts).
      if (env?.prov.real && s.sites) {
        const pi = provAt(env, x, y);
        const v = pi >= 0 ? (s.sites[String(env.prov.ids[pi])] ?? []).find((q) => Math.hypot(q.x - x, q.y - y) < Math.max(1, 6 * pxKm)) : undefined;
        if (v) push('Village', `${v.name}: about ${Math.round(v.pop)} people${cultureOf(s, v.culture) ? `, ${cultureOf(s, v.culture)!.name}` : ''}, since year ${yearOf(v.founded)}${(s.traffic?.[cellOf(v.x, v.y)] ?? 0) >= 20 ? '; on a busy way' : ''}${(() => {
          const t = s.settlements.find((q) => !q.ruined && !q.layer && tierOf(q) >= MARKET && ringOf(q, v.x, v.y) === 1);
          return t ? `; in ${t.name}’s inner ring (gardens and dairy, worked hardest)` : '';
        })()}${v.pop >= 500 ? ' (outgrowing a village)' : v.pop < 100 ? ' (a hamlet)' : ''}`);
      }
      const t = tribeAt(x, y, pxKm);
      if (t) push('Tribe', `${t.name} (${clanOf(t.clan) ? realmName(lib(), clanOf(t.clan)!) : '?'}): ${Math.round(t.pop)} people, ${Math.round(Math.min(1, t.fed) * 100)}% fed`);
      const st = t ? null : settlementAt(x, y, pxKm);
      if (st) push('Settlement', settlementLine(st));
      if (st && !st.ruined) {
        const cu = cultureOf(s, st.culture);
        const here = localText(s, lib(), st);
        if (cu) push('Culture', `${cu.name}${here ? ` (here: ${here})` : ''}`);
      }
      // Living past what their race can bear: hard country (fewer births, more deaths).
      for (const g of [t, st]) {
        if (!g || (g as Settlement).layer) continue;
        const ri = raceInfo(lib(), g.race, g.culture, s.cultures ?? []);
        if (!ri || !env) continue;
        const a = attraction(env, wantsOf(env, ri), landCell(env, g.x, g.y));
        if (a.climate < 0.97) push('Hard country', `${g.name}: ${a.harsh.join(', ')} for its people (births ×${hardBirths(a.climate).toFixed(2)}, deaths ×${(1 + hardDeaths(a.climate)).toFixed(2)}); it adapts over the generations`);
      }
      if (showTrade) for (const cv of s.caravans) {
        let dx = Math.abs(cv.x - x);
        if (env!.wrapKm) dx = Math.min(dx, env!.wrapKm - dx);
        if (Math.hypot(dx, cv.y - y) > 8 * pxKm) continue;
        const from = s.settlements.find((q) => q.id === cv.from)?.name ?? '?';
        const to = s.settlements.find((q) => q.id === cv.to)?.name ?? '?';
        const goods = Object.entries(cv.cargo).map(([id, u]) => `${Math.round(u)} ${resInfoOf(env!, id)?.name.toLowerCase() ?? id}`).join(', ');
        push('Caravan', `${cv.train ? 'Train' : cv.air ? 'Airship' : cv.ship ? 'Ship' : 'Caravan'} of ${from} (${cv.people} people${cv.animals ? `, ${cv.animals} pack animals` : ''}) ${cv.leg === 'out' ? `going to ${to}` : `coming home from ${to}`}${goods ? `, carrying ${goods}` : ''}`);
        break;
      }
      const k = cellOf(x, y);
      for (const a of s.armies ?? []) {
        if (Math.hypot(a.x - x, a.y - y) < pxKm * 12) push('Army', armyLine(a));
      }
      for (const b of s.battles ?? []) {
        if (s.day - b.day <= 720 && Math.hypot(b.x - x, b.y - y) < pxKm * 8) {
          const w = clanOf(b.winner);
          push('Battle', `${b.name}, year ${yearOf(b.day)}: ${w ? realmName(lib(), w) : '?'} won (${b.a.lost} and ${b.b.lost} fell)`);
        }
      }
      for (const r of s.rifts ?? []) if (Math.hypot(r.x - x, r.y - y) < pxKm * 12) push('Rift', riftLine(r));
      if (env) {
        const tide = tideAt(s, env, cellOf(x, y));
        if (tide) push('Monsters', `${tide.name}: about ${Math.round(tide.strength)} monsters across ${tide.provinces.length} province${tide.provinces.length === 1 ? '' : 's'}`);
      }
      for (const hd of s.hordes ?? []) if (Math.hypot(hd.x - x, hd.y - y) < pxKm * 12) push('Monsters', hordeLine(hd));
      if (s.corruption && env) {
        const k = cellOf(x, y);
        if (k >= 0 && s.corruption[k] >= 0.05) push('Corruption', `${Math.round(s.corruption[k] * 100)}%${s.corruption[k] >= CORRUPTION_RIFT ? ' (rifts may open)' : ''}`);
      }
      for (const f of s.faiths ?? []) for (const hs of f.holySites) {
        if (Math.hypot(hs.x + 12 * pxKm - x, hs.y - 10 * pxKm - y) < pxKm * 8) push('Holy site', `${hs.name}: holy site of the ${f.name}${hs.held ? '' : ' (lost to it)'}`);
      }
      for (const sp of s.spies ?? []) {
        const [sx, sy] = [sp.x, sp.y];
        if (Math.hypot(sx - x, sy - y) < pxKm * 6) {
          const from = clanOf(sp.from);
          const tgt = s.settlements.find((q) => q.id === sp.target);
          push('Spy', `${sp.name}, a spy of ${from ? realmName(lib(), from) : '?'}${sp.leg === 'out' ? `, on the way to ${tgt?.name ?? '?'}` : ', coming home'} (${({ steal: 'to steal its knowledge', unrest: 'to stir up unrest', sabotage: 'to burn its stores', watch: 'to watch and listen' } as const)[sp.mission]})`);
        }
      }
      if (k >= 0 && env!.land[k]) {
        const o = s.owner[k];
        if (o >= 0) push('Realm', `Land of ${clanOf(o) ? realmName(lib(), clanOf(o)!) : 'a clan now gone'}${s.rival[k] >= 0 && s.rivalUse[k] > 0 && clanOf(s.rival[k]) ? `, contested by ${realmName(lib(), clanOf(s.rival[k])!)}` : ''}`);
        if (s.way[k]) {
          const keeper = s.settlements.find((q) => q.id === s.wayKeeper[k]);
          push('Way', `${WAYS[s.way[k]].name}${keeper ? ` (kept by ${keeper.name})` : s.way[k] === 1 ? ' (worn by use)' : ''}`);
        }
        if (s.bridge?.[k]) push('Crossing', 'A stone bridge');
        else if (env!.fresh[k] && s.way[k]) push('Crossing', 'A ford (no bridge yet: crossing is slow)');
        if (showRes) {
          const r = env!.resInfo.find((q) => q.id === showRes);
          if (r) push('Resource', env!.res[r.id][k] > 0.01 ? `${r.name} here (${Math.round(Math.min(1, env!.res[r.id][k]) * 100)}%)` : `No ${r.name.toLowerCase()} here`);
        }
        if (showBeast) {
          const b = env!.beastInfo.find((q) => q.id === showBeast);
          if (b) push('Beast', `${b.name}: ${Math.round((s.beasts[b.id][k] / Math.max(1e-6, env!.beastK[b.id][k] || 1)) * 100)}% of what the land carries`);
        }
      }
      return out.length ? out : null;
    },
  };
  /** The walking paths to draw (worked out again each month, or when settlements or villages change). */
  let pathsMemo: { key: string; net: { a: { x: number; y: number }; b: { x: number; y: number } }[] } | null = null;
  const walkPaths = (s: SimState, e: Env) => {
    const sites = Object.values(s.sites ?? {}).reduce((n, q) => n + q.length, 0);
    const key = `${Math.floor(s.day / 30)}|${s.settlements.length}|${sites}`;
    if (pathsMemo?.key !== key) {
      const km = (ax: number, ay: number, bx: number, by: number) => {
        let dx = Math.abs(bx - ax);
        if (e.wrapKm) dx = Math.min(dx, e.wrapKm - dx);
        return Math.hypot(dx, by - ay);
      };
      // With counties, the county network: each place to its county's seat, seats to neighbouring seats.
      pathsMemo = { key, net: walkingNetwork(s, DAY_WALK, km, e.pmap ? (places) => countyWalkLinks(s, e, places, km) : undefined) };
    }
    return pathsMemo.net;
  };
  let dragging: Tribe | null = null;
  let draggingCity: Settlement | null = null;
  let cityFrom = { x: 0, y: 0 };
  let tribeFrom = { x: 0, y: 0 };
  let dragFrom = { x: 0, y: 0, pk: 1, moved: false };
  const settlementAt = (x: number, y: number, pk: number): Settlement | null => {
    if (!sim || !env) return null;
    let best: Settlement | null = null;
    let bd = 14 * pk;
    for (const st of sim.settlements) {
      let dx = Math.abs(st.x - x);
      if (env.wrapKm) dx = Math.min(dx, env.wrapKm - dx);
      // A dawn city is grabbed before the villages crowding round it.
      const dd = Math.hypot(dx, st.y - y) * (st.kind === 'dawn' && !st.ruined ? 0.5 : 1);
      if (dd < bd) {
        bd = dd;
        best = st;
      }
    }
    if (best) cityFrom = { x: best.x, y: best.y };
    return best;
  };
  const tribeAt = (x: number, y: number, pk: number): Tribe | null => {
    if (!sim || !env) return null;
    let best: Tribe | null = null;
    let bd = 12 * pk;
    for (const t of sim.tribes) {
      let dx = Math.abs(t.x - x);
      if (env.wrapKm) dx = Math.min(dx, env.wrapKm - dx);
      const dd = Math.hypot(dx, t.y - y);
      if (dd < bd) {
        bd = dd;
        best = t;
      }
    }
    if (best) tribeFrom = { x: best.x, y: best.y };
    return best;
  };

  // ---------------------------------------------------------------------------------------------
  // The panel

  const panel = h('section', { class: 'view-panel peoples' });
  const render = () => {
    // The resource panel follows the selection (and what it holds).
    queueMicrotask(() => d.selectionChanged?.());
    updateBar();
    const c = cl();
    if (!c || !env || !sim) {
      panel.replaceChildren(h('h2', {}, 'Peoples'), h('p', { class: 'muted small' }, 'Working out the climate first: the peoples live by it.'));
      return;
    }
    if (!env.prov.real) {
      panel.replaceChildren(
        h('h2', {}, 'Peoples'),
        h('p', { class: 'notice small' }, 'The peoples hold land by province: make the provinces first (Provinces tab). Saved peoples from before provinces carry on once there are provinces, each province going to whoever held most of it.'),
        ...(d.openProvinces ? [h('button', { type: 'button', class: 'primary', onclick: () => d.openProvinces?.() }, 'Open the Provinces tab')] : []),
      );
      return;
    }
    if (gridProblem) {
      panel.replaceChildren(
        h('h2', {}, 'Peoples'),
        h('p', { class: 'notice small' }, 'The map has changed size since these peoples were placed (the climate is worked out on a new grid). Start them again to go on.'),
        h('button', { type: 'button', class: 'primary', onclick: () => { gridProblem = false; sim = newSim(env!, d.world().settings.seed); picked.settlement = null; d.changed(); render(); d.redraw(); } }, 'Start again'),
      );
      return;
    }
    const s = sim;
    const L = lib();
    const ok = eligibleRaces(L);
    const incomplete = L.species.filter((sp) => !sp.setAside).flatMap((sp) => sp.races.filter((r) => raceMissing(r).length));
    const parts: (HTMLElement | null)[] = [h('h2', {}, 'Peoples')];

    // Showing on the map
    const beasts = env.beastInfo;
    const beastSelect = h('select', { 'aria-label': 'Beast to show', onchange: (e: Event) => { showBeast = (e.target as HTMLSelectElement).value; beastDirty = true; d.redraw(); } },
      h('option', { value: '' }, 'No beasts'),
      ...beasts.map((b) => h('option', { value: b.id, selected: b.id === showBeast }, b.name)),
    );
    const display = h('div', { class: 'group' },
      choice<'on' | 'off'>('Clan lands', [{ value: 'on', label: 'Clan lands shown' }, { value: 'off', label: 'Hidden' }], showLand ? 'on' : 'off', (v) => { showLand = v === 'on'; d.redraw(); }),
      choice<'clan' | 'culture' | 'faith'>('Colour lands by', [{ value: 'clan', label: 'Realm' }, { value: 'culture', label: 'Culture' }, { value: 'faith', label: 'Faith' }], landsBy, (v) => { landsBy = v; landDirty = true; d.redraw(); render(); }),
      choice<'on' | 'off'>('Ways', [{ value: 'on', label: 'Trails, roads and railways shown' }, { value: 'off', label: 'Hidden' }], showWays ? 'on' : 'off', (v) => { showWays = v === 'on'; d.redraw(); }),
      h('div', { class: 'way-key small' }, ...WAYS.slice(1).map((w) => h('span', {}, h('span', { class: `way-swatch way-${w.id}` }), `${w.name} (×${w.speed} speed)`)), h('span', {}, h('span', { class: 'way-swatch way-trade' }), 'Trade route in use'), h('span', {}, h('span', { class: 'way-swatch way-artery' }), `Great trade artery (${ARTERY} or more routes on one way)`)),
      choice<'on' | 'off'>('Trade', [{ value: 'on', label: 'Trade routes and caravans shown' }, { value: 'off', label: 'Hidden' }], showTrade ? 'on' : 'off', (v) => { showTrade = v === 'on'; d.redraw(); }),
      h('div', { class: 'field' }, h('label', {}, 'Where beasts live'), beastSelect, h('small', {}, 'Yellow is few, red is many: as many as the land can carry, thinned where they are hunted.')),
      h('div', { class: 'field' }, h('label', {}, 'Where resources are'),
        h('select', { 'aria-label': 'Resource to show', onchange: (e: Event) => { showRes = (e.target as HTMLSelectElement).value; resDirty = true; d.redraw(); } },
          h('option', { value: '' }, 'No resources'),
          ...[...env.resInfo].sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name)).map((r) => h('option', { value: r.id, selected: r.id === showRes }, `${r.category}: ${r.name}`)),
        ),
        h('small', {}, 'Green where it is found; deeper where the land is better for it (or the deposit richer). From the Library’s resources: their climates, ground cover and terrain.'),
      ),
      h('label', { class: 'field-row small' }, h('input', { type: 'checkbox', checked: follow, onchange: (e: Event) => { follow = (e.target as HTMLInputElement).checked; } }), 'Map follows the season'),
    );

    /** The make-up brush's choices: what to paint, and how much of the wild folk it takes. */
    const makeUpTool = (): HTMLElement => {
      const s = sim!;
      const opts: { value: string; label: string }[] =
        addWhat === 'culture' ? (s.cultures ?? []).map((q) => ({ value: q.id, label: q.name }))
        : addWhat === 'faith' ? (s.faiths ?? []).map((q) => ({ value: q.id, label: q.name }))
        : [...new Set((s.languages ?? []).map((q) => q.name))].map((n) => ({ value: n, label: n }));
      const word = addWhat === 'culture' ? 'culture' : addWhat === 'faith' ? 'faith' : 'tongue';
      return h('div', {},
        opts.length
          ? h('div', { class: 'field' }, h('label', {}, word.charAt(0).toUpperCase() + word.slice(1)), h('select', { onchange: (ev: Event) => { addValue = (ev.target as HTMLSelectElement).value; } }, h('option', { value: '' }, `Choose a ${word}…`), ...opts.sort((a, b) => a.label.localeCompare(b.label)).map((o) => h('option', { value: o.value, selected: o.value === addValue }, o.label))))
          : h('p', { class: 'muted small' }, `No ${word === 'faith' ? 'faiths' : `${word}s`} yet: they come with the peoples (or make them in the Library).`),
        choice<string>('How much', [{ value: '1', label: 'All' }, { value: '0.5', label: 'Half' }, { value: '0.2', label: 'A fifth' }], String(addShare), (v) => { addShare = Number(v); }),
        h('p', { class: 'muted small' }, `Click a province, or drag across several, to make that share of its wild folk (every race) ${addWhat === 'culture' ? 'of this culture, speaking its tongue' : addWhat === 'faith' ? 'of this faith' : 'speak this tongue'}. Settlements keep their own people. From then on it moves with the people and the pull of the towns as any other; lock a province to keep it as you set it.`),
      );
    };
    /** The map tools: select and move, or add (while running, people in provinces only). */
    const onMap = (running: boolean): (HTMLElement | null)[] => {
      if (running && addWhat !== 'lock' && addWhat !== 'cap' && !makeUp()) addWhat = 'people';
      return [
        h('h3', {}, 'On the map'),
        choice<'select' | 'add'>('Map tool', [{ value: 'select', label: 'Select & move' }, { value: 'add', label: running ? 'Add people' : 'Add' }], mode, (v) => { mode = v; render(); }),
        mode === 'add'
          ? h('div', { class: 'group' },
              choice<'tribe' | 'dawn' | 'people' | 'lock' | 'cap' | 'culture' | 'faith' | 'language'>('What', [...(running ? [] : [{ value: 'tribe' as const, label: 'A tribe' }, { value: 'dawn' as const, label: 'The dawn city' }]), { value: 'people', label: 'People in provinces' }, { value: 'lock', label: 'Lock provinces' }, { value: 'cap', label: 'Province capacity' }, { value: 'culture', label: 'Culture' }, { value: 'faith', label: 'Faith' }, { value: 'language', label: 'Tongue' }], addWhat, (v) => { addWhat = v; addValue = ''; render(); }),
              makeUp() ? makeUpTool() : null,
              addWhat === 'lock' ? h('p', { class: 'muted small' }, 'Click a province, or drag across several, to lock them: their people stay exactly as they are (no growth, no dying back, none moving in or out). Begin on a locked province to unlock.') : null,
              addWhat === 'cap'
                ? h('div', {},
                    numberField({ label: 'Capacity (people)', value: addCap, min: 0, max: 10000000, step: 100, change: (v) => { addCap = Math.max(0, Math.round(v)); } }),
                    h('p', { class: 'muted small' }, 'Click a province, or drag across several, to set how many people its land feeds, all races together: its people grow or dwindle toward it. 0 clears it (back to what its land feeds).'))
                : null,
              addWhat === 'lock' || addWhat === 'cap' || makeUp() ? null : h('div', { class: 'field' }, h('label', {}, 'Race'), h('select', { onchange: (e: Event) => { addRace = (e.target as HTMLSelectElement).value; } }, ...ok.map((o) => h('option', { value: o.race.id, selected: o.race.id === addRace }, raceName(o.race.id))))),
              addWhat === 'tribe'
                ? choice<'new' | 'selected'>('Clan', [{ value: 'new', label: 'A new clan' }, { value: 'selected', label: 'The selected tribe’s clan', disabled: picked.settlement === null }], addClan, (v) => { addClan = v; })
                : null,
              addWhat === 'people'
                ? h('div', {},
                    choice<'density' | 'count'>('Set', [{ value: 'density', label: 'A density' }, { value: 'count', label: 'People per province' }], addBy, (v) => { addBy = v; render(); }),
                    addBy === 'density'
                      ? h('div', {},
                          h('div', { class: 'field' }, h('span', { class: 'label' }, 'Density (people per sq mi)'),
                            h('div', { class: 'density-picks', role: 'radiogroup', 'aria-label': 'Density' },
                              ...DENSITY_PICKS.map(([v, name]) => h('button', { type: 'button', role: 'radio', 'aria-checked': v === addDensity ? 'true' : 'false', class: 'density-pick', onclick: () => { addDensity = v; render(); } },
                                h('span', { class: 'density-swatch', style: `background:${v ? densityColour(v) ?? 'transparent' : 'transparent'}` }),
                                h('span', {}, name), h('span', { class: 'muted' }, v ? ` ${perSqMi(v)}` : ''))))),
                          numberField({ label: 'Or exactly (per sq mi)', value: addDensity, min: 0, max: 1000, step: 0.5, change: (v) => { addDensity = Math.max(0, Math.min(1000, v)); } }),
                          h('p', { class: 'muted small' }, `Each province you paint gets this many people for every square mile of it (a 1,000 sq mi province at ${perSqMi(addDensity)} gets about ${Math.round(addDensity * 1000).toLocaleString()}). The swatches are the population heat map’s colours, which are deepest from 20 a square mile. For how many the land can hold, see View → Food capacity: farmers fill up to it, foragers far below it.`),
                        )
                      : null,
                    addBy === 'count' ? h('div', { class: 'field' }, h('label', {}, 'People per province'), h('select', { onchange: (e: Event) => { addPeople = Number((e.target as HTMLSelectElement).value); render(); } }, ...[0, 100, 250, 500, 1000, 2500, 5000, 10000, 25000].map((v) => h('option', { value: String(v), selected: v === addPeople }, v ? v.toLocaleString() : 'None (clear)')))) : null,
                    addBy === 'count' ? numberField({ label: 'Or exactly', value: addPeople, min: 0, max: 100000, step: 50, change: (v) => { addPeople = Math.max(0, Math.min(100000, Math.round(v))); } }) : null,
                    h('label', { class: 'field-row small' }, h('input', { type: 'checkbox', checked: addFit, onchange: (ev: Event) => { addFit = (ev.target as HTMLInputElement).checked; } }), 'Fit to the land: in each province, its sub-race for that kind of country (made if there is none yet)'),
                    choice<'nearest' | 'selected'>('Whose people', [{ value: 'nearest', label: 'The nearest clan of the race' }, { value: 'selected', label: 'The selected one’s clan', disabled: picked.settlement === null }], addPeopleClan, (v) => { addPeopleClan = v; }),
                  )
                : null,
              h('p', { class: 'muted small' }, addWhat === 'dawn' ? 'Click the map to set the race’s dawn city there (each race has one: if it has one already, it moves).' : addWhat === 'people' ? 'Click a province, or drag across several, to give each that density (or number) of the race living in its countryside (it replaces the race’s people already there; None clears them). They are the clan’s people, of its culture and faith, and the clan takes any province no one holds. A farming clan’s people fill the land up to what its farms feed; others live off the wild, which feeds far fewer, so the rest die back. Show the population heat map (View) to see them.' : addWhat === 'tribe' ? 'Click the map to place a tribe there.' : ''),
            )
          : h('p', { class: 'muted small' }, running ? 'Click a tribe or settlement to see it; drag it to move it by hand (a tribe’s grounds move with it; a town keeps its realm’s land, and takes any unheld land round its new place).' : 'Click a tribe or dawn city to see it; drag it to move it (a tribe’s summer and winter grounds move with it).'),
      ];
    };
    if (!s.started) {
      // Setting up: which races, how many tribes, placed automatically, then by hand.
      if (!ok.length) {
        parts.push(
          h('p', { class: 'notice small' }, 'No race is complete yet, so none can take part. A race needs its size, all its stats, its fighting age and its lifespan.'),
          h('p', { class: 'small' }, `${incomplete.length} races are missing something. Fill them in in the Library (the Peoples tab there has a quick table for size, fighting age and lifespan).`),
          h('button', { type: 'button', class: 'primary', onclick: d.openLibrary }, 'Open the Library'),
        );
        panel.replaceChildren(...parts.filter(Boolean) as HTMLElement[]);
        return;
      }
      if (!draft.size) for (const r of s.setup.length ? s.setup : ok.map((o) => ({ race: o.race.id, tribes: 6, start: 'tribes' as StartKind, cityPop: 800 }))) draft.set(r.race, { start: 'tribes', cityPop: 800, ...r });
      if (!addRace || !ok.some((o) => o.race.id === addRace)) addRace = ok[0].race.id;
      const rows = ok.map(({ race }) => {
        const row = draft.get(race.id) ?? { race: race.id, tribes: 0, start: 'tribes' as StartKind, cityPop: 800 };
        draft.set(race.id, row);
        const on = row.tribes > 0 || row.start !== 'tribes';
        const num = (value: number, max: number, label: string, set: (v: number) => void, off = false) =>
          h('input', { type: 'number', min: 0, max, step: 1, value: String(value), disabled: off, 'aria-label': label, onchange: (e: Event) => set(Math.max(0, Math.min(max, Math.round(Number((e.target as HTMLInputElement).value) || 0)))) });
        const start = row.start ?? 'tribes';
        return h('div', { class: 'race-row' },
          h('label', { class: 'field-row small race-name' }, h('input', { type: 'checkbox', checked: on, onchange: (e: Event) => { const v = (e.target as HTMLInputElement).checked; row.tribes = v ? 6 : 0; if (!v) row.start = 'tribes'; render(); } }), raceName(race.id)),
          on
            ? h('div', { class: 'race-opts small' },
                h('label', {}, 'Begins as ', h('select', { 'aria-label': `How the ${race.name} begin`, onchange: (e: Event) => { row.start = (e.target as HTMLSelectElement).value as StartKind; if (row.start !== 'dawn' && !row.tribes) row.tribes = 6; render(); } },
                  ...([['tribes', 'Tribes'], ['dawn', 'Dawn city'], ['both', 'Dawn city and tribes']] as const).map(([v, l]) => h('option', { value: v, selected: start === v }, l)))),
                start !== 'dawn' ? h('label', {}, num(row.tribes, 40, `Tribes of ${race.name}`, (v) => (row.tribes = v)), ' tribes') : null,
                start !== 'tribes' ? h('label', {}, num(row.cityPop ?? 800, 20000, `People in the dawn city of the ${race.name}`, (v) => (row.cityPop = Math.max(30, v))), ' in the city') : null,
                start !== 'tribes'
                  ? h('div', {},
                      h('button', {
                        type: 'button',
                        class: `ghost small${placeOnce && mode === 'add' && addWhat === 'dawn' && addRace === race.id ? ' on' : ''}`,
                        title: 'Click the map where its dawn city stands: it goes on the nearest free settlement spot there',
                        onclick: () => {
                          placeOnce = true;
                          mode = 'add';
                          addWhat = 'dawn';
                          addRace = race.id;
                          render();
                          toast(`Click the map where the dawn city of the ${raceName(race.id)} stands.`);
                        },
                      }, placeOnce && mode === 'add' && addWhat === 'dawn' && addRace === race.id ? 'Click the map…' : row.cityAt ? 'Move by hand' : 'Place by hand'),
                      row.cityAt
                        ? h('span', { class: 'muted' }, ' Placed by hand · ', h('span', { class: 'link', onclick: () => { delete row.cityAt; render(); } }, 'place it automatically'))
                        : h('span', { class: 'muted' }, ' or placed automatically on one of the best settlement spots for it'),
                    )
                  : null,
                startKnowledge(row),
                h('div', { class: 'muted' }, startCultureText(race.id)),
              )
            : null,
        );
      });
      parts.push(
        h('p', { class: 'muted small' }, 'Choose who takes part and how each begins: as scattered tribes, at its dawn city (where the race woke, holy to all of it wherever they go), or both. They are placed where the land suits them best; then drag tribes and dawn cities to move them, or add and remove tribes. Press Play (above the map) to begin.'),
        h('div', { class: 'race-pick' }, ...rows),
        incomplete.length ? h('p', { class: 'muted small' }, `${incomplete.length} more races can take part once they are complete in the Library.`, ' ', h('button', { type: 'button', class: 'ghost small', onclick: d.openLibrary }, 'Library')) : null,
        h('button', { type: 'button', class: 'primary', onclick: () => {
          if (d.climateBusy()) {
            toast('The climate is still being worked out after your last change. Place them in a moment, once it is done.');
            return;
          }
          const setup = [...draft.values()].filter((r) => r.tribes > 0 || r.start !== 'tribes');
          if (!setup.length) {
            toast('Tick at least one race.');
            return;
          }
          placeStart(s, env!, L, setup, c.zone);
          picked.settlement = null;
          landDirty = true;
          d.changed();
          render();
          d.redraw();
          const cities = s.settlements.length;
          toast(s.tribes.length || cities ? `Placed ${cities ? `${cities} dawn ${cities === 1 ? 'city' : 'cities'} and ` : ''}${s.tribes.length} tribes in ${s.clans.length} clans.` : 'No land here suits them: paint some land first, or check the races’ climates in the Library.');
        } }, s.tribes.length || s.settlements.length ? 'Place again automatically' : 'Place automatically'),
        ...onMap(false),
      );
    } else {
      // Running: how things stand.
      const living = s.settlements.filter((q) => !q.ruined);
      const people = s.tribes.reduce((n, t) => n + t.pop, 0) + living.reduce((n, q) => n + q.pop, 0);
      const land = clanLand(s, env);
      parts.push(
        h('p', { class: 'summary' }, `${dateText(s.day)}\n${s.tribes.length} tribes and ${living.length} settlements in ${s.clans.length} clans, ${Math.round(people).toLocaleString()} people`),
      );
      if (ok.length) {
        if (!addRace || !ok.some((o) => o.race.id === addRace)) addRace = ok[0].race.id;
        parts.push(...(onMap(true).filter(Boolean) as HTMLElement[]));
      }
      const clanRows = [...s.clans]
        .map((cn) => ({ cn, tribes: [...s.tribes.filter((t) => t.clan === cn.id), ...s.settlements.filter((q) => !q.ruined && q.clan === cn.id)] }))
        .sort((a, b) => b.tribes.reduce((n, t) => n + t.pop, 0) - a.tribes.reduce((n, t) => n + t.pop, 0))
        .map(({ cn, tribes }) =>
          h('tr', { class: `clickable${picked.realm === cn.id ? ' picked' : ''}`, onclick: () => { picked.realm = picked.realm === cn.id ? null : cn.id; picked.settlement = null; render(); d.redraw(); } },
            h('td', {}, h('span', { class: 'swatch', style: `background:${cn.colour}` }), realmName(L, cn), h('div', { class: 'muted' }, `${raceName(cn.race)}${cn.realm ? ` · ${rulerTitle(L, cn)} ${cn.realm.ruler.name}` : ''}`)),
            h('td', { class: 'num' }, `${tribes.filter((q) => !('summer' in q)).length} / ${tribes.filter((q) => 'summer' in q).length}`),
            h('td', { class: 'num' }, Math.round(tribes.reduce((n, t) => n + t.pop, 0)).toLocaleString()),
            h('td', { class: 'num' }, Math.round((land.get(cn.id) ?? 0) * SQ_MI).toLocaleString()),
          ),
        );
      parts.push(
        h('h3', {}, 'Realms'),
        h('p', { class: 'muted small' }, 'Every clan is a realm, from a band of tribes under its chief to a kingdom or empire. Click one to see how it is ruled.'),
        h('div', { class: 'table-scroll' }, h('table', { class: 'clan-table small' }, h('thead', {}, h('tr', {}, h('th', {}, 'Realm'), h('th', {}, 'Towns / tribes'), h('th', {}, 'People'), h('th', {}, 'Land, sq mi'))), h('tbody', {}, ...clanRows))),
      );
      const rc = s.clans.find((q) => q.id === picked.realm);
      if (rc) parts.push(realmCard(rc));
      if (s.settlements.length) {
        const order = [...s.settlements].sort((a, b) => (a.kind === 'dawn' ? 0 : 1) - (b.kind === 'dawn' ? 0 : 1) || b.pop - a.pop);
        parts.push(
          h('h3', {}, 'Settlements'),
          h('div', { class: 'table-scroll' }, h('table', { class: 'clan-table small' },
            h('thead', {}, h('tr', {}, h('th', {}, 'Name'), h('th', {}, 'People'))),
            h('tbody', {}, ...order.map((q) => h('tr', { class: 'clickable', onclick: () => { picked.settlement = q.id; render(); d.redraw(); } },
              h('td', {}, h('span', { class: 'swatch', style: `background:${q.ruined ? '#888' : clanOf(q.clan)?.colour ?? '#888'}` }), q.name, q.kind === 'dawn' ? h('span', { class: 'holy-tag' }, ' dawn city') : null, h('div', { class: 'muted' }, raceName(q.race))),
              h('td', { class: 'num' }, q.ruined ? 'ruins' : Math.round(q.pop).toLocaleString()),
            ))),
          )),
        );
      }
    }

    // Wars, going on and lately ended.
    const wars = [...activeWars(s), ...(s.wars ?? []).filter((w) => w.ended !== undefined).slice(-6).reverse()];
    const openBattle = (s.battles ?? []).find((b) => b.id === picked.battle);
    if (openBattle) parts.push(h('h3', {}, 'Battle report'), battleReport(openBattle));
    const openRoute = (s.tradeRoutes ?? []).find((r) => r.id === picked.route);
    if (openRoute) parts.push(h('h3', {}, 'Trade road'), routeCard(openRoute));
    if (s.started && (s.rifts ?? []).length) parts.push(
      h('h3', {}, 'Rifts'),
      h('p', { class: 'muted small' }, 'Rifts open where mana runs dense and nothing draws on it, where corruption runs high, and now and then anywhere; short-lived ones close in a few years. The realm holding the land works them (an encampment, soldiers, or parties) for goods rare or not found in the mortal plane; a rift left alone grows toward breaking. On the map: violet eyes, ringed gold (encampment), red (soldiers), blue (parties) or dark (left alone); dashed while short-lived; a blue drop where fresh water wells up.'),
      h('ul', { class: 'econ-list small' }, ...(s.rifts ?? []).map((r) => h('li', {}, h('span', {}, riftLine(r))))),
    );
    if (s.started && ((s.tides ?? []).length || (s.hordes ?? []).length)) parts.push(
      h('h3', {}, 'Monster tides and hordes'),
      h('p', { class: 'muted small' }, 'A rift at breaking point with nothing (or too little) holding it breaks: monsters pour out and spread slowly, province by province, besieging and overrunning the towns they reach, while the realms there fight back. After a year and a half alphas come through and lead hordes against the towns round about. On the map: tide provinces shaded dark red; hordes as black shields with their alpha named.'),
      h('ul', { class: 'econ-list small' },
        ...(s.tides ?? []).map((t) => h('li', {}, h('span', {}, `${t.name}: about ${Math.round(t.strength)} monsters across ${t.provinces.length} province${t.provinces.length === 1 ? '' : 's'}, since year ${yearOf(t.started)}`))),
        ...(s.hordes ?? []).map((hd) => h('li', {}, h('span', {}, hordeLine(hd)))),
      ),
    );
    if (s.started && wars.length) parts.push(h('h3', {}, 'Wars'), h('p', { class: 'muted small' }, 'Settled realms go to war for a reason (a claim, a throne, their faith, vengeance, their own people, or plain conquest). Banners on the map are armies; crossed swords are battles.'), ...wars.map((w) => warCard(w)));

    // Treaties, the world over.
    const treaties = Object.entries(s.realmRelations ?? {}).flatMap(([k, rel]) => {
      const [a, b] = k.split('|').map(Number);
      const A = clanOf(a);
      const B = clanOf(b);
      return A && B && rel.pacts.length ? [{ A, B, rel }] : [];
    });
    if (s.started && (treaties.length || s.spies?.length)) {
      const L = lib();
      parts.push(
        h('h3', {}, 'Treaties'),
        h('p', { class: 'muted small' }, 'Realms whose people have learned to send envoys make pacts. Breaking a promise of peace without cause is remembered by everyone; defending an ally is a justified break.'),
        treaties.length
          ? h('ul', { class: 'treaty-list small' }, ...treaties.map(({ A, B, rel }) => h('li', {},
              h('div', {}, h('span', { class: 'swatch', style: `background:${A.colour}` }), realmName(L, A), ' & ', h('span', { class: 'swatch', style: `background:${B.colour}` }), realmName(L, B)),
              h('div', { class: 'muted' }, rel.pacts.map((p) => `${PACT_NAMES[p.kind]}${p.roads ? ' (shared roads and bridges)' : ''}${p.ward ? ` (ward: ${p.ward.name}, of ${clanOf(p.ward.from) ? realmName(lib(), clanOf(p.ward.from)!) : 'a fallen realm'})` : ''} since Y${yearOf(p.since)}`).join(' · ')))))
          : h('p', { class: 'muted small' }, 'No treaties yet.'),
        s.spies?.length ? h('p', { class: 'small' }, `${s.spies.length} spy${s.spies.length === 1 ? '' : 'ies'} abroad (dark dots on the map).`) : null,
      );
    }

    // Trade, the world over.
    if (s.started && (s.routes.length || s.caravans.length || s.tradeRoutes?.length)) {
      const top = [...s.routes].sort((a, b) => b.trips - a.trips).slice(0, 6);
      const roads = [...(s.tradeRoutes ?? [])].sort((a, b) => b.worth - a.worth).slice(0, 8);
      const nm = (id: number) => s.settlements.find((q) => q.id === id)?.name ?? '?';
      // Goods whose price differs most between markets: what trade moves.
      const live = s.settlements.filter((q) => !q.ruined && q.economy?.prices);
      const goods = env.resInfo
        .map((r) => {
          const ps = live.map((q) => ({ q, v: q.economy!.prices![r.id] })).filter((o) => o.v > 0);
          if (ps.length < 2) return null;
          ps.sort((a, b) => a.v - b.v);
          const avg = ps.reduce((n, o) => n + o.v, 0) / ps.length;
          return { r, avg, lo: ps[0], hi: ps[ps.length - 1], spread: ps[ps.length - 1].v / ps[0].v };
        })
        .filter((g): g is NonNullable<typeof g> => !!g && g.spread > 1.5 && live.some((q) => (q.economy!.stores[g.r.id] ?? 0) > 1))
        .sort((a, b) => b.spread - a.spread)
        .slice(0, 8);
      const fmt = (v: number) => (v >= 10 ? Math.round(v).toLocaleString() : v.toFixed(1));
      parts.push(
        h('h3', {}, 'Trade'),
        h('p', { class: 'small' }, `${(s.tradeRoutes ?? []).length} trade road${(s.tradeRoutes ?? []).length === 1 ? '' : 's'} with ${(s.traders ?? []).length} trader${(s.traders ?? []).length === 1 ? '' : 's'}${s.caravans.length ? `; ${s.caravans.length} caravan${s.caravans.length === 1 ? '' : 's'} of the sky and the deep on the way` : ''}. Traders go up to about 25 days out and back, buying what home can spare and selling it where it is dearer; click a road on the map for its card.`),
        roads.length ? h('div', { class: 'small econ-head' }, 'Trade roads') : null,
        roads.length ? h('ul', { class: 'econ-list small' }, ...roads.map((r) => h('li', { class: 'clickable', onclick: () => { picked.route = r.id; render(); document.querySelector('.route-card')?.scrollIntoView({ block: 'nearest' }); } }, h('span', {}, r.name.charAt(0).toUpperCase() + r.name.slice(1)), h('span', { class: 'num' }, `${(s.traders ?? []).filter((t) => t.route === r.id).length} traders`)))) : null,
        !roads.length && top.length ? h('div', { class: 'small econ-head' }, 'Busiest routes') : null,
        !roads.length && top.length ? h('ul', { class: 'econ-list small' }, ...top.map((r) => h('li', {}, h('span', {}, `${nm(r.a)} ↔ ${nm(r.b)}`), h('span', { class: 'num' }, `${Math.round(r.trips)} trips`)))) : null,
        goods.length ? h('div', { class: 'small econ-head' }, 'Prices across the markets') : null,
        goods.length
          ? h('table', { class: 'clan-table small' }, h('thead', {}, h('tr', {}, h('th', {}, 'Good'), h('th', {}, 'Cheapest'), h('th', {}, 'Dearest'))),
              h('tbody', {}, ...goods.map((g) => h('tr', {}, h('td', {}, g.r.name, h('div', { class: 'muted' }, `avg ${fmt(g.avg)}`)), h('td', { class: 'num' }, fmt(g.lo.v), h('div', { class: 'muted' }, g.lo.q.name)), h('td', { class: 'num' }, fmt(g.hi.v), h('div', { class: 'muted' }, g.hi.q.name))))))
          : null,
      );
    }

    // Cultures: each with its pillars, traditions, behaviours and people.
    const living = (s.cultures ?? []).filter((cu) => s.settlements.some((q) => !q.ruined && q.culture === cu.id) || s.tribes.some((t) => t.culture === cu.id));
    if (living.length)
      parts.push(
        h('h3', {}, 'Cultures'),
        ...living.map((cu) => cultureCard(cu)),
      );
    if (sim?.languages?.length) parts.push(h('h3', {}, 'Languages'), languagesCard());

    // Faiths and the gods.
    const believed = (s.faiths ?? []).filter((f) => s.settlements.some((q) => !q.ruined && q.faith === f.id) || s.tribes.some((t) => t.faith === f.id));
    if (believed.length) parts.push(h('h3', {}, 'Faiths'), h('p', { class: 'muted small' }, 'Every people has a faith from the start: a Library faith of its culture or species, else the folk belief of its homeland. Towns are drawn to their neighbours’ and their ruler’s faith; holy places and fervour hold them.'), ...believed.map((f) => faithCard(f)));
    if (s.started) parts.push(...godsPart());

    // Technology, the world over: what is known anywhere, how widely, and who came to it first.
    if (s.started) {
      const holders = [...s.settlements.filter((q) => !q.ruined).map((q) => q.techs ?? []), ...s.clans.filter((c) => s.tribes.some((t) => t.clan === c.id)).map((c) => c.techs ?? [])];
      const count = new Map<string, number>();
      for (const list of holders) for (const id of list) count.set(id, (count.get(id) ?? 0) + 1);
      const known = L.techs.filter((t) => count.has(t.id));
      const fields = [...new Set(known.map((t) => t.field))];
      parts.push(
        h('h3', {}, 'Technology'),
        h('p', { class: 'small' }, known.length ? `${known.length} of ${L.techs.filter((t) => !t.start).length} technologies are known somewhere, among ${holders.length} settlements and roaming clans.` : 'Nothing beyond survival is known yet: peoples will discover it by living (gathering leads to farming, hunting to herding…).'),
        ...fields.map((f) => h('div', { class: 'small' },
          h('div', { class: 'econ-head' }, f),
          h('ul', { class: 'econ-list' }, ...known.filter((t) => t.field === f).map((t) => {
            const first = s.firsts?.[t.id];
            return h('li', { title: first ? `First: ${first.by}, year ${yearOf(first.day)}` : '' }, h('span', {}, t.name, first ? h('span', { class: 'muted' }, ` · first: ${first.by}, Y${yearOf(first.day)}`) : null), h('span', { class: 'num' }, `${count.get(t.id)} of ${holders.length}`));
          })),
        )),
      );
    }

    // The selected tribe
    const t = s.tribes.find((q) => q.id === picked.settlement);
    if (t) {
      const ri = raceInfo(L, t.race, t.culture);
      const clan = clanOf(t.clan);
      parts.push(
        h('h3', {}, t.name),
        h('div', { class: 'tribe-card small' },
          h('div', {}, h('span', { class: 'swatch', style: `background:${clan?.colour ?? '#888'}` }), `Clan ${clan?.name ?? '?'} · ${raceName(t.race)}`),
          cultureLine(t.culture),
          faithLine(t.faith),
          h('div', {}, `${Math.round(t.pop)} people · warband ${Math.round(t.warband)}${t.away ? ` (${Math.round(t.away)} away fighting)` : ''}`),
          s.started ? h('div', {}, `Food last month: ${Math.round(Math.min(9.99, t.fed) * 100)}% of need${t.fed < 0.8 ? ' (hungry)' : ''}`) : null,
          ri ? h('div', { class: 'muted' }, `Walks about ${Math.round(ri.speed * 0.621)} miles a day; forages and hunts about ${Math.round(ri.range * 0.621)} miles around. ${ri.lifestyle}.`) : null,
          h('div', { class: 'muted' }, 'Dashed lines: its summer (S) and winter (W) grounds.'),
        ),
        knowledgeCard({ clan: t.clan }),
        !s.started
          ? h('div', { class: 'group' },
              numberField({ label: 'People', value: Math.round(t.pop), min: 15, max: 2000, step: 5, change: (v) => { t.pop = Math.max(15, Math.min(2000, Math.round(v))); if (ri) t.warband = Math.round(t.pop * ri.warShare); d.changed(); } }),
              h('button', { type: 'button', class: 'ghost small danger', onclick: () => { removeTribe(s, t.id); picked.settlement = null; landDirty = true; d.changed(); render(); d.redraw(); } }, 'Remove this tribe'),
            )
          : null,
      );
    }
    const st = s.settlements.find((q) => q.id === picked.settlement);
    if (st) {
      const ri = raceInfo(L, st.race, st.culture);
      const clan = clanOf(st.clan);
      parts.push(
        h('h3', {}, st.name),
        h('div', { class: 'tribe-card small' },
          h('div', {}, st.kind === 'dawn' ? `Dawn city of the ${raceName(st.holyTo[0] ?? st.race)} (${tierName(st).toLowerCase()})` : `${tierName(st)}${st.villageSince !== undefined ? `, a village since year ${yearOf(st.villageSince)}` : ''}`),
          st.partOf !== undefined ? h('div', {}, `Part of ${s.settlements.find((q) => q.id === st.partOf)?.name ?? '?'}: its people work and eat with the town's, and its goods go to the town's stores.`) : null,
          st.layer ? h('div', {}, `In ${LAYER_NAMES[st.layer]}${st.layer.startsWith('sky') ? ' (on an island; it moves if the island drifts)' : st.layer === 'underdark' ? ' (fed by its fungus farms and the land above)' : ' (up a giant tree)'}.`) : null,
          st.holyTo.length ? h('div', { class: 'holy-tag' }, `Holy to all the ${st.holyTo.map(raceName).join(', ')}, wherever they are${st.ruined ? ', even in ruin' : ''}.`) : null,
          st.tower !== undefined && !st.ruined ? h('div', {}, `A mage tower (raised in year ${yearOf(st.tower)}): a node on the ley lines; mana here is ${env ? manaWord(manaAtPlace(sim!, env, st.x, st.y)) : '?'}.`) : null,
          st.ruined
            ? h('div', {}, 'In ruins. Those who come to it may build it again (its own people most of all).')
            : h('div', {}, h('span', { class: 'swatch', style: `background:${clan?.colour ?? '#888'}` }), h('span', { class: 'link', onclick: () => { if (clan) { picked.realm = clan.id; picked.settlement = null; render(); d.redraw(); } } }, clan ? realmName(L, clan) : '?'), ` · ${raceName(st.race)}`),
          !st.ruined && clan?.realm && s.started
            ? h('div', {}, clan.realm.capital === st.id ? `The capital, seat of ${rulerTitle(L, clan)} ${clan.realm.ruler.name}.` : `Its realm's hold here: ${Math.round((st.control ?? 0) * 100)}%`, clan.realm.capital === st.id ? null : h('span', { class: 'muted' }, ' (from the days an order takes to come from the capital, and the realm’s centralization)'))
            : null,
          !st.ruined && st.occupied
            ? h('div', { class: 'warn' }, `Held by ${clanOf(st.occupied.by) ? realmName(L, clanOf(st.occupied.by)!) : '?'} since year ${yearOf(st.occupied.since)} (a garrison of ${Math.round(st.occupied.garrison)}).`)
            : null,
          !st.ruined ? h('div', { class: 'muted' }, `Walls: ${WALL_NAMES[wallLevel(L, st, clan?.realm?.capital === st.id)]}.`) : null,
          !st.ruined && st.besieged
            ? (() => {
                const by = (s.armies ?? []).find((q) => q.id === st.besieged!.by);
                return h('div', { class: 'warn' }, `Under siege by the ${by?.name ?? 'enemy'} for ${s.day - st.besieged!.since} days${by?.siege?.breach ? `; walls ${Math.round(by.siege.breach * 100)}% breached` : ''}. Only the fields within the walls are worked, and no caravans go out.`);
              })()
            : null,
          !st.ruined && !st.layer ? holdersLine(st) : null,
          !st.ruined && (s.tradeRoutes ?? []).some((r) => r.stops.includes(st.id))
            ? h('div', {}, h('span', { class: 'muted' }, 'On the trade roads: '), ...(s.tradeRoutes ?? []).filter((r) => r.stops.includes(st.id)).flatMap((r, i) => [i ? ', ' : '', h('span', { class: 'link', onclick: () => { picked.route = r.id; picked.settlement = null; render(); d.redraw(); } }, r.name)]))
            : null,
          !st.ruined && st.prince ? h('div', {}, `Ruled for its realm by the high prince of the house of ${st.prince} (its old ruling line).`) : null,
          !st.ruined && st.claimedBy?.some((q) => clanOf(q)) ? h('div', { class: 'muted' }, `Claimed by ${st.claimedBy.map((q) => clanOf(q)).filter((q): q is Clan => !!q).map((q) => realmName(L, q)).join(', ')} (who once held it).`) : null,
          !st.ruined && s.started && st.loyalty !== undefined && clan?.realm?.capital !== st.id
            ? h('div', {}, `Loyalty: ${Math.round(st.loyalty * 100)}%${st.unrest ? `, discontented for ${st.unrest} year${st.unrest === 1 ? '' : 's'}` : ''}`)
            : null,
          st.ruined ? null : cultureLine(st.culture, st),
          st.ruined ? null : faithLine(st.faith, st.faithShift),
          !st.ruined && env && st.partOf === undefined
            ? (() => {
                const e = env!;
                const d = coreDistanceOf(s, e, st, (x, y) => provAt(e, x, y));
                const cu = cultureOf(s, st.culture);
                if (d === null || !cu) return null;
                return h('div', { class: 'muted' }, `Its region, ${Math.round(d * 100) / 100} from the ${cu.name} heartland: ${stageOf(d)}.${st.cohesion ? ` Cohesion ${Math.round(st.cohesion * 100)}%${st.cohesion >= 0.4 ? ' (a frontier people, hard to win over)' : ''}.` : ''}`);
              })()
            : null,
          !st.ruined && st.pull && cultureOf(s, st.pull.to) ? h('div', { class: 'muted' }, `Drawn toward the ways of the ${cultureOf(s, st.pull.to)!.name}: ${st.pull.share >= 0.5 ? 'strongly' : st.pull.share >= 0.2 ? 'somewhat' : 'a little'} (${Math.round(st.pull.share * 100)}% of the pull on it).`) : null,
          st.ruined ? null : h('div', {}, `${Math.round(st.pop)} people · ${Math.round(st.warband)} to guard it`),
          !st.ruined && st.pops?.length ? h('div', {}, h('span', { class: 'muted' }, 'Speaks: '), speechOf(s, st)) : null,
          !st.ruined && st.imports
            ? (() => {
                const im = st.imports!;
                const eats = Math.max(1, st.pop * (ri?.need ?? 1));
                const n = (v: number) => Math.round(v).toLocaleString();
                const way = (m: string) => (m === 'land' ? 'over land' : m === 'river' ? 'by river' : m === 'sea' ? 'by sea' : m === 'herd' ? 'herds driven in from the grazing land' : m === 'rail' ? 'by rail' : 'as rent');
                const market = im.from.filter((f) => f[2] !== 'rent');
                const how = [...new Set(market.map((f) => f[2]))].map(way).join(', ');
                const rentFrom = new Set(im.from.filter((f) => f[2] === 'rent').map((f) => f[0])).size;
                const parts: string[] = [];
                if (im.rent) parts.push(`${n(im.rent)} owed as rent and tax from ${rentFrom} province${rentFrom === 1 ? '' : 's'}`);
                if (im.market) parts.push(`${n(im.market)} offered at market ${how}${im.boughtLast !== undefined ? `; last year it bought ${n(im.boughtLast / 12)} a month there through its county market, paid for in its goods, then coin` : ''}`);
                if (!parts.length) parts.push(`from ${im.from.length} province${im.from.length === 1 ? '' : 's'}, ${[...new Set(im.from.map((f) => f[2]))].map(way).join(', ')}`);
                return h('div', {}, h('span', { class: 'muted' }, 'Food brought in: '), `about ${n(im.rations)} people’s food a year (${Math.round((im.rations / eats) * 100)}% of what it eats): ${parts.join('; ')}`);
              })()
            : null,
          !st.ruined && identitySummary(st, (id) => cultureOf(s, id)?.name ?? '?') ? h('div', {}, identitySummary(st, (id) => cultureOf(s, id)?.name ?? '?')) : null,
          !st.ruined && st.pops?.length ? popsTable(st.pops) : null,
          s.started && !st.ruined ? h('div', {}, `Food last month: ${Math.round(Math.min(9.99, st.fed) * 100)}% of need${st.fed < 0.8 ? ' (hungry)' : ''}`) : null,
          ri && !st.ruined && drawsFood(st) && tierOf(st) >= MARKET ? h('div', { class: 'muted' }, `Its own fields: out to about ${Math.round(TOWN_FIELDS_KM * 0.621)} miles past its edge (the first ${Math.round(INNER_RING_KM * 0.621)} its gardens and dairy, yielding half as much again), worked by up to ${Math.round(farmShareOf(st, st.pop * ri.need) * 100)}% of its workers (${Math.round(FARM_SHARE[tierOf(st)] * 100)}% for a ${tierName(st).toLowerCase()} the countryside feeds); the rest of its food comes from the countryside.`) : null,
          ri && !st.ruined ? h('div', { class: 'muted' }, `Works the land about ${Math.round(ri.range * (st.kind === 'dawn' ? 2.2 : 1.5) * 0.621)} miles around. When it fills up it sends people out: new tribes, or villages nearby.`) : null,
        ),
        !st.ruined && st.economy && ri ? economyCard(st, ri.need) : null,
        !st.ruined ? knowledgeCard({ st }) : null,
        storyPart(st),
        !st.ruined && st.economy ? waysCard(st) : null,
        !s.started
          ? h('div', { class: 'group' },
              numberField({ label: 'People', value: Math.round(st.pop), min: 30, max: 20000, step: 10, change: (v) => { st.pop = Math.max(30, Math.min(20000, Math.round(v))); if (ri) st.warband = Math.round(st.pop * ri.warShare * 0.6); const row = draft.get(st.race); if (row) row.cityPop = st.pop; d.changed(); } }),
              h('button', { type: 'button', class: 'ghost small danger', onclick: () => { removeSettlement(s, st.id, env ?? undefined); picked.settlement = null; landDirty = true; d.changed(); render(); d.redraw(); } }, 'Remove this dawn city'),
            )
          : null,
      );
    }
    parts.push(h('h3', {}, 'Show on the map'), display);

    if (s.started) {
      const ev = s.events.slice(-60).reverse();
      parts.push(
        h('h3', {}, 'What has happened'),
        h('div', { class: 'field-row small' }, h('button', { type: 'button', class: 'ghost small', onclick: () => showChronicle() }, 'Open the chronicle')),
        ev.length
          ? h('ul', { class: 'event-log small' }, ...ev.map((e) => h('li', {}, h('span', { class: 'muted' }, `Y${yearOf(e.day)} M${monthOf(e.day) + 1}: `), e.text)))
          : h('p', { class: 'muted small' }, 'Nothing of note yet.'),
      );
      const reset = h('div', { class: 'danger-zone' });
      const idle = () => reset.replaceChildren(h('button', { type: 'button', class: 'ghost danger small', onclick: ask }, 'Start over…'));
      const ask = () =>
        reset.replaceChildren(
          h('span', { class: 'small' }, 'Clear the peoples and their history, back to choosing who takes part?'),
          h('button', { type: 'button', class: 'danger-solid', onclick: () => {
            play(false);
            const setup = s.setup;
            sim = newSim(env!, d.world().settings.seed);
            sim.setup = setup;
            draft.clear();
            picked.settlement = null;
            landDirty = beastDirty = true;
            d.changed();
            render();
            d.redraw();
          } }, 'Start over'),
          h('button', { type: 'button', class: 'ghost', onclick: idle }, 'Keep'),
        );
      idle();
      parts.push(reset);
    }
    panel.replaceChildren(...(parts.filter(Boolean) as HTMLElement[]));
  };
  /** What the resource panel shows: the selected settlement (or its realm, for a tribe), or the selected realm. */
  let landCache: { key: string; land: Record<string, number> } | null = null;
  function resourceView(): ResourceView | null {
    const s = sim;
    const e = env;
    if (!s || !e) return null;
    const info = (id: string) => {
      const r = resInfoOf(e, id);
      return r ? { name: r.name, category: r.category } : undefined;
    };
    const landOf = (key: string, cells: () => number[]): Record<string, number> => {
      if (landCache?.key === key) return landCache.land;
      const land: Record<string, number> = {};
      for (const k of cells()) for (const r of e.resInfo) {
        const v = e.res[r.id]?.[k] ?? 0;
        if (v > (land[r.id] ?? 0)) land[r.id] = v;
      }
      landCache = { key, land };
      return land;
    };
    const st = s.settlements.find((q) => q.id === picked.settlement && !q.ruined);
    if (st) {
      const ri = raceInfo(lib(), st.race, st.culture, s.cultures);
      const r = (ri?.range ?? 22) * (st.kind === 'dawn' ? 2.2 : 1.5);
      const cells = () => {
        const out: number[] = [];
        const n = Math.ceil(r / e.step);
        const ci = Math.round((st.x - e.x0) / e.step);
        const cj = Math.round((st.y - e.y0) / e.step);
        for (let dj = -n; dj <= n; dj++) for (let di = -n; di <= n; di++) {
          const j = cj + dj;
          const i = ((ci + di) % e.w + e.w) % e.w;
          if (j < 0 || j >= e.h || di * di + dj * dj > n * n) continue;
          if (e.land[j * e.w + i]) out.push(j * e.w + i);
        }
        return out;
      };
      return { kind: 'Settlement', name: st.name, stores: { ...(st.economy?.stores ?? {}) }, land: landOf(`s${st.id}`, cells), info };
    }
    const tribe = s.tribes.find((q) => q.id === picked.settlement);
    const clan = clanOf(picked.realm ?? tribe?.clan ?? -1);
    if (!clan) return null;
    const stores: Record<string, number> = {};
    for (const q of s.settlements) if (!q.ruined && q.clan === clan.id) for (const [id, v] of Object.entries(q.economy?.stores ?? {})) stores[id] = (stores[id] ?? 0) + v;
    const cells = () => {
      const out: number[] = [];
      for (let k = 0; k < e.n; k++) if (s.owner[k] === clan.id) out.push(k);
      return out;
    };
    return { kind: 'Realm', name: realmName(lib(), clan), stores, land: landOf(`r${clan.id}:${Math.floor(s.day / 360)}`, cells), info };
  }
  render();

  const api: Peoples = {
    panel,
    bar,
    overlay,
    openChronicle(focus) {
      showChronicle(focus);
    },
    openHistory() {
      if (!sim?.history?.snaps.length) {
        toast(sim?.started ? 'No history yet: it is kept every five years as the peoples run.' : 'Start the peoples (Peoples tab) to begin their history.');
        return;
      }
      openTimeline({ sim: () => sim, lib, cultureColour: (cu) => cultureColour(sim!, cu), scrub: (day) => { historyDay = day; if (day !== null) d.showCultures?.(); d.redraw(); } });
    },
    setActive(on) {
      active = on;
      if (on) render();
      updateBar();
      d.redraw();
    },
    climateChanged,
    provinceInfo(index) {
      const out: InfoItem[] = [];
      if (!env || !env.prov.real || index < 0 || index >= env.prov.count) return out;
      const P = env.prov;
      // What the land holds: the richest resources found across its points.
      const res: [string, number][] = [];
      for (const r of env.resInfo) {
        const A = env.res[r.id];
        if (!A) continue;
        let sum = 0;
        for (let q = P.start[index]; q < P.start[index + 1]; q++) sum += A[P.cells[q]];
        const n = P.start[index + 1] - P.start[index];
        if (n && sum / n > 0.1) res.push([r.name, sum / n]);
      }
      // The wilderness: its families by race, and the game and wild food left in it.
      if (sim) {
        const tot = totalsOver(sim, env, P.cells.subarray(P.start[index], P.start[index + 1]), northernSummer(sim.day) ? 0 : 1);
        const folk = Object.entries(tot.people).filter(([, v]) => v >= 1).sort((a, b) => b[1] - a[1]);
        if (folk.length) out.push({ label: 'Wild folk', value: folk.map(([id, v]) => `${Math.round(v).toLocaleString()} ${raceName(id)}`).join(', ') });
        out.push({ label: 'Wild food', value: `game for about ${Math.round(tot.game / 30).toLocaleString()} people a month at a light hunt; wild plants for ${Math.round(tot.plants).toLocaleString()} this month` });
      }
      if (res.length) out.push({ label: 'Resources', value: res.sort((a, b) => b[1] - a[1]).slice(0, 6).map(([n, v]) => `${n} (${Math.round(Math.min(1, v) * 100)}%)`).join(', ') });
      // How dense its mana is (the average over its points).
      {
        const field = sim ? manaNow(sim, env) : env.manaBase;
        let m = 0;
        const cnt = P.start[index + 1] - P.start[index];
        for (let q = P.start[index]; q < P.start[index + 1]; q++) m += field[P.cells[q]];
        if (cnt) out.push({ label: 'Mana', value: `${manaWord(m / cnt)} (${Math.round((m / cnt) * 100)}%)` });
      }
      if (sim) {
        for (const r of sim.rifts ?? []) if (env.prov.of[cellOf(r.x, r.y)] === index) out.push({ label: 'Rift', value: riftLine(r) });
        const tide = (sim.tides ?? []).find((t) => t.provinces.includes(P.ids[index]));
        if (tide) out.push({ label: 'Monsters', value: `Overrun by the ${tide.name}` });
        if (sim.corruption) {
          let cmax = 0;
          for (let q = P.start[index]; q < P.start[index + 1]; q++) cmax = Math.max(cmax, sim.corruption[P.cells[q]]);
          if (cmax >= 0.05) out.push({ label: 'Corruption', value: `${Math.round(cmax * 100)}%` });
        }
      }
      // Living here: its climate, height and water (attraction.ts), and how much it draws the race shown.
      if (P.kind[index] === PK.land) {
        const cells = P.cells.subarray(P.start[index], P.start[index + 1]);
        const lv = provinceLiving(env, cells);
        if (lv) {
          const F = (c: number) => `${Math.round((c * 9) / 5 + 32)}°F`;
          const rainName = (r: number) => RAIN_NAMES[rainClass(r)];
          out.push({ label: 'Seasons', value: `hottest ${F(lv.hot)}, coldest ${F(lv.cold)}; ${rainName(lv.wetSeason)} in the wetter season, ${rainName(lv.drySeason)} in the drier` });
          out.push({ label: 'Height', value: `about ${Math.round((lv.heightKm * 3280.84) / 100) * 100} ft` });
          out.push({ label: 'Fresh water', value: lv.fresh ? `a river or lake in it; ${Math.round(lv.nearWater * 100)}% of it within a short walk of fresh water` : Number.isFinite(lv.freshKm) ? `none in it; the nearest about ${Math.max(1, Math.round(lv.freshKm / 1.609))} mi off${lv.nearWater > 0 ? ` (${Math.round(lv.nearWater * 100)}% of it within a short walk)` : ''}` : 'none anywhere near' });
          out.push({ label: 'Rain to live on', value: lv.rainFed >= 0.99 ? 'wet enough all over to live off the rain' : lv.rainFed > 0 ? `wet enough to live off the rain in ${Math.round(lv.rainFed * 100)}% of it` : 'not wet enough to live off the rain' });
          if (lv.coast) out.push({ label: 'Coast', value: 'on the sea (salt water: fishing, not drinking)' });
        }
        const aShow = d.attraction?.() ?? 'off';
        const af = aShow !== 'off' ? attractionFor(env, lib(), aShow) : null;
        const pa = af ? provinceAttraction(env, af.wants, cells, af.score) : null;
        if (pa) out.push({ label: `Draws the ${raceName(aShow)}`, value: pa.off >= 0.5 ? `off limits for most of it (${pa.why})` : `${pa.score.toFixed(2)}${pa.off > 0 ? `; ${Math.round(pa.off * 100)}% of it off limits (${pa.why})` : ''}` });
      }
      let road = 0;
      for (let q = P.start[index]; q < P.start[index + 1]; q++) road = Math.max(road, sim?.way[P.cells[q]] ?? 0);
      if (road) out.push({ label: 'Best way', value: WAYS[road].name });
      if (!sim) return out;
      const s = sim;
      const owner = s.provOwner?.[index] ?? -1;
      const oc = owner >= 0 ? clanOf(owner) : undefined;
      out.push({ label: 'Held by', value: oc ? realmName(lib(), oc) : P.kind[index] === PK.land ? 'Nobody yet' : 'Nobody can hold it' });
      if (env && P.kind[index] === PK.land && env.prov.count === P.count) {
        const per = provincePopulation(s, env, 'total')[index];
        const sqmi = env.prov.area[index] / SQ_KM_PER_SQ_MI;
        if (per > 0) out.push({ label: 'People', value: `about ${Math.round(per * sqmi).toLocaleString()} (${perSqMi(per)} per sq mi): in the wild, villages, towns and tribes` });
        // What its land can feed (food.ts): fully farmed, and with what its holders know.
        {
          const land = provinceLand(env)[index];
          const full = provinceFood(land, ALL_FOOD_TECH);
          if (full.total > 0) {
            const sqmiP = env.prov.area[index] / SQ_KM_PER_SQ_MI;
            const holder = (s.provOwner?.[index] ?? -1) >= 0 ? clanOf(s.provOwner![index]) : undefined;
            const known = holder ? provinceFood(land, foodTechFrom((id) => clanKnows(lib(), holder, id))) : null;
            const n = (v: number) => Math.round(v).toLocaleString();
            out.push({ label: 'Farmland', value: `${n(land.arableHa / 100)} km² of ${n(env.prov.area[index])} (${Math.round((land.arableHa / 100 / Math.max(1, env.prov.area[index])) * 100)}%), fertility ${Math.round(land.fertility * 100)}%` });
            // Its surplus (what its land grows beyond what its workers eat) and the towns it goes to (catchment.ts).
          const L = farmLayer(s);
          if (L && L.labour[index] > 0) {
            const to = surplusGoesTo(s, env.prov.ids[index]);
            out.push({ label: 'Surplus', value: `${n(L.labour[index])} can work its land; it grows about ${n(L.surplus[index])} people’s food a year beyond what they eat${to.length ? `: to ${to.slice(0, 3).map((q) => `${q.st.name} ${n(q.rations)}${q.mode === 'land' ? '' : q.mode === 'rent' ? ' (as rent)' : q.mode === 'herd' ? ' (herds)' : ` (by ${q.mode})`}`).join(', ')}` : ' (no town reaches it)'}` });
          }
          const vs = villagesOf(s, env, index);
          if (vs.sites.length) out.push({ label: 'Village sites', value: `${vs.sites.length} (about ${n(vs.villagers)} people; the biggest ${[...vs.sites].sort((a, b) => b.pop - a.pop).slice(0, 3).map((q) => q.name).join(', ')})` });
          out.push({ label: 'Can feed', value: `about ${n(full.total)} people fully farmed (${n(full.total / sqmiP)} per sq mi: farms ${n(full.farms)}, herds ${n(full.herds)}, fish ${n(full.fish)})${known ? `; ${n(known.total)} with what its holders know` : ''}` });
          }
        }
        const by = provinceCultures(s, env).get(index);
        if (by?.size) {
          const all = [...by.values()].reduce((a, b) => a + b, 0);
          const list = [...by].sort((a, b) => b[1] - a[1]);
          const shown = list.slice(0, 4).map(([id, n]) => `${Math.round((n / all) * 100)}% ${cultureOf(s, id)?.name ?? '?'}`);
          out.push({ label: 'Peoples', value: shown.join(', ') + (list.length > 4 ? ', and others' : '') });
        }
      }
      if ((s.provRival?.[index] ?? -1) >= 0 && (s.provRivalUse?.[index] ?? 0) > 0) {
        const rc = clanOf(s.provRival![index]);
        const pct = Math.round(s.provRivalUse![index]);
        out.push({ label: 'Contested', value: `${rc ? realmName(lib(), rc) : 'Another realm'}'s people are ${pct >= 100 ? 'now as many as its holder’s' : `${pct}% as many as its holder’s`} here; the land goes to whichever comes to outnumber the other` });
      }
      const inHere = (x: number, y: number) => env!.prov.of[cellOf(x, y)] === index;
      const towns = s.settlements.filter((q) => !q.ruined && inHere(q.x, q.y));
      const tribes = s.tribes.filter((t) => inHere(t.x, t.y));
      const seat = towns.find((q) => q.seat) ?? towns[0];
      if (seat) out.push({ label: 'Seat', value: `${seat.name} (${settlementTier(seat).toLowerCase()})` });
      const villages = towns.filter((q) => q !== seat);
      if (villages.length) out.push({ label: 'Villages', value: villages.map((q) => q.name).join(', ') });
      if (tribes.length) out.push({ label: 'Tribes here', value: tribes.map((t) => t.name).join(', ') });
      const people = towns.reduce((n, q) => n + q.pop, 0) + tribes.reduce((n, t) => n + t.pop, 0);
      if (people) out.push({ label: 'People', value: Math.round(people).toLocaleString() });
      const who = seat ?? tribes[0];
      if (who) {
        const cu = cultureOf(s, who.culture);
        if (cu) out.push({ label: 'Culture', value: cu.name });
      }
      if (seat?.faith) {
        const f = faithOf(s, seat.faith);
        if (f) out.push({ label: 'Faith', value: f.name });
      }
      return out;
    },
    manaState() {
      if (!ready() || !sim || !env || !(sim.tribes.length || sim.settlements.length)) return null;
      const { lines, nodes } = manaLinesNow(sim, env);
      return { lines, nodes, anchor: env.manaLand.anchor, grid: { x0: env.x0, y0: env.y0, step: env.step, w: env.w, h: env.h, wrapKm: env.wrapKm }, field: manaNow(sim, env) };
    },
    provincesChanged,
    attractionRaces: () => eligibleRaces(lib()).map(({ race }) => ({ id: race.id, name: raceName(race.id) })),
    densityRaces: () => [...new Set([...Object.keys(sim?.density ?? {}).filter((id) => sim!.density![id].some((v) => v > 0)), ...(sim?.settlements ?? []).filter((q) => !q.ruined).map((q) => q.race), ...(sim?.tribes ?? []).map((t) => t.race)])].map((id) => ({ id, name: raceName(id) })),
    live: () => (sim && env && !gridProblem ? sim : null),
    pack: () => (sim && env && !gridProblem && (sim.tribes.length || sim.settlements.length || sim.started) ? packSim(sim, env) : pending),
    resources: resourceView,
    dispose() {
      playing = false;
      cancelAnimationFrame(frame);
      clearTimeout(panelTimer);
    },
  };
  return api;
}
