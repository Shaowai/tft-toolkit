import { useEffect, useState } from 'react';
import { chibiImg, ChibiSticker, useIonicChibis } from './Chibi';

const KEY = 'tft-toolkit:dock';

const TIPS = [
  'Ionic Spark 10 人：粉絲衝上舞台！',
  '關要讓 Ionic Spark 粉絲應援 250 次才會解鎖喔～',
  '點英雄頭像可以看詳細資料、熱門道具和站位。',
  '陣容列右邊的 ☆ 可以加到我的最愛。',
  '複製陣容碼，貼到遊戲裡的陣容編輯器就能用！',
  '斯米奇要 9 級＋9 個非唯一羈絆，交給「斯米奇解鎖」算。',
  '每 2 場玩家戰鬥，7 人 Ionic Spark 會拿到金錢和消耗品！',
  '覺得太閃？右上角「特效」可以關掉動畫。',
  '按 F5 重新載入並檢查更新，就能看到每日更新的新陣容和新版程式。',
];

export function ChibiDock() {
  const { list, version } = useIonicChibis();
  const [state, setState] = useState<{ hidden: boolean; who: string }>(() => {
    try {
      return { hidden: false, who: '', ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
    } catch {
      return { hidden: false, who: '' };
    }
  });
  const art = list.find((a) => a.id === state.who) ?? list[0];
  const [tip, setTip] = useState(0);
  const [bubble, setBubble] = useState(true);

  useEffect(() => localStorage.setItem(KEY, JSON.stringify(state)), [state]);
  useEffect(() => {
    if (state.hidden) return;
    const t = setInterval(() => {
      setTip((i) => (i + 1) % TIPS.length);
      setBubble(true);
    }, 12000);
    return () => clearInterval(t);
  }, [state.hidden]);
  useEffect(() => {
    if (!bubble) return;
    const t = setTimeout(() => setBubble(false), 6500);
    return () => clearTimeout(t);
  }, [bubble, tip]);

  if (state.hidden)
    return (
      <button className="dock-show" title="叫出應援小人" onClick={() => setState((s) => ({ ...s, hidden: false }))}>
        ✦
      </button>
    );

  return (
    <div className="chibi-dock">
      {bubble && (
        <div className="dock-bubble" key={tip}>
          {TIPS[tip]}
        </div>
      )}
      <button className="dock-close" title="收起" onClick={() => setState((s) => ({ ...s, hidden: true }))}>
        ✕
      </button>
      <ChibiSticker
        art={art}
        version={version}
        size={84}
        round
        label={false}
        onClick={() => {
          setTip((i) => (i + 1) % TIPS.length);
          setBubble(true);
        }}
      />
      <div className="dock-dots">
        {list.map((a) => (
          <button
            key={a.id}
            className={a.id === art.id ? 'on' : ''}
            title={a.name}
            style={{ backgroundImage: `url(${chibiImg(version, a.id)})` }}
            onClick={() => setState((s) => ({ ...s, who: a.id }))}
          />
        ))}
      </div>
    </div>
  );
}
