import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'public', 'data', 'community-comps.json');
const OUT = path.join(ROOT, 'public', 'data', 'comp-history.json');
const KEEP = 30;

const read = (f, fb) => {
  try {
    return JSON.parse(fs.readFileSync(f, 'utf8'));
  } catch {
    return fb;
  }
};

const src = read(SRC, null);
if (!src?.comps?.length) {
  console.error('找不到 community-comps.json，請先執行 npm run metatft');
  process.exit(1);
}
const date = String(src.fetchedAt ?? src.snapshotAt ?? new Date().toISOString()).slice(0, 10);
const patch = Object.values(src.sources ?? {})[0]?.patch ?? '';
const comps = {};
for (const c of src.comps) {
  if (!c.stats) continue;
  comps[c.id] = {
    n: c.name,
    t: c.tier,
    a: c.stats.avgPlace,
    p: c.stats.playRate ?? null,
    g: c.stats.games ?? null,
  };
}

const hist = read(OUT, { setNumber: src.setNumber, days: [] });
if (hist.setNumber !== src.setNumber) hist.days = [];
hist.setNumber = src.setNumber;
hist.days = hist.days.filter((d) => d.date !== date);
hist.days.push({ date, patch, comps });
hist.days.sort((a, b) => a.date.localeCompare(b.date));
hist.days = hist.days.slice(-KEEP);
hist.updatedAt = new Date().toISOString();
fs.writeFileSync(OUT, JSON.stringify(hist));
console.log(`已寫入 ${path.relative(ROOT, OUT)}：${date}（${patch}）${Object.keys(comps).length} 個陣容，共累積 ${hist.days.length} 天`);
