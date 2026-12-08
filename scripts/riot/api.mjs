import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const CACHE = process.env.TFT_CACHE_DIR ? path.resolve(process.env.TFT_CACHE_DIR) : path.join(ROOT, 'scripts', '.cache');

export const REGION_OF = {
  tw2: 'sea', sg2: 'sea', oc1: 'sea', ph2: 'sea', th2: 'sea', vn2: 'sea',
  kr: 'asia', jp1: 'asia',
  na1: 'americas', br1: 'americas', la1: 'americas', la2: 'americas',
  euw1: 'europe', eun1: 'europe', tr1: 'europe', ru: 'europe', me1: 'europe',
};

export class KeyError extends Error {}

const ENV_FILE = process.env.TFT_ENV_FILE ? path.resolve(process.env.TFT_ENV_FILE) : path.join(ROOT, '.env');

async function readEnv() {
  try {
    return await fs.readFile(ENV_FILE, 'utf8');
  } catch {
    return '';
  }
}

const envValue = (env, name) => env.match(new RegExp(`^\\s*${name}\\s*=\\s*(.+?)\\s*$`, 'm'))?.[1].replace(/^["']|["']$/g, '');

export async function loadKey() {
  if (process.env.RIOT_API_KEY) return process.env.RIOT_API_KEY.trim();
  const key = envValue(await readEnv(), 'RIOT_API_KEY');
  if (key) return key;
  throw new KeyError('找不到 RIOT_API_KEY。執行 npm run key 設定金鑰，或在 tft-toolkit\\.env 寫一行：RIOT_API_KEY=RGAPI-xxxx');
}

export async function keyAgeHours() {
  const at = Date.parse(envValue(await readEnv(), 'RIOT_API_KEY_SET_AT') ?? '');
  return Number.isNaN(at) ? null : (Date.now() - at) / 3600_000;
}

export async function saveKey(key) {
  const lines = (await readEnv()).split(/\r?\n/).filter((l) => l && !/^\s*RIOT_API_KEY(_SET_AT)?\s*=/.test(l));
  lines.push(`RIOT_API_KEY=${key}`, `RIOT_API_KEY_SET_AT=${new Date().toISOString()}`);
  await fs.writeFile(ENV_FILE, lines.join('\n') + '\n');
  process.env.RIOT_API_KEY = key;
}

export const looksLikeKey = (k) => /^RGAPI-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(k);

export async function checkKey(key, platform = 'tw2') {
  const api = new RiotClient(key, { log: () => {} });
  await api.get(`${apiHost(platform)}/tft/status/v1/platform-data`);
  return true;
}

export const apiHost = (h) => (process.env.RIOT_API_BASE ? `${process.env.RIOT_API_BASE}/${h}` : `https://${h}.api.riotgames.com`);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class RiotClient {
  constructor(key, { log = console.log, onKeyExpired = null } = {}) {
    this.key = key;
    this.log = log;
    this.onKeyExpired = onKeyExpired;
    this.limits = [
      [18, 1_000],
      [95, 120_000],
    ];
    this.stamps = [];
    this.calls = 0;
    this.limitsFromHeader = false;
  }

  adoptLimits(header) {
    if (!header || this.limitsFromHeader) return;
    const parsed = header
      .split(',')
      .map((p) => p.split(':').map(Number))
      .filter(([n, s]) => n > 0 && s > 0)
      .map(([n, s]) => [Math.max(1, Math.floor(n * 0.92)), s * 1000]);
    if (parsed.length) {
      this.limits = parsed;
      this.limitsFromHeader = true;
      this.log(`  速率上限：${header}（使用 92%）`);
    }
  }

  async throttle() {
    for (;;) {
      const now = Date.now();
      const maxWindow = Math.max(...this.limits.map(([, w]) => w));
      while (this.stamps.length && now - this.stamps[0] > maxWindow) this.stamps.shift();
      let wait = 0;
      for (const [n, w] of this.limits) {
        if (this.stamps.length < n) continue;
        const nth = this.stamps[this.stamps.length - n];
        if (now - nth < w) wait = Math.max(wait, w - (now - nth) + 25);
      }
      if (!wait) break;
      await sleep(wait);
    }
    this.stamps.push(Date.now());
  }

  async get(url) {
    for (let attempt = 0; attempt < 6; attempt++) {
      await this.throttle();
      this.calls++;
      let res;
      try {
        res = await fetch(url, { headers: { 'X-Riot-Token': this.key } });
      } catch (e) {
        this.log(`  連線錯誤（${e.message}），稍後重試…`);
        await sleep(3000 * (attempt + 1));
        continue;
      }
      this.adoptLimits(res.headers.get('x-app-rate-limit'));
      if (res.status === 429) {
        const wait = Number(res.headers.get('retry-after') ?? 10) * 1000;
        this.log(`  觸發速率限制，等待 ${Math.round(wait / 1000)} 秒…`);
        await sleep(wait);
        continue;
      }
      if (res.status === 401 || res.status === 403) {
        const next = this.onKeyExpired ? await this.onKeyExpired() : null;
        if (next) {
          this.key = next;
          attempt--;
          continue;
        }
        throw new KeyError(`API 金鑰無效或已過期（HTTP ${res.status}）。開發金鑰每 24 小時要到 developer.riotgames.com 重新產生。`);
      }
      if (res.status === 404) return null;
      if (res.status >= 500) {
        await sleep(2000 * (attempt + 1));
        continue;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
      return res.json();
    }
    throw new Error(`重試多次仍失敗：${url}`);
  }
}
