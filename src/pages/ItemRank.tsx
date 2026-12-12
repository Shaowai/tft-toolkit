import { Fragment, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChampIcon, ItemIcon, placeClass } from '../components/Icons';
import { useGame } from '../data/SetDataContext';
import type { Champion, Item } from '../types';

export const ITEM_CATS = [
  { key: 'completed', label: '成裝' },
  { key: 'emblem', label: '徽章' },
  { key: 'artifact', label: '神器' },
  { key: 'radiant', label: '光明裝備' },
  { key: 'special', label: '特殊道具' },
] as const;
type Cat = (typeof ITEM_CATS)[number]['key'];
type SortKey = 'avg' | 'delta' | 'top4' | 'win' | 'games';

const LOW_GAMES = 2000;

interface Holder {
  c: Champion;
  games: number;
  avgPlace: number;
  delta: number;
}
interface Row {
  it: Item;
  games: number;
  avgPlace: number;
  top4: number;
  win: number;
  delta: number;
  holders: Holder[];
  low: boolean;
}

const pct = (v: number) => `${(v * 100).toFixed(1)}%`;

function Delta({ d }: { d: number }) {
  if (Math.abs(d) < 0.005) return <span className="muted">±0.00</span>;
  return <span className={d < 0 ? 'place-good' : 'place-bad'}>{d < 0 ? `↑${(-d).toFixed(2)}` : `↓${d.toFixed(2)}`}</span>;
}

export default function ItemRank() {
  const data = useGame();
  const st = data.unitStats;
  const [params, setParams] = useSearchParams();
  const catParam = params.get('cat');
  const cat: Cat = ITEM_CATS.some((c) => c.key === catParam) ? (catParam as Cat) : 'completed';
  const [sort, setSort] = useState<SortKey>('avg');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState('');

  const rows = useMemo<Row[]>(() => {
    if (!st) return [];
    const acc = new Map<string, { g: number; p: number; t: number; w: number; d: number; holders: Holder[] }>();
    for (const [uid, u] of Object.entries(st.units)) {
      const c = data.champ.get(uid);
      for (const x of u.items ?? []) {
        if (!x.games) continue;
        const a = acc.get(x.id) ?? { g: 0, p: 0, t: 0, w: 0, d: 0, holders: [] };
        a.g += x.games;
        a.p += x.avgPlace * x.games;
        a.t += x.top4 * x.games;
        a.w += x.win * x.games;
        a.d += x.delta * x.games;
        if (c) a.holders.push({ c, games: x.games, avgPlace: x.avgPlace, delta: x.delta });
        acc.set(x.id, a);
      }
    }
    const out: Row[] = [];
    for (const [id, a] of acc) {
      const it = data.item.get(id);
      if (!it) continue;
      out.push({
        it,
        games: a.g,
        avgPlace: a.p / a.g,
        top4: a.t / a.g,
        win: a.w / a.g,
        delta: a.d / a.g,
        holders: a.holders.sort((x, y) => y.games - x.games),
        low: a.g < LOW_GAMES,
      });
    }
    return out;
  }, [st, data]);

  const count = (k: Cat) => rows.filter((r) => r.it.category === k).length;

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const key = (r: Row) =>
      sort === 'avg' ? r.avgPlace : sort === 'delta' ? r.delta : sort === 'top4' ? -r.top4 : sort === 'win' ? -r.win : -r.games;
    return rows
      .filter((r) => r.it.category === cat)
      .filter((r) => !needle || r.it.name.toLowerCase().includes(needle) || r.it.desc.toLowerCase().includes(needle))
      .sort((x, y) => (sort === 'games' ? 0 : Number(x.low) - Number(y.low)) || key(x) - key(y));
  }, [rows, cat, q, sort]);

  if (!st) {
    return (
      <div className="panel aug-missing">
        <p>還沒有英雄統計資料，裝備排行是從各英雄的出裝統計加總來的。</p>
        <p>
          請在專案資料夾執行 <code>npm run pull</code> 下載網站上的最新資料後重新整理這一頁。
        </p>
      </div>
    );
  }

  const fetched = new Date(st.fetchedAt).toLocaleString('zh-TW', { dateStyle: 'short', timeStyle: 'short' });
  const th = (k: SortKey, label: string, title?: string) => (
    <th className={`num sortable ${sort === k ? 'on' : ''}`} title={title} onClick={() => setSort(k)}>
      {label}
      {sort === k ? ' ▾' : ''}
    </th>
  );
  const setCat = (k: Cat) => {
    const next = new URLSearchParams(params);
    next.set('tab', 'items');
    next.set('cat', k);
    setParams(next, { replace: true });
    setOpen('');
  };

  return (
    <>
      <div className="muted small rank-src">
        資料來源：<a href="https://www.metatft.com/" target="_blank" rel="noreferrer">MetaTFT</a> 英雄出裝統計 · {st.patch} 版 · {st.rank} · 最近 {st.days} 天 · {fetched} 擷取
      </div>

      <section className="panel">
        <div className="aug-toolbar">
          <div className="seg small">
            {ITEM_CATS.map((c) => (
              <button key={c.key} className={cat === c.key ? 'on' : ''} onClick={() => setCat(c.key)}>
                {c.label}（{count(c.key)}）
              </button>
            ))}
          </div>
          <input className="aug-search" type="search" placeholder="搜尋名稱或效果…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>

        {list.length === 0 ? (
          <p className="empty">沒有符合條件的裝備。</p>
        ) : (
          <div className="aug-table-wrap">
            <table className="stat-table item-rank">
              <thead>
                <tr>
                  <th>#</th>
                  <th>裝備</th>
                  {th('avg', '平均名次')}
                  {th('delta', '名次提升', '同一隻英雄帶這件裝備時，平均名次比他平常好多少（↑ 越多越好）')}
                  {th('top4', '前四率')}
                  {th('win', '吃雞率')}
                  {th('games', '場數')}
                  <th>最常帶的英雄</th>
                </tr>
              </thead>
              <tbody>
                {list.map((r, i) => {
                  const isOpen = open === r.it.id;
                  return (
                    <Fragment key={r.it.id}>
                      <tr className={`ir-row ${isOpen ? 'open' : ''}`} onClick={() => setOpen(isOpen ? '' : r.it.id)}>
                        <td className="muted">{i + 1}</td>
                        <td>
                          <span className="aug-name">
                            <ItemIcon it={r.it} size={30} />
                            <b>{r.it.name}</b>
                            {r.low && <span className="ir-low">樣本少</span>}
                          </span>
                        </td>
                        <td className={`num ${placeClass(r.avgPlace)}`}>{r.avgPlace.toFixed(2)}</td>
                        <td className="num">
                          <Delta d={r.delta} />
                        </td>
                        <td className="num">{pct(r.top4)}</td>
                        <td className="num">{pct(r.win)}</td>
                        <td className="num muted">{r.games.toLocaleString()}</td>
                        <td>
                          <span className="ir-holders">
                            {r.holders.slice(0, 4).map((h) => (
                              <ChampIcon key={h.c.id} c={h.c} size={26} link={false} />
                            ))}
                            <span className="ir-chev">{isOpen ? '▴' : '▾'}</span>
                          </span>
                        </td>
                      </tr>
                      {isOpen && (
                        <tr className="ir-detail">
                          <td colSpan={8}>
                            <div className="muted small">帶這件裝備的英雄（依場數）：</div>
                            <div className="ir-holder-grid">
                              {r.holders.slice(0, 12).map((h) => (
                                <div key={h.c.id} className="ir-holder">
                                  <ChampIcon c={h.c} size={34} />
                                  <span className="ir-holder-text">
                                    <b>{h.c.name}</b>
                                    <span className="small">
                                      <span className={placeClass(h.avgPlace)}>平均 {h.avgPlace.toFixed(2)}</span> · <Delta d={h.delta} />
                                      <span className="muted"> · {h.games.toLocaleString()} 場</span>
                                    </span>
                                  </span>
                                </div>
                              ))}
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="muted small aug-foot">
          平均名次會受到「誰在帶」影響：強勢主C常帶的裝備名次自然比較好。「名次提升」是拿同一隻英雄比較，比較能看出裝備本身的強度。
          場數少於 {LOW_GAMES.toLocaleString()} 的裝備標成「樣本少」並排在後面；每隻英雄只統計 20 場以上的裝備。點一列可以看各英雄帶這件的表現。
        </div>
      </section>
    </>
  );
}
