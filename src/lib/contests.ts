// 所有 rated 比賽（兩個平台合在一起，新到舊）：/contests/ 頁和快速搜尋用
import { ratings } from './data';
import { acRank, cfRank, type Band } from './ranks';
import type { Platform, PlatformRating } from './types';

export interface ContestRow {
  platform: Platform;
  platformName: string;
  name: string;
  url: string;
  date: string;
  place: number;
  performance?: number;
  rating: number;
  delta: number;
  band: Band;
  /** 第一次到這個段位（最低段不算）：段位名稱 */
  firstTime?: string;
}

export const PLATFORM_NAME: Record<Platform, string> = {
  codeforces: 'Codeforces',
  atcoder: 'AtCoder',
  atcoderHeuristic: 'AtCoder Heuristic',
};

export const contestUrl = (platform: Platform, id: number | string) =>
  platform === 'codeforces' ? `https://codeforces.com/contest/${id}` : `https://atcoder.jp/contests/${id}`;

/** 12 → "+12"、-3 → "−3"、0 → "±0" */
export const formatDelta = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '±0');

function rows(platform: Platform, data: PlatformRating | null): ContestRow[] {
  const isCf = platform === 'codeforces';
  let best = -Infinity;
  return (data?.contests ?? []).map((c) => {
    const band = (isCf ? cfRank : acRank)(c.newRating);
    const first = band.min > best && Number.isFinite(band.min);
    best = Math.max(best, band.min);
    return {
      platform,
      platformName: PLATFORM_NAME[platform],
      name: c.name,
      url: contestUrl(platform, c.id),
      date: c.date,
      place: c.place,
      performance: c.performance,
      rating: c.newRating,
      delta: c.newRating - c.oldRating,
      band,
      firstTime: first ? (isCf ? band.title : `${band.title}色`) : undefined,
    };
  });
}

export const contests: ContestRow[] = [
  ...rows('codeforces', ratings.codeforces),
  ...rows('atcoder', ratings.atcoder),
  ...rows('atcoderHeuristic', ratings.atcoderHeuristic),
].sort((a, b) => b.date.localeCompare(a.date));
