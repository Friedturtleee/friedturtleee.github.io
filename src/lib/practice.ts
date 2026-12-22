// 練習紀錄的計算：把兩個平台每天的解題數合起來，排成最近一年的週曆。
import { CF_BANDS, type Band } from './ranks';
import type { RatingsData } from './types';

const DAY = 86_400_000;
export const WEEKS = 53;

const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' });
/** "YYYY-MM-DD" ⇄ 毫秒（一律當成 UTC 的那一天，純粹用來加減天數） */
const toMs = (day: string) => Date.parse(`${day}T00:00:00Z`);
const toDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export function practice(activity: NonNullable<RatingsData['activity']>, now = new Date()) {
  const cf = activity.codeforces?.days ?? {};
  const ac = activity.atcoder?.days ?? {};
  const today = toMs(dayFormat.format(now));

  // 週曆：每一直排是一週（星期日在最上面），最後一排是這一週
  const start = today - new Date(today).getUTCDay() * DAY - (WEEKS - 1) * 7 * DAY;
  const length = (today - start) / DAY + 1;
  const days = Array.from({ length }, (_, i) => toDay(start + i * DAY));

  const active = [...new Set([...Object.keys(cf), ...Object.keys(ac)])].sort();
  const count = (d: string) => (cf[d] ?? 0) + (ac[d] ?? 0);

  let longest = 0;
  let run = 0;
  active.forEach((d, i) => {
    run = i > 0 && toMs(d) - toMs(active[i - 1]) === DAY ? run + 1 : 1;
    longest = Math.max(longest, run);
  });

  return {
    start: days[0],
    cf: days.map((d) => cf[d] ?? 0),
    ac: days.map((d) => ac[d] ?? 0),
    /** 每個月的標籤放在哪一直排（1 號所在的那一週） */
    months: days.flatMap((d, i) => (d.endsWith('-01') ? [{ col: Math.floor(i / 7), month: Number(d.slice(5, 7)) }] : [])),
    solved: (activity.codeforces?.solved ?? 0) + (activity.atcoder?.solved ?? 0),
    last30: active.filter((d) => toMs(d) > today - 30 * DAY).reduce((n, d) => n + count(d), 0),
    longest,
    yearSolved: days.reduce((n, d) => n + count(d), 0),
    yearDays: days.filter((d) => count(d) > 0).length,
  };
}

/** Codeforces 題目難度依段位分組；同一個顏色的段位合併成一組，沒有題目的組不列 */
export function difficultyGroups(difficulty: Record<string, number>) {
  const groups: { band: Band; min: number; max: number; count: number }[] = [];
  for (const band of CF_BANDS) {
    const n = Object.entries(difficulty).reduce((sum, [r, c]) => (Number(r) >= band.min && Number(r) < band.max ? sum + c : sum), 0);
    const prev = groups.at(-1);
    if (prev?.band.color === band.color) {
      prev.max = band.max;
      prev.count += n;
    } else {
      groups.push({ band, min: band.min, max: band.max, count: n });
    }
  }
  return groups
    .filter((g) => g.count > 0)
    .map((g) => ({
      ...g,
      // CF 的難度都是整百，上界寫成最後一個整百
      label: g.min === -Infinity ? `${g.max - 100} 以下` : g.max === Infinity ? `${g.min} 以上` : `${g.min}–${g.max - 100}`,
    }));
}
