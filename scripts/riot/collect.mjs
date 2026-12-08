import fs from 'node:fs/promises';
import path from 'node:path';
import { CACHE, REGION_OF, RiotClient, apiHost as host, keyAgeHours, loadKey } from './api.mjs';
import { RENEW_HELP, promptForKey } from './prompt.mjs';

const RANKED_QUEUE = 1100;
const APEX = ['challenger', 'grandmaster', 'master'];
const DIVISIONS = ['I', 'II', 'III', 'IV'];
const POOL_TTL = 12 * 3600_000;

export const matchDir = (platform) => path.join(CACHE, `matches-${platform}`);

async function readJson(file, fallback) {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch {
    return fallback;
  }
}

export function slimMatch(m) {
  const info = m.info ?? {};
  return {
    id: m.metadata?.match_id,
    datetime: info.game_datetime,
    version: info.game_version,
    queue: info.queue_id,
    set: info.tft_set_number,
    participants: (info.participants ?? []).map((p) => ({
      placement: p.placement,
      level: p.level,
      augments: p.augments ?? [],
      traits: (p.traits ?? []).map((t) => ({
        name: t.name,
        num_units: t.num_units,
        style: t.style,
        tier_current: t.tier_current,
        tier_total: t.tier_total,
      })),
      units: (p.units ?? []).map((u) => ({
        character_id: u.character_id,
        itemNames: u.itemNames ?? [],
        tier: u.tier,
      })),
    })),
  };
}

async function buildPool(api, platform, tiers, maxPlayers, log) {
  const base = host(platform);
  const players = [];
  const seen = new Set();
  const add = async (e) => {
    let puuid = e.puuid;
    if (!puuid && e.summonerId) {
      const s = await api.get(`${base}/tft/summoner/v1/summoners/${e.summonerId}`);
      puuid = s?.puuid;
    }
    if (puuid && !seen.has(puuid)) {
      seen.add(puuid);
      players.push(puuid);
    }
  };

  for (const tier of tiers) {
    if (players.length >= maxPlayers) break;
    if (APEX.includes(tier)) {
      const league = await api.get(`${base}/tft/league/v1/${tier}?queue=RANKED_TFT`);
      const entries = (league?.entries ?? []).sort((a, b) => b.leaguePoints - a.leaguePoints);
      for (const e of entries) {
        if (players.length >= maxPlayers) break;
        await add(e);
      }
      log(`  ${tier}：${entries.length} 人（玩家池累計 ${players.length}）`);
    } else {
      for (const div of DIVISIONS) {
        for (let page = 1; players.length < maxPlayers; page++) {
          const entries = await api.get(`${base}/tft/league/v1/entries/${tier.toUpperCase()}/${div}?queue=RANKED_TFT&page=${page}`);
          if (!entries?.length) break;
          entries.sort((a, b) => b.leaguePoints - a.leaguePoints);
          for (const e of entries) {
            if (players.length >= maxPlayers) break;
            await add(e);
          }
        }
        log(`  ${tier} ${div}：玩家池累計 ${players.length}`);
        if (players.length >= maxPlayers) break;
      }
    }
  }
  return players;
}

export async function collect(o, log = console.log) {
  const platform = o.platform.toLowerCase();
  const region = REGION_OF[platform];
  if (!region) throw new Error(`不認得的伺服器：${platform}（可用：${Object.keys(REGION_OF).join(', ')}）`);
  const interactive = !!process.stdin.isTTY && !o.noPrompt;
  let pausedMs = 0;
  const onKeyExpired = interactive
    ? async () => {
        const t0 = Date.now();
        log('\n⚠ API 金鑰失效了（開發金鑰每 24 小時過期），收集已暫停。');
        log(RENEW_HELP);
        const key = await promptForKey(platform, log);
        pausedMs += Date.now() - t0;
        if (key) log('繼續收集…');
        return key;
      }
    : null;
  const age = await keyAgeHours();
  if (age != null && age > 23) log(`注意：金鑰是 ${age.toFixed(1)} 小時前設定的，可能已過期${interactive ? '；過期時會請你貼上新金鑰' : '，可先執行 npm run key'}。`);
  const api = new RiotClient(await loadKey(), { log, onKeyExpired });
  const deadline = Date.now() + o.minutes * 60_000;
  const timeLeft = () => deadline + pausedMs - Date.now();
  const dir = matchDir(platform);
  await fs.mkdir(dir, { recursive: true });

  const poolFile = path.join(CACHE, `players-${platform}.json`);
  const tiersKey = o.tiers.join(',');
  let pool = await readJson(poolFile, null);
  if (o.refreshPool || !pool || Date.now() - pool.fetchedAt > POOL_TTL || pool.tiers !== tiersKey || pool.players.length < Math.min(o.players, pool.max ?? 0)) {
    log(`取得玩家池（${platform}，${o.tiers.join('/')}，上限 ${o.players} 人）…`);
    const players = await buildPool(api, platform, o.tiers, o.players, log);
    pool = { fetchedAt: Date.now(), tiers: tiersKey, max: o.players, players };
    await fs.writeFile(poolFile, JSON.stringify(pool));
  } else {
    log(`使用快取的玩家池：${pool.players.length} 人（${Math.round((Date.now() - pool.fetchedAt) / 60_000)} 分鐘前）`);
  }
  const players = pool.players.slice(0, o.players);
  if (!players.length) throw new Error('玩家池是空的，請確認伺服器與段位參數。');

  const stateFile = path.join(CACHE, `collect-state-${platform}.json`);
  const state = await readJson(stateFile, { cursor: 0 });
  const known = new Set((await fs.readdir(dir)).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)));
  const startTime = Math.floor((Date.now() - o.days * 86400_000) / 1000);
  const perPlayer = o.perPlayer ?? 20;

  let saved = 0;
  let ranked = 0;
  let checked = 0;
  let newThisPass = 0;
  let stop = false;
  const onSigint = () => {
    stop = true;
    log('\n收到中斷，存檔後結束…');
  };
  process.once('SIGINT', onSigint);
  const saveState = () => fs.writeFile(stateFile, JSON.stringify({ ...state, updatedAt: Date.now() }));

  log(`開始收集：最多 ${o.minutes} 分鐘、最近 ${o.days} 天，已有快取 ${known.size} 場`);
  try {
    while (!stop && timeLeft() > 0) {
      const idx = state.cursor % players.length;
      const ids = await api.get(
        `${host(region)}/tft/match/v1/matches/by-puuid/${players[idx]}/ids?count=${perPlayer}&startTime=${startTime}`,
      );
      for (const id of ids ?? []) {
        if (stop || timeLeft() <= 0) break;
        if (known.has(id)) continue;
        const m = await api.get(`${host(region)}/tft/match/v1/matches/${id}`);
        known.add(id);
        const file = path.join(dir, `${id}.json`);
        if (!m) {
          await fs.writeFile(file, JSON.stringify({ id, skip: true }));
          continue;
        }
        const isRanked = m.info?.queue_id === RANKED_QUEUE;
        await fs.writeFile(file, JSON.stringify(isRanked ? slimMatch(m) : { id, skip: true, queue: m.info?.queue_id }));
        saved++;
        newThisPass++;
        if (isRanked) ranked++;
        if (saved % 25 === 0) {
          const left = Math.max(0, Math.round(timeLeft() / 60_000));
          log(`  新增 ${saved} 場（排位 ${ranked}），已看 ${checked} 名玩家，API 呼叫 ${api.calls} 次，剩約 ${left} 分鐘`);
        }
      }
      checked++;
      state.cursor = idx + 1;
      if (state.cursor >= players.length) {
        state.cursor = 0;
        if (newThisPass === 0) {
          log('整個玩家池都沒有新對戰了，提前結束。');
          break;
        }
        newThisPass = 0;
      }
      if (checked % 10 === 0) await saveState();
    }
  } finally {
    process.removeListener('SIGINT', onSigint);
    await saveState();
  }
  log(`收集完成：新增 ${saved} 場（排位 ${ranked}），快取共 ${known.size} 場，API 呼叫 ${api.calls} 次`);
  return { saved, ranked, total: known.size, players: players.length };
}
