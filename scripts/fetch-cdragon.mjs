import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, arr) => {
    if (a.startsWith('--')) acc.push([a.slice(2), arr[i + 1]]);
    return acc;
  }, []),
);
const LOCALE = args.locale ?? 'zh_tw';
const CDRAGON = 'https://raw.communitydragon.org/latest';

function assetUrl(p) {
  if (!p || p === 'None') return '';
  return `${CDRAGON}/game/${p.toLowerCase().replace(/\.(tex|dds)$/, '.png')}`;
}

const SCALE_LABEL = {
  scaleAP: '魔攻', scaleAD: '物攻', scaleAS: '攻速', scaleHealth: '生命', scaleArmor: '護甲',
  scaleMR: '魔防', scaleMana: '魔力', scaleManaRegen: '魔力回復', scaleDR: '續戰力',
  scaleCrit: '暴擊', scaleCritMult: '暴擊傷害', scaleSV: '全能吸血', scaleDA: '傷害增幅',
  scaleRange: '射程', scaleGold: '金幣', scaleHeal: '治療', scaleShield: '護盾',
};

function fmtNum(v) {
  if (typeof v !== 'number' || Number.isNaN(v)) return '?';
  const r = Math.round(v * 100) / 100;
  return String(r);
}

function fillVars(text, lookup) {
  return text.replace(/@([^@]+)@/g, (_, expr) => {
    const m = expr.match(/^([\w.{}:]+?)(?:\*([\d.]+))?$/);
    if (!m) return '?';
    const v = lookup(m[1]);
    if (v === undefined) return '?';
    if (typeof v === 'string') return v;
    return fmtNum(m[2] ? v * Number(m[2]) : v);
  });
}

function cleanText(text) {
  if (!text) return '';
  return text
    .replace(/%i:(\w+)%/g, (_, k) => (SCALE_LABEL[k] ? `(${SCALE_LABEL[k]})` : ''))
    .replace(/\r?\\n|\r?\n/g, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?row>/gi, '\n')
    .replace(/<tftitemrules>[\s\S]*?<\/tftitemrules>/gi, (s) => s.replace(/<[^>]+>/g, ''))
    .replace(/<[^>]+>/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
}

function fnv1a(str) {
  let h = 0x811c9dc5;
  for (const ch of Buffer.from(str.toLowerCase(), 'utf8')) {
    h ^= ch;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

function caseInsensitiveMap(obj) {
  const m = new Map();
  for (const [k, v] of Object.entries(obj ?? {})) m.set(k.toLowerCase(), v);
  return (k) => m.get(k.toLowerCase()) ?? m.get(`{${fnv1a(k)}}`);
}

function traitDesc(t) {
  const effects = t.effects ?? [];
  let rowIdx = 0;
  const withRows = (t.desc ?? '').replace(/<row>([\s\S]*?)<\/row>/g, (_, inner) => {
    const e = effects[rowIdx++] ?? effects[effects.length - 1] ?? {};
    const get = caseInsensitiveMap(e.variables);
    return '<row>' + fillVars(inner, (k) => (k === 'MinUnits' ? e.minUnits : get(k))) + '</row>';
  });
  const first = effects[0] ?? {};
  const getFirst = caseInsensitiveMap(first.variables);
  return cleanText(fillVars(withRows, (k) => (k === 'MinUnits' ? first.minUnits : getFirst(k))));
}

function abilityDesc(ab) {
  const vars = new Map((ab.variables ?? []).map((v) => [v.name.toLowerCase(), v.value]));
  const txt = fillVars(ab.desc ?? '', (k) => {
    const arr = vars.get(k.toLowerCase()) ?? vars.get(`{${fnv1a(k)}}`);
    if (!arr) return undefined;
    const s = [arr[1], arr[2], arr[3]].filter((x) => x !== undefined);
    const uniq = new Set(s.map(fmtNum));
    return uniq.size === 1 ? fmtNum(s[0]) : s.map(fmtNum).join('/');
  });
  return cleanText(txt);
}

function itemDesc(it) {
  const get = caseInsensitiveMap(it.effects);
  return cleanText(fillVars(it.desc ?? '', get));
}

function augmentTier(a) {
  const icon = (a.icon ?? '').toLowerCase();
  let m = icon.match(/missing-t(\d)/);
  if (m) return Number(m[1]);
  m = icon.match(/[_-](i{1,3})(?:[_-][a-z0-9]*)?\.tex$/);
  if (m) return m[1].length;
  m = icon.match(/(\d)(?:_[a-z]+)?\.tex$/);
  if (m && Number(m[1]) >= 1 && Number(m[1]) <= 3) return Number(m[1]);
  const name = a.name ?? '';
  if (/III$|\+\+$/.test(name)) return 3;
  if (/II$|\+$/.test(name)) return 2;
  return 0;
}

async function loadRaw() {
  if (args.file) return JSON.parse(await fs.readFile(args.file, 'utf8'));
  const url = `${CDRAGON}/cdragon/tft/${LOCALE}.json`;
  console.log(`下載 ${url} ...`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`下載失敗：HTTP ${res.status}`);
  return res.json();
}

const raw = await loadRaw();
const standardSets = raw.setData.filter((s) => /^TFTSet\d+$/.test(s.mutator));
const setNumber = args.set ? Number(args.set) : Math.max(...standardSets.map((s) => s.number));
const sd = standardSets.find((s) => s.number === setNumber);
if (!sd) throw new Error(`找不到賽季 ${setNumber}，可用：${standardSets.map((s) => s.number).join(', ')}`);
console.log(`使用賽季 ${setNumber}（${sd.mutator}）`);

const itemsById = new Map(raw.items.map((i) => [i.apiName, i]));
const traitByName = new Map(sd.traits.map((t) => [t.name, t.apiName]));

const traits = sd.traits
  .filter((t) => (t.effects ?? []).some((e) => e.minUnits != null))
  .map((t) => ({
    id: t.apiName,
    name: t.name,
    icon: assetUrl(t.icon),
    desc: traitDesc(t),
    breakpoints: t.effects
      .filter((e) => e.minUnits != null)
      .map((e) => ({ min: e.minUnits, max: e.maxUnits, style: e.style })),
  }));

const champions = sd.champions
  .filter((c) => c.traits?.length && c.cost >= 1 && c.cost <= 5)
  .map((c) => ({
    id: c.apiName,
    name: c.name,
    cost: c.cost,
    traits: c.traits.map((n) => traitByName.get(n)).filter(Boolean),
    icon: assetUrl(c.tileIcon),
    splash: assetUrl(c.squareIcon),
    role: c.role ?? null,
    variant: /[（(]/.test(c.name),
    stats: {
      hp: c.stats.hp, armor: c.stats.armor, mr: c.stats.magicResist, ad: c.stats.damage,
      as: Math.round(c.stats.attackSpeed * 100) / 100, mana: c.stats.mana,
      initialMana: c.stats.initialMana, range: c.stats.range,
    },
    ability: { name: c.ability?.name ?? '', desc: abilityDesc(c.ability ?? {}), icon: assetUrl(c.ability?.icon) },
  }))
  .sort((a, b) => a.cost - b.cost || a.name.localeCompare(b.name, 'zh-Hant'));

const descByIcon = new Map();
for (const it of raw.items) {
  if (it.desc && it.icon && it.apiName.startsWith('TFT_Item_') && !/Corrupted/.test(it.apiName)) {
    if (!descByIcon.has(it.icon)) descByIcon.set(it.icon, it);
  }
}
const setItemIds = new Set(sd.items);
const isComponent = (it) => !/Assist/.test(it.apiName) && (/Component_/.test(it.apiName) || (it.tags ?? []).includes('component'));

function emblemTrait(it) {
  const fromField = [...(it.incompatibleTraits ?? []), ...(it.associatedTraits ?? [])]
    .find((t) => traits.some((x) => x.id === t));
  if (fromField) return fromField;
  const key = it.apiName.split('Emblem')[1]?.toLowerCase();
  if (!key) return null;
  const t = traits.find((x) => x.id.toLowerCase().replace(/\d+/g, '').endsWith(key.replace(/\d+/g, '')));
  return t?.id ?? null;
}

const items = [];
for (const id of setItemIds) {
  const it = itemsById.get(id);
  if (!it || !it.name || it.name.startsWith('tft_item_name')) continue;
  let category = null;
  if (isComponent(it)) category = 'component';
  else if (/Emblem/i.test(it.apiName)) category = 'emblem';
  else if (/Radiant$/.test(it.apiName)) category = 'radiant';
  else if (/Artifact/i.test(it.apiName)) category = 'artifact';
  else if ((it.composition ?? []).length === 2) category = 'completed';
  if (!category) continue;
  let desc = itemDesc(it);
  if (!desc) {
    const alt = descByIcon.get(it.icon);
    if (alt) desc = itemDesc(alt);
  }
  items.push({
    id: it.apiName,
    name: it.name,
    icon: assetUrl(it.icon),
    desc,
    category,
    from: (it.composition ?? []).length === 2 ? it.composition : undefined,
    trait: category === 'emblem' ? emblemTrait(it) : undefined,
    unique: !!it.unique,
  });
}
const champPrefix = (() => {
  const counts = new Map();
  for (const c of champions) {
    const p = c.id.split('_')[0] + '_';
    counts.set(p, (counts.get(p) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'TFT';
})();
const byKey = new Map();
for (const it of items) {
  const key = `${it.category}|${it.name}`;
  const prev = byKey.get(key);
  const score = (x) => (x.id.startsWith(champPrefix) ? 2 : 0) + (x.desc ? 1 : 0);
  if (!prev || score(it) > score(prev)) byKey.set(key, it);
}
items.length = 0;
items.push(...byKey.values());
const componentIds = new Set(items.filter((i) => i.category === 'component').map((i) => i.id));
for (let i = items.length - 1; i >= 0; i--) {
  const it = items[i];
  if (it.category === 'completed' && !it.from.every((f) => componentIds.has(f))) items.splice(i, 1);
}
items.sort((a, b) => a.category.localeCompare(b.category) || a.id.localeCompare(b.id));

const augments = sd.augments
  .map((id) => itemsById.get(id))
  .filter((a) => a && a.name && !a.name.startsWith('tft_'))
  .map((a) => ({
    id: a.apiName,
    name: a.name,
    icon: assetUrl(a.icon),
    desc: itemDesc(a),
    tier: augmentTier(a),
    traits: (a.associatedTraits ?? []).filter((t) => traits.some((x) => x.id === t)),
  }));
const seen = new Set();
const uniqAugments = augments.filter((a) => (seen.has(a.name) ? false : (seen.add(a.name), true)));

const out = {
  setNumber,
  mutator: sd.mutator,
  locale: LOCALE,
  source: 'cdragon',
  fetchedAt: new Date().toISOString(),
  champions,
  traits,
  items,
  augments: uniqAugments,
};
const outPath = path.join(ROOT, 'public', 'data', 'set.json');
await fs.mkdir(path.dirname(outPath), { recursive: true });
await fs.writeFile(outPath, JSON.stringify(out));
console.log(
  `完成：英雄 ${champions.length}、羈絆 ${traits.length}、裝備 ${items.length}、強化符文 ${uniqAugments.length} → ${path.relative(ROOT, outPath)}`,
);
