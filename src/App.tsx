import { useEffect, useState } from 'react';
import { HashRouter, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { chibiImg, useIonicChibis } from './components/Chibi';
import { ChibiDock } from './components/ChibiDock';
import { SetDataProvider, useGame } from './data/SetDataContext';
import { desktop, DOWNLOAD_URL, useOverlayState, useUpdateState } from './lib/desktop';
import { useFx } from './lib/fx';
import AssistPage from './pages/Assist';
import AugmentsPage from './pages/Augments';
import BuilderPage from './pages/Builder';
import ChampionPage from './pages/Champion';
import CompsPage from './pages/Comps';
import DatabasePage from './pages/Database';
import ItemsPage from './pages/Items';
import LadderPage from './pages/Ladder';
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
  { to: '/ladder', label: '台服排行榜', hint: '菁英、宗師玩家的分數和常玩陣容，每天更新' },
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

function UpdateBadge() {
  const u = useUpdateState();
  if (!u) return null;
  if (u.status === 'ready') {
    return (
      <button className="upd-btn ready" onClick={() => desktop?.update?.install()} title={`新版 v${u.version} 已下載完成，按一下或按 F5 重新啟動並安裝（不按的話，下次關閉程式時也會自動安裝）`}>
        ⟳<span className="upd-label"> 更新到 v{u.version}</span>
      </button>
    );
  }
  if (u.status === 'downloading') {
    return (
      <span className="upd-btn" title={`正在背景下載新版 v${u.version}，下載完會出現「更新」按鈕`}>
        ⬇<span className="upd-label"> 下載新版 {u.percent}%</span>
      </span>
    );
  }
  if (u.status === 'checking') {
    return (
      <span className="upd-btn" title="正在檢查有沒有新版">
        ⟳<span className="upd-label"> 檢查中…</span>
      </span>
    );
  }
  return (
    <button
      className="upd-btn check"
      onClick={() => desktop?.update?.check()}
      title={`目前 v${u.current}${u.status === 'latest' ? '，已是最新版' : ''}${u.status === 'error' ? `，上次檢查失敗：${u.error}` : ''}。按一下（或按 F5）檢查更新`}
    >
      ⟳<span className="upd-label"> {u.status === 'latest' ? '已是最新' : '檢查更新'}</span>
    </button>
  );
}

function VersionLine() {
  const u = useUpdateState();
  if (!u) return null;
  const text: Record<typeof u.status, string> = {
    idle: '',
    checking: '檢查更新中…',
    latest: '已是最新版',
    downloading: `下載新版 v${u.version}：${u.percent}%`,
    ready: `新版 v${u.version} 已下載，按上方「更新」、按 F5 或關閉程式即可安裝`,
    error: '檢查更新失敗',
  };
  const canCheck = u.status === 'idle' || u.status === 'latest' || u.status === 'error';
  return (
    <p className="ver-line">
      桌面版 v{u.current}
      {text[u.status] && <span title={u.status === 'error' ? u.error : undefined}>・{text[u.status]}</span>}
      {canCheck && (
        <button className="link-btn" onClick={() => desktop?.update?.check()}>
          檢查更新
        </button>
      )}
      {u.status === 'error' && (
        <a href={DOWNLOAD_URL} target="_blank" rel="noreferrer">
          手動下載最新版
        </a>
      )}
    </p>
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
        <UpdateBadge />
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
        <Route path="/ladder" element={<LadderPage />} />
        <Route path="/settings" element={<Navigate to="/" replace />} />
      </Routes>
      <footer className="footer muted small">
        遊戲資料來自 {data.source === 'ddragon' ? 'Riot Data Dragon ＋ 社群整理的羈絆資料' : 'CommunityDragon'}（
        {new Date(data.fetchedAt).toLocaleDateString('zh-TW')} 更新）。
        社群陣容、出裝、站位與強化評級整理自{' '}
        <a href="https://www.metatft.com/" target="_blank" rel="noreferrer">
          MetaTFT
        </a>
        ，強化評級由原作者編寫；本工具與 MetaTFT 無關，數據的著作權屬於原作者。
        <VersionLine />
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
