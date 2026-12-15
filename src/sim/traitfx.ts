import { STAT_KEYS, STAT_NAMES, type Library, type Race, type Species, type Stats } from '../core/library';

/**
 * Traits (the Library's trait effects): a race's traits are its species' (less those it lacks)
 * and its own; each trait's effects add up by what they change.
 *
 * For now traits are flavour (REDESIGN.md, "Races, sub-races and the god's hand", step 1): they
 * describe a race but give it no benefits or drawbacks in the simulation. TRAITS_ACT switches
 * their effects back on.
 */
export const TRAITS_ACT = false;
export function traitIdsOf(species: Species, race: Race): Set<string> {
  return new Set([...species.traits.filter((t) => !race.removeTraits.includes(t)), ...race.addTraits]);
}
/** The traits that act on the simulation (none while traits are flavour). */
export function activeTraitIds(species: Species, race: Race): Set<string> {
  return TRAITS_ACT ? traitIdsOf(species, race) : new Set();
}
/** The sum of a race's trait effects on one target (points, percent, or 1 for yes); 0 while traits are flavour. */
export function traitEffectOf(lib: Library, species: Species, race: Race, target: string): number {
  if (!TRAITS_ACT) return 0;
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
