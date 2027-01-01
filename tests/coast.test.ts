import { describe, expect, it } from 'vitest';
import { brushDefaults, emptySurface, type BrushId, type Stroke, type Surface } from '../src/core/paint';
import { coastAt, coastOf, type CoastGround } from '../src/core/coast';
import { evaluate } from '../src/core/terrain';
import { finishCourse } from '../src/core/water';

const o = { seed: 5, wrapKm: 0 };
function world(...strokes: [BrushId, number[], Partial<Stroke>?][]): Surface {
  const s = emptySurface();
  for (const [brush, pts, extra] of strokes) s.strokes.push({ ...brushDefaults(brush), id: s.nextId++, pts, roughness: 0, variation: 0, ...extra });
  return s;
}
const flat: CoastGround = { mountain: 0, hill: 0, face: 0, plateau: 0, volcanic: 0, glacier: 0, mouth: 0, mouthWidth: 0, zone: 9 };
/** The last land going south along x from y (km). */
const southCoast = (s: Surface, x: number, y: number) => {
  while (evaluate(s, { x0: x, y0: y, px: 0.05, w: 1, h: 1 }, { ...o, noRelief: true }).ground[0] >= 1.5) y += 0.05;
  return y - 0.05;
};

describe('beaches and coastlines', () => {
  it('gives each coast a shore by what meets the sea there', () => {
    // Find a stretch the headland noise leaves alone.
    let x = 0;
    while (coastOf(flat, x, 0, 5).kind !== 'sand') x += 13;
    expect(coastOf(flat, x, 0, 5).widthKm).toBeGreaterThan(0.03);
    expect(coastOf({ ...flat, zone: 12 }, x, 0, 5).kind).toBe('shingle');
    expect(coastOf({ ...flat, zone: 13 }, x, 0, 5).kind).toBe('ice');
    expect(coastOf({ ...flat, mountain: 0.5 }, x, 0, 5).kind).toBe('cliff');
    expect(coastOf({ ...flat, face: 0.8 }, x, 0, 5).kind).toBe('cliff');
    expect(coastOf({ ...flat, hill: 0.6 }, x, 0, 5).kind).toBe('rock');
  });

  it('puts mud, marsh or mangroves round a river mouth, as far as its width carries silt, and wider beaches either side', () => {
    let x = 0;
    while (coastOf(flat, x, 0, 5).kind !== 'sand') x += 13;
    const at = (mouth: number, mouthWidth: number, zone = 9) => coastOf({ ...flat, mouth, mouthWidth, zone }, x, 0, 5);
    expect(['mud', 'marsh']).toContain(at(1, 1).kind);
    expect(at(1, 1, 0).kind).toBe('mangrove');
    // A wider river's silt reaches further.
    expect(at(1, 2).widthKm).toBeGreaterThan(at(1, 0.3).widthKm);
    // Further along the coast: sand, wider than with no river near.
    expect(at(0.3, 1).kind).toBe('sand');
    expect(at(0.3, 1).widthKm).toBeGreaterThan(at(0, 0).widthKm);
  });

  it('reads the shore off the painted world: by a river\u2019s mouth, and on a plain coast', () => {
    const s = world(['land', [0, 300, 1000, 300], { size: 700 }]);
    const y = 300;
    // The coast to the east along y = 300, and a river drawn to it.
    let east = 600;
    while (evaluate(s, { x0: east, y0: y, px: 0.05, w: 1, h: 1 }, { ...o, noRelief: true }).ground[0] >= 1.5) east += 0.05;
    const st: Stroke = { ...brushDefaults('river'), id: s.nextId++, pts: [east - 80, y, east - 40, y, east - 2, y], widths: [1.5, 1.5, 1.5], roughness: 0 };
    s.strokes.push(st);
    const c = finishCourse(s, st, o);
    Object.assign(st, { pts: c.pts, widths: c.widths });
    const near = coastAt(s, east - 0.3, y + 2, o, 9);
    expect(near && ['mud', 'marsh'].includes(near.kind)).toBe(true);
    // Far along the coast from any river: a plain shore (sand, or the odd rocky headland).
    const far = coastAt(s, 500, southCoast(s, 500, 300) - 0.02, o, 9);
    expect(far && ['sand', 'rock'].includes(far.kind)).toBe(true);
    // Well inland: no shore.
    expect(coastAt(s, 300, 300, o, 9)).toBeNull();
  });
});
