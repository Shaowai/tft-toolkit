import type { GameData } from '../data/SetDataContext';
import type { Comp, Item } from '../types';

export interface Hand {
  units: string[];
  components: Record<string, number>;
  completed: string[];
}

export interface CompFit {
  comp: Comp;
  score: number;
  unitPart: number;
  itemPart: number;
  have: string[];
  missing: string[];
  craftable: string[];
}

export function recipeMap(data: GameData) {
  const m = new Map<string, Item>();
  for (const it of data.items) {
    if (!it.from || (it.category !== 'completed' && it.category !== 'emblem')) continue;
    m.set([...it.from].sort().join('|'), it);
  }
  return m;
}

function unitWeight(u: Comp['units'][number], cost: number) {
  const n = u.items?.length ?? 0;
  return n >= 3 ? 3 : n === 2 ? 2 : 1 + Math.min(cost, 5) / 10;
}

export function craftInOrder(data: GameData, wanted: string[], hand: Record<string, number>, done: string[] = []) {
  const left = { ...hand };
  const ready = [...done];
  const got: { item: string; from: [string, string] | null }[] = [];
  const miss: string[] = [];
  for (const id of wanted) {
    const k = ready.indexOf(id);
    if (k >= 0) {
      ready.splice(k, 1);
      got.push({ item: id, from: null });
      continue;
    }
    const it = data.item.get(id);
    const [a, b] = it?.from ?? [];
    if (!a || !b) {
      miss.push(id);
      continue;
    }
    const need = a === b ? { [a]: 2 } : { [a]: 1, [b]: 1 };
    if (Object.entries(need).every(([c, n]) => (left[c] ?? 0) >= n)) {
      for (const [c, n] of Object.entries(need)) left[c] -= n;
      got.push({ item: id, from: [a, b] });
    } else miss.push(id);
  }
  return { got, miss, left };
}

export function compItemNeeds(comp: Comp) {
  return comp.units
    .filter((u) => u.items?.length)
    .sort((a, b) => (b.items?.length ?? 0) - (a.items?.length ?? 0))
    .flatMap((u) => (u.items ?? []).map((item) => ({ unit: u.id, item })));
}

export function scoreComps(data: GameData, comps: Comp[], hand: Hand): CompFit[] {
  const owned = new Set(hand.units);
  const ownedTraits = new Map<string, number>();
  for (const id of owned) for (const t of data.champ.get(id)?.traits ?? []) ownedTraits.set(t, (ownedTraits.get(t) ?? 0) + 1);
  const hasItems = Object.values(hand.components).some((n) => n > 0) || hand.completed.length > 0;

  return comps
    .filter((c) => c.units.length)
    .map((comp) => {
      let total = 0;
      let got = 0;
      const missing: { id: string; w: number }[] = [];
      const have: string[] = [];
      for (const u of comp.units) {
        const c = data.champ.get(u.id);
        const w = unitWeight(u, c?.cost ?? 1);
        total += w;
        if (owned.has(u.id)) {
          got += w;
          have.push(u.id);
        } else missing.push({ id: u.id, w });
      }
      const compTraits = new Set(comp.units.flatMap((u) => data.champ.get(u.id)?.traits ?? []));
      let traitBonus = 0;
      for (const [t, n] of ownedTraits) if (compTraits.has(t)) traitBonus += Math.min(n, 3) * 0.15;
      const unitPart = total ? Math.min(1, got / total + Math.min(traitBonus, 1.5) / Math.max(total, 1)) : 0;

      const needs = compItemNeeds(comp).map((x) => x.item);
      const { got: crafted } = craftInOrder(data, needs, hand.components, hand.completed);
      const itemPart = needs.length ? crafted.length / Math.min(needs.length, 6) : 0;

      const avg = comp.stats?.avgPlace ?? 4.6;
      const strength = Math.max(0, Math.min(1, (5.2 - avg) / 1.2));
      const score = hasItems
        ? (owned.size ? 0.55 * unitPart : 0) + 0.3 * Math.min(1, itemPart) + 0.15 * strength
        : 0.8 * unitPart + 0.2 * strength;
      return {
        comp,
        score: Math.round(score * 1000) / 10,
        unitPart,
        itemPart: Math.min(1, itemPart),
        have,
        missing: missing.sort((a, b) => b.w - a.w).map((m) => m.id),
        craftable: crafted.map((g) => g.item),
      };
    })
    .sort((a, b) => b.score - a.score);
}

export interface ItemStep {
  unit: string;
  item: string;
  from: [string, string] | null;
}

export interface ItemPlan {
  steps: ItemStep[];
  later: { unit: string; item: string; need: string[] }[];
  leftover: { id: string; n: number }[];
  alt: { unit: string; item: string; from: [string, string] }[];
}

export function planItems(data: GameData, comp: Comp, hand: Hand): ItemPlan {
  const needs = compItemNeeds(comp);
  const left = { ...hand.components };
  const ready = [...hand.completed];
  const steps: ItemStep[] = [];
  const later: ItemPlan['later'] = [];
  for (const { unit, item } of needs) {
    const k = ready.indexOf(item);
    if (k >= 0) {
      ready.splice(k, 1);
      steps.push({ unit, item, from: null });
      continue;
    }
    const [a, b] = data.item.get(item)?.from ?? [];
    if (!a || !b) continue;
    const ok = a === b ? (left[a] ?? 0) >= 2 : (left[a] ?? 0) >= 1 && (left[b] ?? 0) >= 1;
    if (ok) {
      left[a]--;
      left[b]--;
      steps.push({ unit, item, from: [a, b] });
    } else {
      const need = a === b ? Array(Math.max(0, 2 - (left[a] ?? 0))).fill(a) : [a, b].filter((c) => !(left[c] > 0));
      later.push({ unit, item, need });
    }
  }
  const alt: ItemPlan['alt'] = [];
  const recipe = recipeMap(data);
  const carries = [...new Set(needs.map((n) => n.unit))];
  const counts = { ...left };
  for (const unit of carries) {
    const pop = data.unitStats?.units[unit]?.items?.filter((x) => data.item.get(x.id)?.category === 'completed').slice(0, 12) ?? [];
    for (const p of pop) {
      const it = data.item.get(p.id);
      const [a, b] = it?.from ?? [];
      if (!a || !b || !recipe.has([a, b].sort().join('|'))) continue;
      const ok = a === b ? (counts[a] ?? 0) >= 2 : (counts[a] ?? 0) >= 1 && (counts[b] ?? 0) >= 1;
      if (!ok || alt.some((x) => x.item === p.id)) continue;
      counts[a]--;
      counts[b]--;
      alt.push({ unit, item: p.id, from: [a, b] });
      if (alt.length >= 4) break;
    }
  }
  const leftover = Object.entries(left)
    .filter(([, n]) => n > 0)
    .map(([id, n]) => ({ id, n }));
  return { steps, later, leftover, alt };
}
