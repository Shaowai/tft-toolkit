import fs from 'node:fs/promises';
import path from 'node:path';
import { CACHE, KeyError, ROOT } from './riot/api.mjs';
import { collect, matchDir } from './riot/collect.mjs';
import { aggregate, loadMatches } from './riot/aggregate.mjs';

const [mode = 'all', ...rest] = process.argv.slice(2);
const args = {};
for (let i = 0; i < rest.length; i++) {
  const a = rest[i];
  if (!a.startsWith('--')) continue;
  const next = rest[i + 1];
  if (next === undefined || next.startsWith('--')) args[a.slice(2)] = true;
  else {
    args[a.slice(2)] = next;
    i++;
  }
}
const num = (k, d) => (args[k] === undefined ? d : Number(args[k]));

const KNOWN = ['platform', 'minutes', 'days', 'players', 'tiers', 'per-player', 'refresh-pool', 'no-prompt', 'prompt', 'patch', 'build-days', 'since', 'min', 'out', 'include-partial'];
const swallowed = KNOWN.filter((k) => process.env[`npm_config_${k.replaceAll('-', '_')}`] !== undefined);
const stray = rest.filter((a, i) => !a.startsWith('--') && !(i > 0 && rest[i - 1].startsWith('--')));
if (swallowed.length || stray.length) {
  const example = swallowed.length ? swallowed.map((k) => `--${k} …`).join(' ') : '--minutes 5';
  console.error(
    `參數沒有傳進腳本（${swallowed.map((k) => `--${k}`).join(' ') || stray.join(' ')}），這是 Windows PowerShell 執行 npm 時的問題。請改用：\n` +
      `  node scripts/meta.mjs ${mode} ${example}\n` +
      `或 npm.cmd run meta${mode === 'all' ? '' : `:${mode}`} -- ${example}`,
  );
  process.exit(1);
}
const platform = String(args.platform ?? 'tw2').toLowerCase();

if (!['collect', 'build', 'all'].includes(mode)) {
  console.error(`未知模式「${mode}」，請用 collect、build 或 all。`);
  process.exit(1);
}

async function runCollect() {
  await collect({
    platform,
    minutes: num('minutes', 30),
    days: num('days', 3),
    players: num('players', 400),
    tiers: String(args.tiers ?? 'challenger,grandmaster,master,diamond').toLowerCase().split(','),
    perPlayer: num('per-player', 20),
    refreshPool: !!args['refresh-pool'],
    noPrompt: !!args['no-prompt'],
  });
}

async function runBuild() {
  const set = JSON.parse(await fs.readFile(path.join(ROOT, 'public', 'data', 'set.json'), 'utf8'));
  const dir = matchDir(platform);
  console.log(`讀取快取：${path.relative(ROOT, dir)}`);
  const matches = await loadMatches(dir);
  if (!matches.length) {
    console.error('快取裡沒有排位對戰，請先執行 npm run meta:collect。');
    process.exit(1);
  }
  let aliases = {};
  try {
    const ov = JSON.parse(await fs.readFile(path.join(ROOT, 'scripts', 'overrides', `set${set.setNumber}.json`), 'utf8'));
    aliases = ov.aliases ?? {};
  } catch {
  }
  const { result, info } = aggregate(matches, set, {
    patch: args.patch === undefined ? 'latest' : String(args.patch),
    days: args['build-days'] === undefined ? undefined : num('build-days'),
    since: args.since === undefined ? undefined : String(args.since),
    min: args.min === undefined ? undefined : num('min'),
    includePartial: !!args['include-partial'],
    aliases,
  });

  if (Object.keys(info.patches).length) console.log(`版本分布：${Object.entries(info.patches).map(([p, n]) => `${p}（${n}）`).join('、')}`);
  for (const n of info.notes) console.log(`注意：${n}`);
  if (result.partialBoards) console.log(`排除 ${result.partialBoards} 個沒站滿人口的盤面（賣棋子追高星），不列入陣容分群；英雄裝備統計仍包含。加 --include-partial 可改為全部計入。`);
  if (info.otherSet) console.log(`略過其他賽季的排位 ${info.otherSet} 場`);
  if (!result.matches) {
    console.error(`沒有第 ${set.setNumber} 季、版本 ${result.patch || '?'} 的排位對戰。可加 --patch all 試試。`);
    process.exit(1);
  }

  let tiers = '';
  try {
    tiers = JSON.parse(await fs.readFile(path.join(CACHE, `players-${platform}.json`), 'utf8')).tiers.replaceAll(',', '/');
  } catch {
  }
  const out = {
    generatedAt: new Date().toISOString(),
    region: platform,
    tiers,
    ...result,
  };
  const outPath = args.out ? path.resolve(String(args.out)) : path.join(ROOT, 'public', 'data', 'meta-comps.json');
  await fs.writeFile(outPath, JSON.stringify(out));
  console.log(
    `完成：${result.patch ? `版本 ${result.patch}` : `${result.dateFrom?.slice(0, 10)} ～ ${result.dateTo?.slice(0, 10)}`}，${result.matches} 場／${result.boards} 個盤面，${result.comps.length} 個陣容（出現 ≥ ${result.minGames} 次）→ ${path.relative(ROOT, outPath)}`,
  );
  if (info.unmapped.length) {
    const top = info.unmapped.slice(0, 8).map(([k, n]) => `${k}×${n}`).join(', ');
    console.log(`注意：${info.unmapped.length} 個名稱對不到遊戲資料（${top}），這些英雄／裝備／符文不列入統計。`);
  }
}

try {
  if (mode !== 'build') await runCollect();
  if (mode !== 'collect') await runBuild();
} catch (e) {
  if (e instanceof KeyError) {
    console.error(e.message);
    process.exit(1);
  }
  throw e;
}
