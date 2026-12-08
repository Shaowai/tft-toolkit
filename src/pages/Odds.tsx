import { useMemo, useState } from 'react';
import { ChampIcon } from '../components/Icons';
import { useGame } from '../data/SetDataContext';
import { atLeast, expectedRolls, POOL_SIZE, REROLL_COST, rollDistribution, SHOP_ODDS } from '../lib/odds';

const MAX_GOLD = 150;

export default function OddsPage() {
  const data = useGame();
  const shopChamps = data.champions.filter((c) => !c.variant && c.cost <= 5);
  const distinctByCost = useMemo(() => {
    const m = [0, 0, 0, 0, 0];
    for (const c of shopChamps) m[c.cost - 1]++;
    return m;
  }, [shopChamps]);

  const [level, setLevel] = useState(7);
  const [champId, setChampId] = useState(shopChamps.find((c) => c.cost === 3)?.id ?? shopChamps[0].id);
  const champ = data.champ.get(champId)!;
  const cost = champ.cost;
  const [owned, setOwned] = useState(2);
  const [othersHold, setOthersHold] = useState(3);
  const [otherTaken, setOtherTaken] = useState(10);
  const [gold, setGold] = useState(50);
  const [goal, setGoal] = useState<3 | 9>(9);
  const [distinctOverride, setDistinctOverride] = useState<number | null>(null);
  const distinct = distinctOverride ?? distinctByCost[cost - 1];

  const want = Math.max(0, goal - owned);
  const maxRolls = Math.floor(MAX_GOLD / REROLL_COST);
  const dists = useMemo(
    () =>
      rollDistribution(
        { level, cost, distinct, targetTaken: owned + othersHold, otherTaken, want: Math.max(1, want) },
        maxRolls,
      ),
    [level, cost, distinct, owned, othersHold, otherTaken, want, maxRolls],
  );
  const rolls = Math.floor(gold / REROLL_COST);
  const atGold = dists[Math.min(rolls, maxRolls)];
  const left = Math.max(0, POOL_SIZE[cost - 1] - owned - othersHold);
  const impossible = want > left;
  const expGold = expectedRolls(dists, Math.max(1, want)) * REROLL_COST;

  return (
    <div className="page">
      <div className="page-head">
        <h1>搜牌機率計算器</h1>
      </div>
      <div className="odds-layout">
        <section className="panel odds-form">
          <label>
            目標英雄
            <select value={champId} onChange={(e) => setChampId(e.target.value)}>
              {[1, 2, 3, 4, 5].map((c) => (
                <optgroup key={c} label={`${c} 費`}>
                  {shopChamps.filter((x) => x.cost === c).map((x) => (
                    <option key={x.id} value={x.id}>{x.name}</option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <div className="odds-champ">
            <ChampIcon c={champ} size={56} />
            <div className="small muted">
              每隻 {POOL_SIZE[cost - 1]} 張 · 卡池剩 <b className="hl-text">{left}</b> 張
            </div>
          </div>
          <label>
            等級：<b>{level}</b>
            <input type="range" min={1} max={10} value={level} onChange={(e) => setLevel(Number(e.target.value))} />
          </label>
          <label>
            目標
            <div className="seg small">
              <button className={goal === 3 ? 'on' : ''} onClick={() => setGoal(3)}>2 星（3 張）</button>
              <button className={goal === 9 ? 'on' : ''} onClick={() => setGoal(9)}>3 星（9 張）</button>
            </div>
          </label>
          <NumField label="自己已有張數" value={owned} max={goal} onChange={setOwned} />
          <NumField label="對手持有張數" value={othersHold} max={POOL_SIZE[cost - 1]} onChange={setOthersHold} />
          <NumField label={`其他 ${cost} 費英雄已被拿走張數`} value={otherTaken} max={200} onChange={setOtherTaken} />
          <NumField label={`${cost} 費英雄種類數`} value={distinct} max={30} onChange={(v) => setDistinctOverride(v)} />
          <NumField label="可用金幣" value={gold} max={MAX_GOLD} step={2} onChange={setGold} />
        </section>

        <section className="panel odds-result">
          {want === 0 ? (
            <div className="big-result">已經湊齊了 🎉</div>
          ) : impossible ? (
            <div className="big-result bad">卡池只剩 {left} 張，不可能再拿到 {want} 張</div>
          ) : (
            <>
              <div className="big-result">
                花 <b>{gold}</b> 金（{rolls} 次刷新）湊齊 {goal === 3 ? '2 星' : '3 星'} 的機率
                <div className="big-num">{(atLeast(atGold, want) * 100).toFixed(1)}%</div>
                <div className="muted small">平均需要約 {expGold.toFixed(0)} 金（以最多 {MAX_GOLD} 金計算）</div>
              </div>
              <div className="at-least">
                {Array.from({ length: want }, (_, i) => i + 1).map((k) => (
                  <div key={k}>
                    <span className="muted">至少 {k} 張</span>
                    <b>{(atLeast(atGold, k) * 100).toFixed(1)}%</b>
                  </div>
                ))}
              </div>
              <OddsChart dists={dists} want={want} gold={gold} />
            </>
          )}
          <h4>各等級商店機率（%）</h4>
          <table className="odds-table">
            <thead>
              <tr>
                <th>等級</th>
                {[1, 2, 3, 4, 5].map((c) => (
                  <th key={c} className={`cost-text-${c}`}>{c} 費</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {SHOP_ODDS.map((row, i) => (
                <tr key={i} className={i + 1 === level ? 'hl' : ''} onClick={() => setLevel(i + 1)}>
                  <td>{i + 1}</td>
                  {row.map((p, c) => (
                    <td key={c} className={c + 1 === cost ? 'hl-col' : ''}>{p}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <div className="muted small">機率與卡池數量取自近期賽季公布值，可在 src/lib/odds.ts 調整。</div>
        </section>
      </div>
    </div>
  );
}

function NumField({ label, value, max, step = 1, onChange }: { label: string; value: number; max: number; step?: number; onChange: (v: number) => void }) {
  return (
    <label className="num-field">
      {label}
      <span className="num-box">
        <button type="button" onClick={() => onChange(Math.max(0, value - step))}>−</button>
        <input type="number" min={0} max={max} step={step} value={value} onChange={(e) => onChange(Math.max(0, Math.min(max, Number(e.target.value) || 0)))} />
        <button type="button" onClick={() => onChange(Math.min(max, value + step))}>＋</button>
      </span>
    </label>
  );
}

function OddsChart({ dists, want, gold }: { dists: number[][]; want: number; gold: number }) {
  const W = 520;
  const H = 200;
  const pad = { l: 36, r: 12, t: 10, b: 26 };
  const n = dists.length - 1;
  const x = (r: number) => pad.l + (r / n) * (W - pad.l - pad.r);
  const y = (p: number) => pad.t + (1 - p) * (H - pad.t - pad.b);
  const line = (k: number) => dists.map((d, r) => `${r ? 'L' : 'M'}${x(r).toFixed(1)},${y(atLeast(d, k)).toFixed(1)}`).join('');
  const r = Math.min(n, Math.floor(gold / REROLL_COST));
  return (
    <svg className="odds-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="機率對金幣折線圖">
      {[0, 0.25, 0.5, 0.75, 1].map((p) => (
        <g key={p}>
          <line x1={pad.l} x2={W - pad.r} y1={y(p)} y2={y(p)} className="grid" />
          <text x={pad.l - 6} y={y(p) + 4} textAnchor="end">{p * 100}%</text>
        </g>
      ))}
      {[0, 25, 50, 75].map((rr) => (
        <text key={rr} x={x(rr)} y={H - 8} textAnchor="middle">{rr * REROLL_COST} 金</text>
      ))}
      {want > 1 && <path d={line(1)} className="series-a" />}
      <path d={line(want)} className="series-b" />
      <line x1={x(r)} x2={x(r)} y1={pad.t} y2={H - pad.b} className="cursor" />
      <circle cx={x(r)} cy={y(atLeast(dists[r], want))} r={4} className="dot" />
      <g className="legend" transform={`translate(${pad.l + 8},${pad.t + 12})`}>
        <rect width={10} height={3} y={-3} className="sw-b" />
        <text x={14}>湊齊目標</text>
        {want > 1 && (
          <>
            <rect x={84} width={10} height={3} y={-3} className="sw-a" />
            <text x={98}>至少 1 張</text>
          </>
        )}
      </g>
    </svg>
  );
}
