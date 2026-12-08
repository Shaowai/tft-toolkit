import { useEffect, useState } from 'react';
import { HashRouter, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { chibiImg, useIonicChibis } from './components/Chibi';
import { ChibiDock } from './components/ChibiDock';
import { SetDataProvider, useGame } from './data/SetDataContext';
import { desktop, DOWNLOAD_URL, useOverlayState } from './lib/desktop';
import { useFx } from './lib/fx';
import AssistPage from './pages/Assist';
import AugmentsPage from './pages/Augments';
import BuilderPage from './pages/Builder';
import ChampionPage from './pages/Champion';
import CompsPage from './pages/Comps';
import DatabasePage from './pages/Database';
import ItemsPage from './pages/Items';
import OddsPage from './pages/Odds';
import OverlayPage from './pages/Overlay';
import PracticePage from './pages/Practice';
import SmeechPage from './pages/Smeech';

const NAV = [
  { to: '/', label: '陣容排行', end: true },
  { to: '/assist', label: '對局助手' },
  { to: '/builder', label: '組隊模擬器' },
  { to: '/smeech', label: '斯米奇解鎖' },
  { to: '/augments', label: '海克斯排行' },
  { to: '/db', label: '角色資訊' },
];
const MORE = [
  { to: '/items', label: '裝備合成', hint: '散件交叉合成表、手上散件能合什麼' },
  { to: '/odds', label: '搜牌機率', hint: '算搜到幾張的機率與期望花費' },
  { to: '/practice', label: '搜牌練習', hint: '照真實機率模擬商店，練手速' },
];

function MoreMenu() {
  const loc = useLocation();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [loc.pathname]);
  const active = MORE.some((m) => loc.pathname === m.to);
  return (
    <div className={`nav-more ${open ? 'open' : ''}`} onMouseLeave={() => setOpen(false)}>
      <button className={`nav-more-btn ${active ? 'active' : ''}`} onClick={() => setOpen(!open)} onMouseEnter={() => setOpen(true)}>
        {active ? MORE.find((m) => m.to === loc.pathname)?.label : '更多'} ▾
      </button>
      {open && (
        <div className="nav-more-menu">
          {MORE.map((m) => (
            <NavLink key={m.to} to={m.to} className={({ isActive }) => (isActive ? 'active' : '')}>
              <b>{m.label}</b>
              <small>{m.hint}</small>
            </NavLink>
          ))}
        </div>
      )}
    </div>
  );
}

function GameModeButton() {
  const st = useOverlayState();
  if (!desktop?.overlay || !st) return null;
  return (
    <button
      className={`game-btn ${st.visible ? 'on' : ''}`}
      onClick={() => desktop?.overlay?.show()}
      title={`遊戲內模式：浮在遊戲上面的小視窗（${st.keys.toggle} 叫出／隱藏、${st.keys.through} 滑鼠穿透）。遊戲要用「無邊框視窗」模式。`}
    >
      🎮 遊戲內{st.visible ? '：開' : ''}
    </button>
  );
}

function DownloadButton() {
  if (desktop) return null;
  return (
    <a className="dl-btn" href={DOWNLOAD_URL} target="_blank" rel="noreferrer" title="下載 Windows 桌面版（含遊戲內模式）">
      ⬇<span className="dl-label"> 桌面版</span>
    </a>
  );
}

function Shell() {
  const data = useGame();
  const [fx, setFx] = useFx();
  const chibis = useIonicChibis();
  return (
    <>
      <div className="fx-bg" aria-hidden />
      <header className="topbar">
        <NavLink to="/" className="brand">
          <span className="logo-chibi">
            <img src={chibiImg(chibis.version, chibis.list[0].id)} alt={chibis.list[0].name} />
          </span>
          <span className="brand-text">聯盟戰棋小工具</span>
          <span className="set-tag">第 {data.setNumber} 季</span>
        </NavLink>
        <nav>
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => (isActive ? 'active' : '')}>
              {n.label}
            </NavLink>
          ))}
        </nav>
        <MoreMenu />
        <GameModeButton />
        <DownloadButton />
        <button className={`fx-toggle ${fx ? 'on' : ''}`} onClick={() => setFx(!fx)} title="背景光暈、動畫與應援小人">
          ✦<span className="fx-label"> 特效{fx ? '開' : '關'}</span>
        </button>
      </header>
      <Routes>
        <Route path="/" element={<CompsPage />} />
        <Route path="/builder" element={<BuilderPage />} />
        <Route path="/items" element={<ItemsPage />} />
        <Route path="/odds" element={<OddsPage />} />
        <Route path="/db" element={<DatabasePage />} />
        <Route path="/smeech" element={<SmeechPage />} />
        <Route path="/ionic" element={<Navigate to="/" replace />} />
        <Route path="/champion/:id" element={<ChampionPage />} />
        <Route path="/assist" element={<AssistPage />} />
        <Route path="/augments" element={<AugmentsPage />} />
        <Route path="/compare" element={<Navigate to="/" replace />} />
        <Route path="/me" element={<Navigate to="/" replace />} />
        <Route path="/practice" element={<PracticePage />} />
        <Route path="/settings" element={<Navigate to="/" replace />} />
      </Routes>
      <footer className="footer muted small">
        遊戲資料來自 {data.source === 'ddragon' ? 'Riot Data Dragon ＋ 社群整理的羈絆資料' : 'CommunityDragon'}（
        {new Date(data.fetchedAt).toLocaleDateString('zh-TW')} 更新）
        {data.meta ? `；對戰統計透過 Riot Games API 取得（${new Date(data.meta.generatedAt).toLocaleDateString('zh-TW')}）` : ''}。
        社群陣容、出裝、站位與強化評級整理自{' '}
        <a href="https://www.metatft.com/" target="_blank" rel="noreferrer">
          MetaTFT
        </a>
        ，強化評級由原作者編寫；本工具與 MetaTFT 無關，數據的著作權屬於原作者。
        <p className="legal">
          聯盟戰棋小工具並未獲得 Riot Games 認可，亦不代表 Riot Games 或任何官方參與製作、管理 Riot Games 遊戲之人員的觀點或意見。Riot Games
          及所有相關財產均為 Riot Games, Inc. 的商標或註冊商標。
          <br />
          TFT Toolkit isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in
          producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of
          Riot Games, Inc.
        </p>
      </footer>
      {fx && <ChibiDock />}
    </>
  );
}

function Root() {
  const loc = useLocation();
  return loc.pathname === '/overlay' ? <OverlayPage /> : <Shell />;
}

export default function App() {
  return (
    <HashRouter>
      <SetDataProvider>
        <Root />
      </SetDataProvider>
    </HashRouter>
  );
}
