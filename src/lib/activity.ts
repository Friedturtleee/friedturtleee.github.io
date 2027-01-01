// 解題與比賽紀錄的計算：純函式，建置時和瀏覽器裡共用（不要在這裡讀資料檔）
import type { SolvesData, SolveTuple } from './types';

interface Judge {
  name: string;
  /** 個人頁 */
  user?: (handle: string) => string;
  /** 題目的網址；contest：只在比賽裡看得到的題目 */
  problem: (id: string, contest?: string) => string;
  /** 題號前面要不要加名字："TIOJ 1001"。沒有題號的就只顯示 judge 的名字 */
  numbered?: boolean;
}

/** TIOJ、NTUCPC OJ、Sprout OJ 是同一套程式 */
const tioj = (name: string, base: string): Judge => ({
  name,
  user: (h) => `${base}/users/${h}`,
  problem: (id, contest) => `${base}${contest ? `/contests/${contest}` : ''}/problems/${id}`,
  numbered: true,
});

/** 所有認得的 judge，順序就是篩選按鈕的順序。要新增一個：這裡加一筆，再加到 scripts/judges.mjs 的 FETCHERS，或把匯出的檔案放進 src/data/imports/ */
export const JUDGES = {
  codeforces: {
    name: 'Codeforces',
    user: (h) => `https://codeforces.com/profile/${h}`,
    problem: (id) => {
      const [, contest, letter] = /^(\d+)(.*)$/.exec(id) ?? ['', id, ''];
      // 100000 以上是 Gym
      return `https://codeforces.com/${Number(contest) >= 100_000 ? 'gym' : 'contest'}/${contest}/problem/${letter}`;
    },
  },
  atcoder: { name: 'AtCoder', user: (h) => `https://atcoder.jp/users/${h}`, problem: (id, contest) => `https://atcoder.jp/contests/${contest}/tasks/${id}` },
  tioj: tioj('TIOJ', 'https://tioj.ck.tp.edu.tw'),
  ntucpc: tioj('NTUCPC', 'https://oj.ntucpc.org'),
  sprout: tioj('Sprout', 'https://tioj.sprout.tw'),
  cses: { name: 'CSES', problem: (id) => `https://cses.fi/problemset/task/${id}`, numbered: true },
  zerojudge: { name: 'ZeroJudge', problem: (id) => `https://zerojudge.tw/ShowProblem?problemid=${id}`, numbered: true },
  doj: { name: 'DOJ', user: (h) => `https://doj.kr/en/status?user=${h}`, problem: (id) => `https://doj.kr/en/problems/${id}`, numbered: true },
  codechef: { name: 'CodeChef', user: (h) => `https://www.codechef.com/users/${h}`, problem: (id) => `https://www.codechef.com/problems/${id}` },
  dmoj: { name: 'DMOJ', user: (h) => `https://dmoj.ca/user/${h}`, problem: (id) => `https://dmoj.ca/problem/${id}` },
  yukicoder: { name: 'yukicoder', user: (h) => `https://yukicoder.me/users/name/${h}`, problem: (id) => `https://yukicoder.me/problems/no/${id}`, numbered: true },
  leetcode: { name: 'LeetCode', user: (h) => `https://leetcode.com/u/${h}/`, problem: (id) => `https://leetcode.com/problems/${id}/` },
} satisfies Record<string, Judge>;

export type SolvePlatform = keyof typeof JUDGES;
export const JUDGE_KEYS = Object.keys(JUDGES) as SolvePlatform[];
const judge = (p: SolvePlatform): Judge => JUDGES[p];

export interface Solve {
  platform: SolvePlatform;
  /** "2303A"、"abc489_a" */
  id: string;
  name: string;
  day: string;
  /** 比賽代號："2303"、"abc489" */
  contest: string;
  /** 題號："A"、"D2"；其他 judge 是空的 */
  letter: string;
  /** 顯示用："2303A"、"ABC489 A"、"TIOJ 1001" */
  label: string;
  url: string;
  /** clist 的難度；沒有資料的題目是 undefined */
  rating?: number;
}

export interface Contest {
  platform: SolvePlatform;
  /** 和 Solve.contest 對應 */
  id: string;
  name: string;
  url: string;
  /** 比賽結束（rating 更新）的那一天 */
  day: string;
  place: number;
  rating: number;
  delta: number;
}

export function toSolve(platform: SolvePlatform, day: string, [id, name, given]: SolveTuple): Solve {
  if (platform === 'codeforces') {
    const [, contest, letter] = /^(\d+)(.*)$/.exec(id) ?? ['', id, ''];
    return { platform, id, name: name || id, day, contest, letter, label: id, url: JUDGES.codeforces.problem(id) };
  }
  if (platform !== 'atcoder') {
    const { name: site, numbered, problem } = judge(platform);
    const label = numbered ? `${site} ${id}` : site;
    return { platform, id, name: name || label, day, contest: given ?? '', letter: '', label, url: problem(id, given) };
  }
  const [, prefix, suffix] = /^(.*)_([^_]*)$/.exec(id) ?? ['', id, ''];
  const contest = given ?? prefix;
  const letter = suffix.toUpperCase();
  const label = `${prefix.replaceAll('_', ' ').toUpperCase()} ${letter}`.trim();
  return { platform, id, name: name || label, day, contest, letter, label, url: JUDGES.atcoder.problem(id, contest) };
}

export function allSolves(data: SolvesData): Solve[] {
  return JUDGE_KEYS.flatMap((p) => Object.entries(data[p]?.days ?? {}).flatMap(([day, list]) => list.map((t) => ({ ...toSolve(p, day, t), rating: data[p]?.clist?.[t[0]] }))));
}

// ---- 日期：一律是 "YYYY-MM-DD"（台北時間的那一天），當成 UTC 只是為了加減天數 ----
const DAY_MS = 86_400_000;
const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' });
export const taipeiDay = (t: Date | number) => dayFormat.format(t);
const toMs = (day: string) => Date.parse(`${day}T00:00:00Z`);
export const addDays = (day: string, n: number) => new Date(toMs(day) + n * DAY_MS).toISOString().slice(0, 10);
/** "2026-12-22" → "2026/12/22" */
export const showDay = (day: string) => day.replaceAll('-', '/');

/** 熱力圖一張圖是一個年度：一直排是一週，星期日在最上面 */
export interface YearGrid {
  year: number;
  /** 左上角那一格是哪一天（可能是前一年的） */
  start: string;
  /** 1 月 1 日、12 月 31 日是第幾格 */
  first: number;
  last: number;
  /** 有幾直排：通常 53，閏年從星期六開始時 54（例如 2028） */
  weeks: number;
}
export const yearGrid = (year: number): YearGrid => {
  const first = new Date(toMs(`${year}-01-01`)).getUTCDay();
  const last = first + (toMs(`${year}-12-31`) - toMs(`${year}-01-01`)) / DAY_MS;
  return { year, start: addDays(`${year}-01-01`, -first), first, last, weeks: Math.floor(last / 7) + 1 };
};

/** 有紀錄的年份，新的在前面。新的一年還沒有紀錄時不列，才不會一打開就是空的圖 */
export const yearsOf = (days: Iterable<string>) => [...new Set(Array.from(days, (d) => Number(d.slice(0, 4))))].sort((a, b) => b - a);

/** 一天的數量 → 熱力圖深淺（0–4） */
export const heatLevel = (n: number) => (n >= 7 ? 4 : n >= 5 ? 3 : n >= 3 ? 2 : n >= 1 ? 1 : 0);

export function countByDay(items: { day: string }[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const { day } of items) out[day] = (out[day] ?? 0) + 1;
  return out;
}

/** 每天解過最難的一題的難度；那天的題目都沒有難度資料時不列 */
export function hardestByDay(solves: Solve[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const { day, rating } of solves) if (rating !== undefined) out[day] = Math.max(out[day] ?? rating, rating);
  return out;
}

/** 解題數、解題天數、最長連續天數 */
export function solveStats(solves: Solve[]) {
  const days = [...new Set(solves.map((s) => s.day))].sort();
  let streak = 0;
  let run = 0;
  days.forEach((d, i) => {
    run = i > 0 && addDays(days[i - 1], 1) === d ? run + 1 : 1;
    streak = Math.max(streak, run);
  });
  return { solved: solves.length, days: days.length, streak };
}

/**
 * 比賽要放在哪一天：Codeforces 的日期是 rating 更新的時間，常常已經是隔天。
 * 比賽開始前不可能解出它的題目，所以往前三天內第一次解出這場題目的那一天，就是比賽當天。
 */
export function placeContests(contests: Contest[], solves: Solve[]): Contest[] {
  const first = new Map<string, string>();
  for (const s of solves) {
    const key = `${s.platform}/${s.contest}`;
    const d = first.get(key);
    if (!d || s.day < d) first.set(key, s.day);
  }
  return contests.map((c) => {
    const d = first.get(`${c.platform}/${c.id}`);
    return d && d < c.day && d >= addDays(c.day, -3) ? { ...c, day: d } : c;
  });
}
