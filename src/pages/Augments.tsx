import './Augments.css';
import { useEffect, useMemo, useState } from 'react';
import { AUG_TIER_NAME, AugmentIcon } from '../components/Icons';
import { useGame } from '../data/SetDataContext';
import { computeTraits } from '../lib/traits';
import type { Augment } from '../types';

type MetaTier = 'S' | 'A' | 'B' | 'C' | 'D';

interface AugmentStatRow {
  id: string;
  metaTier?: MetaTier;
}

interface AugmentStatsFile {
  fetchedAt: string;
  setNumber: number;
  patch: string;
  rank: string;
  days: number;
  tierList?: { author: string; updatedAt: string | null };
  augments: AugmentStatRow[];
  compAugments?: Record<string, string[]>;
}

type Load = { state: 'loading' } | { state: 'missing'; reason: string } | { state: 'ok'; file: AugmentStatsFile };

const META_TIERS: MetaTier[] = ['S', 'A', 'B', 'C', 'D'];
const SCRIPT = 'node scripts/metatft-augments.mjs';

const tierRank = (t?: MetaTier) => (t ? META_TIERS.indexOf(t) : META_TIERS.length);

interface Row {
  a: Augment;
  s: AugmentStatRow;
  rec: boolean;
  traitHits: string[];
}

export default function AugmentsPage() {
  const data = useGame();
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [tier, setTier] = useState(0);
  const [q, setQ] = useState('');
  const [compId, setCompId] = useState('');
  const [onlyRelated, setOnlyRelated] = useState(true);

  useEffect(() => {
    let alive = true;
    fetch(`${import.meta.env.BASE_URL}data/augment-stats.json`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j: AugmentStatsFile | null) => {
        if (!alive) return;
        if (!j || !Array.isArray(j.augments)) setLoad({ state: 'missing', reason: '還沒有強化符文統計資料。' });
        else if (j.setNumber !== data.setNumber) setLoad({ state: 'missing', reason: `強化符文資料是第 ${j.setNumber} 季的，和目前的遊戲資料（第 ${data.setNumber} 季）不符。` });
        else setLoad({ state: 'ok', file: j });
      })
      .catch(() => alive && setLoad({ state: 'missing', reason: '還沒有強化符文統計資料。' }));
    return () => {
      alive = false;
    };
  }, [data.setNumber]);

  const file = load.state === 'ok' ? load.file : null;
  const hasMetaTier = !!file?.augments.some((x) => x.metaTier);

  const comps = useMemo(
    () => [...(data.community?.comps ?? [])].sort((a, b) => (a.stats?.avgPlace ?? 9) - (b.stats?.avgPlace ?? 9)),
    [data.community],
  );
  const comp = comps.find((c) => c.id === compId) ?? null;
  const compRec = useMemo(() => new Set(comp ? comp.augments ?? file?.compAugments?.[comp.id] ?? [] : []), [comp, file]);
  const compTraits = useMemo(() => {
    if (!comp) return new Map<string, string>();
    return new Map(
      computeTraits(comp.units, data)
        .filter((s) => s.active && Math.min(...s.trait.breakpoints.map((b) => b.min)) > 1)
        .map((s) => [s.trait.id, s.trait.name]),
    );
  }, [comp, data]);

  const rows = useMemo<Row[]>(() => {
    if (!file) return [];
    const out: Row[] = [];
    for (const s of file.augments) {
      const a = data.augment.get(s.id);
      if (!a) continue;
      const traitHits = (a.traits ?? []).filter((t) => compTraits.has(t)).map((t) => compTraits.get(t)!);
      out.push({ a, s, rec: compRec.has(a.id), traitHits });
    }
    return out;
  }, [file, data, compRec, compTraits]);

  const count = (t: number) => rows.filter((r) => t === 0 || r.a.tier === t).length;

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows
      .filter((r) => tier === 0 || r.a.tier === tier)
      .filter((r) => !needle || r.a.name.toLowerCase().includes(needle) || r.a.desc.toLowerCase().includes(needle))
      .filter((r) => !comp || !onlyRelated || r.rec || r.traitHits.length > 0)
      .sort((x, y) => {
        if (comp) {
          const d = Number(y.rec) - Number(x.rec) || Number(y.traitHits.length > 0) - Number(x.traitHits.length > 0);
          if (d) return d;
        }
        return tierRank(x.s.metaTier) - tierRank(y.s.metaTier) || y.a.tier - x.a.tier || x.a.name.localeCompare(y.a.name, 'zh-Hant');
      });
  }, [rows, tier, q, comp, onlyRelated]);

  if (load.state === 'loading') {
    return (
      <div className="page aug-page">
        <p className="empty">載入強化符文資料中…</p>
      </div>
    );
  }
  if (load.state === 'missing') {
    return (
      <div className="page aug-page">
        <div className="page-head">
          <h1>海克斯強化排行</h1>
        </div>
        <div className="panel aug-missing">
          <p>{load.reason}</p>
          <p>
            請在專案資料夾執行 <code>{SCRIPT}</code>，從 MetaTFT 下載強化符文評級後重新整理這一頁。
          </p>
        </div>
      </div>
    );
  }

  const f = load.file;
  const fetched = new Date(f.fetchedAt).toLocaleString('zh-TW', { dateStyle: 'short', timeStyle: 'short' });

  return (
    <div className="page aug-page">
      <div className="page-head">
        <h1>海克斯強化排行</h1>
        <span className="muted small">
          資料來源：<a href="https://www.metatft.com/" target="_blank" rel="noreferrer">MetaTFT</a>
          {f.tierList ? `（評級：${f.tierList.author}）` : ''} · {f.patch ? `${f.patch} 版 · ` : ''}
          {fetched} 擷取
        </span>
      </div>

      <div className="banner info">
        下表依 MetaTFT 編輯整理的評級{f.tierList ? `（${f.tierList.author}）` : ''}排序。依 Riot 的第三方工具規定，這裡不顯示強化符文的勝率與平均名次。
      </div>

      <section className="panel">
        <div className="aug-toolbar">
          <div className="seg small">
            {[0, 1, 2, 3].map((t) => (
              <button key={t} className={`${tier === t ? 'on' : ''} ${t ? `aug-tier-text-${t}` : ''}`} onClick={() => setTier(t)}>
                {t === 0 ? '全部階級' : AUG_TIER_NAME[t]}（{count(t)}）
              </button>
            ))}
          </div>
          <input className="aug-search" type="search" placeholder="搜尋名稱或效果…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>

        {comps.length > 0 && (
          <div className="aug-comp-bar">
            <label>
              適合陣容
              <select value={compId} onChange={(e) => setCompId(e.target.value)}>
                <option value="">（不限）</option>
                {comps.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.tier} · {c.name}
                    {c.style ? `（${c.style}）` : ''}
                  </option>
                ))}
              </select>
            </label>
            {comp && (
              <>
                <label className="aug-check">
                  <input type="checkbox" checked={onlyRelated} onChange={(e) => setOnlyRelated(e.target.checked)} />
                  只顯示相關
                </label>
                <span className="muted small">
                  {compRec.size ? `推薦 ${compRec.size} 個` : '這個陣容沒有推薦清單'}
                  {compTraits.size ? `；主要羈絆：${[...compTraits.values()].join('、')}` : ''}
                </span>
              </>
            )}
          </div>
        )}

        {list.length === 0 ? (
          <p className="empty">沒有符合條件的強化符文。</p>
        ) : (
          <div className="aug-table-wrap">
            <table className="stat-table aug-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>強化符文</th>
                  {hasMetaTier && <th>評級</th>}
                  <th>效果</th>
                </tr>
              </thead>
              <tbody>
                {list.map((r, i) => {
                  const cls = r.rec ? 'aug-rec' : r.traitHits.length ? 'aug-trait-hit' : '';
                  return (
                    <tr key={r.a.id} className={cls}>
                      <td className="muted">{i + 1}</td>
                      <td>
                        <span className="aug-name">
                          <AugmentIcon a={r.a} size={30} />
                          <span className="aug-name-text">
                            <b>{r.a.name}</b>
                            <span className={`aug-tier-label aug-tier-text-${r.a.tier}`}>{AUG_TIER_NAME[r.a.tier] ?? ''}</span>
                          </span>
                          {r.rec && <span className="aug-badge">推薦</span>}
                          {r.traitHits.map((t) => (
                            <span key={t} className="aug-badge trait">
                              {t}
                            </span>
                          ))}
                        </span>
                      </td>
                      {hasMetaTier && (
                        <td>{r.s.metaTier ? <span className={`tier-letter small tier-${r.s.metaTier}`}>{r.s.metaTier}</span> : <span className="muted">—</span>}</td>
                      )}
                      <td className="aug-desc">{r.a.desc}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="muted small aug-foot">
          評級是 MetaTFT 編輯依經驗整理的 S～D 排名，不是對戰統計。
          {comp ? ' 「推薦」來自 MetaTFT 的陣容建議；羈絆標籤表示這個強化符文和陣容的主要羈絆有關。' : ''}
        </div>
      </section>
    </div>
  );
}
