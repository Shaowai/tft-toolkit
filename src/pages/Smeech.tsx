import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChampIcon, LockIcon, TraitTip, unlockText } from '../components/Icons';
import { Tooltip } from '../components/Tooltip';
import { useGame } from '../data/SetDataContext';
import { compToBoard, encodeBoard } from '../lib/share';
import { COLLAB, isUniqueTrait, KDA, SMEECH, solveSmeech, type RouteKind, type SmeechInput, type SmeechResult } from '../lib/smeech';
import { copyText, encodeTeamCode } from '../lib/teamcode';
import type { Champion, Comp } from '../types';

const STORE = 'tft-toolkit:smeech';
const TARGET = 9;

interface Settings {
  level: 9 | 10;
  extra: number;
  collab: string[];
  skipCollab: boolean;
  emblems: Record<string, number>;
  unlocked: string[];
  owned: string[];
  kdaStar: number;
}
const DEFAULTS: Settings = { level: 9, extra: 0, collab: [], skipCollab: false, emblems: {}, unlocked: [], owned: [], kdaStar: 2 };

function loadSettings(): Settings {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(STORE) ?? '{}') };
  } catch {
    return DEFAULTS;
  }
}

const ROUTE_LABEL: Record<RouteKind, { name: string; hint: string }> = {
  best: { name: '推薦', hint: '以 9 級最好找的 3–5 費為主' },
  cheap: { name: '最省經濟', hint: '總費用最低，適合錢不夠的時候' },
  alt: { name: '換條路線', hint: '盡量換掉「推薦」用到的英雄，被卡牌時看這個' },
  alt2: { name: '換條路線 2', hint: '再換一批英雄' },
};

export default function SmeechPage() {
  const data = useGame();
  const navigate = useNavigate();
  const smeech = data.champ.get(SMEECH);
  const [s, setS] = useState<Settings>(loadSettings);
  const [routeIdx, setRouteIdx] = useState(0);
  const [bought, setBought] = useState<Set<string>>(new Set());
  const [results, setResults] = useState<SmeechResult[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const [picker, setPicker] = useState<'collab' | 'owned' | null>(null);

  useEffect(() => localStorage.setItem(STORE, JSON.stringify(s)), [s]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 2200);
    return () => clearTimeout(t);
  }, [toast]);

  const set = (patch: Partial<Settings>) => setS((prev) => ({ ...prev, ...patch }));
  const size = s.level + s.extra;
  const input: SmeechInput = useMemo(
    () => ({
      size,
      collab: s.skipCollab ? [] : s.collab,
      emblems: s.emblems,
      unlocked: s.unlocked,
      owned: s.owned,
      kdaStar: s.kdaStar,
      target: TARGET,
    }),
    [size, s],
  );

  useEffect(() => {
    setBusy(true);
    const t = setTimeout(() => {
      setResults(solveSmeech(data, input));
      setBusy(false);
    }, 120);
    return () => clearTimeout(t);
  }, [data, input]);
  useEffect(() => setBought(new Set()), [results, routeIdx]);
  useEffect(() => {
    if (results && routeIdx >= results.length) setRouteIdx(0);
  }, [results, routeIdx]);

  const lockable = data.champions.filter((c) => c.unlock && c.cost <= 5);
  const shopPool = data.champions.filter((c) => c.cost <= 5 && (!c.unlock || s.unlocked.includes(c.id)));
  const emblemTraits = data.traits.filter((t) => !isUniqueTrait(t) && t.id !== COLLAB);
  const route = results?.[routeIdx];

  const toggleIn = (key: 'collab' | 'owned' | 'unlocked', id: string, max = 99) =>
    setS((prev) => {
      const cur = prev[key];
      if (cur.includes(id)) return { ...prev, [key]: cur.filter((x) => x !== id) };
      return cur.length < max ? { ...prev, [key]: [...cur, id] } : prev;
    });
  const setEmblem = (id: string, delta: number) =>
    setS((prev) => {
      const n = Math.max(0, (prev.emblems[id] ?? 0) + delta);
      const emblems = { ...prev.emblems };
      if (n) emblems[id] = n;
      else delete emblems[id];
      return { ...prev, emblems };
    });

  const asComp = (r: SmeechResult): Comp => ({
    id: 'smeech',
    name: '斯米奇解鎖',
    tier: 'X',
    units: r.units.map((id) => ({ id, star: 1 })),
    source: 'custom',
  });

  return (
    <div className="page smeech-page">
      <div className="page-head">
        <h1>斯米奇解鎖</h1>
      </div>

      <section className="panel smeech-hero">
        {smeech && <ChampIcon c={smeech} size={64} link />}
        <div className="smeech-hero-text">
          <b>斯米奇（7 費）解鎖條件</b>
          <div className="smeech-rule">
            <span className="rule-step">① 等級 9 以上</span>
            <span className="rule-step">② 同時啟動 <b>{TARGET}</b> 個以上「非唯一」羈絆</span>
          </div>
          <div className="muted small">
            「非唯一」＝不是只有一名英雄的專屬羈絆（例如「作曲」「8-Bit」不算）。合作、紋章給的羈絆都算；K/DA 是算星級總和。
            {smeech?.unlock && <> 遊戲說明：{unlockText(smeech)}</>}
          </div>
        </div>
      </section>

      <div className="smeech-layout">
        <aside className="smeech-settings">
          <section className="panel">
            <h3>1. 上場人數</h3>
            <div className="row-gap">
              <div className="seg">
                {([9, 10] as const).map((l) => (
                  <button key={l} className={s.level === l ? 'on' : ''} onClick={() => set({ level: l })}>
                    {l} 級
                  </button>
                ))}
              </div>
              <span className="muted small">額外人口</span>
              <div className="stepper">
                <button onClick={() => set({ extra: Math.max(0, s.extra - 1) })} disabled={!s.extra}>−</button>
                <b>{s.extra}</b>
                <button onClick={() => set({ extra: Math.min(3, s.extra + 1) })}>＋</button>
              </div>
            </div>
            <div className="muted small">共 {size} 名英雄（加人口的強化符文、道具都算在額外人口）</div>
          </section>

          <section className="panel">
            <h3>
              2. 本場合作英雄
              <span className="muted small"> {s.skipCollab ? '略過' : `${s.collab.length}/6`}</span>
            </h3>
            <div className="muted small">每場開局會隨機選 5–6 名英雄多一個「合作」羈絆（3／5 人啟動），能大幅降低難度。</div>
            {!s.skipCollab && (
              <div className="picked">
                {s.collab.map((id) => {
                  const c = data.champ.get(id);
                  return c ? (
                    <span key={id} className="picked-unit" title="點擊移除" onClick={() => toggleIn('collab', id)}>
                      <ChampIcon c={c} size={38} link={false} tip={false} />
                      <i>✕</i>
                    </span>
                  ) : null;
                })}
                {s.collab.length < 6 && (
                  <button className="add-btn" onClick={() => setPicker(picker === 'collab' ? null : 'collab')}>
                    {picker === 'collab' ? '完成' : '＋ 選擇'}
                  </button>
                )}
              </div>
            )}
            {picker === 'collab' && !s.skipCollab && (
              <ChampPicker pool={shopPool} selected={s.collab} onToggle={(id) => toggleIn('collab', id, 6)} />
            )}
            <label className="check">
              <input type="checkbox" checked={s.skipCollab} onChange={(e) => set({ skipCollab: e.target.checked })} />
              不考慮合作（還不知道名單）
            </label>
          </section>

          <section className="panel">
            <h3>3. 已有紋章</h3>
            <div className="emblem-list">
              {Object.entries(s.emblems).map(([id, n]) => {
                const t = data.trait.get(id);
                if (!t) return null;
                return (
                  <span key={id} className="emblem-chip">
                    <img src={t.icon} alt="" />
                    {t.name}
                    {n > 1 && <b>×{n}</b>}
                    <button onClick={() => setEmblem(id, -1)} title="移除一個">−</button>
                    <button onClick={() => setEmblem(id, 1)} title="再加一個">＋</button>
                  </span>
                );
              })}
            </div>
            <select value="" onChange={(e) => e.target.value && setEmblem(e.target.value, 1)}>
              <option value="">＋ 加入紋章…</option>
              {emblemTraits.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
            <div className="muted small">每個紋章讓該羈絆 +1（K/DA 紋章 +{s.kdaStar} 星）。</div>
          </section>

          <section className="panel">
            <h3>
              4. 已解鎖的英雄 <span className="muted small">{s.unlocked.length}/{lockable.length}</span>
            </h3>
            <div className="muted small">
              <LockIcon size={11} /> 需要解鎖的英雄預設不會出現在商店，點一下標記為已解鎖才會被排進陣容。
            </div>
            <div className="lock-grid">
              {lockable.map((c) => {
                const on = s.unlocked.includes(c.id);
                return (
                  <div key={c.id} className={`lock-item ${on ? 'on' : ''}`} onClick={() => toggleIn('unlocked', c.id)}>
                    <ChampIcon c={c} size={36} link={false} tip={false} dim={!on} />
                    <div>
                      <b>{c.name}</b>
                      <span className="muted">{unlockText(c)}</span>
                    </div>
                    <span className="lock-state">{on ? '已解鎖' : '未解鎖'}</span>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="panel">
            <h3>5. 場上已有（改陣用）</h3>
            <div className="muted small">選了的英雄一定會保留，其餘位置才換人，適合打到一半想轉斯米奇。</div>
            <div className="picked">
              {s.owned.map((id) => {
                const c = data.champ.get(id);
                return c ? (
                  <span key={id} className="picked-unit" title="點擊移除" onClick={() => toggleIn('owned', id)}>
                    <ChampIcon c={c} size={38} link={false} tip={false} />
                    <i>✕</i>
                  </span>
                ) : null;
              })}
              {s.owned.length < size && (
                <button className="add-btn" onClick={() => setPicker(picker === 'owned' ? null : 'owned')}>
                  {picker === 'owned' ? '完成' : '＋ 選擇'}
                </button>
              )}
            </div>
            {picker === 'owned' && (
              <ChampPicker
                pool={data.champions.filter((c) => c.cost <= 5)}
                selected={s.owned}
                onToggle={(id) => toggleIn('owned', id, size)}
              />
            )}
          </section>

          <section className="panel">
            <h3>K/DA 星級估算</h3>
            <div className="row-gap">
              <div className="seg small">
                {[1, 2, 3].map((n) => (
                  <button key={n} className={s.kdaStar === n ? 'on' : ''} onClick={() => set({ kdaStar: n })}>
                    每名 {n}★
                  </button>
                ))}
              </div>
            </div>
            <div className="muted small">K/DA 羈絆數的是星級總和，9 級時多半是 2 星。</div>
          </section>

          <button className="reset-btn" onClick={() => setS(DEFAULTS)}>全部重設</button>
        </aside>

        <main className="smeech-results">
          {!results ? (
            <div className="panel muted">計算中…</div>
          ) : results.length === 0 ? (
            <div className="panel muted">沒有可用的英雄。</div>
          ) : (
            <>
              <div className="route-tabs">
                {results.map((r, i) => (
                  <button key={r.kind} className={`route-tab ${i === routeIdx ? 'on' : ''}`} onClick={() => setRouteIdx(i)}>
                    <span>{ROUTE_LABEL[r.kind].name}</span>
                    <b className={r.activeCount >= TARGET ? 'ok' : 'bad'}>
                      {r.activeCount}/{TARGET}
                    </b>
                    <small>{r.cost} 金</small>
                  </button>
                ))}
                {busy && <span className="muted small">重新計算中…</span>}
              </div>

              {route && (
                <section className="panel route-card">
                  <div className="route-head">
                    <div className={`route-count ${route.activeCount >= TARGET ? 'ok' : 'bad'}`}>
                      <b>{route.activeCount}</b>
                      <span>/ {TARGET}</span>
                    </div>
                    <div>
                      <div className="route-verdict">
                        {route.activeCount >= TARGET
                          ? route.activeCount > TARGET
                            ? `可以解鎖斯米奇，還多 ${route.activeCount - TARGET} 個羈絆的緩衝`
                            : '剛好可以解鎖斯米奇'
                          : `還差 ${TARGET - route.activeCount} 個羈絆：試試加人口、紋章，或選合作英雄`}
                      </div>
                      <div className="muted small">{ROUTE_LABEL[route.kind].hint}</div>
                    </div>
                  </div>

                  <h4>
                    陣容（點英雄標記已買到）
                    <span className="muted"> 已買 {bought.size}/{route.units.length}・總費用 {route.cost} 金（1 星）</span>
                  </h4>
                  <div className="route-units">
                    {route.units.map((id) => {
                      const c = data.champ.get(id);
                      if (!c) return null;
                      const has = bought.has(id);
                      const isCollab = !s.skipCollab && s.collab.includes(id);
                      return (
                        <div
                          key={id}
                          className={`route-unit ${has ? 'bought' : ''}`}
                          onClick={() => {
                            const next = new Set(bought);
                            if (has) next.delete(id);
                            else next.add(id);
                            setBought(next);
                          }}
                        >
                          <ChampIcon c={c} size={54} link={false} onClick={() => undefined} />
                          {has && <span className="bought-mark">✓</span>}
                          <span className="ru-name">{c.name}</span>
                          <span className={`ru-tag ${route.core.has(id) ? 'core' : 'fill'}`}>
                            {route.core.has(id) ? '核心' : '補位'}
                          </span>
                          {isCollab && <span className="ru-collab">合作</span>}
                        </div>
                      );
                    })}
                  </div>
                  <div className="muted small">
                    「核心」拿掉就會少一個羈絆；「補位」可以換成其他有相同羈絆的英雄。
                  </div>

                  <h4>啟動中的羈絆（{route.active.length}）</h4>
                  <div className="route-traits">
                    {route.active.map(({ trait, count, min }) => (
                      <Tooltip key={trait.id} content={<TraitTip t={trait} count={count} />}>
                        <span className={`rt-chip ${trait.id === COLLAB ? 'collab' : ''}`}>
                          <img src={trait.icon} alt="" />
                          {trait.name}
                          <b>
                            {count}
                            {trait.id === KDA ? '★' : ''}
                          </b>
                          <small>/{min}</small>
                        </span>
                      </Tooltip>
                    ))}
                  </div>
                  {route.near.length > 0 && (
                    <>
                      <h4>差一點就能多一個（備案）</h4>
                      <div className="route-traits">
                        {route.near.map(({ trait, count, need }) => (
                          <Tooltip key={trait.id} content={<TraitTip t={trait} count={count} />}>
                            <span className="rt-chip near">
                              <img src={trait.icon} alt="" />
                              {trait.name}
                              <small>差 {need}</small>
                            </span>
                          </Tooltip>
                        ))}
                      </div>
                    </>
                  )}

                  <div className="detail-actions">
                    <button
                      className="primary"
                      onClick={() => {
                        const board = compToBoard(asComp(route), (id) => data.champ.get(id)?.stats.range ?? 1);
                        navigate(`/builder?b=${encodeBoard(board)}`);
                      }}
                    >
                      在組隊模擬器開啟
                    </button>
                    <button
                      onClick={async () =>
                        setToast((await copyText(encodeTeamCode(asComp(route).units, data))) ? '已複製陣容碼：到遊戲的隊伍規劃器按「貼上」' : '複製失敗')
                      }
                    >
                      複製陣容碼
                    </button>
                  </div>
                </section>
              )}
              <p className="muted small">
                計算方式：在目前商店會出現的 1–5 費英雄中，找出能同時啟動最多非唯一羈絆的組合；同樣羈絆數時依路線偏好挑選。
                參考 smeech9.pages.dev 的思路重新設計。
              </p>
            </>
          )}
        </main>
      </div>
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

function ChampPicker({ pool, selected, onToggle }: { pool: Champion[]; selected: string[]; onToggle: (id: string) => void }) {
  const [cost, setCost] = useState<number | null>(null);
  const [q, setQ] = useState('');
  const list = pool
    .filter((c) => (!cost || c.cost === cost) && (!q || c.name.includes(q)))
    .sort((a, b) => a.cost - b.cost || a.name.localeCompare(b.name));
  return (
    <div className="champ-picker">
      <div className="row-gap">
        <input className="search small" placeholder="搜尋英雄" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="chips">
          {[1, 2, 3, 4, 5].map((c) => (
            <button key={c} className={`chip cost-chip-${c} ${cost === c ? 'on' : ''}`} onClick={() => setCost(cost === c ? null : c)}>
              {c}
            </button>
          ))}
        </div>
      </div>
      <div className="picker-grid">
        {list.map((c) => (
          <ChampIcon key={c.id} c={c} size={38} link={false} dim={!selected.includes(c.id)} onClick={() => onToggle(c.id)} />
        ))}
      </div>
    </div>
  );
}
