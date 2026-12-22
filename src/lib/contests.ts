// 所有 rated 比賽（兩個平台合在一起，新到舊）：/activity/、快速搜尋、走勢圖用
import { placeContests, allSolves, taipeiDay, type Contest } from './activity';
import { ratings, solves as solvesData } from './data';
import type { Platform, PlatformRating } from './types';

export const PLATFORM_NAME: Record<Platform, string> = {
  codeforces: 'Codeforces',
  atcoder: 'AtCoder',
  atcoderHeuristic: 'AtCoder Heuristic',
};

export const contestUrl = (platform: Platform, id: number | string) =>
  platform === 'codeforces' ? `https://codeforces.com/contest/${id}` : `https://atcoder.jp/contests/${id}`;

/** 12 → "+12"、-3 → "−3"、0 → "±0" */
export const formatDelta = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '±0');

const rows = (platform: Platform, data: PlatformRating | null): Contest[] =>
  (data?.contests ?? []).map((c) => ({
    platform: platform === 'codeforces' ? 'codeforces' : 'atcoder',
    id: String(c.id),
    name: c.name,
    url: contestUrl(platform, c.id),
    day: taipeiDay(new Date(c.date)),
    place: c.place,
    rating: c.newRating,
    delta: c.newRating - c.oldRating,
  }));

export const solves = allSolves(solvesData);

export const contests: Contest[] = placeContests(
  [...rows('codeforces', ratings.codeforces), ...rows('atcoder', ratings.atcoder), ...rows('atcoderHeuristic', ratings.atcoderHeuristic)],
  solves,
).sort((a, b) => b.day.localeCompare(a.day));
