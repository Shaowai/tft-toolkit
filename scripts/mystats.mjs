import fs from 'node:fs';
import path from 'node:path';
import { ROOT, loadKey } from './riot/api.mjs';
import { fetchMyStats } from './riot/mystats-core.mjs';

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
if (args.includes('-h') || args.includes('--help')) {
  console.log('用法：node scripts/mystats.mjs --riot-id "名稱#TW2" [--count 20] [--platform tw2] [--out 檔案]');
  process.exit(0);
}

const envFile = process.env.TFT_ENV_FILE ? path.resolve(process.env.TFT_ENV_FILE) : path.join(ROOT, '.env');
const env = fs.existsSync(envFile) ? fs.readFileSync(envFile, 'utf8') : '';
const envVal = (n) => env.match(new RegExp(`^\\s*${n}\\s*=\\s*(.+?)\\s*$`, 'm'))?.[1].replace(/^["']|["']$/g, '');

const riotId = opt('--riot-id') ?? envVal('MY_RIOT_ID');
const platform = opt('--platform') ?? envVal('MY_PLATFORM') ?? 'tw2';
if (!riotId) {
  console.error('請加上 --riot-id "名稱#TW2"');
  process.exit(1);
}
const out = opt('--out') ? path.resolve(opt('--out')) : path.join(ROOT, 'public', 'data', 'my-matches.json');

try {
  const key = await loadKey();
  const set = JSON.parse(fs.readFileSync(path.join(ROOT, 'public', 'data', 'set.json'), 'utf8'));
  let aliases = {};
  try {
    aliases = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts', 'overrides', `set${set.setNumber}.json`), 'utf8')).aliases ?? {};
  } catch {
  }
  const res = await fetchMyStats({ key, riotId, platform, count: Number(opt('--count') ?? 20), set, aliases });
  fs.writeFileSync(out, JSON.stringify(res));
  if (!envVal('MY_RIOT_ID')) fs.appendFileSync(envFile, `${env && !env.endsWith('\n') ? '\n' : ''}MY_RIOT_ID=${res.riotId}\nMY_PLATFORM=${platform}\n`);
  console.log(`已寫入 ${path.relative(ROOT, out)}：${res.riotId}，${res.matches.length} 場`);
} catch (e) {
  console.error(`失敗：${e.message}`);
  process.exit(1);
}
