// Codeforces、AtCoder 以外的 judge。都是公開頁面，不用登入。
//
// TIOJ 系列（TIOJ、NTUCPC OJ、Sprout OJ 用同一套程式）沒有 API，讀的是網頁：
//   1. 個人頁：解過幾題、是哪幾題（沒有日期）。題數和上次一樣就到此為止，平常一次只發一個請求
//   2. 提交紀錄：有日期，但不含比賽裡的提交
//   3. 還有找不到日期的題目時，才去翻比賽的提交紀錄（只看還沒結束、或註冊以後才結束的）
// LeetCode 的公開 API 只給最近 20 題，所以每次抓到的都加進原本的紀錄裡。
import { countSolves, getJson, getText, groupByDay, mergeDays, sleep, toDay } from './solves-util.mjs';

export const TIOJ_SITES = {
  tioj: 'https://tioj.ck.tp.edu.tw',
  ntucpc: 'https://oj.ntucpc.org',
  sprout: 'https://tioj.sprout.tw',
};

/** 都是學生維護的小站，慢慢抓 */
const PAGE_GAP_MS = 700;
const MAX_PAGES = 200;
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (s) => s.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, dec, hex, name) => (dec ? String.fromCodePoint(Number(dec)) : hex ? String.fromCodePoint(parseInt(hex, 16)) : (ENTITIES[name.toLowerCase()] ?? all)));
/** 網頁上的時間是台北時間："2026-12-25 21:47:37" → 秒 */
const toSeconds = (text) => Date.parse(`${text.replace(' ', 'T')}+08:00`) / 1000;
const rowsOf = (html) => Array.from(html.slice(html.indexOf('<tbody')).matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g), (m) => m[1]);

/** 個人頁 → 解過幾題（含比賽）、列得出來的是哪幾題、註冊的那一天 */
export function parseTiojUser(html) {
  const count = /accepted[^<]*<\/td>\s*<td[^>]*>\s*(\d+)/.exec(html)?.[1];
  // 沒有這個帳號時會轉到使用者清單，沒有題數
  if (count === undefined) throw new Error('找不到這個帳號，或個人頁的格式變了');
  return {
    count: Number(count),
    ids: Array.from(html.matchAll(/<a class="text-success" href="\/problems\/(\d+)\//g), (m) => m[1]),
    since: /Signed up at:\s*(\d{4}-\d{2}-\d{2})/.exec(html)?.[1] ?? '',
  };
}

/** 提交紀錄的一頁 → AC 的題目。比對帳號：網站不認得篩選條件時會列出所有人的 */
export function parseTiojSubmissions(html, handle) {
  const rows = rowsOf(html).filter((r) => /\/submissions\/\d+"/.test(r));
  const accepted = rows.flatMap((r) => {
    const id = /\/problems\/(\d+)"/.exec(r)?.[1];
    const time = /<td>\s*(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2})\s*<\/td>/.exec(r)?.[1];
    const user = /\/users\/([^"/]+)"/.exec(r)?.[1];
    if (!id || !time || !/text-success"[^>]*>\s*AC\s*</.test(r) || decodeURIComponent(user ?? '').toLowerCase() !== handle.toLowerCase()) return [];
    return [{ id, name: '', time: toSeconds(time) }];
  });
  return { rows: rows.length, accepted };
}

/** 比賽清單的一頁 → 網址的路徑、編號、結束的那一天 */
export function parseTiojContests(html) {
  return rowsOf(html).flatMap((r) => {
    const [, path, id] = /href="(\/(?:contests|single_contest)\/(\d+))"/.exec(r) ?? [];
    const start = /<td>\s*(\d{4}-\d{2}-\d{2} \d{2}:\d{2})\s*<\/td>/.exec(r)?.[1];
    if (!id || !start) return [];
    // 長度："5:00"、"14d0:00"
    const [, d = 0, h, m] = /<td>\s*(?:(\d+)d)?(\d+):(\d{2})\s*<\/td>/.exec(r) ?? [0, 0, 0, 0];
    return [{ path, id, end: toDay(toSeconds(`${start}:00`) + Number(d) * 86_400 + Number(h) * 3_600 + Number(m) * 60) }];
  });
}

/** <title>506 - 區間絕對眾數 | Sprout Online Judge</title> → 區間絕對眾數 */
export function parseTiojName(html, id) {
  const [, given, name] = /<title>\s*(\d+)\s*-\s*([\s\S]*?)\s*\|[^|]*<\/title>/.exec(html) ?? [];
  return given === id ? decode(name).trim() : '';
}

/**
 * @param {string} base
 * @param {string} handle
 * @param {{ days: object, seen?: number } | null} before  原本的紀錄
 */
export async function fetchTiojSolves(base, handle, before, opts = {}) {
  handle = String(handle);
  const user = encodeURIComponent(handle);
  const known = before?.days ?? {};
  const get = async (path) => {
    await sleep(opts.pageGapMs ?? PAGE_GAP_MS);
    return getText(base + path, opts);
  };
  /** 沒有權限看的頁面當成沒有；連不上就整個放棄，下次再來 */
  const tryGet = (path) => get(path).catch((err) => (err.status >= 400 && err.status < 500 && err.status !== 429 ? '' : Promise.reject(err)));

  const { count, ids, since } = parseTiojUser(await get(`/users/${user}`));
  if (before && before.seen === count) return { days: known, seen: count };

  const filter = `filter_username=${user}&filter_status%5B%5D=AC`;
  /** 一直翻到沒有下一頁 */
  const pages = async (path, first) => {
    const all = [];
    for (let page = 1; page <= MAX_PAGES; page++) {
      const { rows, accepted } = parseTiojSubmissions(await (page === 1 ? first : get)(`${path}?${filter}&page=${page}`), handle);
      all.push(...accepted);
      if (rows === 0 || accepted.length === 0) return all;
    }
    throw new Error('提交紀錄太多，沒有抓完');
  };

  const accepted = await pages('/submissions', get);
  const have = new Set([...Object.values(known).flat(), ...accepted.map((s) => [s.id])].map(([id]) => id));
  /** 題目 → 哪一場比賽找到的 */
  const contestOf = new Map();
  // 有題目後來不算 AC 時我們還是留著，所以不能只比總數：網站上多了幾題，這次就要找到幾題新的
  const gained = before?.seen === undefined ? 0 : count - before.seen;
  if (gained > have.size - countSolves(known) || have.size < count || ids.some((id) => !have.has(id))) {
    const contests = new Map();
    for (let page = 1; page <= MAX_PAGES; page++) {
      const list = parseTiojContests(await get(`/contests?page=${page}`)).filter((c) => !contests.has(c.path));
      if (list.length === 0) break;
      list.forEach((c) => contests.set(c.path, c));
    }
    for (const c of contests.values()) {
      if (c.end < since) continue;
      for (const s of await pages(`${c.path}/submissions`, tryGet)) {
        accepted.push(s);
        have.add(s.id);
        contestOf.set(s.id, c);
      }
    }
  }
  const missing = Math.max(count - have.size, ids.filter((id) => !have.has(id)).length);
  if (missing > 0) (opts.warn ?? console.error)(`⚠ ${base}：有 ${missing} 題查不到是哪一天解的，不列入`);

  const days = mergeDays(known, groupByDay(accepted));
  for (const solve of Object.values(days).flat()) {
    if (solve[1]) continue;
    const [id] = solve;
    solve[1] = parseTiojName(await tryGet(`/problems/${id}`), id);
    // 只在比賽裡看得到的題目：連結要連到比賽
    const contest = contestOf.get(id);
    if (solve[1] || !contest) continue;
    solve[1] = parseTiojName(await tryGet(`${contest.path}/problems/${id}`), id);
    if (solve[1]) solve[2] = contest.id;
  }
  // 有題目還查不到（例如比賽進行中，看不到提交紀錄）：不記下新的題數，下次才會再找
  return { days, seen: missing > 0 ? before?.seen : count };
}

export async function fetchLeetCodeSolves(handle, before, opts = {}) {
  const query = 'query($u:String!){recentAcSubmissionList(username:$u,limit:20){title titleSlug timestamp}matchedUser(username:$u){submitStatsGlobal{acSubmissionNum{difficulty count}}}}';
  const { data } = await getJson('https://leetcode.com/graphql', { ...opts, body: { query, variables: { u: handle } } });
  if (!data?.matchedUser || !Array.isArray(data.recentAcSubmissionList)) throw new Error('找不到這個帳號，或回傳的格式變了');
  const fresh = groupByDay(data.recentAcSubmissionList.map((s) => ({ id: s.titleSlug, name: String(s.title).trim(), time: Number(s.timestamp) })));
  return { days: mergeDays(before?.days ?? {}, fresh), seen: data.matchedUser.submitStatsGlobal?.acSubmissionNum?.find((x) => x.difficulty === 'All')?.count };
}
