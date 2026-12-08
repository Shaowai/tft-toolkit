import { REGION_OF, RiotClient, apiHost as host } from './api.mjs';
import { makeResolver } from './aggregate.mjs';

const ACCOUNT_REGION = { sea: 'asia', asia: 'asia', americas: 'americas', europe: 'europe' };

export async function fetchMyStats({ key, riotId, platform = 'tw2', count = 20, set, aliases = {}, log = console.log }) {
  const m = String(riotId).trim().match(/^(.+?)#(.+)$/);
  if (!m) throw new Error('Riot ID 格式要像「名稱#TW2」（含 # 後面的標籤）');
  const region = REGION_OF[platform];
  if (!region) throw new Error(`不認得的伺服器：${platform}`);
  const api = new RiotClient(key, { log });

  const acct = await api.get(`${host(ACCOUNT_REGION[region])}/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(m[1])}/${encodeURIComponent(m[2])}`);
  if (!acct?.puuid) throw new Error(`找不到 ${riotId}，請確認名稱與標籤（遊戲內右上角可看到）`);
  const puuid = acct.puuid;

  let rank = null;
  try {
    const entries = await api.get(`${host(platform)}/tft/league/v1/by-puuid/${puuid}`);
    const e = (entries ?? []).find((x) => x.queueType === 'RANKED_TFT');
    if (e) rank = { tier: e.tier, division: e.rank, lp: e.leaguePoints, wins: e.wins, losses: e.losses };
  } catch {
  }

  const ids = (await api.get(`${host(region)}/tft/match/v1/matches/by-puuid/${puuid}/ids?count=${Math.min(60, count)}`)) ?? [];
  log(`找到 ${ids.length} 場，下載中…`);
  const unit = makeResolver(set.champions, aliases);
  const item = makeResolver(set.items, aliases);
  const aug = makeResolver(set.augments, aliases);
  const trait = makeResolver(set.traits, aliases);

  const matches = [];
  for (const [i, id] of ids.entries()) {
    const g = await api.get(`${host(region)}/tft/match/v1/matches/${id}`);
    const info = g?.info;
    const me = info?.participants?.find((p) => p.puuid === puuid);
    if (!me) continue;
    matches.push({
      id,
      at: info.game_datetime,
      queue: info.queue_id,
      set: info.tft_set_number,
      placement: me.placement,
      level: me.level,
      lastRound: me.last_round,
      goldLeft: me.gold_left,
      augments: (me.augments ?? []).map((a) => aug(a)).filter(Boolean),
      traits: (me.traits ?? [])
        .filter((t) => t.tier_current > 0)
        .map((t) => ({ id: trait(t.name), n: t.num_units, style: t.style }))
        .filter((t) => t.id),
      units: (me.units ?? [])
        .map((u) => ({ id: unit(u.character_id), star: u.tier, items: (u.itemNames ?? []).map((x) => item(x)).filter(Boolean) }))
        .filter((u) => u.id),
    });
    if ((i + 1) % 5 === 0) log(`  ${i + 1}/${ids.length}`);
  }
  return {
    riotId: `${acct.gameName ?? m[1]}#${acct.tagLine ?? m[2]}`,
    platform,
    fetchedAt: new Date().toISOString(),
    rank,
    matches,
  };
}
