import type { Comp, CompUnit } from '../types';

export const BOARD_ROWS = 4;
export const BOARD_COLS = 7;
export const BOARD_SIZE = BOARD_ROWS * BOARD_COLS;

export type Board = (CompUnit | null)[];

export function emptyBoard(): Board {
  return new Array(BOARD_SIZE).fill(null);
}

function b64urlEncode(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlDecode(s: string): string {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

export function encodeBoard(board: Board): string {
  const compact = board
    .map((u, pos) => (u ? [pos, u.id, u.star ?? 1, u.items ?? []] : null))
    .filter(Boolean);
  return b64urlEncode(JSON.stringify(compact));
}

export function decodeBoard(code: string): Board {
  const board = emptyBoard();
  try {
    const arr = JSON.parse(b64urlDecode(code)) as [number, string, number, string[]][];
    for (const [pos, id, star, items] of arr) {
      if (pos >= 0 && pos < BOARD_SIZE && typeof id === 'string') {
        board[pos] = { id, star: (star as 1 | 2 | 3) || 1, items: Array.isArray(items) ? items.slice(0, 3) : [] };
      }
    }
  } catch {
  }
  return board;
}

export function compToBoard(comp: Comp, rangeOf: (id: string) => number): Board {
  const board = emptyBoard();
  const rest: CompUnit[] = [];
  for (const u of comp.units) {
    if (u.pos != null && u.pos >= 0 && u.pos < BOARD_SIZE && !board[u.pos]) board[u.pos] = { ...u };
    else rest.push(u);
  }
  for (const u of rest) {
    const pos = autoPlacePos(board, rangeOf(u.id));
    if (pos >= 0) board[pos] = { ...u, pos };
  }
  return board;
}

export function autoPlacePos(board: Board, range: number): number {
  const rows = range <= 1 ? [0, 1, 2, 3] : [3, 2, 1, 0];
  const colOrder = [3, 2, 4, 1, 5, 0, 6];
  for (const r of rows) {
    for (const c of colOrder) {
      const p = r * BOARD_COLS + c;
      if (!board[p]) return p;
    }
  }
  return -1;
}

export function boardToUnits(board: Board): CompUnit[] {
  return board.flatMap((u, pos) => (u ? [{ ...u, pos }] : []));
}
