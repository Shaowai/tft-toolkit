import { useSearchParams } from 'react-router-dom';
import AugmentRank from './Augments';
import ItemRank from './ItemRank';

const TABS = [
  { key: 'augments', label: '海克斯強化' },
  { key: 'items', label: '裝備' },
] as const;

export default function RanksPage() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'items' ? 'items' : 'augments';
  const pick = (k: string) => {
    const next = new URLSearchParams();
    if (k === 'items') next.set('tab', 'items');
    setParams(next, { replace: true });
  };

  return (
    <div className="page aug-page">
      <div className="page-head rank-head">
        <h1>海克斯／裝備排行</h1>
        <div className="seg">
          {TABS.map((t) => (
            <button key={t.key} className={tab === t.key ? 'on' : ''} onClick={() => pick(t.key)}>
              {t.label}
            </button>
          ))}
        </div>
      </div>
      {tab === 'items' ? <ItemRank /> : <AugmentRank />}
    </div>
  );
}
