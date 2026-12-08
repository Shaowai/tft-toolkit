import type { GameData } from '../data/SetDataContext';
import { desktop } from './desktop';
import type { CompUnit } from '../types';

const SLOTS = 10;

export function encodeTeamCode(units: CompUnit[], data: GameData): string {
  const seen = new Set<string>();
  const codes: string[] = [];
  const sorted = [...units].sort((a, b) => (data.champ.get(a.id)?.cost ?? 0) - (data.champ.get(b.id)?.cost ?? 0));
  for (const u of sorted) {
    const code = data.champ.get(u.id)?.code;
    if (!code || seen.has(u.id)) continue;
    seen.add(u.id);
    codes.push(code.toLowerCase().padStart(3, '0'));
    if (codes.length >= SLOTS) break;
  }
  while (codes.length < SLOTS) codes.push('000');
  return `02${codes.join('')}TFTSet${data.setNumber}`;
}

export function decodeTeamCode(raw: string, data: GameData): { ids: string[]; set: number | null; unknown: number } | null {
  const m = raw.trim().match(/^0([0-9a-f])((?:[0-9a-f]{3})+?)(?:TFTSet(\d+))?$/i);
  if (!m) return null;
  const byCode = new Map(data.champions.filter((c) => c.code).map((c) => [c.code!.toLowerCase(), c.id]));
  const ids: string[] = [];
  let unknown = 0;
  for (let i = 0; i < m[2].length; i += 3) {
    const code = m[2].slice(i, i + 3).toLowerCase();
    if (code === '000') continue;
    const id = byCode.get(code);
    if (id) ids.push(id);
    else unknown++;
  }
  return { ids, set: m[3] ? Number(m[3]) : null, unknown };
}

export async function copyText(text: string): Promise<boolean> {
  if (desktop?.copy && (await desktop.copy(text).catch(() => false))) return true;
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    ta.remove();
    if (!ok) showManualCopy(text);
    return ok;
  }
}

function showManualCopy(text: string) {
  document.querySelector('.manual-copy')?.remove();
  const bg = document.createElement('div');
  bg.className = 'modal-bg manual-copy';
  const box = document.createElement('div');
  box.className = 'modal';
  const title = document.createElement('h3');
  title.textContent = '請手動複製（Ctrl+C）';
  const input = document.createElement('input');
  input.readOnly = true;
  input.value = text;
  const close = document.createElement('button');
  close.textContent = '關閉';
  close.className = 'primary';
  const actions = document.createElement('div');
  actions.className = 'modal-actions';
  actions.appendChild(close);
  box.append(title, input, actions);
  bg.appendChild(box);
  const done = () => bg.remove();
  close.onclick = done;
  bg.onclick = (e) => e.target === bg && done();
  input.onkeydown = (e) => e.key === 'Escape' && done();
  document.body.appendChild(bg);
  input.focus();
  input.select();
}
