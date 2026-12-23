// 在瀏覽器裡直接向 Codeforces 和 AtCoder Problems 抓最新的紀錄（/activity/ 用）。
// 網站的資料每 6 小時更新一次，這裡補上這段時間的新紀錄；抓不到就算了，頁面照常。
// AtCoder 的 rating 沒有開放給其他網站讀取，所以比賽只有 Codeforces 會即時更新。
import { taipeiDay, toSolve, type Contest, type Solve } from './activity';

const CACHE_KEY = 'activity-live';
const CACHE_MS = 5 * 60_000;
const TIMEOUT_MS = 12_000;
/** Codeforces 規定每 2 秒最多一個請求 */
const CF_GAP_MS = 2_100;

export interface Live {
  solves: Solve[];
  contests: Contest[];
  /** 全部都抓到了；有一個失敗就是 false，抓到的照樣可以用 */
  complete: boolean;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const get = async (url: string) => {
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), credentials: 'omit' });
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
};

/** 每題只留第一次 AC */
function firstSolves<T extends { time: number; solve: Solve }>(list: T[]): Solve[] {
  const first = new Map<string, T>();
  for (const x of list) {
    const old = first.get(x.solve.id);
    if (!old || x.time < old.time) first.set(x.solve.id, x);
  }
  return [...first.values()].sort((a, b) => a.time - b.time).map((x) => x.solve);
}

async function codeforcesSolves(handle: string): Promise<Solve[]> {
  const res = await get(`https://codeforces.com/api/user.status?handle=${encodeURIComponent(handle)}&from=1&count=200`);
  type Row = { verdict?: string; creationTimeSeconds: number; problem: { contestId?: number; index: string; name: string } };
  return firstSolves(
    (res.result as Row[])
      .filter((s) => s.verdict === 'OK' && s.problem.contestId)
      .map(({ creationTimeSeconds: time, problem: p }) => ({ time, solve: toSolve('codeforces', taipeiDay(time * 1000), [`${p.contestId}${p.index}`, p.name.trim()]) })),
  );
}

async function codeforcesContests(handle: string): Promise<Contest[]> {
  const res = await get(`https://codeforces.com/api/user.rating?handle=${encodeURIComponent(handle)}`);
  type Row = { contestId: number; contestName: string; rank: number; ratingUpdateTimeSeconds: number; oldRating: number; newRating: number };
  return (res.result as Row[]).map((c) => ({
    platform: 'codeforces',
    id: String(c.contestId),
    name: c.contestName,
    url: `https://codeforces.com/contest/${c.contestId}`,
    day: taipeiDay(c.ratingUpdateTimeSeconds * 1000),
    place: c.rank,
    rating: c.newRating,
    delta: c.newRating - c.oldRating,
  }));
}

async function atcoderSolves(handle: string, since: string): Promise<Solve[]> {
  const from = Date.parse(`${since}T00:00:00+08:00`) / 1000;
  const list = await get(`https://kenkoooo.com/atcoder/atcoder-api/v3/user/submissions?user=${encodeURIComponent(handle)}&from_second=${from}`);
  type Row = { result: string; epoch_second: number; problem_id: string; contest_id: string };
  return firstSolves(
    (list as Row[])
      .filter((s) => s.result === 'AC')
      // 這個 API 沒有題名，先顯示題號，之後自動更新時會補上
      .map((s) => ({ time: s.epoch_second, solve: toSolve('atcoder', taipeiDay(s.epoch_second * 1000), [s.problem_id, '', s.contest_id]) })),
  );
}

/**
 * @param since  已有資料裡 AtCoder 最後一次解題的日期，只抓那天之後的
 * @returns 全部都抓不到時是 null
 */
export async function fetchLive(handles: { codeforces?: string; atcoder?: string }, since: string): Promise<Live | null> {
  try {
    const saved = JSON.parse(sessionStorage.getItem(CACHE_KEY) ?? 'null') as { at: number; live: Live } | null;
    if (saved?.live.complete && Date.now() - saved.at < CACHE_MS) return saved.live;
  } catch {
    // 沒有可用的暫存
  }
  const { codeforces, atcoder } = handles;
  const [cf, rated, ac] = await Promise.allSettled([
    codeforces ? codeforcesSolves(codeforces) : [],
    // 同時送出的話，第二個常常會被 Codeforces 拒絕
    codeforces ? wait(CF_GAP_MS).then(() => codeforcesContests(codeforces)) : [],
    atcoder ? atcoderSolves(atcoder, since) : [],
  ]);
  const value = <T,>(r: PromiseSettledResult<T[]>) => (r.status === 'fulfilled' ? r.value : []);
  const results = [cf, rated, ac];
  if (results.every((r) => r.status === 'rejected')) return null;
  const complete = results.every((r) => r.status === 'fulfilled');
  const live: Live = { solves: [...value(cf), ...value(ac)], contests: value(rated), complete };
  if (!complete) return live; // 只有一部分：不要記起來，下次打開再抓
  try {
    sessionStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), live }));
  } catch {
    // 存不了就下次再抓
  }
  return live;
}
