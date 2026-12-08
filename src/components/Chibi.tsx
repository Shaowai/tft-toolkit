import { useEffect, useState, type CSSProperties } from 'react';
import { useGame } from '../data/SetDataContext';

export interface ChibiArt {
  id: string;
  name: string;
  short: string;
  champ?: string;
  prestige: boolean;
}

const FALLBACK: Omit<ChibiArt, 'champ'>[] = [
  { id: '68006', name: '非凡 Ionic Spark 聯萌英雄 關', short: '非凡 關', prestige: true },
  { id: '118004', name: 'Ionic Spark 聯萌英雄 布蕾爾', short: '布蕾爾', prestige: false },
  { id: '167002', name: 'Ionic Spark 聯萌英雄 歐羅拉', short: '歐羅拉', prestige: false },
];

function ddragonVersion(icon: string | undefined): string {
  return icon?.match(/\/cdn\/([\d.]+)\//)?.[1] ?? '16.23.1';
}

export const chibiImg = (version: string, id: string) => `https://ddragon.leagueoflegends.com/cdn/${version}/img/tft-tactician/${id}.png`;

let cache: Promise<Omit<ChibiArt, 'champ'>[]> | null = null;
function loadIonic(version: string) {
  cache ??= fetch(`https://ddragon.leagueoflegends.com/cdn/${version}/data/zh_TW/tft-tactician.json`)
    .then((r) => (r.ok ? r.json() : null))
    .then((j: { data?: Record<string, { id: string; name: string }> } | null) => {
      const list = Object.values(j?.data ?? {})
        .filter((t) => /Ionic Spark/i.test(t.name) && t.name.includes('聯萌英雄'))
        .map((t) => {
          const prestige = /^(非凡|尊爵不凡)/.test(t.name);
          const who = t.name.split('聯萌英雄').pop()!.trim();
          return { id: String(t.id), name: t.name, short: prestige ? `非凡 ${who}` : who, prestige };
        });
      return list.length ? list : FALLBACK;
    })
    .catch(() => FALLBACK);
  return cache;
}

export function useIonicChibis(): { list: ChibiArt[]; version: string } {
  const data = useGame();
  const version = ddragonVersion(data.champions[0]?.icon);
  const attach = (l: Omit<ChibiArt, 'champ'>[]): ChibiArt[] =>
    l
      .map((a) => ({ ...a, champ: data.champions.find((c) => a.name.endsWith(` ${c.name}`) && !c.variant)?.id }))
      .sort((a, b) => Number(b.prestige) - Number(a.prestige));
  const [list, setList] = useState<ChibiArt[]>(() => attach(FALLBACK));
  useEffect(() => {
    let alive = true;
    loadIonic(version).then((l) => alive && setList(attach(l)));
    return () => {
      alive = false;
    };
  }, [version, data]);
  return { list, version };
}

export function ChibiSticker({
  art,
  version,
  size = 120,
  delay = 0,
  label = true,
  round = false,
  onClick,
}: {
  art: ChibiArt;
  version: string;
  size?: number;
  delay?: number;
  label?: boolean;
  round?: boolean;
  onClick?: () => void;
}) {
  const [hot, setHot] = useState(false);
  useEffect(() => {
    if (!hot) return;
    const t = setTimeout(() => setHot(false), 1400);
    return () => clearTimeout(t);
  }, [hot]);
  const style = { '--sz': `${size}px`, '--cd': `${delay}s` } as CSSProperties;
  return (
    <div
      className={`chibi-sticker ${hot ? 'cheer' : ''} ${art.prestige ? 'prestige' : ''} ${round ? 'round' : ''}`}
      style={style}
      title={art.name}
      onMouseEnter={() => setHot(true)}
      onClick={() => {
        setHot(true);
        onClick?.();
      }}
    >
      <div className="sticker-bob">
        <div className="sticker-art">
          <img src={chibiImg(version, art.id)} alt={art.name} draggable={false} loading="lazy" />
          <span className="sticker-shine" aria-hidden />
        </div>
        <i className="sticker-spark s1" aria-hidden />
        <i className="sticker-spark s2" aria-hidden />
        <i className="sticker-spark s3" aria-hidden />
      </div>
      {label && <span className={`chibi-label ${art.prestige ? 'prestige' : ''}`}>{art.short}</span>}
    </div>
  );
}
