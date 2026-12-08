import type { GameData } from '../data/SetDataContext';
import type { Champion, Trait } from '../types';

export const COLLAB = 'DA_Collab19';
export const KDA = 'DA_KDA19';
export const SMEECH = 'DA_Smeech19';

export const isUniqueTrait = (t: Trait) => /_UniqueTrait$|_IndieTrait$/.test(t.id);

export interface SmeechInput {
  size: number;
  collab: string[];
  emblems: Record<string, number>;
  unlocked: string[];
  owned: string[];
  kdaStar: number;
  target: number;
}

export type RouteKind = 'best' | 'cheap' | 'alt' | 'alt2';

export interface SmeechResult {
  kind: RouteKind;
  units: string[];
  active: { trait: Trait; count: number; min: number }[];
  near: { trait: Trait; count: number; need: number }[];
  activeCount: number;
  cost: number;
  core: Set<string>;
}

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Model {
  traits: Trait[];
  mins: number[];
  pool: Champion[];
  unitTraits: number[][];
  weight: number[][];
  base: number[];
}

function buildModel(data: GameData, input: SmeechInput): Model {
  const traits = data.traits.filter((t) => !isUniqueTrait(t) && t.breakpoints.length > 0);
  const tIndex = new Map(traits.map((t, i) => [t.id, i]));
  const mins = traits.map((t) => Math.min(...t.breakpoints.map((b) => b.min)));
  const unlocked = new Set(input.unlocked);
  const owned = new Set(input.owned);
  const collab = new Set(input.collab);
  const pool = data.champions.filter(
    (c) => c.id !== SMEECH && c.cost <= 5 && (owned.has(c.id) || !c.unlock || unlocked.has(c.id)),
  );
  for (const id of input.owned) {
    const c = data.champ.get(id);
    if (c && !pool.includes(c)) pool.push(c);
  }
  const unitTraits: number[][] = [];
  const weight: number[][] = [];
  for (const c of pool) {
    const ids = [...c.traits, ...(collab.has(c.id) && !c.traits.includes(COLLAB) ? [COLLAB] : [])];
    const idx: number[] = [];
    const w: number[] = [];
    for (const id of ids) {
      const i = tIndex.get(id);
      if (i == null) continue;
      idx.push(i);
      w.push(id === KDA ? input.kdaStar : 1);
    }
    unitTraits.push(idx);
    weight.push(w);
  }
  const base = traits.map((t) => (input.emblems[t.id] ?? 0) * (t.id === KDA ? input.kdaStar : 1));
  return { traits, mins, pool, unitTraits, weight, base };
}

const costPref: Record<RouteKind, (cost: number) => number> = {
  best: (c) => [0, 0, 1, 3, 4, 3][c] ?? 0,
  cheap: (c) => -c * 2,
  alt: (c) => [0, 0, 1, 3, 4, 3][c] ?? 0,
  alt2: (c) => [0, 1, 2, 3, 3, 2][c] ?? 0,
};

function search(m: Model, input: SmeechInput, kind: RouteKind, avoid: Map<number, number>, seed: number): number[] {
  const n = m.pool.length;
  const size = Math.min(input.size, n);
  const forced = new Set(input.owned.map((id) => m.pool.findIndex((c) => c.id === id)).filter((i) => i >= 0));
  const pref = m.pool.map((c, i) => costPref[kind](c.cost) - (avoid.get(i) ?? 0));
  const rand = rng(seed);

  const score = (counts: number[], sel: number[]) => {
    let active = 0;
    for (let t = 0; t < counts.length; t++) if (counts[t] >= m.mins[t]) active++;
    let sec = 0;
    for (const i of sel) sec += pref[i];
    return active * 1000 + sec;
  };
  const add = (counts: number[], i: number, sign: number) => {
    const ts = m.unitTraits[i];
    for (let k = 0; k < ts.length; k++) counts[ts[k]] += sign * m.weight[i][k];
  };

  let best: number[] = [];
  let bestScore = -Infinity;
  const restarts = 40;
  for (let r = 0; r < restarts; r++) {
    const sel = [...forced];
    const inSel = new Set(sel);
    while (sel.length < size) {
      const i = Math.floor(rand() * n);
      if (!inSel.has(i)) {
        sel.push(i);
        inSel.add(i);
      }
    }
    const counts = m.base.slice();
    for (const i of sel) add(counts, i, 1);
    let cur = score(counts, sel);
    for (let iter = 0; iter < 60; iter++) {
      let bestMove: [number, number] | null = null;
      let bestMoveScore = cur;
      for (let a = 0; a < sel.length; a++) {
        const out = sel[a];
        if (forced.has(out)) continue;
        add(counts, out, -1);
        for (let inn = 0; inn < n; inn++) {
          if (inSel.has(inn)) continue;
          add(counts, inn, 1);
          sel[a] = inn;
          const s = score(counts, sel) + rand() * 0.01;
          if (s > bestMoveScore) {
            bestMoveScore = s;
            bestMove = [a, inn];
          }
          add(counts, inn, -1);
        }
        sel[a] = out;
        add(counts, out, 1);
      }
      if (!bestMove) break;
      const [a, inn] = bestMove;
      add(counts, sel[a], -1);
      inSel.delete(sel[a]);
      sel[a] = inn;
      inSel.add(inn);
      add(counts, inn, 1);
      cur = score(counts, sel);
    }
    if (cur > bestScore) {
      bestScore = cur;
      best = sel.slice();
    }
  }
  return best;
}

function describe(m: Model, input: SmeechInput, sel: number[], kind: RouteKind): SmeechResult {
  const counts = m.base.slice();
  for (const i of sel) m.unitTraits[i].forEach((t, k) => (counts[t] += m.weight[i][k]));
  const activeOf = (cs: number[]) => cs.reduce((n, c, t) => n + (c >= m.mins[t] ? 1 : 0), 0);
  const activeCount = activeOf(counts);
  const active = m.traits
    .map((trait, t) => ({ trait, count: counts[t], min: m.mins[t] }))
    .filter((x) => x.count >= x.min)
    .sort((a, b) => b.count - a.count);
  const near = m.traits
    .map((trait, t) => ({ trait, count: counts[t], need: m.mins[t] - counts[t] }))
    .filter((x) => x.need === 1 || (x.need > 0 && x.need <= input.kdaStar && x.trait.id === KDA))
    .sort((a, b) => a.need - b.need);
  const core = new Set<string>();
  for (const i of sel) {
    const cs = counts.slice();
    m.unitTraits[i].forEach((t, k) => (cs[t] -= m.weight[i][k]));
    if (activeOf(cs) < activeCount) core.add(m.pool[i].id);
  }
  const units = sel.map((i) => m.pool[i]).sort((a, b) => a.cost - b.cost || a.name.localeCompare(b.name));
  return {
    kind,
    units: units.map((c) => c.id),
    active,
    near,
    activeCount,
    cost: units.reduce((s, c) => s + c.cost, 0),
    core,
  };
}

export function solveSmeech(data: GameData, input: SmeechInput): SmeechResult[] {
  const m = buildModel(data, input);
  if (!m.pool.length) return [];
  const out: SmeechResult[] = [];
  const best = search(m, input, 'best', new Map(), 1);
  out.push(describe(m, input, best, 'best'));
  const cheap = search(m, input, 'cheap', new Map(), 2);
  out.push(describe(m, input, cheap, 'cheap'));
  const avoid = new Map<number, number>();
  for (const i of best) avoid.set(i, 6);
  const alt = search(m, input, 'alt', avoid, 3);
  out.push(describe(m, input, alt, 'alt'));
  for (const i of alt) avoid.set(i, (avoid.get(i) ?? 0) + 6);
  const alt2 = search(m, input, 'alt2', avoid, 4);
  out.push(describe(m, input, alt2, 'alt2'));
  const seen = new Set<string>();
  return out.filter((r) => {
    const key = [...r.units].sort().join(',');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
