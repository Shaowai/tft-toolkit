export const SHOP_ODDS: number[][] = [
  [100, 0, 0, 0, 0],
  [100, 0, 0, 0, 0],
  [75, 25, 0, 0, 0],
  [55, 30, 15, 0, 0],
  [45, 33, 20, 2, 0],
  [30, 40, 25, 5, 0],
  [19, 30, 40, 10, 1],
  [17, 24, 32, 24, 3],
  [15, 18, 25, 30, 12],
  [5, 10, 20, 40, 25],
];

export const POOL_SIZE = [30, 25, 18, 10, 9];

export const SHOP_SLOTS = 5;
export const REROLL_COST = 2;

export interface OddsInput {
  level: number;
  cost: number;
  distinct: number;
  targetTaken: number;
  otherTaken: number;
  want: number;
}

export function costOdds(level: number, cost: number): number {
  return (SHOP_ODDS[level - 1]?.[cost - 1] ?? 0) / 100;
}

export function rollDistribution(input: OddsInput, maxRolls: number): number[][] {
  const { level, cost, distinct, targetTaken, otherTaken, want } = input;
  const pCost = costOdds(level, cost);
  const perChamp = POOL_SIZE[cost - 1] ?? 0;
  const targetLeft0 = Math.max(0, perChamp - targetTaken);
  const poolLeft0 = Math.max(0, perChamp * distinct - targetTaken - otherTaken);

  const hitProb = (found: number) => {
    const t = targetLeft0 - found;
    const pool = poolLeft0 - found;
    if (t <= 0 || pool <= 0) return 0;
    return pCost * (t / pool);
  };

  let state = new Array(want + 1).fill(0);
  state[0] = 1;
  const out: number[][] = [state.slice()];
  for (let r = 0; r < maxRolls; r++) {
    for (let s = 0; s < SHOP_SLOTS; s++) {
      const next = new Array(want + 1).fill(0);
      for (let k = 0; k <= want; k++) {
        const p = state[k];
        if (!p) continue;
        if (k === want) {
          next[k] += p;
          continue;
        }
        const h = hitProb(k);
        next[k + 1] += p * h;
        next[k] += p * (1 - h);
      }
      state = next;
    }
    out.push(state.slice());
  }
  return out;
}

export function atLeast(dist: number[], n: number): number {
  let s = 0;
  for (let k = n; k < dist.length; k++) s += dist[k];
  return s;
}

export function expectedRolls(dists: number[][], want: number): number {
  let e = 0;
  for (let r = 0; r < dists.length - 1; r++) e += 1 - atLeast(dists[r], want);
  return e;
}
