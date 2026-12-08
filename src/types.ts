export interface Breakpoint {
  min: number;
  max: number;
  style: number;
  desc?: string;
}

export interface Trait {
  id: string;
  name: string;
  icon: string;
  desc: string;
  breakpoints: Breakpoint[];
}

export interface Champion {
  id: string;
  name: string;
  cost: number;
  traits: string[];
  icon: string;
  splash: string;
  role: string | null;
  variant: boolean;
  stats: {
    hp: number; armor: number; mr: number; ad: number; as: number;
    mana: number; initialMana: number; range: number;
  };
  ability: { name: string; desc: string; icon: string };
  code?: string;
  unlock?: { level?: number; text: string };
}

export type ItemCategory = 'component' | 'completed' | 'emblem' | 'artifact' | 'radiant' | 'special';

export interface Item {
  id: string;
  name: string;
  icon: string;
  desc: string;
  category: ItemCategory;
  from?: [string, string];
  trait?: string | null;
  unique: boolean;
}

export interface Augment {
  id: string;
  name: string;
  icon: string;
  desc: string;
  tier: number;
  traits: string[];
}

export interface SetData {
  setNumber: number;
  mutator: string;
  locale: string;
  fetchedAt: string;
  source?: 'cdragon' | 'ddragon';
  sourceNote?: string;
  champions: Champion[];
  traits: Trait[];
  items: Item[];
  augments: Augment[];
}

export type Tier = 'S' | 'A' | 'B' | 'C' | 'D' | 'X';

export interface CompUnit {
  id: string;
  star?: 1 | 2 | 3;
  items?: string[];
  pos?: number;
}

export interface CompStats {
  avgPlace: number;
  top4?: number;
  win?: number;
  games?: number;
  playRate?: number;
}

export interface Comp {
  id: string;
  name: string;
  tier: Tier;
  style?: string;
  units: CompUnit[];
  augments?: string[];
  augmentsNote?: string;
  flex?: string[];
  levelling?: { level: number; stage: string }[];
  early?: { level: number; units: string[] }[];
  notes?: string;
  source: 'demo' | 'riot' | 'custom' | 'metatft' | 'opgg';
  stats?: CompStats;
  link?: string;
  partial?: boolean;
}

export interface CommunitySource {
  name: string;
  url: string;
  patch: string;
  rank: string;
  note: string;
}

export interface CommunityFile {
  snapshotAt: string;
  fetchedAt?: string;
  setNumber: number;
  sources: Record<string, CommunitySource>;
  comps: Comp[];
}

export interface ItemStat {
  id: string;
  games: number;
  avgPlace: number;
}

export interface UnitStat {
  games: number;
  avgPlace: number;
  top4: number;
  items: ItemStat[];
}

export interface AugmentStat {
  games: number;
  avgPlace: number;
  top4: number;
}

export interface MetaFile {
  generatedAt: string;
  region: string;
  tiers: string;
  setNumber?: number;
  patch?: string;
  dateFrom?: string;
  dateTo?: string;
  matches: number;
  boards?: number;
  partialBoards?: number;
  minGames?: number;
  comps: Comp[];
  unitStats?: Record<string, UnitStat>;
  augmentStats?: Record<string, AugmentStat>;
}

export interface PlaceStats {
  games: number;
  avgPlace: number;
  top4: number;
  win: number;
}

export interface UnitDetailStats extends Partial<PlaceStats> {
  pick?: number;
  stars?: (PlaceStats & { star: number })[];
  items?: (PlaceStats & { id: string; delta: number; share?: number })[];
  builds?: (PlaceStats & { items: string[]; share: number; delta: number })[];
  positions?: { pos: number; share: number }[];
}

export interface UnitStatsFile {
  fetchedAt: string;
  setNumber: number;
  patch: string;
  rank: string;
  days: number;
  units: Record<string, UnitDetailStats>;
}
