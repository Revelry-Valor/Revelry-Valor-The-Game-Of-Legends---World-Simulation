import type { Climate } from './climate';
import { BAND, BANDS, BIG_RIVER_KM, FORD_KM, fineGeography, fineGrid, fineIndex, keepWhole, neighbours4, sampleGround } from './finegeo';
import { pointAt, riverNetwork, widthAt } from './water';
import { fbm } from './noise';
import type { Surface } from './paint';
import type { WorldSettings } from './settings';
import { evaluate, type Grid } from './terrain';
import { assembleRings, traceChains, type Chain } from './trace';
import { kmToMiles, milesToKm } from './units';

/**
 * Provinces (REDESIGN.md 8.6a), like Crusader Kings': the land and sea split into hundreds to
 * many thousands of pieces that follow the terrain. The generator works on a fine grid of the
 * painted ground:
 * - First it parts the world into zones that no province may cross: each natural region's land
 *   in its relief bands (lowland and hills; highlands; mountains; impassable peaks; plateaus),
 *   each lake, and each water (ocean, sea, gulf, bay), with big rivers and the coast between.
 *   Tiny slivers join the zone they border most.
 * - Each zone gets seeds about a province apart (sea provinces bigger), and the provinces grow
 *   out from them together, slower uphill and with a little noise so borders wander. Growth
 *   never leaves a zone, so a province never crosses a coast, a big river, a region's edge or a
 *   change of relief band, and every province is one piece.
 * - The seeds are kept with the world: updating the provinces after repainting grows them again
 *   from the same seeds (each keeps its id), adding seeds only where new ground needs them.
 */

export const PROVINCE_DEFAULTS = { sizeMi: 40, seaFactor: 3 };
export const PROVINCE_SIZE_MI = { min: 10, max: 150 };
/** At most this many fine points (so a huge map at a small province size stays workable). */
export const MAX_FINE_POINTS = 3_000_000;

/** What the world keeps: the settings and the seeds (km), each with its province's id. */
export interface SavedProvinces {
  v: 1;
  sizeMi: number;
  seaFactor: number;
  /** How far across a mountain province is (miles; the land size when not set). */
  mountainMi?: number;
  /** How long a river province is, and a canyon's and a ravine's (miles); and how wide a river must be to have provinces (km). */
  riverMi?: number;
  canyonMi?: number;
  ravineMi?: number;
  riverMinKm?: number;
  /** How wide a river must be to part provinces (km): too wide to wade. */
  fordKm?: number;
  /** x, y of each seed (km). */
  seeds: number[];
  ids: number[];
  nextId: number;
  /** Changes painted by hand, in order (applied after the provinces grow). */
  edits?: ProvinceEdit[];
  /** River provinces' ids, by stretch of river ("river stroke id:stretch:piece"), so each keeps its id. */
  riverIds?: Record<string, number>;
}

/** A stroke of the province paint tool: the ground under it (within `r` km of its line) goes to province `id`. */
export interface ProvinceEdit {
  id: number;
  r: number;
  pts: number[];
}

/** What a run keeps for the next (the provinces as grown, before hand edits), so painting needs only the last steps again. */
export interface ProvinceCache {
  key?: string;
  stage?: Stage;
}
interface Stage {
  grid: Grid;
  g: ReturnType<typeof sampleGround>;
  fg: ReturnType<typeof fineGeography>;
  zone: Int32Array;
  zm: Uint8Array;
  zg: Uint8Array;
  seedPix: number[];
  seedId: number[];
  nextId: number;
  label: Int32Array;
  /** The big rivers' courses over land (their water only), for the river provinces. */
  courses: RiverCourse[];
  /** Every river too wide to wade (the big ones too), for laying the borders along them on their line. */
  fords: RiverCourse[];
}

/** A stretch of a big river over land: its line (km) and its width at each point (km). */
export interface RiverCourse {
  key: string;
  pts: number[];
  widths: number[];
}

/**
 * The big rivers' courses over land (at least `bigKm` wide, not in a lake or the sea): the water
 * itself, as stretches along each river's line, sampled every half a fine step.
 */
function bigRiverCourses(surface: Surface, g: ReturnType<typeof sampleGround>, grid: Grid, bigKm: number): RiverCourse[] {
  const out: RiverCourse[] = [];
  const step = grid.px * 0.5;
  // Where a river runs into the sea or a lake (or out of a lake), its water goes on a step and a
  // half past the last land point, so it meets the open water with no strip of land between.
  const over = 3;
  for (const r of riverNetwork(surface).values()) {
    let run: { pts: number[]; widths: number[] } | null = null;
    let part = 0;
    /** Points just before the run, on open water (to start it inside the lake it leaves). */
    let before: { x: number; y: number; width: number }[] = [];
    /** Points past the run into open water still to add. */
    let after = 0;
    const end = () => {
      if (run && run.pts.length >= 4) out.push({ key: `${r.stroke.id}:${part++}`, ...run });
      run = null;
      after = 0;
    };
    const push = (x: number, y: number, width: number) => {
      run!.pts.push(Math.round(x * 100) / 100, Math.round(y * 100) / 100);
      run!.widths.push(width);
    };
    // Evenly along it, its very end always included (where it meets another river or the sea).
    const samples = Math.max(1, Math.ceil(r.total / step));
    for (let q = 0; q <= samples; q++) {
      const tt = (r.total * q) / samples;
      const width = widthAt(r, tt);
      const [x, y] = pointAt(r, tt);
      const k = fineIndex(grid, g.wrapKm, x, y);
      const open = k >= 0 && (!g.land[k] || !!g.lake[k]);
      if (width < bigKm || k < 0 || open) {
        if (run && open && width >= bigKm) {
          if (after === 0) after = over;
          push(x, y, width);
          if (--after === 0) end();
        } else end();
        before = open && width >= bigKm ? [...before, { x, y, width }].slice(-over) : [];
        continue;
      }
      if (!run) {
        run = { pts: [], widths: [] };
        for (const b of before) push(b.x, b.y, b.width);
      }
      after = 0;
      before = [];
      push(x, y, width);
    }
    end();
  }
  return out;
}

export type ProvinceKind = 'land' | 'sea' | 'lake' | 'river' | 'wasteland';

/** The sizes beyond the land's: mountains, rivers, canyons and ravines (miles), and the narrowest river with provinces (km). */
export interface ProvinceSizes {
  mountainMi: number;
  riverMi: number;
  canyonMi: number;
  ravineMi: number;
  riverMinKm: number;
  fordKm: number;
}
/** The sizes asked for (or saved), filled in from the land size where not given. */
export function sizesOf(sizeMi: number, o: Partial<ProvinceSizes>): ProvinceSizes {
  const mi = (v: number) => Math.max(PROVINCE_SIZE_MI.min, Math.min(PROVINCE_SIZE_MI.max, v));
  return {
    mountainMi: mi(o.mountainMi ?? sizeMi),
    riverMi: mi(o.riverMi ?? sizeMi),
    canyonMi: mi(o.canyonMi ?? sizeMi * 0.8),
    ravineMi: mi(o.ravineMi ?? sizeMi * 0.8),
    riverMinKm: Math.max(0.1, Math.min(10, o.riverMinKm ?? BIG_RIVER_KM)),
    fordKm: Math.max(0.01, Math.min(10, o.fordKm ?? FORD_KM)),
  };
}
const sameSizes = (a: ProvinceSizes, b: ProvinceSizes) => (Object.keys(a) as (keyof ProvinceSizes)[]).every((k) => Math.abs(a[k] - b[k]) < 1e-9);

export interface Province {
  id: number;
  kind: ProvinceKind;
  /** Its middle (km): where its label goes. */
  x: number;
  y: number;
  /** Area (km²). */
  area: number;
  /** "Forest", "Steppe hills", "Mountains", "Impassable peaks", "Sea", "Lake"… */
  terrain: string;
  /** Its main relief band (see BAND), on land. */
  band: number;
  /** Its natural region (land) and water (sea and lakes), −1 if none. */
  region: number;
  water: number;
  /** Land on the sea; a river runs through it. */
  coastal: boolean;
  river: boolean;
  /** The provinces next to it (indexes into the list). */
  neighbours: number[];
}

export interface ProvinceBorder {
  /** Points [x, y…] (km, the wrap seam unrolled). */
  pts: number[];
  /** The provinces on each side (indexes; −3 off the map's edge). */
  a: number;
  b: number;
}

export interface ProvinceMap {
  grid: Grid;
  wrapKm: number;
  /** The province (index into `provinces`) at each fine point. */
  label: Int32Array;
  provinces: Province[];
  borders: ProvinceBorder[];
  /** Each province's outline as closed rings (km). */
  rings: number[][][];
  saved: SavedProvinces;
  /** Rivers at each fine point (1 a river, 2 a big one with provinces): where the land is next to fresh water. */
  river?: Uint8Array;
  /** Rivers too wide to wade at each fine point (1). */
  ford?: Uint8Array;
  /** The rivers too wide to wade, over land (their lines and widths, km, from source to mouth): a way over one is a
   *  crossing, and boats go along them. */
  fordCourses?: RiverCourse[];
}

export const OFF_MAP = -3;
const sq = (v: number) => v * v;

/** How far apart the fine points are for a province size: about six to a province across, coarser on a huge map. */
export function provinceGridKm(s: WorldSettings, sizeMi: number): number {
  return Math.max(milesToKm(sizeMi) / 6, Math.sqrt((s.widthKm * s.heightKm) / MAX_FINE_POINTS));
}

/** The smallest province size (miles) this map can hold well. */
export function smallestProvinceMi(s: WorldSettings): number {
  return Math.max(PROVINCE_SIZE_MI.min, Math.ceil(kmToMiles(Math.sqrt((s.widthKm * s.heightKm) / MAX_FINE_POINTS) * 6)));
}

/**
 * Zone groups by relief band: lowland and hills together; highlands, high mountains and peaks
 * together (mountain provinces run from the foot of a range up to its crest, as in Crusader
 * Kings); plateaus on their own. Only the heart of a wide range of peaks, well away from any
 * lower ground, is impassable wasteland.
 */
const GROUP_OF_BAND = [0, 0, 1, 1, 1, 4, 1];
const PEAKS_GROUP = 3;
/** Inside a canyon or ravine wide enough to hold them: provinces of its own, a little smaller (the floor is narrow). */
const GORGE_GROUP = 5;
const RAVINE_GROUP = 6;
/** Peaks at least this many province widths from lower ground are impassable (the heart of a wide range). */
const WASTE_DEPTH = 1;
const LAND = 0;
const LAKE = 1;
const SEA = 2;
/** A river wide enough to have provinces of its own. */
const RIVER = 4;

/** Split the world into provinces. With `saved`, they grow from its seeds (keeping their ids); otherwise from new ones. */
export function generateProvinces(surface: Surface, s: WorldSettings, cl: Climate, opts: { sizeMi: number; seaFactor: number; saved?: SavedProvinces | null } & Partial<ProvinceSizes>, cache?: ProvinceCache): ProvinceMap {
  const clampMi = (v: number) => Math.max(PROVINCE_SIZE_MI.min, Math.min(PROVINCE_SIZE_MI.max, v));
  const sizeMi = clampMi(opts.sizeMi);
  const seaFactor = Math.max(1, Math.min(8, opts.seaFactor));
  const sz = sizesOf(sizeMi, opts);
  const fresh = !opts.saved || opts.saved.sizeMi !== sizeMi || opts.saved.seaFactor !== seaFactor || !sameSizes(sizesOf(opts.saved.sizeMi, opts.saved), sz);
  const keyBase = `${s.seed}|${s.widthKm}|${s.heightKm}|${s.edges}|${surface.nextId}|${surface.strokes.length}|${sizeMi}|${seaFactor}|${JSON.stringify(sz)}|`;
  const stage = !fresh && cache?.stage && cache.key === keyBase + seedSig(opts.saved!) ? cache.stage : growStage(surface, s, cl, sizeMi, seaFactor, sz, fresh, opts.saved ?? null);
  const map = finish(stage, cl, sizeMi, seaFactor, opts.saved?.edits ?? [], coastRefiner(surface, s, stage.grid), milesToKm(sz.riverMi), opts.saved?.riverIds ?? {});
  Object.assign(map.saved, sz);
  if (cache) {
    cache.key = keyBase + seedSig(map.saved);
    cache.stage = stage;
  }
  return map;
}

const seedSig = (sv: SavedProvinces) => `${sv.nextId}:${sv.ids.length}:${Math.round(sv.seeds.reduce((a, b) => a + b, 0) * 100)}`;

/** Zones, seeds and growth: the provinces as grown, before hand edits. */
function growStage(surface: Surface, s: WorldSettings, cl: Climate, sizeMi: number, seaFactor: number, sz: ProvinceSizes, fresh: boolean, saved: SavedProvinces | null): Stage {
  const opts = { saved };
  const sizeKm = milesToKm(sizeMi);
  const mountainKm = milesToKm(sz.mountainMi);
  // Fine enough for the smallest of the sizes.
  const grid = fineGrid(s, provinceGridKm(s, Math.min(sizeMi, sz.mountainMi, sz.riverMi, sz.canyonMi, sz.ravineMi)));
  const g = sampleGround(surface, s, grid, sz.riverMinKm, sz.fordKm);
  const fg = fineGeography(cl, g, s.seed);
  const { w, h, px, x0, y0 } = grid;
  const n = w * h;
  const wrap = g.wrapKm > 0;
  const nb = neighbours4(w, h, wrap);
  const buf: number[] = [];

  // ---- Zones: what no province crosses ----
  // Keys: land by region and band group, lakes, and each water; cliffs and big rivers are walls (−1).
  // A big river is no ground of its own: it parts the land, and its water is its own province (laid
  // over the land from the river's course, in finish).
  const key = new Int32Array(n);
  const bigRiver = (k: number) => g.river[k] === 2;
  const medium = (k: number) => (!g.land[k] ? SEA : g.lake[k] ? LAKE : LAND);
  // Cuts growth never crosses: cliffs, big rivers, and rivers too wide to wade.
  const cut = new Uint8Array(n);
  for (let k = 0; k < n; k++) if (g.cliff[k] || ((bigRiver(k) || g.ford[k]) && g.land[k] && !g.lake[k])) cut[k] = 1;
  // Each point's group; the heart of a wide range of peaks (far from lower ground) is wasteland.
  const grp = new Uint8Array(n);
  {
    const depth = new Float32Array(n).fill(Infinity);
    const queue: number[] = [];
    for (let k = 0; k < n; k++) {
      grp[k] = GROUP_OF_BAND[g.band[k]];
      if (!(g.land[k] && g.band[k] === BAND.peaks)) {
        depth[k] = 0;
        queue.push(k);
      }
    }
    for (let q = 0; q < queue.length; q++) {
      const k = queue[q];
      for (const m of nb(k, buf)) if (depth[m] === Infinity) {
        depth[m] = depth[k] + px;
        queue.push(m);
      }
    }
    const deep = mountainKm * WASTE_DEPTH;
    for (let k = 0; k < n; k++) {
      if (g.land[k] && g.band[k] === BAND.peaks && depth[k] > deep) grp[k] = PEAKS_GROUP;
      if (g.land[k] && g.gorge[k]) grp[k] = g.gorge[k] === 2 ? RAVINE_GROUP : GORGE_GROUP;
    }
  }
  for (let k = 0; k < n; k++) {
    const m = medium(k);
    if (m === SEA) key[k] = -100 - (fg.water[k] + 1);
    else if (m === LAKE) key[k] = -10;
    // Cliffs and big rivers are cuts: provinces form either side of them.
    else if (cut[k]) key[k] = -1;
    // Lowland by natural region; a mountain range or plateau is one zone however many regions it spans.
    else key[k] = (grp[k] === 0 ? fg.region[k] + 1 : 0) * 8 + grp[k];
  }
  const zone = new Int32Array(n).fill(-1);
  let zones = 0;
  {
    const stack: number[] = [];
    for (let k = 0; k < n; k++) {
      if (zone[k] >= 0 || key[k] === -1) continue;
      zone[k] = zones;
      stack.push(k);
      while (stack.length) {
        const c = stack.pop()!;
        for (const m of nb(c, buf)) if (zone[m] < 0 && key[m] === key[c]) {
          zone[m] = zones;
          stack.push(m);
        }
      }
      zones++;
    }
  }
  // Big rivers' and cliffs' own points go to the land beside them (never into a canyon or ravine).
  {
    for (const inGorge of [false, true]) {
      const queue: number[] = [];
      for (let k = 0; k < n; k++) if (zone[k] >= 0 && g.land[k] && (!!g.gorge[k] || medium(k) !== LAND) === inGorge) queue.push(k);
      for (let q = 0; q < queue.length; q++) {
        const k = queue[q];
        for (const m of nb(k, buf)) if (zone[m] < 0) {
          zone[m] = zone[k];
          queue.push(m);
        }
      }
    }
  }
  // What each zone is, and how big a province in it should be (fine points).
  const zMedium = new Uint8Array(zones);
  const zGroup = new Uint8Array(zones);
  for (let k = 0; k < n; k++) {
    const z = zone[k];
    if (z < 0 || key[k] === -1) continue;
    zMedium[z] = medium(k);
    zGroup[z] = medium(k) === LAND ? grp[k] : 0;
  }
  const pxArea = px * px;
  const landTarget = (sizeKm * sizeKm) / pxArea;
  // Mountain provinces (and the impassable heart of a range) by the mountain size.
  const mountainTarget = (mountainKm * mountainKm) / pxArea;
  const sizeFor = (m: number, grp: number) =>
    m === SEA ? sq(sizeKm * seaFactor) / pxArea
    : m === LAKE ? sq(sizeKm * 2) / pxArea
    : m === RIVER ? sq(milesToKm(sz.riverMi)) / pxArea
    : grp === PEAKS_GROUP ? mountainTarget * 2.25
    : grp === GORGE_GROUP ? sq(milesToKm(sz.canyonMi)) / pxArea
    : grp === RAVINE_GROUP ? sq(milesToKm(sz.ravineMi)) / pxArea
    : grp === 1 ? mountainTarget
    : landTarget;
  const targetOf = (z: number) => sizeFor(zMedium[z], zGroup[z]);
  // A strip (a river, canyon or ravine) is long and narrow: its province size is along its length.
  const strip = (m: number, grp: number) => m === RIVER || grp === GORGE_GROUP || grp === RAVINE_GROUP;
  // Slivers join the zone they border most: land with land (lakes too small to stand alone
  // become land), water with water; a speck of land out at sea joins the sea.
  // (Canyons and ravines are a ground of their own here: they never take in land, nor go into it.)
  const mergeClass = Uint8Array.from(zMedium, (m, z) => (zGroup[z] === GORGE_GROUP || zGroup[z] === RAVINE_GROUP ? 3 : m));
  mergeSmallZones(zone, zones, nb, (z) => (strip(zMedium[z], zGroup[z]) ? 15 : targetOf(z)), mergeClass);

  // Zones again, numbered 0…, with their points listed.
  const zoneIds = new Map<number, number>();
  for (let k = 0; k < n; k++) {
    const z = zone[k];
    if (z >= 0 && !zoneIds.has(z)) zoneIds.set(z, zoneIds.size);
  }
  const Z = zoneIds.size;
  const zm = new Uint8Array(Z);
  const zg = new Uint8Array(Z);
  for (const [old, nz] of zoneIds) {
    zm[nz] = zMedium[old];
    zg[nz] = zGroup[old];
  }
  const zoneSize = new Int32Array(Z);
  for (let k = 0; k < n; k++) {
    zone[k] = zoneIds.get(zone[k])!;
    zoneSize[zone[k]]++;
  }
  // A strip's province covers its length times its width: the size squared is about its length
  // times how wide it is here (a little room either side).
  const zoneWidth = new Float64Array(Z).fill(1);
  {
    // How wide each strip zone is: its area over its length (half its edge, counted in sides of points).
    const edge = new Int32Array(Z);
    for (let k = 0; k < n; k++) for (const m of nb(k, buf)) if (zone[m] !== zone[k]) edge[zone[k]]++;
    for (let z = 0; z < Z; z++) if (strip(zm[z], zg[z])) zoneWidth[z] = Math.max(1, (2 * zoneSize[z]) / Math.max(1, edge[z]));
  }
  const target = (z: number) => (strip(zm[z], zg[z]) ? Math.sqrt(sizeFor(zm[z], zg[z])) * zoneWidth[z] : sizeFor(zm[z], zg[z]));
  const zoneStart = new Int32Array(Z + 1);
  for (let z = 0; z < Z; z++) zoneStart[z + 1] = zoneStart[z] + zoneSize[z];
  const zonePix = new Int32Array(n);
  {
    const fill = zoneStart.slice(0, Z);
    for (let k = 0; k < n; k++) zonePix[fill[zone[k]]++] = k;
  }
  const xOf = (k: number) => x0 + (k % w) * px;
  const yOf = (k: number) => y0 + ((k / w) | 0) * px;
  const dxWrap = (dx: number) => (wrap ? dx - Math.round(dx / g.wrapKm) * g.wrapKm : dx);

  // ---- Seeds ----
  const seedPix: number[] = [];
  const seedId: number[] = [];
  const taken = new Set<number>();
  let nextId = opts.saved?.nextId ?? 1;
  const zoneSeeds: number[][] = Array.from({ length: Z }, () => []);
  if (!fresh && opts.saved) {
    const sv = opts.saved;
    for (let q = 0; q < sv.ids.length; q++) {
      let k = fineIndex(grid, g.wrapKm, sv.seeds[2 * q], sv.seeds[2 * q + 1]);
      // A seed on a big river was a river province's (rivers are laid from their courses now): let go.
      if (k >= 0 && bigRiver(k) && g.land[k]) continue;
      // A seed a cliff was painted over since: onto the ground beside it.
      if (k >= 0 && cut[k]) k = nb(k, buf).find((m) => !cut[m] && zone[m] === zone[k]) ?? -1;
      if (k < 0 || taken.has(k)) continue;
      taken.add(k);
      zoneSeeds[zone[k]].push(seedPix.length);
      seedPix.push(k);
      seedId.push(sv.ids[q]);
    }
  }
  const hash = (a: number, b: number, c: number) => {
    let x = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(c + s.seed, 2246822519);
    x = Math.imul(x ^ (x >>> 13), 1274126177);
    return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
  };
  for (let z = 0; z < Z; z++) {
    const size = zoneSize[z];
    const have = zoneSeeds[z].length;
    // Updating: new seeds only where provinces would otherwise come out over twice the size.
    if (have > 0 && size / have <= 2 * target(z)) continue;
    // About one seed to each cell of a lattice a province across (jittered), where the zone fills enough of the cell.
    // Seeds a province apart: across an area, or along a strip (a river, canyon or ravine).
    const isStrip = strip(zm[z], zg[z]);
    const sp = isStrip ? Math.sqrt(sizeFor(zm[z], zg[z])) : Math.sqrt(target(z));
    const enough = isStrip ? 0.35 * sp * zoneWidth[z] : 0.35 * sp * sp;
    const offX = hash(z, 1, 7) * sp;
    const offY = hash(z, 2, 7) * sp;
    const cells = new Map<number, { count: number; best: number; bd: number }>();
    for (let q = zoneStart[z]; q < zoneStart[z + 1]; q++) {
      const k = zonePix[q];
      // Never on a cliff or a big river (a province grown from one would run along it).
      if (cut[k]) continue;
      const i = k % w;
      const j = (k / w) | 0;
      const ci = Math.floor((i + offX) / sp);
      const cj = Math.floor((j + offY) / sp);
      const tx = (ci + 0.25 + 0.5 * hash(ci, cj, z)) * sp - offX;
      const ty = (cj + 0.25 + 0.5 * hash(cj, ci, z + 99)) * sp - offY;
      const d = sq(i - tx) + sq(j - ty);
      const ck = ci * 1_000_003 + cj;
      const c = cells.get(ck);
      if (!c) cells.set(ck, { count: 1, best: k, bd: d });
      else {
        c.count++;
        if (d < c.bd) [c.best, c.bd] = [k, d];
      }
    }
    const old = zoneSeeds[z].map((si) => seedPix[si]);
    const farFromOld = (k: number) => old.every((o) => sq(dxWrap(xOf(o) - xOf(k))) + sq(yOf(o) - yOf(k)) > sq(sp * px * 0.6));
    // Cells the zone fills enough of first; then, while its provinces would still come out over
    // twice the size (a long, thin zone), the fullest of the rest; and at least one seed.
    const list = [...cells.values()].sort((p, q) => q.count - p.count);
    const sow = (k: number) => {
      taken.add(k);
      old.push(k);
      zoneSeeds[z].push(seedPix.length);
      seedPix.push(k);
      seedId.push(nextId++);
    };
    for (const c of list) if (c.count >= enough && !taken.has(c.best) && farFromOld(c.best)) sow(c.best);
    for (const c of list) {
      if (zoneSeeds[z].length && size / zoneSeeds[z].length <= 2 * target(z)) break;
      if (!taken.has(c.best) && farFromOld(c.best)) sow(c.best);
    }
    if (!zoneSeeds[z].length && list.length && !taken.has(list[0].best)) sow(list[0].best);
  }

  // ---- Growth ----
  const noise = new Uint8Array(n);
  for (let k = 0; k < n; k++) noise[k] = Math.round(127.5 + 127.5 * Math.max(-1, Math.min(1, 1.8 * fbm(xOf(k), yOf(k), sizeKm * 0.4, px, s.seed + 611, 4))));
  let label = grow(seedPix, zone, noise, g.height, cut, w, h, wrap, px);
  if (fresh) {
    // Even them out: each seed moves to its province's middle, and they grow again.
    for (let round = 0; round < 1; round++) {
      const S = seedPix.length;
      const sx = new Float64Array(S);
      const sy = new Float64Array(S);
      const cnt = new Int32Array(S);
      for (let k = 0; k < n; k++) {
        const l = label[k];
        if (l < 0) continue;
        sx[l] += dxWrap(xOf(k) - xOf(seedPix[l]));
        sy[l] += yOf(k);
        cnt[l]++;
      }
      const bd = new Float64Array(S).fill(Infinity);
      const best = seedPix.slice();
      for (let k = 0; k < n; k++) {
        const l = label[k];
        if (l < 0 || !cnt[l]) continue;
        const d = sq(dxWrap(xOf(k) - xOf(seedPix[l])) - sx[l] / cnt[l]) + sq(yOf(k) - sy[l] / cnt[l]);
        if (d < bd[l] && !cut[k]) [bd[l], best[l]] = [d, k];
      }
      for (let l = 0; l < S; l++) seedPix[l] = best[l];
      label = grow(seedPix, zone, noise, g.height, cut, w, h, wrap, px);
    }
  }
  // Each province in one piece (growing across corners can leave a corner cut off).
  // Ground growth could not reach (a pocket closed off by a cliff) joins the province beside it.
  {
    const queue: number[] = [];
    for (let k = 0; k < n; k++) if (label[k] >= 0) queue.push(k);
    for (const sameZone of [true, false]) {
      for (let q = 0; q < queue.length; q++) {
        const k = queue[q];
        for (const m of nb(k, buf)) if (label[m] < 0 && zone[m] >= 0 && (!sameZone || zone[m] === zone[k])) {
          label[m] = label[k];
          queue.push(m);
        }
      }
    }
  }
  wholeProvinces(label, zone, w, h, wrap);
  return { grid, g, fg, zone, zm, zg, seedPix, seedId, nextId, label, courses: bigRiverCourses(surface, g, grid, sz.riverMinKm), fords: bigRiverCourses(surface, g, grid, Math.min(sz.fordKm, sz.riverMinKm)) };
}

/** Hand edits, then each province's record, borders and outline. */
function finish(st: Stage, cl: Climate, sizeMi: number, seaFactor: number, edits: ProvinceEdit[], refiner?: CoastRefiner, riverKm = milesToKm(sizeMi), oldRiverIds: Record<string, number> = {}): ProvinceMap {
  const { grid, g, fg, zone, zm, zg, seedPix, seedId, nextId } = st;
  const label = st.label.slice();
  const { w, h, px, x0, y0 } = grid;
  const n = w * h;
  const wrap = g.wrapKm > 0;
  const nb = neighbours4(w, h, wrap);
  const buf: number[] = [];
  const geo = cl.geo;
  const pxArea = px * px;
  const xOf = (k: number) => x0 + (k % w) * px;
  const yOf = (k: number) => y0 + ((k / w) | 0) * px;
  const dxWrap = (dx: number) => (wrap ? dx - Math.round(dx / g.wrapKm) * g.wrapKm : dx);
  if (edits.length) applyEdits(label, edits, seedId, g, grid);

  // ---- The provinces ----
  const S = seedPix.length;
  const cnt = new Int32Array(S);
  const sx = new Float64Array(S);
  const sy = new Float64Array(S);
  const bands = new Int32Array(S * BANDS);
  const river = new Uint8Array(S);
  const coastal = new Uint8Array(S);
  const pairs = new Set<number>();
  for (let k = 0; k < n; k++) {
    const l = label[k];
    if (l < 0) continue;
    cnt[l]++;
    sx[l] += dxWrap(xOf(k) - xOf(seedPix[l]));
    sy[l] += yOf(k);
    if (g.land[k]) bands[l * BANDS + g.band[k]]++;
    if (g.river[k]) river[l] = 1;
    for (const m of nb(k, buf)) {
      const o = label[m];
      if (o < 0 || o === l) continue;
      if (g.land[k] && !g.land[m]) coastal[l] = 1;
      // On a river with provinces of its own.
      if (g.river[m] === 2) river[l] = 1;
      if (o > l) pairs.add(l * S + o);
    }
  }
  const neighbours: number[][] = Array.from({ length: S }, () => []);
  for (const p of pairs) {
    const a = Math.floor(p / S);
    const b = p - a * S;
    neighbours[a].push(b);
    neighbours[b].push(a);
  }
  // A province painted away entirely is gone (its seed stays, so the edit holds when the provinces are grown again).
  const rep = Int32Array.from(seedPix);
  for (let k = 0; k < n; k++) if (label[k] >= 0 && label[rep[label[k]]] !== label[k]) rep[label[k]] = k;
  const provinces: Province[] = [];
  for (let l = 0; l < S; l++) {
    const k0 = rep[l];
    const z = zone[k0];
    const md = zm[z];
    let band = 0;
    for (let b = 1; b < BANDS; b++) if (bands[l * BANDS + b] > bands[l * BANDS + band]) band = b;
    const region = md === SEA || md === RIVER ? -1 : fg.region[k0];
    const water = md === SEA ? fg.water[k0] : -1;
    const kind: ProvinceKind = md === SEA ? 'sea' : md === LAKE ? 'lake' : md === RIVER ? 'river' : zg[z] === PEAKS_GROUP ? 'wasteland' : 'land';
    const regionKind = region >= 0 ? geo?.regions[region]?.kind ?? 'Land' : 'Land';
    const terrain =
      kind === 'sea' ? geo?.waters[water]?.kind ?? 'Sea'
      : kind === 'lake' ? 'Lake'
      : kind === 'river' ? 'River'
      : kind === 'wasteland' ? 'Impassable peaks'
      : zg[z] === GORGE_GROUP ? 'Canyon'
      : zg[z] === RAVINE_GROUP ? 'Ravine'
      : band === BAND.mountains || band === BAND.peaks ? 'Mountains'
      : band === BAND.highlands ? 'Highlands'
      : band === BAND.plateau ? 'Plateau'
      : band === BAND.foothills ? 'Foothills'
      : band === BAND.hills && regionKind !== 'Mountains' && regionKind !== 'Highlands' ? `${regionKind} hills`
      : regionKind;
    let x = xOf(seedPix[l]) + (cnt[l] ? sx[l] / cnt[l] : 0);
    if (wrap) x = ((x % g.wrapKm) + g.wrapKm) % g.wrapKm;
    let y = cnt[l] ? sy[l] / cnt[l] : yOf(k0);
    // A crescent's middle can lie outside it: then its seed stands in.
    const km = fineIndex(grid, g.wrapKm, x, y);
    if (km < 0 || label[km] !== l) [x, y] = [xOf(k0), yOf(k0)];
    provinces.push({ id: seedId[l], kind, x, y, area: cnt[l] * pxArea, terrain, band, region, water, coastal: !!coastal[l], river: !!river[l], neighbours: neighbours[l] });
  }

  // ---- Borders and outlines ----
  const lx = (X: number) => x0 + (X - 0.5) * px;
  const ly = (Y: number) => y0 + (Y - 0.5) * px;
  const toKm = (p: number[]) => {
    const out = new Array<number>(p.length);
    for (let i = 0; i < p.length; i += 2) {
      out[i] = Math.round(lx(p[i]) * 100) / 100;
      out[i + 1] = Math.round(ly(p[i + 1]) * 100) / 100;
    }
    return out;
  };
  const held = (l: number) => l >= 0;
  // Less straightening beside a narrow strip (a river province is a point or two wide), so its two banks never cross.
  const narrow = (l: number) => l >= 0 && (provinces[l].kind === 'river' || provinces[l].terrain === 'Ravine');
  // The coast is never straightened: it is laid on the painted coastline itself (below).
  const wet = (l: number) => l >= 0 && provinces[l].kind === 'sea';
  const chains = traceChains(label, w, h, wrap, held, OFF_MAP, (a, b) => (wet(a) !== wet(b) && a >= 0 && b >= 0 ? -1 : narrow(a) || narrow(b) ? 0.35 : 0.9));
  onCoast(chains, g.ground, g.land, w, h, wrap);
  // Then finer still: points added along the coast between the grid's, each on the coastline as
  // the map draws it at its closest (the painted ground sampled finely across the border).
  if (refiner) {
    // Each end where a coast meets another border is moved once, the same in every border that
    // has it (and never past half a fine step from its corner, so the borders still meet).
    const ends = new Map<string, [number, number]>();
    const keyOf = (x: number, y: number) => `${Math.round(x)},${Math.round(y)}`;
    for (const c of chains) {
      if (!(c.left >= 0 && c.right >= 0 && wet(c.left) !== wet(c.right))) continue;
      const before = c.pts;
      c.pts = refiner.chain(c.pts);
      for (const e of [0, before.length - 2]) {
        const k = keyOf(before[e], before[e + 1]);
        if (ends.has(k)) continue;
        // Across the coast at the end: the next point in along it gives the way the coast runs.
        const nx = e ? before[e - 2] : before[2];
        const ny = e ? before[e - 1] : before[3];
        const moved = refiner.point(before[e], before[e + 1], before[e] - nx, before[e + 1] - ny);
        const X = Math.round(before[e]);
        const Y = Math.round(before[e + 1]);
        ends.set(k, [Math.max(X - 0.49, Math.min(X + 0.49, moved[0])), Math.max(Y - 0.49, Math.min(Y + 0.49, moved[1]))]);
      }
    }
    for (const c of chains) for (const e of [0, c.pts.length - 2]) {
      const m = ends.get(keyOf(c.pts[e], c.pts[e + 1]));
      if (m) [c.pts[e], c.pts[e + 1]] = m;
    }
  }
  onRivers(chains, st.fords ?? st.courses, provinces, grid, wrap);
  const ringMap = assembleRings(chains, w, wrap, held);
  const borders = chains.map((c) => ({ pts: toKm(c.pts), a: c.left, b: c.right }));
  const rings = provinces.map((_, l) => (ringMap.get(l) ?? []).map(toKm));
  // Drop the provinces painted away, renumbering the rest.
  if (provinces.some((_, l) => !cnt[l])) {
    const to = new Int32Array(S).fill(-1);
    let m = 0;
    for (let l = 0; l < S; l++) if (cnt[l]) to[l] = m++;
    for (let k = 0; k < n; k++) if (label[k] >= 0) label[k] = to[label[k]];
    const keep = provinces.filter((_, l) => cnt[l]);
    for (const p of keep) p.neighbours = p.neighbours.map((q) => to[q]).filter((q) => q >= 0);
    for (const b of borders) {
      if (b.a >= 0) b.a = to[b.a];
      if (b.b >= 0) b.b = to[b.b];
    }
    const keptRings = rings.filter((_, l) => cnt[l]);
    provinces.length = 0;
    provinces.push(...keep);
    rings.length = 0;
    rings.push(...keptRings);
  }

  // ---- River provinces: the big rivers' water, laid over the land from their courses ----
  const riverIds: Record<string, number> = {};
  let idNext = nextId;
  {
    const isLand = (l: number) => l >= 0 && (provinces[l].kind === 'land' || provinces[l].kind === 'wasteland');
    const link = (a: number, b: number) => {
      if (a < 0 || b < 0 || a === b) return;
      if (!provinces[a].neighbours.includes(b)) provinces[a].neighbours.push(b);
      if (!provinces[b].neighbours.includes(a)) provinces[b].neighbours.push(a);
    };
    const labelAt = (x: number, y: number) => {
      const k = fineIndex(grid, g.wrapKm, x, y);
      return k >= 0 ? label[k] : -1;
    };
    // Which piece each course point is in (for confluences), and each course's first and last piece.
    const pieceOf: Int32Array[] = [];
    for (const c of st.courses) {
      const m = c.pts.length / 2;
      const cum = [0];
      for (let i = 1; i < m; i++) cum.push(cum[i - 1] + Math.hypot(dxWrap(c.pts[2 * i] - c.pts[2 * i - 2]), c.pts[2 * i + 1] - c.pts[2 * i - 1]));
      const L = cum[m - 1];
      const parts = Math.max(1, Math.round(L / riverKm));
      const of = new Int32Array(m).fill(-1);
      let prev = -1;
      for (let j = 0; j < parts; j++) {
        const a = (L * j) / parts;
        const b = (L * (j + 1)) / parts;
        let i0 = 0;
        while (i0 < m - 1 && cum[i0 + 1] <= a) i0++;
        let i1 = i0 + 1;
        while (i1 < m - 1 && cum[i1] < b - 1e-9) i1++;
        for (let i = i0; i <= i1; i++) if (of[i] < 0 || i > i0) of[i] = provinces.length;
        const pts = c.pts.slice(2 * i0, 2 * i1 + 2);
        const widths = c.widths.slice(i0, i1 + 1);
        // Its water: the line offset by half its width either side.
        const left: number[] = [];
        const right: number[] = [];
        const sides: number[][] = [[], []];
        /** Whether each point is over land (its banks are borders there; past the coast they are not). */
        const over: boolean[] = [];
        for (let i = 0; i < widths.length; i++) {
          const pa = Math.max(0, i - 1);
          const pb = Math.min(widths.length - 1, i + 1);
          const tx = dxWrap(pts[2 * pb] - pts[2 * pa]);
          const ty = pts[2 * pb + 1] - pts[2 * pa + 1];
          const tl = Math.hypot(tx, ty) || 1;
          const nx = -ty / tl;
          const ny = tx / tl;
          const hw = Math.max(0.15, widths[i] / 2);
          const x = pts[2 * i];
          const y = pts[2 * i + 1];
          left.push(x + nx * hw, y + ny * hw);
          right.push(x - nx * hw, y - ny * hw);
          over.push(isLand(labelAt(x, y)));
          // The land either side.
          const reach = hw + px * 0.75;
          sides[0].push(labelAt(x + nx * reach, y + ny * reach));
          sides[1].push(labelAt(x - nx * reach, y - ny * reach));
        }
        const ring: number[] = [...left];
        for (let i = right.length - 2; i >= 0; i -= 2) ring.push(right[i], right[i + 1]);
        const key = `${c.key}:${j}`;
        const id = oldRiverIds[key] ?? idNext++;
        idNext = Math.max(idNext, id + 1);
        riverIds[key] = id;
        let len = 0;
        let wsum = 0;
        for (let i = 1; i < widths.length; i++) {
          const d = Math.hypot(dxWrap(pts[2 * i] - pts[2 * i - 2]), pts[2 * i + 1] - pts[2 * i - 1]);
          len += d;
          wsum += d * (widths[i] + widths[i - 1]) / 2;
        }
        const mid = 2 * Math.floor(widths.length / 2);
        const index = provinces.length;
        provinces.push({ id, kind: 'river', x: pts[mid], y: pts[mid + 1], area: Math.max(wsum, 0.01), terrain: 'River', band: 0, region: -1, water: -1, coastal: false, river: true, neighbours: [] });
        rings.push([ring.map((v) => Math.round(v * 100) / 100)]);
        for (const side of sides) for (const l of side) if (isLand(l)) link(index, l);
        // Its banks, drawn as the water's edge against the land beside them.
        const most = (side: number[]) => {
          const count = new Map<number, number>();
          for (const l of side) if (isLand(l)) count.set(l, (count.get(l) ?? 0) + 1);
          let best = -1;
          let bc = 0;
          for (const [l, n] of count) if (n > bc) [best, bc] = [l, n];
          return best;
        };
        const bank = (line: number[]) => line.filter((_, q) => over[q >> 1]).map((v) => Math.round(v * 100) / 100);
        for (const [line, side] of [[left, sides[0]], [right, sides[1]]] as const) {
          const b = bank(line);
          if (b.length >= 4) borders.push({ pts: b, a: index, b: most(side) });
        }
        link(index, prev);
        prev = index;
        void len;
      }
      pieceOf.push(of);
    }
    // Where a river meets the sea, a lake or another river.
    st.courses.forEach((c, ci) => {
      const m = c.pts.length / 2;
      for (const [i, j] of [[m - 1, m - 2], [0, 1]]) {
        const x = c.pts[2 * i];
        const y = c.pts[2 * i + 1];
        const dx = dxWrap(x - c.pts[2 * j]);
        const dy = y - c.pts[2 * j + 1];
        const dl = Math.hypot(dx, dy) || 1;
        const piece = pieceOf[ci][i];
        // On into the water beyond its end.
        const beyond = labelAt(x + (dx / dl) * px, y + (dy / dl) * px);
        if (beyond >= 0 && (provinces[beyond].kind === 'sea' || provinces[beyond].kind === 'lake')) link(piece, beyond);
        // Into another river.
        st.courses.forEach((o, oi) => {
          if (oi === ci) return;
          for (let q = 0; q < o.pts.length; q += 2) if (Math.hypot(dxWrap(o.pts[q] - x), o.pts[q + 1] - y) <= px * 1.5) {
            link(piece, pieceOf[oi][q / 2]);
            return;
          }
        });
      }
    });
  }

  const saved: SavedProvinces = {
    v: 1,
    sizeMi,
    seaFactor,
    seeds: seedPix.flatMap((k) => [Math.round(xOf(k) * 100) / 100, Math.round(yOf(k) * 100) / 100]),
    ids: seedId.slice(),
    nextId: idNext,
    ...(edits.length ? { edits } : {}),
    ...(Object.keys(riverIds).length ? { riverIds } : {}),
  };
  return { grid, wrapKm: g.wrapKm, label, provinces, borders, rings, saved, river: g.river, ford: g.ford, fordCourses: st.fords ?? [] };
}

/** Zones smaller than about a fifth of a province join the zone they border most (see generateProvinces). */
export function mergeSmallZones(zone: Int32Array, zones: number, nb: (k: number, out: number[]) => number[], target: (z: number) => number, medium: Uint8Array): void {
  const n = zone.length;
  const buf: number[] = [];
  const parent = new Int32Array(zones);
  for (let z = 0; z < zones; z++) parent[z] = z;
  const find = (a: number): number => {
    while (parent[a] !== a) {
      parent[a] = parent[parent[a]];
      a = parent[a];
    }
    return a;
  };
  for (let round = 0; round < 6; round++) {
    const size = new Float64Array(zones);
    for (let k = 0; k < n; k++) size[find(zone[k])]++;
    const small = (z: number) => {
      const t = target(z);
      return medium[z] === LAKE ? size[z] < t * 0.04 : medium[z] === SEA ? size[z] < t * 0.08 : size[z] < t * 0.2;
    };
    const border = new Map<number, Map<number, number>>();
    for (let k = 0; k < n; k++) {
      const a = find(zone[k]);
      if (!small(a)) continue;
      for (const m of nb(k, buf)) {
        const b = find(zone[m]);
        if (b === a) continue;
        let row = border.get(a);
        if (!row) border.set(a, (row = new Map()));
        row.set(b, (row.get(b) ?? 0) + 1);
      }
    }
    if (!border.size) return;
    let merged = 0;
    const landish = (z: number) => (medium[z] === SEA ? 0 : medium[z] === 3 ? 2 : 1);
    for (const a of [...border.keys()].sort((p, q) => size[p] - size[q])) {
      const ra = find(a);
      if (ra !== a) continue;
      const row = border.get(a)!;
      // Same kind of ground first (land and lakes together, water with water); a tiny island may join the sea round it.
      let best = -1;
      let bc = 0;
      for (const [b, c] of row) {
        const rb = find(b);
        if (rb === a || landish(rb) !== landish(a)) continue;
        if (c > bc) [best, bc] = [rb, c];
      }
      // Never across the coast: an island too small to stand alone, or an inlet, keeps a
      // province of its own. (A canyon or ravine still goes in with the ground beside it.)
      if (best < 0 && landish(a) === 2) for (const [b, c] of row) {
        const rb = find(b);
        if (rb !== a && landish(rb) === 1 && c > bc) [best, bc] = [rb, c];
      }
      if (best < 0) continue;
      parent[a] = best;
      merged++;
    }
    for (let k = 0; k < n; k++) zone[k] = find(zone[k]);
    if (!merged) return;
  }
}

/**
 * All provinces grow out from their seeds at once, each step costing more uphill and a little
 * more or less by the noise, never leaving the seed's zone (Dial's shortest paths: costs are
 * whole numbers, so a ring of buckets serves as the queue).
 */
export function grow(seeds: number[], zone: Int32Array, noise: Uint8Array, height: Float32Array, cliff: Uint8Array, w: number, h: number, wrap: boolean, px: number): Int32Array {
  const n = w * h;
  const B = 1024;
  const MASK = B - 1;
  const dist = new Int32Array(n).fill(0x7fffffff);
  const label = new Int32Array(n).fill(-1);
  // How dear a step onto each point is (before slope), from the noise.
  const dear = new Float32Array(256);
  for (let v = 0; v < 256; v++) dear[v] = 0.45 + (1.1 * v) / 255;
  let cap = Math.max(1024, n >> 2);
  let nodePix = new Int32Array(cap);
  let nodeLab = new Int32Array(cap);
  let nodeNext = new Int32Array(cap);
  let used = 0;
  let free = -1;
  const head = new Int32Array(B).fill(-1);
  let pending = 0;
  const slopeK = 30 / px;
  // Steps (di, dj) and their base costs: four straight, four across corners, and eight knight's
  // moves, so borders can run at any angle (not only along the grid and its diagonals).
  const DI = [1, -1, 0, 0, 1, -1, 1, -1, 2, 2, -2, -2, 1, -1, 1, -1];
  const DJ = [0, 0, 1, -1, 1, 1, -1, -1, 1, -1, 1, -1, 2, 2, -2, -2];
  const BASE = [10, 10, 10, 10, 14, 14, 14, 14, 22, 22, 22, 22, 22, 22, 22, 22];
  const col = (i: number) => (i < 0 ? i + w : i >= w ? i - w : i);
  const enqueue = (d: number, p: number, l: number) => {
    dist[p] = d;
    let node: number;
    if (free >= 0) {
      node = free;
      free = nodeNext[node];
    } else {
      if (used === cap) {
        cap = Math.ceil(cap * 1.6);
        const a = new Int32Array(cap);
        a.set(nodePix);
        nodePix = a;
        const b = new Int32Array(cap);
        b.set(nodeLab);
        nodeLab = b;
        const c = new Int32Array(cap);
        c.set(nodeNext);
        nodeNext = c;
      }
      node = used++;
    }
    nodePix[node] = p;
    nodeLab[node] = l;
    const b = d & MASK;
    nodeNext[node] = head[b];
    head[b] = node;
    pending++;
  };
  for (let l = 0; l < seeds.length; l++) if (dist[seeds[l]] > 0) enqueue(0, seeds[l], l);
  let cur = 0;
  while (pending > 0) {
    const node = head[cur & MASK];
    if (node < 0) {
      cur++;
      continue;
    }
    head[cur & MASK] = nodeNext[node];
    pending--;
    const p = nodePix[node];
    const l = nodeLab[node];
    nodeNext[node] = free;
    free = node;
    if (label[p] >= 0 || dist[p] !== cur) continue;
    label[p] = l;
    const z = zone[p];
    const i = p % w;
    const j = (p - i) / w;
    const hp = height[p];
    for (let q = 0; q < 16; q++) {
      const jj = j + DJ[q];
      if (jj < 0 || jj >= h) continue;
      let ii = i + DI[q];
      if (ii < 0 || ii >= w) {
        if (!wrap) continue;
        ii = col(ii);
      }
      const m = jj * w + ii;
      if (label[m] >= 0 || zone[m] !== z) continue;
      // A cliff is a cut: growth may reach onto it but never off it onto other ground, nor slip past it across a corner.
      if (cliff[p] && !cliff[m]) continue;
      // Across a corner only where the way round it is in the zone too.
      if (q >= 4 && q < 8 && ((zone[j * w + ii] !== z && zone[jj * w + i] !== z) || cliff[j * w + ii] || cliff[jj * w + i])) continue;
      // A knight's move only past points in the zone (the two it passes between).
      if (q >= 8) {
        const di = DI[q];
        const dj = DJ[q];
        // The two points the move passes between: half way along its long side, on each side of the line.
        const longI = di === 2 || di === -2;
        const p1 = longI ? j * w + (wrap ? col(i + di / 2) : i + di / 2) : (j + dj / 2) * w + i;
        const p2 = longI ? jj * w + (wrap ? col(i + di / 2) : i + di / 2) : (j + dj / 2) * w + ii;
        if (zone[p1] !== z || zone[p2] !== z || cliff[p1] || cliff[p2]) continue;
      }
      let slope = slopeK * Math.abs(height[m] - hp);
      if (slope > 2.5) slope = 2.5;
      // Over a cliff is dear, so borders settle along cliffs even where a cliff line has gaps.
      const c = (BASE[q] * dear[noise[m]] * (1 + slope) * (cliff[m] ? 5 : 1) + 0.5) | 0;
      const d = cur + (c > 0 ? c : 1);
      if (d < dist[m]) enqueue(d, m, l);
    }
  }
  return label;
}

/**
 * Each province in one piece: a piece cut off from the rest of its province (where growth went
 * across a corner) joins the province in its zone that it borders most.
 */
export function wholeProvinces(label: Int32Array, zone: Int32Array, w: number, h: number, wrap: boolean): void {
  const n = w * h;
  const piece = new Int32Array(n);
  const stack = new Int32Array(n);
  const nbr = new Int32Array(4);
  const around = (k: number): number => {
    const i = k % w;
    let c = 0;
    if (i > 0) nbr[c++] = k - 1;
    else if (wrap) nbr[c++] = k + w - 1;
    if (i < w - 1) nbr[c++] = k + 1;
    else if (wrap) nbr[c++] = k - w + 1;
    if (k >= w) nbr[c++] = k - w;
    if (k < n - w) nbr[c++] = k + w;
    return c;
  };
  for (let round = 0; round < 4; round++) {
    piece.fill(-1);
    const size: number[] = [];
    const of: number[] = [];
    for (let k = 0; k < n; k++) {
      if (piece[k] >= 0 || label[k] < 0) continue;
      const p = size.length;
      const l = label[k];
      let top = 0;
      let cnt = 0;
      piece[k] = p;
      stack[top++] = k;
      while (top) {
        const c = stack[--top];
        cnt++;
        const nc = around(c);
        for (let q = 0; q < nc; q++) {
          const m = nbr[q];
          if (piece[m] < 0 && label[m] === l) {
            piece[m] = p;
            stack[top++] = m;
          }
        }
      }
      size.push(cnt);
      of.push(l);
    }
    const main = new Map<number, number>();
    for (let p = 0; p < size.length; p++) {
      const m = main.get(of[p]);
      if (m === undefined || size[p] > size[m]) main.set(of[p], p);
    }
    if (main.size === size.length) return;
    const border = new Map<number, Map<number, number>>();
    for (let k = 0; k < n; k++) {
      const p = piece[k];
      if (p < 0 || main.get(of[p]) === p) continue;
      const nc = around(k);
      for (let q = 0; q < nc; q++) {
        const m = nbr[q];
        if (label[m] < 0 || label[m] === label[k] || zone[m] !== zone[k]) continue;
        let row = border.get(p);
        if (!row) border.set(p, (row = new Map()));
        row.set(label[m], (row.get(label[m]) ?? 0) + 1);
      }
    }
    if (!border.size) return;
    const into = new Map<number, number>();
    for (const [p, row] of border) {
      let best = -1;
      let bc = 0;
      for (const [l, c] of row) if (c > bc) [best, bc] = [l, c];
      if (best >= 0) into.set(p, best);
    }
    for (let k = 0; k < n; k++) {
      const p = piece[k];
      if (p < 0) continue;
      const t = into.get(p);
      if (t !== undefined) label[k] = t;
    }
  }
}

/**
 * Hand edits: the ground within each stroke goes to its province, land to land and sea to sea
 * (a stroke never turns land into a sea province, or the reverse). Afterwards every province is
 * one piece again: ground cut off from its province by the paint joins the province round it.
 */
function applyEdits(label: Int32Array, edits: ProvinceEdit[], seedId: number[], g: ReturnType<typeof sampleGround>, grid: Grid): void {
  const { w, h, px, x0, y0 } = grid;
  const wrap = g.wrapKm > 0;
  const index = new Map(seedId.map((id, l) => [id, l]));
  // Water (the sea and rivers with provinces) is painted only into water, land only into land.
  const wet = (k: number) => !g.land[k];
  for (const e of edits) {
    const l = index.get(e.id);
    if (l === undefined || e.r <= 0 || e.pts.length < 2) continue;
    // Which ground the province is (from any point it holds now).
    let mine = -1;
    for (let k = 0; k < label.length && mine < 0; k++) if (label[k] === l) mine = k;
    if (mine < 0) continue;
    const sea = wet(mine);
    const R = Math.ceil(e.r / px);
    const pts = e.pts.length === 2 ? [e.pts[0], e.pts[1], e.pts[0], e.pts[1]] : e.pts;
    for (let q = 0; q + 3 < pts.length; q += 2) {
      const ax = pts[q];
      const ay = pts[q + 1];
      let bx = pts[q + 2];
      const by = pts[q + 3];
      if (wrap && Math.abs(bx - ax) > g.wrapKm / 2) bx -= Math.sign(bx - ax) * g.wrapKm;
      const i0 = Math.floor((Math.min(ax, bx) - x0) / px) - R;
      const i1 = Math.ceil((Math.max(ax, bx) - x0) / px) + R;
      const j0 = Math.max(0, Math.floor((Math.min(ay, by) - y0) / px) - R);
      const j1 = Math.min(h - 1, Math.ceil((Math.max(ay, by) - y0) / px) + R);
      const dx = bx - ax;
      const dy = by - ay;
      const len2 = dx * dx + dy * dy;
      for (let j = j0; j <= j1; j++) for (let ii = i0; ii <= i1; ii++) {
        let i = ii;
        if (i < 0 || i >= w) {
          if (!wrap) continue;
          i = ((i % w) + w) % w;
        }
        const x = x0 + ii * px;
        const y = y0 + j * px;
        const t = len2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2)) : 0;
        if ((x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2 > e.r * e.r) continue;
        const k = j * w + i;
        if (wet(k) === sea) label[k] = l;
      }
    }
  }
  keepWhole(label, () => true, neighbours4(w, h, wrap), (k, m) => wet(k) === wet(m));
}

/**
 * Lay the coast exactly: every border point where land and sea meet (a lattice corner with both
 * round it) is moved onto the painted coastline, the line where the ground crosses 1.5, found
 * between the four fine points round it. The point is moved the same in every chain that has it,
 * so provinces on either side, and the borders along it, share the very coast the map draws.
 */
function onCoast(chains: { pts: number[] }[], ground: Float32Array, land: Uint8Array, w: number, h: number, wrap: boolean): void {
  const cell = (i: number, j: number) => {
    j = Math.max(0, Math.min(h - 1, j));
    if (i < 0 || i >= w) i = wrap ? ((i % w) + w) % w : Math.max(0, Math.min(w - 1, i));
    return j * w + i;
  };
  const done = new Map<number, [number, number]>();
  for (const c of chains) {
    const p = c.pts;
    for (let q = 0; q < p.length; q += 2) {
      const X = Math.round(p[q]);
      const Y = Math.round(p[q + 1]);
      // Lattice corners only (points already moved, or off the lattice, are left).
      if (Math.abs(p[q] - X) > 1e-6 || Math.abs(p[q + 1] - Y) > 1e-6) continue;
      const key = (Y + 1) * (w + 3) + (wrap ? ((X % w) + w) % w : X) + 1;
      let moved = done.get(key);
      if (!moved) {
        // The four fine points round the corner (centres at corner ± ½).
        const a = cell(X - 1, Y - 1);
        const b = cell(X, Y - 1);
        const cc = cell(X - 1, Y);
        const d = cell(X, Y);
        const lands = land[a] + land[b] + land[cc] + land[d];
        moved = [0, 0];
        if (lands > 0 && lands < 4) {
          const v00 = ground[a] - 1.5;
          const v10 = ground[b] - 1.5;
          const v01 = ground[cc] - 1.5;
          const v11 = ground[d] - 1.5;
          // Bilinear over the square of the four centres: u, v in [0, 1] (the corner at ½, ½).
          let u = 0.5;
          let v = 0.5;
          for (let it = 0; it < 6; it++) {
            const f = v00 * (1 - u) * (1 - v) + v10 * u * (1 - v) + v01 * (1 - u) * v + v11 * u * v;
            const fu = (v10 - v00) * (1 - v) + (v11 - v01) * v;
            const fv = (v01 - v00) * (1 - u) + (v11 - v10) * u;
            const g2 = fu * fu + fv * fv;
            if (g2 < 1e-12 || Math.abs(f) < 1e-6) break;
            u = Math.max(0.02, Math.min(0.98, u - (f * fu) / g2));
            v = Math.max(0.02, Math.min(0.98, v - (f * fv) / g2));
          }
          moved = [u - 0.5, v - 0.5];
        }
        done.set(key, moved);
      }
      p[q] += moved[0];
      p[q + 1] += moved[1];
    }
  }
}

/** Spacing (km) of the points laid along the coast, and of the samples across it. */
const COAST_STEP_KM = 1.5;
const COAST_SAMPLE_KM = 0.3;

interface CoastRefiner {
  /** A coastal border (fine-grid lattice units) with points added along it, each laid on the coastline (its two ends kept). */
  chain(pts: number[]): number[];
  /** One point moved straight across the coast (the coast running along tx, ty) onto the coastline. */
  point(x: number, y: number, tx: number, ty: number): [number, number];
}

/**
 * Lays coastal borders (fine-grid lattice units) on the painted coastline: points are added
 * between their own about every 1.5 km, and each is moved, straight across the coast, to where
 * the painted ground crosses into the sea, sampled every 0.3 km (the finest detail the map ever
 * draws).
 */
function coastRefiner(surface: Surface, s: WorldSettings, grid: Grid): CoastRefiner {
  const { px, x0, y0 } = grid;
  const wrapKm = s.edges === 'wrap' ? s.widthKm : 0;
  const reach = 0.75 * px;
  const S = Math.ceil(reach / COAST_SAMPLE_KM);
  const o = { seed: s.seed, wrapKm, noRelief: true };
  const point = (x: number, y: number, tx: number, ty: number): [number, number] => {
    const alongX = Math.abs(ty) >= Math.abs(tx);
    let cx = x0 + (x - 0.5) * px;
    const cy = y0 + (y - 0.5) * px;
    if (wrapKm) cx -= Math.floor(cx / wrapKm) * wrapKm;
    const f = alongX
      ? evaluate(surface, { x0: cx - S * COAST_SAMPLE_KM, y0: cy, px: COAST_SAMPLE_KM, w: 2 * S + 1, h: 1 }, o)
      : evaluate(surface, { x0: cx, y0: cy - S * COAST_SAMPLE_KM, px: COAST_SAMPLE_KM, w: 1, h: 2 * S + 1 }, o);
    // The crossing nearest the middle.
    let best = Infinity;
    for (let q = 0; q < 2 * S; q++) {
      const a = f.ground[q] - 1.5;
      const b = f.ground[q + 1] - 1.5;
      if ((a >= 0) === (b >= 0)) continue;
      const t = q + a / (a - b);
      if (Math.abs(t - S) < Math.abs(best - S)) best = t;
    }
    if (!Number.isFinite(best)) return [x, y];
    const d = ((best - S) * COAST_SAMPLE_KM) / px;
    return alongX ? [x + d, y] : [x, y + d];
  };
  const chain = (pts: number[]): number[] => {
    const n = pts.length / 2;
    if (n < 2) return pts;
    const xs: number[] = [];
    const ys: number[] = [];
    for (let i = 0; i < n - 1; i++) {
      const ax = pts[i * 2];
      const ay = pts[i * 2 + 1];
      const bx = pts[i * 2 + 2];
      const by = pts[i * 2 + 3];
      const m = Math.max(1, Math.ceil((Math.hypot(bx - ax, by - ay) * px) / COAST_STEP_KM));
      for (let q = 0; q < m; q++) {
        xs.push(ax + ((bx - ax) * q) / m);
        ys.push(ay + ((by - ay) * q) / m);
      }
    }
    xs.push(pts[(n - 1) * 2]);
    ys.push(pts[(n - 1) * 2 + 1]);
    const N = xs.length;
    const out = new Array<number>(N * 2);
    for (let i = 0; i < N; i++) {
      [out[i * 2], out[i * 2 + 1]] = i === 0 || i === N - 1 ? [xs[i], ys[i]] : point(xs[i], ys[i], xs[i + 1] - xs[i - 1], ys[i + 1] - ys[i - 1]);
    }
    return out;
  };
  return { chain, point };
}

/**
 * Borders on the big rivers: a border between two land provinces that runs along a big river is
 * laid on the river's own line (its points within a fine step of it moved onto it), so the land
 * meets cleanly in the middle of the water. The ends it shares with other borders move with it.
 */
function onRivers(chains: Chain[], courses: RiverCourse[], provinces: Province[], grid: Grid, wrap: boolean): void {
  if (!courses.length) return;
  const { w, px, x0, y0 } = grid;
  const gx = (x: number) => (x - x0) / px + 0.5;
  const gy = (y: number) => (y - y0) / px + 0.5;
  const wi = (i: number) => (wrap ? ((i % w) + w) % w : i);
  const segs: number[] = [];
  const cells = new Map<number, number[]>();
  const cellKey = (i: number, j: number) => j * (w + 4) + wi(i) + 2;
  for (const c of courses) for (let i = 0; i + 3 < c.pts.length; i += 2) {
    const ax = gx(c.pts[i]);
    const ay = gy(c.pts[i + 1]);
    let bx = gx(c.pts[i + 2]);
    const by = gy(c.pts[i + 3]);
    if (wrap && Math.abs(bx - ax) > w / 2) bx -= Math.sign(bx - ax) * w;
    const id = segs.length / 4;
    segs.push(ax, ay, bx, by);
    for (let ci = Math.floor(Math.min(ax, bx)) - 1; ci <= Math.floor(Math.max(ax, bx)) + 1; ci++)
      for (let cj = Math.floor(Math.min(ay, by)) - 1; cj <= Math.floor(Math.max(ay, by)) + 1; cj++) {
        const k = cellKey(ci, cj);
        const l = cells.get(k);
        if (l) l.push(id);
        else cells.set(k, [id]);
      }
  }
  /** The nearest point on a river's line within a fine step, or null. */
  const snap = (X: number, Y: number): [number, number] | null => {
    let best: [number, number] | null = null;
    let bd = 1;
    for (const s of cells.get(cellKey(Math.floor(X), Math.floor(Y))) ?? []) {
      const ax = segs[4 * s];
      const ay = segs[4 * s + 1];
      const bx = segs[4 * s + 2];
      const by = segs[4 * s + 3];
      // Into the segment's frame across the seam.
      const sx = wrap ? X + Math.round((ax - X) / w) * w : X;
      const dx = bx - ax;
      const dy = by - ay;
      const L2 = dx * dx + dy * dy || 1e-9;
      const t = Math.max(0, Math.min(1, ((sx - ax) * dx + (Y - ay) * dy) / L2));
      const qx = ax + dx * t;
      const qy = ay + dy * t;
      const d = Math.hypot(sx - qx, Y - qy);
      if (d < bd) [bd, best] = [d, [qx - (sx - X), qy]];
    }
    return best;
  };
  const land = (l: number) => l >= 0 && (provinces[l].kind === 'land' || provinces[l].kind === 'wasteland');
  const endKey = (x: number, y: number) => `${x.toFixed(4)},${y.toFixed(4)}`;
  const moved = new Map<string, [number, number]>();
  // Ends on the coast or a lake shore stay where they are (laid on the painted coastline).
  const shore = new Set<string>();
  for (const c of chains) if (!land(c.left) || !land(c.right)) for (const e of [0, c.pts.length - 2]) shore.add(endKey(c.pts[e], c.pts[e + 1]));
  for (const c of chains) {
    if (!land(c.left) || !land(c.right)) continue;
    const n = c.pts.length / 2;
    const to: ([number, number] | null)[] = [];
    let on = 0;
    for (let i = 0; i < n; i++) {
      const q = snap(c.pts[2 * i], c.pts[2 * i + 1]);
      to.push(q);
      if (q) on++;
    }
    // Only a border that runs along the river (not one that merely crosses it).
    if (on < 2 || on < n * 0.5) continue;
    for (const e of [0, n - 1]) {
      if (!to[e]) continue;
      if (shore.has(endKey(c.pts[2 * e], c.pts[2 * e + 1]))) to[e] = null;
      else moved.set(endKey(c.pts[2 * e], c.pts[2 * e + 1]), to[e]!);
    }
    for (let i = 0; i < n; i++) if (to[i]) [c.pts[2 * i], c.pts[2 * i + 1]] = to[i]!;
  }
  // The ends they share with other borders.
  if (moved.size) for (const c of chains) {
    const n = c.pts.length / 2;
    for (const e of [0, n - 1]) {
      const m = moved.get(endKey(c.pts[2 * e], c.pts[2 * e + 1]));
      if (m) [c.pts[2 * e], c.pts[2 * e + 1]] = m;
    }
  }
}

/** The province at a point (its index, −1 none): a river's water first (it lies over the land), else the grid's. */
export function provinceIndexAt(pm: ProvinceMap, x: number, y: number): number {
  for (let l = 0; l < pm.provinces.length; l++) {
    if (pm.provinces[l].kind !== 'river') continue;
    for (const r of pm.rings[l] ?? []) if (inRing(r, x, y)) return l;
  }
  const k = fineIndex(pm.grid, pm.wrapKm, x, y);
  return k >= 0 ? pm.label[k] : -1;
}
/** Is a point inside a closed ring (even–odd)? */
function inRing(r: number[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    const xi = r[i];
    const yi = r[i + 1];
    const xj = r[j];
    const yj = r[j + 1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
