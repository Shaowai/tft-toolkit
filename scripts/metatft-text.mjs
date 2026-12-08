import fs from 'node:fs/promises';
import path from 'node:path';

const LOOKUP = (set) => `https://data.metatft.com/lookups/TFTSet${set}_latest_zh_tw.json`;

export async function loadMetaTftText(setNumber, cacheDir) {
  const file = path.join(cacheDir, `metatft-lookup-set${setNumber}-zh_tw.json`);
  try {
    const r = await fetch(LOOKUP(setNumber), {
      headers: { 'User-Agent': 'tft-toolkit/0.1 (personal, non-commercial)' },
      signal: AbortSignal.timeout(60_000),
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const text = await r.text();
    const j = JSON.parse(text);
    await fs.writeFile(file, text);
    return j;
  } catch (e) {
    try {
      const j = JSON.parse(await fs.readFile(file, 'utf8'));
      console.log(`MetaTFT 文字資料下載失敗（${e.message}），改用快取。`);
      return j;
    } catch {
      console.log(`MetaTFT 文字資料下載失敗（${e.message}），羈絆效果與技能會留白。`);
      return null;
    }
  }
}

const round = (v) => Math.round(v * 100) / 100;
const ICON_LABEL = {
  ap: '魔攻', ad: '物攻', as: '攻速', armor: '護甲', mr: '魔防', health: '生命', damageamp: '傷害增幅',
  dura: '韌性', omnivamp: '全能吸血', manaregen: '魔力回復', critchance: '暴擊率', critdmg: '暴擊傷害', shield: '護盾',
};
const iconLabel = (a) => {
  const icons = a.match(/icon="([^"]+)"/)?.[1];
  if (!icons) return '';
  return icons.split(',').map((x) => ICON_LABEL[x.trim().replace(/^icon\./i, '').toLowerCase()]).filter(Boolean).join('、');
};
const isPercent = (a) => /format="p(ercent)?"/i.test(a);
const fmt = (v, percent) => (percent ? `${round(v * 100)}%` : String(round(v)));
const joinVals = (vals, percent) => {
  const s = vals.map((v) => fmt(v, percent));
  return s.every((x) => x === s[0]) ? s[0] : s.join('/');
};

function curveAt(points, key) {
  let v = null;
  for (const [k, val] of points) if (k <= key) v = val;
  return v ?? points[0]?.[1] ?? null;
}

export function renderText(raw, { curves = {}, attrs = {}, levels = [1, 2, 3] } = {}) {
  if (!raw) return '';
  let s = String(raw).replace(/\{[^{}]*\}/g, '');
  s = s.replace(/<TFTCurveTable\b([^>]*?)\/?>/g, (_, a) => {
    const row = a.match(/row="([^"]+)"/)?.[1];
    const col = a.match(/column="(\d+)"/)?.[1];
    const percent = isPercent(a);
    const label = iconLabel(a);
    const points = row && curves[row];
    if (!points?.length) return '?';
    if (col != null) {
      const v = curveAt(points, Number(col));
      return v == null ? '?' : fmt(v, percent) + label;
    }
    return joinVals(levels.map((l) => curveAt(points, l)).filter((v) => v != null), percent) + label;
  });
  s = s.replace(/<TFTAttribute\b([^>]*?)\/?>/g, (_, a) => {
    const id = a.match(/attributeID="([^"]+)"/)?.[1];
    const vals = id && attrs[id];
    return Array.isArray(vals) && vals.length ? joinVals(vals.slice(0, 3), isPercent(a)) : '';
  });
  return s
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/\s*<img\s+id="([^"]+)"[^>]*>/gi, (_, id) => iconLabel(`icon="${id}"`))
    .replace(/<img[^>]*>/gi, '')
    .replace(new RegExp(`(${Object.values(ICON_LABEL).join('|')})\\1`, 'g'), '$1')
    .replace(/<\/?[A-Za-z][^>]*>|<\/>/g, '')
    .replace(/\r/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[^\n：:]{0,12}[：:]\s*(?=\n|$)/g, '') 
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function itemText(m) {
  const curves = { ...(m.curveTable ?? {}), ...(m.curveValues ?? {}), ...Object.fromEntries(Object.entries(m.effects ?? {}).map(([k, v]) => [k, [[1, v]]])) };
  const stat = renderText(m.statLine, { curves, levels: [1] }).replace(/\s+/g, '、');
  const desc = renderText(m.desc, { curves, levels: [1] });
  return [stat, desc].filter(Boolean).join('\n');
}

export function applyMetaTftText(mt, traits, champions, items = []) {
  if (!mt) return { traits: 0, champions: 0, items: 0 };
  const mtTraits = new Map((mt.traits ?? []).map((t) => [t.apiName, t]));
  const mtUnits = new Map((mt.units ?? []).map((u) => [u.apiName, u]));
  let nt = 0;
  let nc = 0;

  for (const t of traits) {
    const m = mtTraits.get(t.id);
    if (!m) continue;
    const curves = { ...(m.curveTable ?? {}), ...(m.curveValues ?? {}) };
    const levels = (m.effects ?? []).map((_, i) => i + 1);
    if (!t.desc) t.desc = renderText(m.desc, { curves, levels: levels.length ? levels : [1] });
    for (const bp of t.breakpoints) {
      const e = (m.effects ?? []).find((x) => x.minUnits === bp.min);
      if (e?.desc && !bp.desc) bp.desc = renderText(e.desc, { curves }).replace(/^\(\d+\)\s*/, '');
    }
    nt++;
  }

  for (const c of champions) {
    const u = mtUnits.get(c.id);
    if (!u) continue;
    const st = u.stats ?? {};
    if (!c.stats.hp && st.hp) {
      c.stats = {
        hp: st.hp,
        armor: st.armor ?? 0,
        mr: st.magicResist ?? 0,
        ad: st.damage ?? 0,
        as: st.attackSpeed ?? 0,
        mana: st.mana ?? 0,
        initialMana: st.initialMana ?? 0,
        range: st.range ?? c.stats.range,
      };
    }
    if (u.code) c.code = String(u.code).padStart(3, '0');
    if (u.unlock) {
      const cond = u.unlock.conditions?.[0];
      const curves = cond?.curveValues ?? {};
      const text = u.unlock.manual_conditions || cond?.text || renderText(cond?.description, { curves, levels: [1] });
      c.unlock = { ...(u.unlock.levelRequired ? { level: u.unlock.levelRequired } : {}), text: renderText(text) };
    }
    if (!c.ability.name && u.ability?.name) {
      const curves = { ...(u.curveTable ?? {}), ...(u.curveValues ?? {}) };
      const attrs = { ...(u.attributeValues ?? {}), ...(u.ability.attributeValues ?? {}) };
      c.ability = { name: u.ability.name, desc: renderText(u.ability.desc, { curves, attrs }), icon: c.ability.icon || '' };
    }
    nc++;
  }

  const mtItems = new Map([...(mt.items ?? []), ...(mt.armory_items ?? [])].map((i) => [i.apiName, i]));
  let ni = 0;
  for (const it of items) {
    const m = mtItems.get(it.id);
    if (!m) continue;
    const text = itemText(m);
    if (text && !/\?/.test(text)) {
      it.desc = text;
      ni++;
    } else if (!it.desc && text) {
      it.desc = text;
      ni++;
    }
  }
  return { traits: nt, champions: nc, items: ni };
}
