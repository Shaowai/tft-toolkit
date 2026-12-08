import type { DragEvent, MouseEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useGame } from '../data/SetDataContext';
import { styleClass, type TraitState } from '../lib/traits';
import type { Augment, Champion, Item, Trait } from '../types';
import { Tooltip } from './Tooltip';

export function Desc({ text }: { text: string }) {
  if (!text) return <p className="muted">（無說明）</p>;
  return <p className="desc">{text}</p>;
}


export function LockIcon({ size = 12 }: { size?: number }) {
  return (
    <svg className="lock-svg" width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
      <path fill="currentColor" d="M4.5 7V5a3.5 3.5 0 0 1 7 0v2H12a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h.5Zm1.5 0h4V5a2 2 0 1 0-4 0v2Z" />
    </svg>
  );
}

export const unlockText = (c: Champion) => (c.unlock ? `${c.unlock.level ? `${c.unlock.level} 級起・` : ''}${c.unlock.text}` : '');

export function ChampTip({ c }: { c: Champion }) {
  const { trait } = useGame();
  return (
    <div className="tip-champ">
      <div className="tip-head">
        <img src={c.icon} alt="" className={`tip-head-img cost-${c.cost}`} />
        <div>
          <b>{c.name}</b> <span className={`cost-text-${c.cost}`}>{c.cost} 費{c.cost > 5 ? '（解鎖）' : ''}</span>
          <div className="tip-traits">
            {c.traits.map((t) => trait.get(t)).filter(Boolean).map((t) => (
              <span key={t!.id} className="mini-trait">
                <img src={t!.icon} alt="" />
                {t!.name}
              </span>
            ))}
          </div>
        </div>
      </div>
      {c.unlock && (
        <div className="tip-unlock">
          <LockIcon /> 需解鎖：{unlockText(c)}
        </div>
      )}
      {c.ability.name && (
        <>
          <div className="tip-sub">
            {c.ability.name}
            <span className="muted"> · 魔力 {c.stats.initialMana}/{c.stats.mana}</span>
          </div>
          <Desc text={c.ability.desc} />
        </>
      )}
      {c.stats.hp > 0 && (
        <div className="stat-row">
          <span>生命 {c.stats.hp}</span>
          <span>物攻 {c.stats.ad}</span>
          <span>攻速 {c.stats.as}</span>
          <span>護甲 {c.stats.armor}</span>
          <span>魔防 {c.stats.mr}</span>
          <span>射程 {c.stats.range}</span>
        </div>
      )}
    </div>
  );
}

export function ChampIcon({
  c, size = 48, star, items, onClick, draggable, onDragStart, showName, tip = true, dim, link = true,
}: {
  c: Champion;
  size?: number;
  star?: number;
  items?: string[];
  onClick?: (e: MouseEvent) => void;
  draggable?: boolean;
  onDragStart?: (e: DragEvent) => void;
  showName?: boolean;
  tip?: boolean;
  dim?: boolean;
  link?: boolean;
}) {
  const { item } = useGame();
  const navigate = useNavigate();
  const click =
    onClick ??
    (link && !draggable
      ? (e: MouseEvent) => {
          e.stopPropagation();
          navigate(`/champion/${encodeURIComponent(c.id)}`);
        }
      : undefined);
  const body = (
    <div
      className={`champ cost-${c.cost} ${click ? 'clickable' : ''} ${dim ? 'dim' : ''}`}
      style={{ width: size }}
      onClick={click}
      draggable={draggable}
      onDragStart={onDragStart}
    >
      {star && star > 1 && <div className={`stars stars-${star}`}>{'★'.repeat(star)}</div>}
      <img src={c.icon} alt={c.name} style={{ width: size, height: size }} loading="lazy" draggable={false} />
      {c.unlock && (
        <span className="champ-lock" title={`需解鎖：${unlockText(c)}`}>
          <LockIcon size={Math.max(9, Math.round(size / 4.5))} />
        </span>
      )}
      {items && items.length > 0 && (
        <div className="champ-items">
          {items.map((id, i) => {
            const it = item.get(id);
            return it ? <img key={i} src={it.icon} alt={it.name} title={it.name} draggable={false} /> : null;
          })}
        </div>
      )}
      {showName && <div className="champ-name">{c.name}</div>}
    </div>
  );
  return tip ? <Tooltip content={<ChampTip c={c} />}>{body}</Tooltip> : body;
}


export function ItemTip({ it }: { it: Item }) {
  const { item, trait } = useGame();
  return (
    <div>
      <div className="tip-head">
        <img src={it.icon} alt="" className="tip-head-img" />
        <div>
          <b>{it.name}</b>
          {it.from && (
            <div className="tip-from">
              {it.from.map((f, i) => {
                const x = item.get(f);
                return x ? <img key={i} src={x.icon} alt={x.name} title={x.name} /> : null;
              })}
            </div>
          )}
          {it.trait && trait.get(it.trait) && <div className="muted">賦予羈絆：{trait.get(it.trait)!.name}</div>}
        </div>
      </div>
      <Desc text={it.desc} />
    </div>
  );
}

export function ItemIcon({
  it, size = 36, onClick, draggable, onDragStart, active,
}: {
  it: Item;
  size?: number;
  onClick?: (e: MouseEvent) => void;
  draggable?: boolean;
  onDragStart?: (e: DragEvent) => void;
  active?: boolean;
}) {
  return (
    <Tooltip content={<ItemTip it={it} />}>
      <img
        className={`item-icon ${onClick ? 'clickable' : ''} ${active ? 'active' : ''}`}
        src={it.icon}
        alt={it.name}
        style={{ width: size, height: size }}
        onClick={onClick}
        draggable={draggable}
        onDragStart={onDragStart}
        loading="lazy"
      />
    </Tooltip>
  );
}


export function TraitTip({ t, count }: { t: Trait; count?: number }) {
  const { champions } = useGame();
  const members = champions.filter((c) => c.traits.includes(t.id) && !c.variant);
  return (
    <div>
      <div className="tip-head">
        <span className="hex inactive"><img src={t.icon} alt="" /></span>
        <b>{t.name}</b>
      </div>
      <div className="bp-row">
        {t.breakpoints.map((bp, i) => (
          <span key={i} className={`bp ${count != null && count >= bp.min ? styleClass(bp.style) : ''}`}>{bp.min}</span>
        ))}
      </div>
      {t.desc ? <Desc text={t.desc} /> : null}
      {t.breakpoints.some((bp) => bp.desc) && (
        <ul className="bp-effects">
          {t.breakpoints.map((bp, i) =>
            bp.desc ? (
              <li key={i} className={count != null && count >= bp.min && count <= bp.max ? 'on' : ''}>
                <span className={`bp ${count != null && count >= bp.min ? styleClass(bp.style) : ''}`}>{bp.min}</span>
                <span>{bp.desc}</span>
              </li>
            ) : null,
          )}
        </ul>
      )}
      {members.length > 0 && (
        <div className="tip-members">
          {members.map((c) => (
            <img key={c.id} src={c.icon} alt={c.name} title={c.name} className={`cost-${c.cost}`} />
          ))}
        </div>
      )}
    </div>
  );
}

export function TraitBadge({ state, compact }: { state: TraitState; compact?: boolean }) {
  const cls = styleClass(state.style);
  return (
    <Tooltip content={<TraitTip t={state.trait} count={state.count} />}>
      <div className={`trait-badge ${state.active ? '' : 'off'}`}>
        <span className={`hex ${cls}`}>
          <img src={state.trait.icon} alt="" />
        </span>
        {!compact && (
          <div className="trait-text">
            <div className="trait-name">{state.trait.name}</div>
            <div className="trait-steps">
              {state.trait.breakpoints.map((bp, i) => (
                <span key={i} className={state.count >= bp.min ? 'reached' : ''}>
                  {bp.min}
                </span>
              ))}
            </div>
          </div>
        )}
        <span className="trait-count">{state.count}</span>
      </div>
    </Tooltip>
  );
}


export const AUG_TIER_NAME = ['未知', '白銀', '黃金', '稜彩'];

export function AugmentIcon({ a, size = 32 }: { a: Augment; size?: number }) {
  return (
    <Tooltip
      content={
        <div>
          <div className="tip-head">
            <img src={a.icon} alt="" className={`tip-head-img aug-tier-${a.tier}`} />
            <div>
              <b>{a.name}</b>
              <div className={`aug-tier-text-${a.tier}`}>{AUG_TIER_NAME[a.tier]}</div>
            </div>
          </div>
          <Desc text={a.desc} />
        </div>
      }
    >
      <img src={a.icon} alt={a.name} className={`aug-icon aug-tier-${a.tier}`} style={{ width: size, height: size }} loading="lazy" />
    </Tooltip>
  );
}

export const placeClass = (avg: number) => (avg <= 4.1 ? 'place-good' : avg >= 4.7 ? 'place-bad' : 'place-mid');
