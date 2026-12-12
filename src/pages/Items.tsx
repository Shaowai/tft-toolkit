import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ItemIcon, ItemTip } from '../components/Icons';
import { Tooltip } from '../components/Tooltip';
import { useGame } from '../data/SetDataContext';
import type { Item, ItemCategory } from '../types';

const LISTS: { key: ItemCategory; label: string }[] = [
  { key: 'completed', label: '成裝' },
  { key: 'emblem', label: '徽章' },
  { key: 'artifact', label: '神器' },
  { key: 'radiant', label: '光明裝備' },
  { key: 'special', label: '特殊道具' },
];

export default function ItemsPage() {
  const data = useGame();
  const components = data.items.filter((i) => i.category === 'component');
  const [hover, setHover] = useState<{ r: number; c: number } | null>(null);
  const [owned, setOwned] = useState<Record<string, number>>({});
  const [list, setList] = useState<ItemCategory>('completed');
  const [q, setQ] = useState('');

  const recipe = useMemo(() => {
    const m = new Map<string, Item>();
    for (const it of data.items) {
      if (!it.from || (it.category !== 'completed' && it.category !== 'emblem')) continue;
      m.set([...it.from].sort().join('|'), it);
    }
    return m;
  }, [data]);
  const combine = (a: string, b: string) => recipe.get([a, b].sort().join('|'));

  const craftable = useMemo(() => {
    const res: { item: Item; a: string; b: string }[] = [];
    const ids = components.map((c) => c.id);
    for (let i = 0; i < ids.length; i++) {
      for (let j = i; j < ids.length; j++) {
        const a = ids[i];
        const b = ids[j];
        const need = a === b ? 2 : 1;
        if ((owned[a] ?? 0) >= need && (owned[b] ?? 0) >= 1) {
          const it = combine(a, b);
          if (it) res.push({ item: it, a, b });
        }
      }
    }
    return res;
  }, [owned, components, recipe]);

  const ownedCount = Object.values(owned).reduce((a, b) => a + b, 0);

  return (
    <div className="page">
      <div className="page-head">
        <h1>裝備合成表</h1>
      </div>

      <div className="items-layout">
        <section className="panel">
          <h3>合成對照表</h3>
          <div className="muted small">滑鼠移到格子上看說明；橫列與直行的散件合成交叉的裝備。</div>
          <table className="recipe-table">
            <thead>
              <tr>
                <th />
                {components.map((c, ci) => (
                  <th key={c.id} className={hover?.c === ci ? 'hl' : ''}>
                    <ItemIcon it={c} size={32} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {components.map((r, ri) => (
                <tr key={r.id}>
                  <th className={hover?.r === ri ? 'hl' : ''}>
                    <ItemIcon it={r} size={32} />
                  </th>
                  {components.map((c, ci) => {
                    const it = combine(r.id, c.id);
                    return (
                      <td
                        key={c.id}
                        className={`${hover && (hover.r === ri || hover.c === ci) ? 'hl' : ''} ${ci < ri ? 'lower' : ''}`}
                        onMouseEnter={() => setHover({ r: ri, c: ci })}
                        onMouseLeave={() => setHover(null)}
                      >
                        {it && (
                          <Tooltip content={<ItemTip it={it} />}>
                            <img src={it.icon} alt={it.name} className="recipe-img" loading="lazy" />
                          </Tooltip>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="panel">
          <h3>我手上的散件</h3>
          <div className="muted small">左鍵 +1、右鍵 −1，下方列出能合成的裝備。</div>
          <div className="owned-row">
            {components.map((c) => (
              <div
                key={c.id}
                className={`owned-cell ${(owned[c.id] ?? 0) > 0 ? 'has' : ''}`}
                onClick={() => setOwned({ ...owned, [c.id]: (owned[c.id] ?? 0) + 1 })}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setOwned({ ...owned, [c.id]: Math.max(0, (owned[c.id] ?? 0) - 1) });
                }}
              >
                <img src={c.icon} alt={c.name} title={c.name} />
                {(owned[c.id] ?? 0) > 0 && <span className="owned-n">{owned[c.id]}</span>}
              </div>
            ))}
            {ownedCount > 0 && <button onClick={() => setOwned({})}>清除</button>}
          </div>
          <div className="craft-list">
            {ownedCount > 0 && craftable.length === 0 && <div className="muted">目前湊不出成裝。</div>}
            {craftable.map(({ item, a, b }) => (
              <div key={item.id + a + b} className="craft-line">
                <ItemIcon it={item} size={34} />
                <span>{item.name}</span>
                <span className="craft-recipe">
                  <span className="muted">=</span>
                  {[a, b].map((x, j) => {
                    const it = data.item.get(x);
                    return (
                      <span key={j} className="craft-part">
                        {j > 0 && <span className="muted">+</span>}
                        {it ? <ItemIcon it={it} size={24} /> : x}
                      </span>
                    );
                  })}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      <section className="panel">
        <div className="list-head">
          <div className="seg">
            {LISTS.map((l) => (
              <button key={l.key} className={list === l.key ? 'on' : ''} onClick={() => setList(l.key)}>
                {l.label}
              </button>
            ))}
          </div>
          <input className="search" placeholder="搜尋裝備名稱或說明" value={q} onChange={(e) => setQ(e.target.value)} />
          <Link className="small" to={`/augments?tab=items&cat=${list}`}>
            看{LISTS.find((l) => l.key === list)?.label}排行 →
          </Link>
        </div>
        <div className="card-grid">
          {data.items
            .filter((i) => i.category === list && (!q || i.name.includes(q) || i.desc.includes(q)))
            .map((it) => (
              <div key={it.id} className="info-card">
                <div className="info-card-head">
                  <img src={it.icon} alt="" />
                  <div>
                    <b>{it.name}</b>
                    {it.from && (
                      <div className="tip-from">
                        {it.from.map((f, i) => {
                          const x = data.item.get(f);
                          return x ? <img key={i} src={x.icon} alt={x.name} title={x.name} /> : null;
                        })}
                      </div>
                    )}
                  </div>
                </div>
                <p className="desc small">{it.desc || '（無說明）'}</p>
              </div>
            ))}
        </div>
      </section>
    </div>
  );
}
