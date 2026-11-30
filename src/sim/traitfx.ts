import { STAT_KEYS, STAT_NAMES, type Library, type Race, type Species, type Stats } from '../core/library';

/**
 * Traits at work (the Library's trait effects): a race's traits are its species' (less those it
 * lacks) and its own; each trait's effects add up by what they change.
 */
export function traitIdsOf(species: Species, race: Race): Set<string> {
  return new Set([...species.traits.filter((t) => !race.removeTraits.includes(t)), ...race.addTraits]);
}
/** The sum of a race's trait effects on one target (points, percent, or 1 for yes). */
export function traitEffectOf(lib: Library, species: Species, race: Race, target: string): number {
  let n = 0;
  for (const id of traitIdsOf(species, race)) for (const e of lib.traits.find((t) => t.id === id)?.effects ?? []) if (e.target === target) n += e.amount;
  return n;
}
/** A race's stats with its traits' bonuses added (a stat left blank stays blank unless a trait gives it some). */
export function statsWithTraits(lib: Library, species: Species, race: Race): Stats {
  const out = { ...race.stats };
  for (const k of STAT_KEYS) {
    const b = traitEffectOf(lib, species, race, STAT_NAMES[k]);
    if (b) out[k] = Math.max(0, (out[k] ?? 0) + b);
  }
  return out;
}
/** A percentage effect as a factor (Lifespan +100% → 2; never below a tenth). */
export const pctFactor = (pct: number) => Math.max(0.1, 1 + pct / 100);
