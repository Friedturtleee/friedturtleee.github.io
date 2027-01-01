// 解過的題目有多難（Codeforces、AtCoder）：clist.by 的 rating，存進 solves.json 的 clist。
// 要 API 金鑰（環境變數 CLIST_API_KEY，格式「帳號:金鑰」），沒有就跳過。
// 是附加資料：抓不到只會保留舊的。
import { getJson, sleep } from './solves-util.mjs';

const CLIST = 'https://clist.by/api/v4/problem/';
/** clist 每分鐘最多 10 個請求 */
const CLIST_GAP_MS = 6_500;
/** 一次問幾場比賽的題目 */
const CLIST_CONTESTS = 30;
/** 剛出的題目難度還會變：解題後這幾天內會再查 */
const RECENT_DAYS = 30;

const sites = {
  codeforces: {
    resource: 'codeforces.com',
    contestOf: (id) => /^\d+/.exec(id)?.[0],
    pattern: (contests) => `/contest/(${contests})/problem/`,
    idOf: (url) => /\/(?:contest|problemset\/problem)\/(\d+)\/(?:problem\/)?([A-Z]\d*)\/?$/i.exec(url)?.slice(1).join('').toUpperCase(),
  },
  atcoder: {
    resource: 'atcoder.jp',
    contestOf: (id, contest) => contest ?? id.replace(/_[^_]*$/, ''),
    pattern: (contests) => `/contests/(${contests})/tasks/`,
    idOf: (url) => /\/tasks\/([\w-]+)\/?$/.exec(url)?.[1],
  },
};

async function clistRatings(site, solves, { clistKey, clistGapMs = CLIST_GAP_MS, ...opts }) {
  const contests = [...new Set(solves.map(([id, , contest]) => site.contestOf(id, contest)).filter((c) => c && /^[\w-]+$/.test(c)))];
  const found = new Map();
  for (let i = 0; i < contests.length; i += CLIST_CONTESTS) {
    for (let offset = 0; ; ) {
      const query = new URLSearchParams({ format: 'json', resource: site.resource, url__regex: site.pattern(contests.slice(i, i + CLIST_CONTESTS).join('|')), limit: '1000', offset: String(offset) });
      // 超過次數時等久一點再試
      const res = await getJson(`${CLIST}?${query}`, { ...opts, retryDelayMs: opts.retryDelayMs && 30_000, headers: { Authorization: `ApiKey ${clistKey}` } });
      const list = res?.objects;
      if (!Array.isArray(list)) throw new Error('clist 回傳的格式不對');
      for (const p of list) {
        if (typeof p.rating !== 'number') continue;
        for (const url of [p.url, p.archive_url]) {
          const id = url && site.idOf(url);
          if (id) found.set(id, p.rating);
        }
      }
      await sleep(clistGapMs);
      offset += list.length;
      if (!res.meta?.next || list.length === 0) break;
    }
  }
  return found;
}

/** 在 next 的每個平台加上 clist（題號 → 難度）。before 是原本的 solves.json */
export async function addDifficulty(next, before, { clistKey = '', now = Date.now(), log = console.log, warn = console.error, ...opts } = {}) {
  const since = new Date(now - RECENT_DAYS * 86_400_000).toISOString().slice(0, 10);
  for (const [key, site] of Object.entries(sites)) {
    if (!next[key]) continue;
    const solves = Object.entries(next[key].days).flatMap(([day, list]) => list.map((s) => ({ day, s })));
    const old = before[key]?.clist ?? {};
    const ask = clistKey ? solves.filter(({ day, s }) => day >= since || !(s[0] in old)).map(({ s }) => s) : [];
    let fresh = new Map();
    try {
      if (ask.length > 0) fresh = await clistRatings(site, ask, { ...opts, clistKey });
    } catch (err) {
      warn(`⚠ ${key} 的難度（clist）抓取失敗，保留舊資料：${err?.status === 401 ? '金鑰不對，檢查 CLIST_API_KEY（格式是「帳號:金鑰」）' : (err?.message ?? err)}`);
    }
    const all = solves.map(({ s: [id] }) => [id, fresh.get(id) ?? old[id]]).filter(([, n]) => typeof n === 'number');
    const { clist: _, ...rest } = next[key];
    next[key] = all.length > 0 ? { ...rest, clist: Object.fromEntries(all) } : rest;
    if (clistKey) log(`✓ ${key} 難度（clist）：${all.length} / ${solves.length} 題`);
  }
  if (!clistKey) log('沒有 CLIST_API_KEY，跳過題目的難度');
}
