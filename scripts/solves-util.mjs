// 抓取腳本共用的小工具：發請求、以台北時間分日、整理每天解了哪些題
const USER_AGENT = 'Mozilla/5.0 (compatible; personal-site solve fetcher)';
const TIMEOUT_MS = 20_000;
const RETRIES = 2;
/** 解題紀錄以台北時間分日 */
const TIME_ZONE = 'Asia/Taipei';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 逾時 20 秒，失敗重試 2 次。fetchImpl 可在測試時替換；4xx 的錯誤有 status，可以分辨「沒有這一頁」和「連不上」 */
async function request(url, { fetchImpl = fetch, retries = RETRIES, retryDelayMs = 1_500, body, headers } = {}, accept, read) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetchImpl(url, {
        headers: { 'User-Agent': USER_AGENT, Accept: accept, ...headers, ...(body && { 'Content-Type': 'application/json', Referer: new URL('/', url).href }) },
        signal: AbortSignal.timeout(TIMEOUT_MS),
        ...(body && { method: 'POST', body: JSON.stringify(body) }),
      });
      if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status} ${res.statusText ?? ''}`.trim()), { status: res.status });
      return await read(res);
    } catch (err) {
      lastErr = err;
      if (attempt < retries) await sleep(retryDelayMs * (attempt + 1));
    }
  }
  throw Object.assign(new Error(`${url} 失敗：${lastErr?.message ?? lastErr}`), { status: lastErr?.status });
}

export const getJson = (url, opts) => request(url, opts, 'application/json', (res) => res.json());
export const getText = (url, opts) => request(url, opts, 'text/html', (res) => res.text());

const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' });

/** 秒 → "2026-12-22"（台北時間） */
export const toDay = (seconds) => dayFormat.format(new Date(seconds * 1000));

/**
 * 所有 AC 的提交 → 每天解了哪些題（照時間順序），每題只算第一次 AC 的那一天
 * @param {Iterable<{ id: string, name: string, contest?: string, time: number }>} accepted
 * @returns {Record<string, [id: string, name: string, contest?: string][]>}
 */
export function groupByDay(accepted) {
  const first = new Map();
  for (const s of accepted) {
    const old = first.get(s.id);
    if (!old || s.time < old.time) first.set(s.id, s);
  }
  /** @type {ReturnType<typeof groupByDay>} */
  const days = {};
  for (const s of [...first.values()].sort((a, b) => a.time - b.time || (a.id < b.id ? -1 : 1))) {
    (days[toDay(s.time)] ??= []).push(s.contest ? [s.id, s.name, s.contest] : [s.id, s.name]);
  }
  return days;
}

/** 把新抓到的加進原本的紀錄：每題留比較早的那一天，原本的題目不會不見 */
export function mergeDays(before, fresh) {
  const best = new Map();
  for (const days of [before, fresh]) {
    for (const [day, list] of Object.entries(days)) {
      for (const solve of list) {
        const old = best.get(solve[0]);
        if (!old || day < old.day) best.set(solve[0], { day, solve });
      }
    }
  }
  /** @type {ReturnType<typeof groupByDay>} */
  const days = {};
  for (const { day, solve } of [...best.values()].sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0))) (days[day] ??= []).push(solve);
  return days;
}

export const countSolves = (days) => Object.values(days).reduce((n, list) => n + list.length, 0);
