import './Practice.css';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { ChampIcon } from '../components/Icons';
import { useGame } from '../data/SetDataContext';
import { atLeast, expectedRolls, POOL_SIZE, REROLL_COST, rollDistribution, SHOP_ODDS, SHOP_SLOTS } from '../lib/odds';
import type { Champion } from '../types';

const STORE = 'tft-toolkit:practice';
const MAX_TARGETS = 3;
const REACT_MS = 1500;
const MC_RUNS = 2000;
const MC_CAP = 500;
const MC_BUDGET = 15_000_000;

type Goal = 3 | 9;
interface TargetCfg {
  id: string;
  owned: number;
  taken: number;
}
interface Setup {
  targets: TargetCfg[];
  goal: Goal;
  level: number;
  gold: number;
  reaction: boolean;
  hint: boolean;
}
interface Rec {
  key: string;
  label: string;
  ms: number;
  rolls: number;
  gold: number;
  at: string;
}
interface Stored {
  setup?: Partial<Setup>;
  records?: Record<string, Rec>;
}

interface Engine {
  ids: string[];
  cost: number[];
  byCost: number[][];
  index: Map<string, number>;
}

type EndReason = 'win' | 'broke' | 'quit';
interface Game {
  setup: Setup;
  eng: Engine;
  counts: number[];
  shop: number[];
  shopKey: number;
  shopAt: number;
  reacted: boolean;
  owned: Record<string, number>;
  gold: number;
  rolls: number;
  extra: number;
  misses: number;
  reactions: number[];
  startAt: number;
  endAt: number | null;
  end: EndReason | null;
  floatSlot: number;
  floatKey: number;
}

interface Expect {
  avgRolls: number;
  avgGold: number;
  cdf: (r: number) => number;
  pStart: number;
  method: string;
}


function loadStored(): Stored {
  try {
    const v = JSON.parse(localStorage.getItem(STORE) ?? '{}');
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}
function saveStored(patch: Stored) {
  try {
    localStorage.setItem(STORE, JSON.stringify({ ...loadStored(), ...patch }));
  } catch {
  }
}


function buildEngine(champions: Champion[], targetIds: string[]): Engine {
  const list = champions
    .filter((c) => !c.variant && c.cost >= 1 && c.cost <= 5 && (!c.unlock || targetIds.includes(c.id)))
    .sort((a, b) => a.cost - b.cost || a.name.localeCompare(b.name));
  const byCost: number[][] = [[], [], [], [], []];
  list.forEach((c, i) => byCost[c.cost - 1].push(i));
  return { ids: list.map((c) => c.id), cost: list.map((c) => c.cost), byCost, index: new Map(list.map((c, i) => [c.id, i])) };
}

function initialCounts(eng: Engine, targets: TargetCfg[]): number[] {
  const counts = eng.cost.map((c) => POOL_SIZE[c - 1] ?? 0);
  for (const t of targets) {
    const i = eng.index.get(t.id);
    if (i != null) counts[i] = Math.max(0, counts[i] - t.taken - t.owned);
  }
  return counts;
}

function pickSlot(level: number, eng: Engine, counts: number[], totals: number[]): number {
  const odds = SHOP_ODDS[level - 1] ?? SHOP_ODDS[0];
  let sum = 0;
  for (let c = 0; c < 5; c++) if (totals[c] > 0) sum += odds[c];
  if (sum <= 0) return -1;
  let r = Math.random() * sum;
  let tier = -1;
  for (let c = 0; c < 5; c++) {
    if (totals[c] <= 0) continue;
    r -= odds[c];
    tier = c;
    if (r < 0) break;
  }
  if (tier < 0) return -1;
  let k = Math.floor(Math.random() * totals[tier]);
  for (const i of eng.byCost[tier]) {
    k -= counts[i];
    if (k < 0) return i;
  }
  return -1;
}

function tierTotals(eng: Engine, counts: number[]): number[] {
  return eng.byCost.map((list) => list.reduce((s, i) => s + counts[i], 0));
}

function rollShop(level: number, eng: Engine, counts: number[], totals = tierTotals(eng, counts)): number[] {
  const shop: number[] = [];
  for (let s = 0; s < SHOP_SLOTS; s++) {
    const i = pickSlot(level, eng, counts, totals);
    if (i >= 0) {
      counts[i]--;
      totals[eng.cost[i] - 1]--;
    }
    shop.push(i);
  }
  for (const i of shop) {
    if (i >= 0) {
      counts[i]++;
      totals[eng.cost[i] - 1]++;
    }
  }
  return shop;
}


function computeExpect(setup: Setup, eng: Engine): Expect {
  const { goal, level, targets } = setup;
  const counts0 = initialCounts(eng, targets);
  if (targets.length === 1) {
    const t = targets[0];
    const idx = eng.index.get(t.id)!;
    const cost = eng.cost[idx];
    const want = Math.max(0, goal - t.owned);
    const dists = rollDistribution(
      { level, cost, distinct: eng.byCost[cost - 1].length, targetTaken: t.taken + t.owned, otherTaken: 0, want: Math.max(1, want) },
      MC_CAP + 1,
    );
    const cdf = (r: number) => (want === 0 ? 1 : atLeast(dists[Math.min(dists.length - 1, Math.max(0, r + 1))], want));
    const avgRolls = want === 0 ? 0 : Math.max(0, expectedRolls(dists, want) - 1);
    const afford = Math.floor((setup.gold - want * cost) / REROLL_COST);
    return {
      avgRolls,
      avgGold: avgRolls * REROLL_COST + want * cost,
      cdf,
      pStart: afford < 0 ? 0 : cdf(afford),
      method: '機率公式精算',
    };
  }
  const need0 = new Map<number, number>();
  for (const t of targets) need0.set(eng.index.get(t.id)!, Math.max(0, goal - t.owned));
  const rollsArr: number[] = [];
  const goldArr: number[] = [];
  let picks = 0;
  for (let run = 0; run < MC_RUNS && picks < MC_BUDGET; run++) {
    const counts = counts0.slice();
    const totals = tierTotals(eng, counts);
    const need = new Map(need0);
    let left = [...need.values()].reduce((a, b) => a + b, 0);
    let rolls = 0;
    let gold = 0;
    while (left > 0) {
      const shop = rollShop(level, eng, counts, totals);
      picks += SHOP_SLOTS;
      for (const i of shop) {
        const n = i >= 0 ? need.get(i) ?? 0 : 0;
        if (n > 0) {
          need.set(i, n - 1);
          counts[i]--;
          totals[eng.cost[i] - 1]--;
          gold += eng.cost[i];
          left--;
        }
      }
      if (left <= 0 || rolls >= MC_CAP) break;
      rolls++;
      gold += REROLL_COST;
    }
    rollsArr.push(rolls);
    goldArr.push(gold);
  }
  const n = Math.max(1, rollsArr.length);
  const sorted = rollsArr.slice().sort((a, b) => a - b);
  const cdf = (r: number) => {
    let lo = 0;
    let hi = sorted.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (sorted[mid] <= r) lo = mid + 1;
      else hi = mid;
    }
    return lo / n;
  };
  return {
    avgRolls: rollsArr.reduce((a, b) => a + b, 0) / n,
    avgGold: goldArr.reduce((a, b) => a + b, 0) / n,
    cdf,
    pStart: goldArr.filter((g) => g <= setup.gold).length / n,
    method: `模擬 ${rollsArr.length} 局`,
  };
}


const fmtTime = (ms: number) => {
  const s = ms / 1000;
  return s < 60 ? `${s.toFixed(1)} 秒` : `${Math.floor(s / 60)} 分 ${(s % 60).toFixed(0).padStart(2, '0')} 秒`;
};
const pct = (p: number) => `${(p * 100).toFixed(p > 0 && p < 0.01 ? 1 : 0)}%`;
const setupKey = (s: Setup) =>
  [
    s.targets.map((t) => `${t.id}:${t.owned}:${t.taken}`).sort().join('+'),
    s.goal,
    `L${s.level}`,
    `G${s.gold}`,
    s.reaction ? 'R' : 'N',
  ].join('|');
const isDone = (g: Game) => g.setup.targets.every((t) => (g.owned[t.id] ?? 0) >= g.setup.goal);
const needs = (g: Game, i: number) => {
  if (i < 0) return false;
  const id = g.eng.ids[i];
  return g.setup.targets.some((t) => t.id === id) && (g.owned[id] ?? 0) < g.setup.goal;
};
const isBroke = (g: Game) => g.gold < REROLL_COST && !g.shop.some((i) => needs(g, i) && g.eng.cost[i] <= g.gold);

const slotVar = (i: number) => ({ '--i': i }) as CSSProperties;

const DEFAULT_SETUP: Setup = { targets: [], goal: 9, level: 7, gold: 50, reaction: false, hint: true };


export default function PracticePage() {
  const data = useGame();
  const shopChamps = useMemo(
    () => data.champions.filter((c) => !c.variant && c.cost >= 1 && c.cost <= 5).sort((a, b) => a.cost - b.cost || a.name.localeCompare(b.name)),
    [data.champions],
  );

  const [setup, setSetup] = useState<Setup>(() => {
    const st = loadStored().setup ?? {};
    const valid = (st.targets ?? []).filter((t) => t && shopChamps.some((c) => c.id === t.id)).slice(0, MAX_TARGETS);
    const fallback = shopChamps.find((c) => c.cost === 3 && !c.unlock) ?? shopChamps[0];
    return {
      ...DEFAULT_SETUP,
      ...st,
      targets: valid.length ? valid : fallback ? [{ id: fallback.id, owned: 4, taken: 2 }] : [],
    };
  });
  const [records, setRecords] = useState<Record<string, Rec>>(() => loadStored().records ?? {});
  const [game, setGame] = useState<Game | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [expect, setExpect] = useState<Expect | null>(null);
  const [newRecord, setNewRecord] = useState(false);

  useEffect(() => saveStored({ setup }), [setup]);

  const clampT = (t: TargetCfg, goal: Goal): TargetCfg => {
    const c = data.champ.get(t.id);
    const pool = c ? POOL_SIZE[c.cost - 1] ?? 0 : 0;
    return { ...t, owned: Math.max(0, Math.min(goal - 1, t.owned)), taken: Math.max(0, Math.min(pool - goal, t.taken)) };
  };
  const patch = (p: Partial<Setup>) =>
    setSetup((prev) => {
      const next = { ...prev, ...p };
      return { ...next, targets: next.targets.map((t) => clampT(t, next.goal)) };
    });
  const toggleTarget = (id: string) => {
    const has = setup.targets.some((t) => t.id === id);
    if (has) patch({ targets: setup.targets.filter((t) => t.id !== id) });
    else if (setup.targets.length < MAX_TARGETS) patch({ targets: [...setup.targets, { id, owned: 0, taken: 0 }] });
  };
  const setTarget = (id: string, p: Partial<TargetCfg>) =>
    patch({ targets: setup.targets.map((t) => (t.id === id ? { ...t, ...p } : t)) });

  const unreachable = setup.targets.filter((t) => {
    const c = data.champ.get(t.id);
    return !c || (SHOP_ODDS[setup.level - 1]?.[c.cost - 1] ?? 0) <= 0;
  });
  const canStart = setup.targets.length > 0 && unreachable.length === 0;


  const start = () => {
    if (!canStart) return;
    const s: Setup = { ...setup, targets: setup.targets.map((t) => clampT(t, setup.goal)) };
    const eng = buildEngine(data.champions, s.targets.map((t) => t.id));
    const counts = initialCounts(eng, s.targets);
    const t0 = Date.now();
    setExpect(null);
    setNewRecord(false);
    setGame({
      setup: s,
      eng,
      counts,
      shop: rollShop(s.level, eng, counts),
      shopKey: 1,
      shopAt: t0,
      reacted: false,
      owned: Object.fromEntries(s.targets.map((t) => [t.id, t.owned])),
      gold: s.gold,
      rolls: 0,
      extra: 0,
      misses: 0,
      reactions: [],
      startAt: t0,
      endAt: null,
      end: null,
      floatSlot: -1,
      floatKey: 0,
    });
    setNow(t0);
  };

  const finish = (g: Game, end: EndReason): Game => ({ ...g, end, endAt: Date.now() });

  const roll = () => {
    if (!game || game.end) return;
    if (game.gold < REROLL_COST) {
      setGame(finish(game, 'broke'));
      return;
    }
    const missed = game.shop.filter((i) => needs(game, i)).length;
    const shop = rollShop(game.setup.level, game.eng, game.counts.slice());
    const next: Game = {
      ...game,
      shop,
      shopKey: game.shopKey + 1,
      shopAt: Date.now(),
      reacted: false,
      gold: game.gold - REROLL_COST,
      rolls: game.rolls + 1,
      misses: game.misses + missed,
      floatSlot: -1,
    };
    setGame(isBroke(next) ? finish(next, 'broke') : next);
  };

  const buy = (slot: number) => {
    if (!game || game.end) return;
    const i = game.shop[slot];
    if (i < 0) return;
    const cost = game.eng.cost[i];
    if (game.gold < cost) return;
    const id = game.eng.ids[i];
    const isTarget = game.setup.targets.some((t) => t.id === id);
    const counts = game.counts.slice();
    counts[i]--;
    const shop = game.shop.slice();
    shop[slot] = -1;
    const t = Date.now();
    const next: Game = {
      ...game,
      counts,
      shop,
      gold: game.gold - cost,
      owned: isTarget ? { ...game.owned, [id]: (game.owned[id] ?? 0) + 1 } : game.owned,
      extra: isTarget ? game.extra : game.extra + 1,
      reactions: isTarget && !game.reacted ? [...game.reactions, t - game.shopAt] : game.reactions,
      reacted: game.reacted || isTarget,
      floatSlot: slot,
      floatKey: game.floatKey + 1,
    };
    setGame(isDone(next) ? finish(next, 'win') : isBroke(next) ? finish(next, 'broke') : next);
  };

  const rollRef = useRef(roll);
  rollRef.current = roll;

  const playing = !!game && !game.end;
  useEffect(() => {
    if (!playing) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        rollRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    const tick = setInterval(() => setNow(Date.now()), 100);
    return () => {
      window.removeEventListener('keydown', onKey);
      clearInterval(tick);
    };
  }, [playing]);

  const reactionOn = playing && game.setup.reaction;
  const shopKey = game?.shopKey;
  useEffect(() => {
    if (!reactionOn) return;
    const t = setTimeout(() => rollRef.current(), REACT_MS);
    return () => clearTimeout(t);
  }, [reactionOn, shopKey]);

  const ended = game?.end ?? null;
  useEffect(() => {
    if (!game || !game.end) return;
    const g = game;
    const t = setTimeout(() => setExpect(computeExpect(g.setup, g.eng)), 30);
    if (g.end === 'win' && g.endAt) {
      const key = setupKey(g.setup);
      const ms = g.endAt - g.startAt;
      const prev = records[key];
      if (!prev || ms < prev.ms) {
        const label = `${g.setup.targets.map((x) => data.champ.get(x.id)?.name ?? x.id).join('、')} ${g.setup.goal === 3 ? '2★' : '3★'} · ${g.setup.level} 級 · ${g.setup.gold} 金${g.setup.reaction ? ' · 反應' : ''}`;
        const next = { ...records, [key]: { key, label, ms, rolls: g.rolls, gold: g.setup.gold - g.gold, at: new Date().toISOString() } };
        setRecords(next);
        saveStored({ records: next });
        setNewRecord(true);
      }
    }
    return () => clearTimeout(t);
  }, [ended]);

  const clearRecords = () => {
    setRecords({});
    saveStored({ records: {} });
  };

  return (
    <div className="page practice-page">
      <div className="page-head">
        <h1>搜牌練習</h1>
        {game && (
          <button onClick={() => setGame(null)} className="practice-back">
            ← 回到設定
          </button>
        )}
      </div>
      {!game ? (
        <SetupView
          setup={setup}
          champs={shopChamps}
          records={records}
          unreachable={unreachable.map((t) => data.champ.get(t.id)?.name ?? t.id)}
          canStart={canStart}
          onPatch={patch}
          onToggle={toggleTarget}
          onTarget={setTarget}
          onStart={start}
          onClearRecords={clearRecords}
        />
      ) : (
        <GameView
          game={game}
          now={now}
          expect={expect}
          newRecord={newRecord}
          best={records[setupKey(game.setup)]}
          onRoll={roll}
          onBuy={buy}
          onQuit={() => game && !game.end && setGame(finish(game, 'quit'))}
          onAgain={start}
          onSetup={() => setGame(null)}
        />
      )}
    </div>
  );
}


function Stepper({ value, min, max, step = 1, onChange, suffix }: { value: number; min: number; max: number; step?: number; onChange: (v: number) => void; suffix?: string }) {
  return (
    <span className="stepper">
      <button type="button" disabled={value <= min} onClick={() => onChange(Math.max(min, value - step))}>−</button>
      <b className="practice-step-val">
        {value}
        {suffix}
      </b>
      <button type="button" disabled={value >= max} onClick={() => onChange(Math.min(max, value + step))}>＋</button>
    </span>
  );
}

function SetupView({
  setup, champs, records, unreachable, canStart, onPatch, onToggle, onTarget, onStart, onClearRecords,
}: {
  setup: Setup;
  champs: Champion[];
  records: Record<string, Rec>;
  unreachable: string[];
  canStart: boolean;
  onPatch: (p: Partial<Setup>) => void;
  onToggle: (id: string) => void;
  onTarget: (id: string, p: Partial<TargetCfg>) => void;
  onStart: () => void;
  onClearRecords: () => void;
}) {
  const { champ } = useGame();
  const recList = Object.values(records).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 8);
  const odds = SHOP_ODDS[setup.level - 1] ?? [];
  return (
    <div className="practice-setup">
      <section className="panel">
        <h3>1. 選目標英雄 <span className="muted small">{setup.targets.length}/{MAX_TARGETS}（點擊加入或移除）</span></h3>
        <div className="practice-picker">
          {[1, 2, 3, 4, 5].map((cost) => (
            <div key={cost} className="practice-pick-row">
              <span className={`practice-cost-tag cost-text-${cost}`}>{cost} 費</span>
              <div className="practice-pick-list">
                {champs.filter((c) => c.cost === cost).map((c) => {
                  const on = setup.targets.some((t) => t.id === c.id);
                  return (
                    <span key={c.id} className={`practice-pick ${on ? 'on' : ''}`} title={c.name}>
                      <ChampIcon c={c} size={38} link={false} tip={false} dim={!on && setup.targets.length >= MAX_TARGETS} onClick={() => onToggle(c.id)} />
                    </span>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </section>

      <div className="practice-setup-side">
        <section className="panel">
          <h3>2. 目標與局面</h3>
          <div className="practice-field">
            <span>目標星級</span>
            <div className="seg small">
              <button className={setup.goal === 3 ? 'on' : ''} onClick={() => onPatch({ goal: 3 })}>2★（3 張）</button>
              <button className={setup.goal === 9 ? 'on' : ''} onClick={() => onPatch({ goal: 9 })}>3★（9 張）</button>
            </div>
          </div>
          <div className="practice-field">
            <span>等級</span>
            <Stepper value={setup.level} min={1} max={10} onChange={(v) => onPatch({ level: v })} suffix=" 級" />
          </div>
          <div className="practice-odds-line">
            {odds.map((p, i) => (
              <span key={i} className={`cost-text-${i + 1}`}>{i + 1} 費 {p}%</span>
            ))}
          </div>
          <div className="practice-field">
            <span>起始金幣</span>
            <Stepper value={setup.gold} min={2} max={200} step={2} onChange={(v) => onPatch({ gold: v })} suffix=" 金" />
          </div>
          <div className="practice-gold-presets">
            {[30, 50, 70, 100].map((g) => (
              <button key={g} className={`small-btn ${setup.gold === g ? 'on' : ''}`} onClick={() => onPatch({ gold: g })}>{g}</button>
            ))}
          </div>

          {setup.targets.length > 0 && <h4>各目標張數</h4>}
          {setup.targets.map((t) => {
            const c = champ.get(t.id);
            if (!c) return null;
            const pool = POOL_SIZE[c.cost - 1] ?? 0;
            return (
              <div key={t.id} className="practice-target-row">
                <ChampIcon c={c} size={40} link={false} tip={false} />
                <div className="practice-target-fields">
                  <b>{c.name}</b>
                  <span className="muted small">每隻 {pool} 張 · 卡池剩 {Math.max(0, pool - t.owned - t.taken)} 張</span>
                  <div className="practice-mini-field">
                    <span>已有</span>
                    <Stepper value={t.owned} min={0} max={setup.goal - 1} onChange={(v) => onTarget(t.id, { owned: v })} />
                  </div>
                  <div className="practice-mini-field">
                    <span>被對手拿走</span>
                    <Stepper value={t.taken} min={0} max={pool - setup.goal} onChange={(v) => onTarget(t.id, { taken: v })} />
                  </div>
                </div>
              </div>
            );
          })}

          <label className="check">
            <input type="checkbox" checked={setup.hint} onChange={(e) => onPatch({ hint: e.target.checked })} />
            商店中標示目標（關掉更接近實戰）
          </label>
          <label className="check">
            <input type="checkbox" checked={setup.reaction} onChange={(e) => onPatch({ reaction: e.target.checked })} />
            反應訓練：商店每 {REACT_MS / 1000} 秒自動刷新（照樣扣 {REROLL_COST} 金），手慢就錯過
          </label>

          {unreachable.length > 0 && (
            <div className="practice-warn">{setup.level} 級的商店刷不到 {unreachable.join('、')}，請提高等級。</div>
          )}
          <button className="primary practice-start" disabled={!canStart} onClick={onStart}>
            開始練習
          </button>
          <div className="muted small">操作：按 <kbd>D</kbd> 或「重新整理」刷新商店，點擊商店格子購買。</div>
        </section>

        <section className="panel">
          <div className="practice-rec-head">
            <h3>個人最佳紀錄</h3>
            {recList.length > 0 && <button className="small-btn" onClick={onClearRecords}>清除</button>}
          </div>
          {recList.length === 0 ? (
            <div className="muted small">還沒有紀錄，完成一局就會記下每種設定的最快時間。</div>
          ) : (
            <ul className="practice-rec-list">
              {recList.map((r) => (
                <li key={r.key}>
                  <span className="practice-rec-label">{r.label}</span>
                  <b>{fmtTime(r.ms)}</b>
                  <span className="muted small">{r.rolls} 次 · {r.gold} 金</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}


function GameView({
  game, now, expect, newRecord, best, onRoll, onBuy, onQuit, onAgain, onSetup,
}: {
  game: Game;
  now: number;
  expect: Expect | null;
  newRecord: boolean;
  best?: Rec;
  onRoll: () => void;
  onBuy: (slot: number) => void;
  onQuit: () => void;
  onAgain: () => void;
  onSetup: () => void;
}) {
  const { champ } = useGame();
  const { setup } = game;
  const elapsed = (game.endAt ?? now) - game.startAt;
  const spent = setup.gold - game.gold;
  const odds = SHOP_ODDS[setup.level - 1] ?? [];
  const reactLeft = setup.reaction && !game.end ? Math.max(0, REACT_MS - (now - game.shopAt)) : 0;

  return (
    <div className="practice-game">
      <section className="panel practice-hud">
        <div className="practice-stat practice-gold">
          <span className="muted small">金幣</span>
          <b key={game.gold} className="practice-bump">
            <i className="practice-coin" />
            {game.gold}
          </b>
        </div>
        <div className="practice-stat">
          <span className="muted small">重新整理</span>
          <b>{game.rolls} 次</b>
        </div>
        <div className="practice-stat">
          <span className="muted small">用時</span>
          <b>{fmtTime(elapsed)}</b>
        </div>
        <div className="practice-stat">
          <span className="muted small">錯過目標</span>
          <b className={game.misses ? 'practice-bad' : ''}>{game.misses}</b>
        </div>
        <div className="practice-stat">
          <span className="muted small">等級 {setup.level}</span>
          <span className="practice-odds-mini">
            {odds.map((p, i) => (p > 0 ? <span key={i} className={`cost-text-${i + 1}`}>{p}</span> : null))}
          </span>
        </div>
        {best && (
          <div className="practice-stat">
            <span className="muted small">最佳</span>
            <b>{fmtTime(best.ms)}</b>
          </div>
        )}
      </section>

      <section className="panel practice-targets">
        {setup.targets.map((t) => {
          const c = champ.get(t.id);
          if (!c) return null;
          const n = game.owned[t.id] ?? 0;
          const stars3 = Math.floor(n / 9);
          const stars2 = Math.floor((n % 9) / 3);
          const ones = n % 3;
          const done = n >= setup.goal;
          return (
            <div key={t.id} className={`practice-target ${done ? 'done' : ''}`}>
              <ChampIcon c={c} size={44} link={false} tip={false} star={done ? (setup.goal === 9 ? 3 : 2) : undefined} />
              <div className="practice-target-info">
                <div className="practice-target-name">
                  <b>{c.name}</b>
                  <span key={n} className="practice-count practice-pop">{n}/{setup.goal}</span>
                </div>
                <div className="practice-progress">
                  <div style={{ width: `${Math.min(100, (n / setup.goal) * 100)}%` }} />
                </div>
                <div className="practice-bench">
                  {Array.from({ length: stars3 }, (_, i) => <span key={`3-${i}`} className="practice-unit s3">★★★</span>)}
                  {Array.from({ length: stars2 }, (_, i) => <span key={`2-${i}`} className="practice-unit s2">★★</span>)}
                  {Array.from({ length: ones }, (_, i) => <span key={`1-${i}`} className="practice-unit s1">★</span>)}
                  {n === 0 && <span className="muted small">備戰席空空如也</span>}
                </div>
              </div>
            </div>
          );
        })}
        {game.extra > 0 && <div className="muted small practice-extra">誤買其他英雄 {game.extra} 張</div>}
      </section>

      <section className={`practice-shop-wrap ${game.end ? 'over' : ''}`}>
        {setup.reaction && !game.end && (
          <div className="practice-react-bar">
            <div key={game.shopKey} style={{ animationDuration: `${REACT_MS}ms` }} className={reactLeft > 0 ? '' : 'empty'} />
          </div>
        )}
        <div className="practice-shop" key={game.shopKey}>
          {game.shop.map((i, slot) => {
            if (i < 0) {
              return (
                <div key={slot} className="practice-slot empty" style={slotVar(slot)}>
                  {game.floatSlot === slot && <span key={game.floatKey} className="practice-float">+1</span>}
                </div>
              );
            }
            const c = champ.get(game.eng.ids[i]);
            if (!c) return <div key={slot} className="practice-slot empty" />;
            const target = setup.targets.some((t) => t.id === c.id);
            const poor = game.gold < c.cost;
            return (
              <div
                key={slot}
                role="button"
                tabIndex={0}
                className={`practice-slot cost-${c.cost} ${target && setup.hint ? 'is-target' : ''} ${poor ? 'poor' : ''}`}
                style={slotVar(slot)}
                onClick={() => onBuy(slot)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onBuy(slot);
                  }
                }}
                title={poor ? '金幣不足' : `購買 ${c.name}（${c.cost} 金）`}
              >
                <ChampIcon c={c} size={72} link={false} tip={false} />
                <div className="practice-slot-foot">
                  <span className="practice-slot-name">{c.name}</span>
                  <span className="practice-slot-cost">
                    <i className="practice-coin" />
                    {c.cost}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
        <div className="practice-actions">
          <button className="primary practice-roll" disabled={!!game.end || game.gold < REROLL_COST} onClick={onRoll}>
            重新整理（{REROLL_COST} 金）<kbd>D</kbd>
          </button>
          {!game.end && <button onClick={onQuit}>放棄這局</button>}
        </div>
        {game.end && (
          <ResultCard game={game} spent={spent} elapsed={elapsed} expect={expect} newRecord={newRecord} onAgain={onAgain} onSetup={onSetup} />
        )}
      </section>
    </div>
  );
}

function ResultCard({
  game, spent, elapsed, expect, newRecord, onAgain, onSetup,
}: {
  game: Game;
  spent: number;
  elapsed: number;
  expect: Expect | null;
  newRecord: boolean;
  onAgain: () => void;
  onSetup: () => void;
}) {
  const win = game.end === 'win';
  const title = win ? '搜到了！' : game.end === 'broke' ? '沒錢了…' : '已放棄';
  const avgReact = game.reactions.length ? game.reactions.reduce((a, b) => a + b, 0) / game.reactions.length : null;
  const luck = expect && win ? expect.cdf(game.rolls) : null;
  return (
    <div className={`practice-result ${win ? 'win' : 'lose'}`}>
      <div className="practice-result-title">
        {title}
        {newRecord && <span className="practice-record-badge">新紀錄！</span>}
      </div>
      <div className="practice-result-grid">
        <div><span>花費金幣</span><b>{spent} 金</b></div>
        <div><span>重新整理</span><b>{game.rolls} 次</b></div>
        <div><span>用時</span><b>{fmtTime(elapsed)}</b></div>
        <div><span>錯過目標</span><b>{game.misses} 張</b></div>
        {avgReact != null && <div><span>平均反應</span><b>{(avgReact / 1000).toFixed(2)} 秒</b></div>}
      </div>
      {!expect ? (
        <div className="muted small">計算期望值中…</div>
      ) : (
        <div className="practice-compare">
          <div>
            期望約需 <b>{expect.avgRolls.toFixed(1)}</b> 次重新整理、<b>{expect.avgGold.toFixed(0)}</b> 金（含購買）
            <span className="muted small">（{expect.method}）</span>
          </div>
          <div>
            起始 {game.setup.gold} 金能完成的機率約 <b>{pct(expect.pStart)}</b>
          </div>
          {luck != null && (
            <div>
              {game.rolls <= expect.avgRolls ? '比平均更快！' : '比平均慢一點。'}只有 <b>{pct(luck)}</b> 的對局能在 {game.rolls} 次內搜齊
              {luck <= 0.2 ? '，手氣超好 ✨' : luck >= 0.8 ? '，這局真的很卡牌' : ''}
            </div>
          )}
          {!win && game.end === 'broke' && (
            <div className="muted small">
              沒搜到不一定是你的錯：照這個設定，平均要 {expect.avgGold.toFixed(0)} 金。
            </div>
          )}
        </div>
      )}
      <div className="practice-result-actions">
        <button className="primary" onClick={onAgain}>再玩一次</button>
        <button onClick={onSetup}>修改設定</button>
      </div>
    </div>
  );
}
