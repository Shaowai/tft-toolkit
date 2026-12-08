import { useCallback, useEffect, useMemo, useState } from 'react';
import type { GameData } from '../data/SetDataContext';
import { DEMO_COMPS } from '../data/demoComps';
import type { Augment, Comp, Tier } from '../types';
import { computeTraits } from './traits';
import { OVERLAY_COMP_KEY } from './desktop';
import { useMyComps } from './storage';

interface Saved {
  id: string;
  comp: Comp;
}

function read(): Saved | null {
  try {
    const v = JSON.parse(localStorage.getItem(OVERLAY_COMP_KEY) ?? 'null');
    return v && typeof v.id === 'string' && v.comp ? v : null;
  } catch {
    return null;
  }
}

export function useAllComps(data: GameData): Comp[] {
  const { comps: mine } = useMyComps();
  return useMemo(() => {
    const seen = new Set<string>();
    const all: Comp[] = [...(data.community?.comps ?? []), ...mine];
    const list = all.filter((c) => !seen.has(c.id) && seen.add(c.id));
    return list.length ? list : DEMO_COMPS;
  }, [data, mine]);
}

const TIER_ORDER: Record<Tier, number> = { S: 0, A: 1, B: 2, C: 3, D: 4, X: 5 };
export const byTier = (a: Comp, b: Comp) =>
  TIER_ORDER[a.tier] - TIER_ORDER[b.tier] || (a.stats?.avgPlace ?? 9) - (b.stats?.avgPlace ?? 9);

export function useLockedComp(list?: Comp[]): [Comp | null, (c: Comp | null) => void] {
  const [saved, setSaved] = useState<Saved | null>(read);
  useEffect(() => {
    const on = (e: StorageEvent) => e.key === OVERLAY_COMP_KEY && setSaved(read());
    const local = () => setSaved(read());
    window.addEventListener('storage', on);
    window.addEventListener('tft-overlay-comp', local);
    return () => {
      window.removeEventListener('storage', on);
      window.removeEventListener('tft-overlay-comp', local);
    };
  }, []);
  const set = useCallback((c: Comp | null) => {
    if (c) localStorage.setItem(OVERLAY_COMP_KEY, JSON.stringify({ id: c.id, comp: c }));
    else localStorage.removeItem(OVERLAY_COMP_KEY);
    window.dispatchEvent(new Event('tft-overlay-comp'));
  }, []);
  const comp = saved ? (list?.find((c) => c.id === saved.id) ?? saved.comp) : null;
  return [comp, set];
}

interface AugStatsFile {
  augments?: { id: string; metaTier?: string }[];
  compAugments?: Record<string, string[]>;
}
let augCache: Promise<AugStatsFile | null> | null = null;

export function useAugmentStats(): AugStatsFile | null {
  const [s, setS] = useState<AugStatsFile | null>(null);
  useEffect(() => {
    augCache ??= fetch(`${import.meta.env.BASE_URL}data/augment-stats.json`)
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    let alive = true;
    augCache.then((x) => alive && setS(x));
    return () => {
      alive = false;
    };
  }, []);
  return s;
}

export type AugWhy = 'trait' | 'meta';
export interface AugRec {
  aug: Augment;
  why: AugWhy;
  metaTier?: string;
}
const META_SCORE: Record<string, number> = { S: 5, A: 4, B: 3, C: 2, D: 1 };

export function compAugments(data: GameData, comp: Comp, stats: AugStatsFile | null): Augment[] {
  return [...new Set([...(stats?.compAugments?.[comp.id] ?? []), ...(comp.augments ?? [])])]
    .map((id) => data.augment.get(id))
    .filter((a): a is Augment => !!a);
}

export function recommendAugments(data: GameData, comp: Comp, stats: AugStatsFile | null, n = 3): Record<1 | 2 | 3, AugRec[]> {
  const meta = new Map((stats?.augments ?? []).map((a) => [a.id, a.metaTier ?? '']));
  const compList = compAugments(data, comp, stats).map((a) => a.id);
  const compTraits = new Set(computeTraits(comp.units, data).filter((t) => t.active).map((t) => t.trait.id));
  const scored: { rec: AugRec; score: number }[] = [];
  for (const a of data.augments) {
    if (a.tier < 1 || a.tier > 3) continue;
    const m = META_SCORE[meta.get(a.id) ?? ''] ?? 0;
    const traitHit = a.traits.some((t) => compTraits.has(t));
    if (compList.includes(a.id)) continue;
    if (a.traits.length && !traitHit) continue;
    let score: number;
    let why: AugWhy;
    if (traitHit) {
      score = 100 + m * 10;
      why = 'trait';
    } else {
      if (m < 4) continue;
      score = m * 10;
      why = 'meta';
    }
    scored.push({ rec: { aug: a, why, metaTier: meta.get(a.id) || undefined }, score });
  }
  scored.sort((x, y) => y.score - x.score);
  const out: Record<1 | 2 | 3, AugRec[]> = { 1: [], 2: [], 3: [] };
  for (const { rec } of scored) {
    const list = out[rec.aug.tier as 1 | 2 | 3];
    if (list.length < n) list.push(rec);
  }
  return out;
}
