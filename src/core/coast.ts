import { fbm } from './noise';
import { evaluate } from './terrain';
import type { Surface } from './paint';

/**
 * Beaches and coastlines (REDESIGN.md, "Beaches and coastlines"). Every stretch of coast has a
 * shore of its own, worked out from what meets the sea there: the relief (rock and cliffs where
 * hills, mountains, plateaus and rock faces come down to the water), the climate (shingle on cold
 * coasts, ice on an ice cap), and the rivers (mud flats, salt marsh or mangroves round a river's
 * mouth, as far out as its width carries silt, and wider sandy beaches either side of it from the
 * sand it brings down). Elsewhere sandy beaches, their width varying along the coast, broken by
 * the odd rocky headland. (Lake shores keep their reeds and salt; see terrain's `shore`.)
 */

export type CoastKind = 'sand' | 'shingle' | 'rock' | 'cliff' | 'mud' | 'marsh' | 'mangrove' | 'ice';

export const COAST_NAMES: Record<CoastKind, string> = {
  sand: 'Sandy beach',
  shingle: 'Shingle beach',
  rock: 'Rocky shore',
  cliff: 'Sea cliffs',
  mud: 'Mud flats',
  marsh: 'Salt marsh',
  mangrove: 'Mangroves',
  ice: 'Ice shore',
};

/** What the coast is made of at a point: what lies there, as the terrain and climate give it. */
export interface CoastGround {
  /** Mountain built up (0 to about 1.6), hill paint, rock face, plateau top (0–1). */
  mountain: number;
  hill: number;
  face: number;
  plateau: number;
  /** Volcanic ground, glacier cover (0–1). */
  volcanic: number;
  glacier: number;
  /** Nearness to a river's mouth (0–1) and that mouth's width (km). */
  mouth: number;
  mouthWidth: number;
  /** Climate zone (see ZONE_INFO), −1 unknown. */
  zone: number;
}

export interface Coast {
  kind: CoastKind;
  /** How far the shore reaches inland from the water's edge (km). */
  widthKm: number;
}

const TROPICAL = new Set([0, 1, 2]);
const COLD = new Set([11, 12]);

/** The shore at a point of the coast. */
export function coastOf(p: CoastGround, x: number, y: number, seed: number): Coast {
  // Variety along the coast: one slow noise for how wide the beaches are, one for headlands.
  const wide = 0.5 + 0.5 * fbm(x, y, 40, 4, seed + 701, 3);
  const head = fbm(x, y, 70, 6, seed + 702, 3);
  if (p.zone === 13 || p.glacier > 0.5) return { kind: 'ice', widthKm: 0.05 };
  if (p.face > 0.3 || p.plateau > 0.4 || p.mountain > 0.35) return { kind: 'cliff', widthKm: 0.04 };
  // Round a river's mouth: the silt it brings down, out as far as its width carries it.
  const silt = (p.mouth - 0.45) / 0.55 + 0.15 * head;
  if (silt > 0) {
    // Deepest at the mouth, thinning away from it along the coast.
    const reach = Math.min(6, 0.3 + 1.6 * p.mouthWidth) * (0.6 + 0.4 * wide) * Math.min(1, silt) ** 0.7;
    const kind: CoastKind = TROPICAL.has(p.zone) || (p.zone === 8 && head > 0) ? 'mangrove' : COLD.has(p.zone) || p.zone === 3 || p.zone === 4 ? 'mud' : head > 0.15 ? 'mud' : 'marsh';
    return { kind, widthKm: reach };
  }
  if (p.mountain > 0.08 || p.hill > 0.35 || p.volcanic > 0.3 || head > 0.5) return { kind: 'rock', widthKm: 0.04 + 0.08 * wide };
  // Beaches: wider near a river mouth (the sand it brings down), shingle on cold coasts.
  const sediment = p.mouth > 0 ? p.mouth * (0.4 + 0.8 * p.mouthWidth) : 0;
  if (COLD.has(p.zone)) return { kind: 'shingle', widthKm: 0.03 + 0.1 * wide + sediment * 0.5 };
  return { kind: 'sand', widthKm: 0.04 + 0.4 * wide * wide + sediment };
}

/** The coast a point of land is on and how far it is from the water's edge (km), if it is within the shore. */
export function coastAt(surface: Surface, x: number, y: number, o: { seed: number; wrapKm: number }, zone = -1): (Coast & { fromWaterKm: number }) | null {
  const px = 0.05;
  const f = evaluate(surface, { x0: x - px, y0: y - px, px, w: 3, h: 3 }, { ...o, noRelief: true });
  const v = f.ground[4];
  if (v < 1.5) return null;
  const gv = Math.hypot((f.ground[5] - f.ground[3]) / 2, (f.ground[7] - f.ground[1]) / 2) + 1e-9;
  const fromWaterKm = ((v - 1.5) / gv) * px;
  const c = coastOf(
    { mountain: f.mountain[4], hill: f.hill[4], face: f.face[4], plateau: f.plateau[4], volcanic: Math.max(f.volcano[4], f.lava[4]), glacier: f.cover.glacier?.[4] ?? 0, mouth: f.mouth[4], mouthWidth: f.mouthWidth[4], zone },
    x,
    y,
    o.seed,
  );
  return fromWaterKm <= c.widthKm ? { ...c, fromWaterKm } : null;
}
