import type { GameData } from '../data/SetDataContext';
import type { Breakpoint, CompUnit, Trait } from '../types';

export const SET_RULES = {
  doubleOtherTraitsIf: ['DA_18_LuxUniqueTrait'],
  starCountTraits: ['DA_KDA19'],
  extraTraitCount: { DA_18_ElderDragon: { DA_Riftbeast18: 1 } } as Record<string, Record<string, number>>,
  teamSize: { DA_18_ElderDragon: 2 } as Record<string, number>,
};

export interface TraitState {
  trait: Trait;
  count: number;
  active: Breakpoint | null;
  next: number | null;
  style: number;
}

export function unitTraits(u: CompUnit, data: GameData): string[] {
  const c = data.champ.get(u.id);
  if (!c) return [];
  const set = new Set(c.traits);
  for (const itId of u.items ?? []) {
    const it = data.item.get(itId);
    if (it?.category === 'emblem' && it.trait) set.add(it.trait);
  }
  return [...set];
}

export function teamSize(units: CompUnit[]): number {
  return units.reduce((n, u) => n + (SET_RULES.teamSize[u.id] ?? 1), 0);
}

export function computeTraits(units: CompUnit[], data: GameData): TraitState[] {
  const counts = new Map<string, number>();
  const seenChamp = new Set<string>();
  for (const u of units) {
    const c = data.champ.get(u.id);
    if (!c) continue;
    const first = !seenChamp.has(u.id);
    seenChamp.add(u.id);
    const own = new Set(c.traits);
    const doubled = c.traits.some((t) => SET_RULES.doubleOtherTraitsIf.includes(t));
    for (const t of unitTraits(u, data)) {
      if (own.has(t) && !first) continue;
      let add = SET_RULES.starCountTraits.includes(t) ? (u.star ?? 1) : 1;
      if (own.has(t) && doubled && !SET_RULES.doubleOtherTraitsIf.includes(t)) add = 2;
      counts.set(t, (counts.get(t) ?? 0) + add);
    }
    if (first) {
      for (const [t, n] of Object.entries(SET_RULES.extraTraitCount[u.id] ?? {})) {
        counts.set(t, (counts.get(t) ?? 0) + n);
      }
    }
  }

  const res: TraitState[] = [];
  for (const [id, count] of counts) {
    const trait = data.trait.get(id);
    if (!trait) continue;
    const bps = [...trait.breakpoints].sort((a, b) => a.min - b.min);
    let active: Breakpoint | null = null;
    for (const bp of bps) if (bp.min <= count) active = bp;
    const next = bps.find((bp) => bp.min > count)?.min ?? null;
    res.push({ trait, count, active, next, style: active?.style ?? 0 });
  }
  return res.sort(
    (a, b) =>
      Number(!!b.active) - Number(!!a.active) ||
      styleRank(b.style) - styleRank(a.style) ||
      b.count - a.count ||
      a.trait.name.localeCompare(b.trait.name, 'zh-Hant'),
  );
}

export function styleRank(style: number): number {
  return ({ 6: 5, 4: 4, 5: 3, 3: 2, 2: 2, 1: 1 } as Record<number, number>)[style] ?? 0;
}

export function styleClass(style: number): string {
  return ({ 1: 'bronze', 2: 'silver', 3: 'silver', 4: 'unique', 5: 'gold', 6: 'prismatic' } as Record<number, string>)[style] ?? 'inactive';
}
