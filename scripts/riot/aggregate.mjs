import fs from 'node:fs/promises';
import path from 'node:path';

const RANKED_QUEUE = 1100;


export const norm = (s) =>
  s
    .toLowerCase()
    .replace(/^(tft\d*|da|set\d+)_(\d+_)?/, '')
    .replace(/(item_|augment_|component_|artifact_)/g, '')
    .replace(/_uniquetrait$/, '')
    .replace(/item$/, '')
    .replace(/[\d_]/g, '');

export function makeResolver(list, aliases = {}) {
  const exact = new Map();
  const byNorm = new Map();
  const byName = new Map();
  for (const x of list) {
    exact.set(x.id.toLowerCase(), x.id);
    const n = norm(x.id);
    if (!byNorm.has(n) || (x.variant === false && list.find((y) => y.id === byNorm.get(n))?.variant)) byNorm.set(n, x.id);
    if (x.name && !byName.has(x.name)) byName.set(x.name, x.id);
  }
  const keys = [...byNorm.keys()];
  const memo = new Map();
  return (raw) => {
    if (!raw) return null;
    if (memo.has(raw)) return memo.get(raw);
    const n = norm(raw);
    let id = (aliases[raw] && exact.get(aliases[raw].toLowerCase())) ?? exact.get(raw.toLowerCase()) ?? byNorm.get(n) ?? null;
    if (!id && n.length >= 4) {
      const pre = keys.filter((k) => k.length >= 4 && n.startsWith(k)).sort((a, b) => b.length - a.length)[0];
      const ext = keys.filter((k) => k.startsWith(n)).sort((a, b) => a.length - b.length)[0];
      id = byNorm.get(pre ?? ext) ?? null;
    }
    id ??= byName.get(raw) ?? null;
    memo.set(raw, id);
    return id;
  };
}


export function patchOf(version = '') {
  const rel = version.match(/<Releases\/(\d+\.\d+)>/);
  if (rel) return rel[1];
  const v = version.match(/Version\s+(\d+)\.(\d+)/);
  return v ? `${v[1]}.${v[2]}` : null;
}
const cmpPatch = (a, b) => {
  const [a1, a2] = a.split('.').map(Number);
  const [b1, b2] = b.split('.').map(Number);
  return a1 - b1 || a2 - b2;
};
const inc = (map, key, by = 1) => map.set(key, (map.get(key) ?? 0) + by);
const r2 = (x) => Math.round(x * 100) / 100;
const r3 = (x) => Math.round(x * 1000) / 1000;

class PlaceStat {
  games = 0;
  place = 0;
  top4 = 0;
  win = 0;
  add(p) {
    this.games++;
    this.place += p;
    if (p <= 4) this.top4++;
    if (p === 1) this.win++;
  }
  merge(o) {
    this.games += o.games;
    this.place += o.place;
    this.top4 += o.top4;
    this.win += o.win;
  }
  get avg() {
    return this.games ? this.place / this.games : 0;
  }
}
const statMap = (map, key) => {
  let s = map.get(key);
  if (!s) map.set(key, (s = new PlaceStat()));
  return s;
};

const jaccard = (a, b) => {
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  const union = a.size + b.size - inter;
  return union ? inter / union : 0;
};


export async function loadMatches(dir) {
  let files = [];
  try {
    files = (await fs.readdir(dir)).filter((f) => f.endsWith('.json'));
  } catch {
    return [];
  }
  const out = [];
  for (const f of files) {
    try {
      const m = JSON.parse(await fs.readFile(path.join(dir, f), 'utf8'));
      if (!m.skip) out.push(m);
    } catch {
    }
  }
  return out;
}


export function aggregate(matches, set, o = {}) {
  const aliases = o.aliases ?? {};
  const champOf = makeResolver(set.champions, aliases);
  const itemOf = makeResolver(set.items, aliases);
  const traitOf = makeResolver(set.traits, aliases);
  const augOf = makeResolver(set.augments, aliases);
  const champById = new Map(set.champions.map((c) => [c.id, c]));
  const traitById = new Map(set.traits.map((t) => [t.id, t]));
  const itemById = new Map(set.items.map((i) => [i.id, i]));
  const unmapped = new Map();
  const miss = (raw) => inc(unmapped, raw);

  let pool = matches.filter((m) => m.queue === RANKED_QUEUE && m.set === set.setNumber);
  const otherSet = matches.filter((m) => m.queue === RANKED_QUEUE && m.set !== set.setNumber).length;
  const notes = [];
  if (o.since) {
    const since = Date.parse(o.since);
    if (Number.isNaN(since)) throw new Error(`--since 日期格式不對：${o.since}（例如 2026-12-10）`);
    pool = pool.filter((m) => m.datetime >= since);
  }
  const patches = new Map();
  for (const m of pool) {
    m._patch = patchOf(m.version);
    if (m._patch) inc(patches, m._patch);
  }
  const patchList = [...patches.keys()].sort(cmpPatch);
  const want = o.patch ?? 'latest';
  let days = o.days;
  if (!patchList.length && want === 'latest' && !o.since && days === undefined) {
    days = 7;
    notes.push('對戰資料沒有版本號，改算最近 7 天（可用 --since 改版日期 或 --build-days 天數 調整）');
  }
  if (days) {
    const newest = Math.max(...pool.map((m) => m.datetime));
    pool = pool.filter((m) => m.datetime >= newest - days * 86400_000);
  }
  const patch = !patchList.length || want === 'all' ? null : want === 'latest' ? patchList.at(-1) : want;
  if (patch) pool = pool.filter((m) => m._patch === patch);
  const times = pool.map((m) => m.datetime).filter(Boolean);

  const clusters = new Map();
  const unitStats = new Map(); 
  const augStats = new Map();
  let boards = 0;
  let partialBoards = 0;

  const isFullItem = (id) => itemById.get(id)?.category !== 'component';

  for (const m of pool) {
    for (const p of m.participants) {
      const place = p.placement;
      if (!place) continue;
      const units = [];
      for (const u of p.units) {
        const id = champOf(u.character_id);
        if (!id) {
          miss(u.character_id);
          continue;
        }
        const items = [];
        for (const raw of u.itemNames ?? []) {
          const it = itemOf(raw);
          if (it) items.push(it);
          else miss(raw);
        }
        units.push({ id, star: u.tier || 1, items });
      }
      if (!units.length) continue;
      boards++;

      for (const u of units) {
        let us = unitStats.get(u.id);
        if (!us) unitStats.set(u.id, (us = { stat: new PlaceStat(), items: new Map() }));
        us.stat.add(place);
        for (const it of new Set(u.items)) if (isFullItem(it)) statMap(us.items, it).add(place);
      }

      const augs = [];
      for (const raw of p.augments ?? []) {
        const a = augOf(raw);
        if (a) {
          augs.push(a);
          statMap(augStats, a).add(place);
        } else miss(raw);
      }

      if (!o.includePartial && units.length < (p.level ?? 0)) {
        partialBoards++;
        continue;
      }


      const traits = [];
      for (const t of p.traits ?? []) {
        if (!t.tier_current) continue;
        const id = traitOf(t.name);
        if (!id) {
          miss(t.name);
          continue;
        }
        if ((traitById.get(id)?.breakpoints.length ?? 0) < 2 && (t.tier_total ?? 0) < 2) continue;
        traits.push({ id, n: t.num_units, style: t.style ?? 0 });
      }
      traits.sort((a, b) => b.style - a.style || b.n - a.n);

      const power = (u) => (champById.get(u.id)?.cost ?? 0) * u.star;
      const carry = [...units].sort((a, b) => b.items.length - a.items.length || power(b) - power(a))[0];
      const main = traits[0]?.id ?? 'none';
      const key = `${main}|${carry.id}`;

      let c = clusters.get(key);
      if (!c) {
        c = { key, carry: carry.id, stat: new PlaceStat(), level: 0, units: new Map(), traits: new Map(), augs: new Map() };
        clusters.set(key, c);
      }
      c.stat.add(place);
      c.level += p.level ?? 0;
      for (const u of units) {
        let s = c.units.get(u.id);
        if (!s) c.units.set(u.id, (s = { n: 0, stars: [0, 0, 0, 0], itemCount: 0, items: new Map() }));
        s.n++;
        s.stars[Math.min(3, u.star)]++;
        s.itemCount += u.items.length;
        for (const it of u.items) if (isFullItem(it)) inc(s.items, it);
      }
      for (const t of traits) inc(c.traits, t.id, t.n);
      for (const a of augs) statMap(c.augs, a).add(place);
    }
  }

  const coreOf = (c) => new Set([...c.units].filter(([, s]) => s.n / c.stat.games >= 0.5).map(([id]) => id));
  const mergeInto = (a, b) => {
    a.stat.merge(b.stat);
    a.level += b.level;
    for (const [id, s] of b.units) {
      const t = a.units.get(id);
      if (!t) {
        a.units.set(id, s);
        continue;
      }
      t.n += s.n;
      t.itemCount += s.itemCount;
      s.stars.forEach((v, i) => (t.stars[i] += v));
      for (const [it, k] of s.items) inc(t.items, it, k);
    }
    for (const [id, k] of b.traits) inc(a.traits, id, k);
    for (const [id, s] of b.augs) statMap(a.augs, id).merge(s);
  };
  const merged = [];
  for (const c of [...clusters.values()].sort((a, b) => b.stat.games - a.stat.games)) {
    const core = coreOf(c);
    let best = null;
    let bestJ = 0;
    for (const t of merged) {
      const j = jaccard(core, t.core);
      const ok = (t.carry === c.carry && j >= 0.6) || j >= 0.8;
      if (ok && j > bestJ) {
        best = t;
        bestJ = j;
      }
    }
    if (best) {
      mergeInto(best, c);
      best.core = coreOf(best);
    } else {
      c.core = core;
      merged.push(c);
    }
  }

  const compBoards = boards - partialBoards;
  const minGames = o.min ?? Math.max(20, Math.ceil(compBoards * 0.003));
  const PRIOR = 4.5;
  const K = 20;
  const tierOf = (x) => (x <= 3.9 ? 'S' : x <= 4.2 ? 'A' : x <= 4.5 ? 'B' : 'C');
  const comps = [];
  for (const c of merged) {
    const g = c.stat.games;
    if (g < minGames) continue;
    const avgLevel = c.level / g;
    const smoothed = (c.stat.place + PRIOR * K) / (g + K);

    const units = [...c.units]
      .filter(([, s]) => s.n / g >= 0.5)
      .sort((a, b) => b[1].n - a[1].n)
      .slice(0, 10)
      .map(([id, s]) => {
        const star = Math.max(1, s.stars.indexOf(Math.max(...s.stars)));
        const items = [...s.items]
          .filter(([, k]) => k / s.n >= 0.15)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 3)
          .map(([it]) => it);
        return { id, star, items, _itemAvg: s.itemCount / s.n };
      });
    if (!units.length) continue;
    const flex = [...c.units]
      .filter(([, s]) => s.n / g >= 0.25 && s.n / g < 0.5)
      .sort((a, b) => b[1].n - a[1].n)
      .slice(0, 4)
      .map(([id]) => id);

    const carries = [...units].sort((a, b) => b._itemAvg - a._itemAvg).filter((u, i) => i === 0 || u._itemAvg >= 2).slice(0, 2);
    const topTraits = [...c.traits]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2)
      .map(([id]) => traitById.get(id)?.name)
      .filter(Boolean);
    const name = [topTraits.join(' '), carries.map((u) => champById.get(u.id)?.name ?? u.id).join('・')].filter(Boolean).join(' ');

    const reroll = units.find((u) => (champById.get(u.id)?.cost ?? 9) <= 3 && u.star === 3 && u._itemAvg >= 2);
    const style = reroll
      ? `${champById.get(reroll.id).cost} 費重搜`
      : avgLevel >= 8.6
        ? '速 9'
        : avgLevel >= 7.8
          ? '速 8'
          : '7 級搜牌';

    const augments = [...c.augs]
      .filter(([, s]) => s.games >= 3)
      .sort((a, b) => b[1].games - a[1].games)
      .slice(0, 6)
      .map(([id]) => id);

    comps.push({
      id: `riot-${c.key}`,
      name,
      tier: tierOf(smoothed),
      style,
      source: 'riot',
      units: units.map(({ _itemAvg, ...u }) => u),
      augments,
      flex,
      notes: `平均等級 ${avgLevel.toFixed(1)}`,
      stats: {
        games: g,
        avgPlace: r2(c.stat.avg),
        top4: r3(c.stat.top4 / g),
        win: r3(c.stat.win / g),
        playRate: r3(g / compBoards),
      },
      _score: smoothed,
    });
  }
  comps.sort((a, b) => a._score - b._score);
  comps.forEach((c) => delete c._score);

  const unitOut = {};
  for (const [id, us] of [...unitStats].sort((a, b) => b[1].stat.games - a[1].stat.games)) {
    const s = us.stat;
    unitOut[id] = {
      games: s.games,
      avgPlace: r2(s.avg),
      top4: r3(s.top4 / s.games),
      items: [...us.items]
        .filter(([, it]) => it.games >= Math.max(3, s.games * 0.03))
        .sort((a, b) => b[1].games - a[1].games)
        .slice(0, 8)
        .map(([item, it]) => ({ id: item, games: it.games, avgPlace: r2(it.avg) })),
    };
  }
  const augOut = {};
  for (const [id, s] of [...augStats].sort((a, b) => b[1].games - a[1].games)) {
    augOut[id] = { games: s.games, avgPlace: r2(s.avg), top4: r3(s.top4 / s.games) };
  }

  return {
    result: {
      setNumber: set.setNumber,
      patch: patch ?? (patchList.length ? `${patchList[0]}–${patchList.at(-1)}` : ''),
      dateFrom: times.length ? new Date(Math.min(...times)).toISOString() : undefined,
      dateTo: times.length ? new Date(Math.max(...times)).toISOString() : undefined,
      matches: pool.length,
      boards,
      partialBoards,
      minGames,
      comps,
      unitStats: unitOut,
      augmentStats: augOut,
    },
    info: {
      patches: Object.fromEntries(patchList.map((p) => [p, patches.get(p)])),
      otherSet,
      notes,
      unmapped: [...unmapped].sort((a, b) => b[1] - a[1]),
    },
  };
}
