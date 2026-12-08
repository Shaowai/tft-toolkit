import { useEffect, useState } from 'react';
import type { Comp } from '../types';

export interface HistDay {
  date: string;
  patch: string;
  comps: Record<string, { n: string; t: string; a: number; p: number | null; g: number | null }>;
}
export interface HistFile {
  setNumber: number;
  days: HistDay[];
}

let cache: Promise<HistFile | null> | null = null;

export function useHistory(): HistFile | null {
  const [h, setH] = useState<HistFile | null>(null);
  useEffect(() => {
    cache ??= fetch(`${import.meta.env.BASE_URL}data/comp-history.json`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => (j && Array.isArray(j.days) ? j : null))
      .catch(() => null);
    let alive = true;
    cache.then((x) => alive && setH(x));
    return () => {
      alive = false;
    };
  }, []);
  return h;
}

export interface Trend {
  isNew: boolean;
  delta: number | null;
  prevTier: string | null;
  since: string | null;
  series: { date: string; a: number }[];
}

export function trendOf(comp: Comp, hist: HistFile | null, today: string): Trend | null {
  if (!hist || !comp.stats || (comp.source !== 'metatft' && comp.source !== 'opgg')) return null;
  const find = (d: HistDay) => d.comps[comp.id] ?? Object.values(d.comps).find((x) => x.n === comp.name);
  const series = hist.days.map((d) => ({ date: d.date, x: find(d) })).filter((s) => s.x).map((s) => ({ date: s.date, a: s.x!.a }));
  const prevDays = hist.days.filter((d) => d.date < today);
  if (!prevDays.length) return { isNew: false, delta: null, prevTier: null, since: null, series };
  const prev = prevDays[prevDays.length - 1];
  const p = find(prev);
  if (!p) return { isNew: true, delta: null, prevTier: null, since: prev.date, series };
  return { isNew: false, delta: Math.round((comp.stats.avgPlace - p.a) * 100) / 100, prevTier: p.t, since: prev.date, series };
}

export function sparkPath(series: { a: number }[], w = 120, h = 30) {
  if (series.length < 2) return '';
  const as = series.map((s) => s.a);
  const lo = Math.min(...as);
  const hi = Math.max(...as);
  const span = hi - lo || 0.1;
  return series
    .map((s, i) => `${i ? 'L' : 'M'}${((i / (series.length - 1)) * w).toFixed(1)} ${(((s.a - lo) / span) * (h - 4) + 2).toFixed(1)}`)
    .join(' ');
}
