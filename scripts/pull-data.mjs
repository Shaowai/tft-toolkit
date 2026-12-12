import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'public', 'data');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const BASE = process.env.TFT_DATA_URL ?? PKG.tftToolkit?.dataUrl ?? '';
const FILES = ['set.json', 'community-comps.json', 'unit-stats.json', 'comp-history.json', 'augment-stats.json', 'tw-stats.json', 'tw-ladder.json', 'tw-players.json'];
const quiet = process.argv.includes('--quiet');

const stamp = (j) => Date.parse(j?.fetchedAt ?? j?.generatedAt ?? j?.updatedAt ?? '') || 0;
const read = (f) => {
  try {
    return JSON.parse(fs.readFileSync(f, 'utf8'));
  } catch {
    return null;
  }
};
const when = (t) => (t ? new Date(t).toLocaleString('zh-TW', { dateStyle: 'short', timeStyle: 'short' }) : '沒有時間');

if (!BASE) {
  console.log('package.json 沒有設定 tftToolkit.dataUrl，略過下載網站資料。');
  process.exit(0);
}

const results = await Promise.all(
  FILES.map(async (f) => {
    try {
      const r = await fetch(`${BASE}${f}?t=${Date.now()}`, { cache: 'no-store', signal: AbortSignal.timeout(30_000) });
      if (!r.ok) return `${f}：網站上沒有（HTTP ${r.status}）`;
      const text = await r.text();
      const remote = JSON.parse(text);
      const file = path.join(DATA, f);
      const local = read(file);
      const newer = !local || stamp(remote) > stamp(local) || (f === 'comp-history.json' && (remote.days?.length ?? 0) > (local.days?.length ?? 0));
      if (!newer) return quiet ? null : `${f}：已是最新（${when(stamp(local))}）`;
      fs.writeFileSync(file, text);
      return `${f}：更新到 ${when(stamp(remote))}`;
    } catch (e) {
      return `${f}：下載失敗（${e.message}）`;
    }
  }),
);
for (const line of results) if (line) console.log(line);
