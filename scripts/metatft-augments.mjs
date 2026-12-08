import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = process.env.TFT_CACHE_DIR ? path.resolve(process.env.TFT_CACHE_DIR) : path.join(ROOT, 'scripts', '.cache');
const API = process.env.METATFT_API_BASE ?? 'https://api-hc.metatft.com';
const QUEUE = '1100';
const RANK_ORDER = ['IRON', 'BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'EMERALD', 'DIAMOND', 'MASTER', 'GRANDMASTER', 'CHALLENGER'];
const RANK_NAME = { GOLD: '黃金', PLATINUM: '白金', EMERALD: '翡翠', DIAMOND: '鑽石', MASTER: '大師', GRANDMASTER: '宗師', CHALLENGER: '菁英' };
const STAGE = { 1: '2-1', 2: '3-2', 3: '4-2' };
const TIERS = ['S', 'A', 'B', 'C', 'D'];

function parseArgs(argv) {
  const o = { rank: 'PLATINUM', days: 3, delay: 1500 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const v = () => argv[++i];
    if (a === '--rank') o.rank = String(v()).toUpperCase().replace(/\+$/, '');
    else if (a === '--days') o.days = Number(v());
    else if (a === '--delay') o.delay = Number(v());
    else if (a === '--out') o.out = path.resolve(v());
    else if (a === '-h' || a === '--help') o.help = true;
    else {
      console.error(`不認得的參數：${a}（用 --help 看說明）`);
      process.exit(1);
    }
  }
  return o;
}

const o = parseArgs(process.argv.slice(2));
if (o.help) {
  console.log(`用法：node scripts/metatft-augments.mjs [--rank PLATINUM] [--days 3] [--delay 1500] [--out 檔案]
  --rank   最低牌位，統計這個牌位以上（預設 PLATINUM，即白金+）
  --days   最近幾天（1–7，預設 3）
  --delay  每次請求間隔毫秒（預設 1500，請不要調太低）
  --out    輸出檔（預設 public/data/augment-stats.json）`);
  process.exit(0);
}
const rankIdx = RANK_ORDER.indexOf(o.rank);
if (rankIdx < 0) {
  console.error(`--rank 必須是 ${RANK_ORDER.join('/')} 其中之一`);
  process.exit(1);
}
if (!(o.days >= 1 && o.days <= 7)) {
  console.error('--days 必須是 1–7');
  process.exit(1);
}
const ranks = RANK_ORDER.slice(rankIdx);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rawDir = path.join(CACHE, 'metatft');
fs.mkdirSync(rawDir, { recursive: true });

async function get(pathname, params, saveAs) {
  const url = `${API}${pathname}?${new URLSearchParams(params)}`;
  for (let attempt = 1; ; attempt++) {
    try {
      const r = await fetch(url, {
        headers: { Accept: 'application/json', 'User-Agent': 'tft-toolkit/0.1 (personal, non-commercial)' },
        signal: AbortSignal.timeout(30_000),
      });
      if (r.status === 429 || r.status >= 500) throw new Error(`HTTP ${r.status}`);
      if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}：${url}`), { fatal: true });
      const j = await r.json();
      if (saveAs) fs.writeFileSync(path.join(rawDir, saveAs), JSON.stringify(j));
      return j;
    } catch (e) {
      if (e.fatal || attempt >= 4) throw e;
      const wait = 5000 * attempt;
      console.log(`  ${e.message}，${wait / 1000} 秒後重試…`);
      await sleep(wait);
    }
  }
}

const addPlaces = (a, b) => a.map((v, i) => v + (Number(b?.[i]) || 0));

const set = JSON.parse(fs.readFileSync(path.join(ROOT, 'public', 'data', 'set.json'), 'utf8'));
let aliases = {};
try {
  aliases = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts', 'overrides', `set${set.setNumber}.json`), 'utf8')).aliases ?? {};
} catch {
}
const augById = new Map(set.augments.map((a) => [a.id, a]));
const loose = (id) => String(id).replace(/^(DA|TFT\d*)_(\d+_)?(Augment_)?/i, '').replace(/_/g, '').toLowerCase();
const augByLoose = new Map();
for (const a of set.augments) if (!augByLoose.has(loose(a.id))) augByLoose.set(loose(a.id), a.id);
const unknown = new Map();

function resolveAug(raw) {
  const id = String(raw);
  if (augById.has(id)) return id;
  const a = aliases[id];
  if (a && augById.has(a)) return a;
  const l = augByLoose.get(loose(id));
  if (l) return l;
  unknown.set(id, (unknown.get(id) ?? 0) + 1);
  return null;
}

const started = Date.now();
console.log(`MetaTFT 強化符文：${RANK_NAME[o.rank] ?? o.rank}+、最近 ${o.days} 天`);
const statQuery = {
  formatnoarray: 'true',
  compact: 'true',
  queue: QUEUE,
  patch: 'current',
  days: String(o.days),
  rank: ranks.join(','),
  permit_filter_adjustment: 'true',
};

let byStage = null;
try {
  byStage = await get('/tft-explorer-api/augments_by_stage', statQuery, 'augments_by_stage.json');
} catch (e) {
  console.log(`名次統計失敗（${e.message}）`);
}
let patch = byStage?.resolved_patch ? `${byStage.resolved_patch.patch}${byStage.resolved_patch.b_patch_version ?? ''}` : '';

const overall = new Map();
const stageTotal = {};
let nullRows = 0;
for (const row of byStage?.data ?? []) {
  const [idx, name] = Array.isArray(row.augment) ? row.augment : [null, row.augment];
  const stage = STAGE[idx];
  const p = (row.placement_count ?? []).slice(0, 8);
  if (!stage || p.length < 8) continue;
  stageTotal[stage] = addPlaces(stageTotal[stage] ?? Array(8).fill(0), p);
  if (name == null || name === '') {
    nullRows++;
    continue;
  }
  const id = resolveAug(name);
  if (!id) continue;
  overall.set(id, addPlaces(overall.get(id) ?? Array(8).fill(0), p));
}
const sum = (p) => (p ?? []).reduce((a, b) => a + b, 0);
const total = Math.max(0, ...Object.values(stageTotal).map(sum));
const hasStats = overall.size > 0;
if (byStage && !hasStats) {
  console.log(`⚠️ MetaTFT 沒有這個版本的強化符文名次資料（${total.toLocaleString()} 個盤面的強化符文全是空值，可能是 Riot 對戰 API 沒提供），只抓評級與陣容推薦。`);
}

let tierList = null;
const metaTier = new Map();
try {
  await sleep(o.delay);
  const t = await get('/tft-stat-api/augments_tiers', {}, 'augments_tiers.json');
  const setNum = Number(String(t.tier_list_set ?? t.tft_set ?? '').match(/\d+/)?.[0]);
  if (Number.isFinite(setNum) && setNum !== set.setNumber) {
    console.log(`⚠️ MetaTFT 評級是第 ${setNum} 季，set.json 是第 ${set.setNumber} 季，略過評級。`);
  } else {
    for (const row of t.content?.content?.tierList ?? []) {
      if (!TIERS.includes(row.label)) continue;
      for (const c of row.content ?? []) {
        if (c.type && c.type !== 'augment') continue;
        const id = resolveAug(c.id);
        if (id && !metaTier.has(id)) metaTier.set(id, row.label);
      }
    }
    if (metaTier.size) tierList = { author: t.content?.author?.gameName ?? 'MetaTFT', updatedAt: t.content?.updated_at ?? t.updated ?? null };
  }
} catch (e) {
  console.log(`評級失敗（${e.message}）`);
}

const compAugments = {};
try {
  await sleep(o.delay);
  const info = await get('/tft-comps-api/latest_cluster_id', {});
  const clusterId = info?.cluster_id;
  await sleep(o.delay);
  const ct = await get('/tft-comps-api/comp_augment_tiers', clusterId ? { cluster_id: String(clusterId) } : {}, 'comp_augment_tiers.json');
  for (const [cluster, v] of Object.entries(ct.results ?? {})) {
    const ids = [...(v.augments ?? [])]
      .sort((a, b) => TIERS.indexOf(a.tier) - TIERS.indexOf(b.tier))
      .map((a) => resolveAug(a.id))
      .filter(Boolean);
    if (ids.length) compAugments[`metatft-${cluster}`] = [...new Set(ids)];
  }
} catch (e) {
  console.log(`陣容推薦失敗（${e.message}）`);
}

const ids = new Set([...overall.keys(), ...metaTier.keys()]);
const augments = [...ids].map((id) => (metaTier.has(id) ? { id, metaTier: metaTier.get(id) } : { id }));
augments.sort((a, b) => TIERS.indexOf(a.metaTier ?? 'Z') - TIERS.indexOf(b.metaTier ?? 'Z') || a.id.localeCompare(b.id));

if (!augments.length) {
  console.error('沒有抓到任何強化符文資料，保留原本的資料檔。');
  process.exit(1);
}

const out = {
  fetchedAt: new Date().toISOString(),
  setNumber: set.setNumber,
  patch,
  rank: `${RANK_NAME[o.rank] ?? o.rank}+`,
  days: o.days,
  ...(tierList ? { tierList } : {}),
  augments,
  ...(Object.keys(compAugments).length ? { compAugments } : {}),
};
const outPath = o.out ?? path.join(ROOT, 'public', 'data', 'augment-stats.json');
fs.writeFileSync(outPath, JSON.stringify(out));
console.log(
  `\n已寫入 ${path.relative(ROOT, outPath)}：${augments.length} 個強化符文` +
    `（評級 ${metaTier.size} 個；陣容推薦 ${Object.keys(compAugments).length} 個陣容）` +
    `${patch ? `，${patch} 版` : ''}，耗時 ${((Date.now() - started) / 1000).toFixed(1)} 秒`,
);
if (nullRows && hasStats) console.log(`有 ${nullRows} 列沒有強化符文名稱（已略過）。`);
if (unknown.size) {
  console.log(`對不到 set.json 的強化符文 ID（已略過）：${[...unknown].map(([k, n]) => `${k}×${n}`).join('、')}`);
}
