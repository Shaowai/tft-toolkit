import { spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyMetaTftText, loadMetaTftText } from './metatft-text.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = path.join(ROOT, 'scripts', '.cache');
const argv = process.argv.slice(2);
const arg = (k) => (argv.includes(`--${k}`) ? argv[argv.indexOf(`--${k}`) + 1] : undefined);
const FORCE_DD = argv.includes('--force-ddragon');
const DD = 'https://ddragon.leagueoflegends.com';
const CDRAGON = 'https://raw.communitydragon.org/latest';

async function getJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
  return res.json();
}

const [ddVer] = await getJson(`${DD}/api/versions.json`);
const ddUrl = (f) => `${DD}/cdn/${ddVer}/data/zh_TW/${f}.json`;
console.log(`Data Dragon 版本 ${ddVer}`);
const [ddChamp, ddTrait, ddItem, ddAug] = await Promise.all(
  ['tft-champion', 'tft-trait', 'tft-item', 'tft-augments'].map((f) => getJson(ddUrl(f)).then((d) => Object.values(d.data))),
);

const counts = new Map();
for (const c of ddChamp) {
  const m = c.id.match(/(?:^|_|[A-Za-z])(\d{2})(?:_|$)/);
  if (m) counts.set(Number(m[1]), (counts.get(Number(m[1])) ?? 0) + 1);
}
const setNumber = Number(arg('set')) || [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
console.log(`目前正式服賽季：第 ${setNumber} 季`);
const prefixCount = new Map();
for (const c of ddChamp) prefixCount.set(c.id.split('_')[0], (prefixCount.get(c.id.split('_')[0]) ?? 0) + 1);
const prefix = [...prefixCount].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'TFT';

await fs.mkdir(CACHE, { recursive: true });
const cdFile = path.join(CACHE, 'cdragon-zh_tw.json');
console.log('下載 CommunityDragon 資料…');
const cdRes = await fetch(`${CDRAGON}/cdragon/tft/zh_tw.json`);
if (!cdRes.ok) throw new Error(`CommunityDragon HTTP ${cdRes.status}`);
await fs.writeFile(cdFile, Buffer.from(await cdRes.arrayBuffer()));
const cd = JSON.parse(await fs.readFile(cdFile, 'utf8'));
const cdHasSet = cd.setData.some((s) => s.mutator === `TFTSet${setNumber}`);

if (cdHasSet && !FORCE_DD) {
  console.log(`CommunityDragon 已有第 ${setNumber} 季，使用完整資料。`);
  const r = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'fetch-cdragon.mjs'), '--file', cdFile, '--set', String(setNumber)], { stdio: 'inherit' });
  process.exit(r.status ?? 1);
}

console.log(`CommunityDragon 尚無第 ${setNumber} 季，改用 Data Dragon ＋ 補充檔。`);
const overridePath = path.join(ROOT, 'scripts', 'overrides', `set${setNumber}.json`);
let ov;
try {
  ov = JSON.parse(await fs.readFile(overridePath, 'utf8'));
} catch {
  console.error(`找不到 ${path.relative(ROOT, overridePath)}：沒有英雄羈絆資料，組隊模擬器將無法計算羈絆。請參考 set19.json 的格式建立。`);
  ov = { traits: {}, champions: {} };
}

const img = (group, file) => (file ? `${DD}/cdn/${ddVer}/img/${group}/${file}` : '');
const cdAsset = (p) => (p ? `${CDRAGON}/game/${p.toLowerCase().replace(/\.(tex|dds)$/, '.png')}` : '');

const baseName = (id) => id.replace(/^(DA_|TFT\d*_)/, '').replace(/\d+/g, '').replace(/_?(AD|AP|Base)$/i, '').replace(/_/g, '').toLowerCase();
const cdChampByBase = new Map();
for (const s of [...cd.setData].sort((a, b) => a.number - b.number)) {
  for (const c of s.champions) if (c.stats) cdChampByBase.set(baseName(c.apiName), c);
}
const cdItem = new Map(cd.items.map((i) => [i.apiName, i]));
const cdDescByIcon = new Map();
for (const it of cd.items) {
  if (it.desc && it.icon && it.apiName.startsWith('TFT_Item_') && !/Corrupted/.test(it.apiName) && !cdDescByIcon.has(it.icon)) cdDescByIcon.set(it.icon, it);
}

function fnv1a(str) {
  let h = 0x811c9dc5;
  for (const ch of Buffer.from(str.toLowerCase(), 'utf8')) {
    h ^= ch;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}
function cdItemDesc(it) {
  if (!it?.desc) return '';
  const eff = new Map(Object.entries(it.effects ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
  return it.desc
    .replace(/@([^@]+)@/g, (_, e) => {
      const m = e.match(/^([\w.{}:]+?)(?:\*([\d.]+))?$/);
      const v = m && (eff.get(m[1].toLowerCase()) ?? eff.get(`{${fnv1a(m[1])}}`));
      return typeof v === 'number' ? String(Math.round(v * (m[2] ? Number(m[2]) : 1) * 100) / 100) : '?';
    })
    .replace(/%i:\w+%/g, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/\{\{[^}]*\}\}/g, '')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
}
const cleanDd = (s) => (s ?? '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/@[^@]+@/g, '?').trim();

const traits = ddTrait
  .filter((t) => ov.traits[t.id]?.breakpoints?.length)
  .map((t) => {
    const bps = ov.traits[t.id].breakpoints;
    const isUnique = bps.length === 1 && bps[0] === 1;
    const n = bps.length;
    const styles = isUnique
      ? [4]
      : bps.map((_, i) => {
          if (n === 1) return 5;
          if (i === n - 1) return n >= 4 ? 6 : 5;
          return [1, 3, 5][Math.floor((i * 3) / (n - 1))];
        });
    return {
      id: t.id,
      name: t.name,
      icon: img('tft-trait', t.image?.full),
      desc: ov.traits[t.id].desc ?? '',
      breakpoints: bps.map((min, i) => ({ min, max: (bps[i + 1] ?? 25001) - 1, style: styles[i] })),
    };
  });
const traitIds = new Set(traits.map((t) => t.id));

const champions = ddChamp
  .map((c) => {
    const ref = cdChampByBase.get(baseName(c.id));
    return {
      id: c.id,
      name: c.name,
      cost: c.cost,
      traits: (ov.champions[c.id] ?? []).filter((t) => traitIds.has(t)),
      icon: img('tft-champion', c.image?.icon ?? c.image?.full),
      splash: img('tft-champion', c.image?.full),
      role: null,
      variant: false,
      stats: { hp: 0, armor: 0, mr: 0, ad: 0, as: 0, mana: 0, initialMana: 0, range: ref?.stats?.range ?? 1 },
      ability: { name: '', desc: '', icon: '' },
    };
  })
  .sort((a, b) => a.cost - b.cost || a.name.localeCompare(b.name, 'zh-Hant'));

const nameCount = new Map();
champions.forEach((c) => nameCount.set(c.name, (nameCount.get(c.name) ?? 0) + 1));
const traitName = new Map(traits.map((t) => [t.id, t.name]));
for (const c of champions) {
  if (nameCount.get(c.name) > 1) c.name = `${c.name}（${traitName.get(c.traits[0]) ?? c.id}）`;
}

const items = [];
for (const it of ddItem) {
  const id = it.id;
  const ref = cdItem.get(id);
  let category = null;
  let trait;
  if (/Component_/.test(id)) category = 'component';
  else if (/Emblem/.test(id)) {
    category = 'emblem';
    const key = id.replace(/_Emblem$/, '').toLowerCase();
    const byName = it.name?.replace(/徽章$/, '');
    trait = [...traitIds].find((t) => t.toLowerCase() === key) ?? traits.find((t) => t.name === byName)?.id ?? null;
  } else if (/Radiant/.test(id)) category = 'radiant';
  else if (/Artifact/i.test(id)) category = 'artifact';
  else if ((ref?.composition ?? []).length === 2) category = 'completed';
  else if (id.startsWith(`${prefix}_`) && it.name && it.image?.full) category = 'special';
  if (!category) continue;
  items.push({
    id,
    name: it.name,
    icon: img('tft-item', it.image?.full) || cdAsset(ref?.icon),
    desc: cdItemDesc(ref) || cdItemDesc(cdDescByIcon.get(ref?.icon)),
    category,
    from: category === 'completed' ? ref.composition : undefined,
    trait,
    unique: !!ref?.unique,
  });
}
const componentIds = new Set(items.filter((i) => i.category === 'component').map((i) => i.id));
const finalItems = items
  .filter((i) => i.category !== 'completed' || i.from.every((f) => componentIds.has(f)))
  .sort((a, b) => a.category.localeCompare(b.category) || a.id.localeCompare(b.id));

function augTier(a) {
  const ref = cdItem.get(a.id);
  const icon = (ref?.icon ?? '').toLowerCase();
  let m = icon.match(/missing-t(\d)/) ?? icon.match(/[_-](i{1,3})(?:[_-][a-z0-9]*)?\.tex$/);
  if (m) return /^\d$/.test(m[1]) ? Number(m[1]) : m[1].length;
  if (/III$|\+\+$/.test(a.name)) return 3;
  if (/II$|\+$/.test(a.name)) return 2;
  return 0;
}
const seen = new Set();
const augments = ddAug
  .filter((a) => a.name && !seen.has(a.name) && seen.add(a.name))
  .map((a) => ({
    id: a.id,
    name: a.name,
    icon: img('tft-augment', a.image?.full),
    desc: cleanDd(a.description),
    tier: augTier(a),
    traits: [...traitIds].filter((t) => a.id.includes(t.replace(/^DA_/, '').replace(/19$/, '').replace(/_UniqueTrait$/, ''))).slice(0, 1),
  }));

console.log('下載 MetaTFT 繁中遊戲文字（羈絆效果、技能、數值）…');
const mtText = await loadMetaTftText(setNumber, CACHE);
const filled = applyMetaTftText(mtText, traits, champions, finalItems);
if (mtText) console.log(`已補上 ${filled.traits} 個羈絆效果、${filled.champions} 名英雄的技能與數值、${filled.items} 件裝備說明。`);

const out = {
  setNumber,
  mutator: `TFTSet${setNumber}`,
  locale: 'zh_tw',
  fetchedAt: new Date().toISOString(),
  source: 'ddragon',
  sourceNote: ov.note ?? '',
  champions,
  traits,
  items: finalItems,
  augments,
};
const outPath = path.join(ROOT, 'public', 'data', 'set.json');
await fs.writeFile(outPath, JSON.stringify(out));
const noTraits = champions.filter((c) => !c.traits.length).map((c) => c.name);
console.log(`完成：英雄 ${champions.length}、羈絆 ${traits.length}、裝備 ${finalItems.length}、強化符文 ${augments.length} → ${path.relative(ROOT, outPath)}`);
if (noTraits.length) console.log(`注意：${noTraits.length} 名英雄沒有羈絆資料：${noTraits.join('、')}`);
