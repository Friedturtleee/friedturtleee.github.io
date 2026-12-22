#!/usr/bin/env node
// 抓取 Codeforces / AtCoder 的 rating 與歷史（src/data/ratings.json），以及解過的每一題（src/data/solves.json）。
// 輸出格式對應 src/lib/types.ts 的 RatingsData、SolvesData。
//
// 用法：node scripts/fetch-ratings.mjs
// - 每個平台獨立處理，失敗就保留舊資料。
// - 資料（不含 updatedAt）沒有變化時不寫檔。
// - 所有平台都失敗時 exit code 為 1，且不覆寫檔案。
// - 解題紀錄是附加資料：抓不到只會保留舊的，不算失敗。
//   AtCoder 官方沒有提供提交紀錄，用的是 AtCoder Problems（kenkoooo.com）的公開 API。

import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { parse } from 'yaml';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const PROFILE_PATH = path.join(ROOT, 'src/data/profile.yaml');
export const RATINGS_PATH = path.join(ROOT, 'src/data/ratings.json');
export const SOLVES_PATH = path.join(ROOT, 'src/data/solves.json');

const USER_AGENT = 'friedturtleee.github.io rating fetcher';
const TIMEOUT_MS = 20_000;
const RETRIES = 2;
const CF_GAP_MS = 2_100;
/** 解題紀錄以台北時間分日 */
const TIME_ZONE = 'Asia/Taipei';
/** AtCoder Problems 一次最多回傳 500 筆 */
const AC_PAGE = 500;
const AC_MAX_PAGES = 100;
/** 新題目的題名可能晚一點才有：解題後這幾天內會再查 */
const NAME_RETRY_DAYS = 14;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ------------------------------------------------------------------ */
/* HTTP                                                                */
/* ------------------------------------------------------------------ */

/** GET JSON，逾時 20 秒，失敗重試 2 次。fetchImpl 可在測試時替換。 */
export async function getJson(url, { fetchImpl = fetch, retries = RETRIES, retryDelayMs = 1_500 } = {}) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetchImpl(url, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText ?? ''}`.trim());
      return await res.json();
    } catch (err) {
      lastErr = err;
      if (attempt < retries) await sleep(retryDelayMs * (attempt + 1));
    }
  }
  throw new Error(`${url} 失敗：${lastErr?.message ?? lastErr}`);
}

/* ------------------------------------------------------------------ */
/* 純轉換函式                                                          */
/* ------------------------------------------------------------------ */

/**
 * Codeforces user.info + user.rating 的回應 → PlatformRating
 * @param {string} handle
 * @param {any} infoRes  user.info 的完整回應 { status, result: [user] }
 * @param {any} ratingRes user.rating 的完整回應 { status, result: [...] }
 */
export function transformCodeforces(handle, infoRes, ratingRes) {
  if (infoRes?.status !== 'OK') throw new Error(`user.info 回傳 ${infoRes?.status}: ${infoRes?.comment ?? ''}`);
  if (ratingRes?.status !== 'OK') throw new Error(`user.rating 回傳 ${ratingRes?.status}: ${ratingRes?.comment ?? ''}`);
  const user = infoRes.result?.[0];
  if (!user) throw new Error('user.info 沒有回傳使用者');

  const contests = (ratingRes.result ?? [])
    .map((c) => ({
      id: c.contestId,
      name: c.contestName,
      date: new Date(c.ratingUpdateTimeSeconds * 1000).toISOString(),
      oldRating: c.oldRating,
      newRating: c.newRating,
      place: c.rank,
    }))
    .sort((a, b) => a.date.localeCompare(b.date));

  /** @type {Record<string, unknown>} */
  const out = {
    handle: user.handle ?? handle,
    rating: typeof user.rating === 'number' ? user.rating : 0,
    maxRating: typeof user.maxRating === 'number' ? user.maxRating : 0,
  };
  if (user.rank) out.rank = user.rank;
  if (user.maxRank) out.maxRank = user.maxRank;
  out.contests = contests;
  return out;
}

/** "abc380.contest.atcoder.jp" → "abc380"；已是 slug 時原樣回傳 */
export function atcoderSlug(screenName) {
  return String(screenName).split('.')[0];
}

/**
 * AtCoder history/json 的回應 → PlatformRating
 * @param {string} handle
 * @param {any[]} history
 */
export function transformAtCoder(handle, history) {
  if (!Array.isArray(history)) throw new Error('AtCoder history 不是陣列');
  const contests = history
    .filter((h) => h.IsRated === true)
    .map((h) => {
      /** @type {Record<string, unknown>} */
      const c = {
        id: atcoderSlug(h.ContestScreenName),
        name: h.ContestName,
        date: new Date(h.EndTime).toISOString(),
        oldRating: h.OldRating,
        newRating: h.NewRating,
        place: h.Place,
      };
      if (typeof h.Performance === 'number') c.performance = h.Performance;
      return c;
    })
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));

  const last = contests.at(-1);
  return {
    handle,
    rating: last ? last.newRating : 0,
    maxRating: contests.reduce((m, c) => Math.max(m, c.newRating), 0),
    contests,
  };
}

/* ---- 解題紀錄：每題只算第一次 AC 的那一天 ---- */

const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' });

/** 秒 → "2026-12-22"（台北時間） */
export const toDay = (seconds) => dayFormat.format(new Date(seconds * 1000));

/**
 * 所有 AC 的提交 → 每天解了哪些題（照時間順序）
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

/** Codeforces user.status 的回應 → 每天解了哪些題，id 例如 "2303A" */
export function transformCodeforcesSolves(res) {
  if (res?.status !== 'OK') throw new Error(`user.status 回傳 ${res?.status}: ${res?.comment ?? ''}`);
  return groupByDay(
    (res.result ?? [])
      .filter((s) => s.verdict === 'OK' && s.problem?.contestId)
      .map(({ problem: p, creationTimeSeconds: time }) => ({ id: `${p.contestId}${p.index}`, name: String(p.name ?? '').trim(), time })),
  );
}

/**
 * AtCoder Problems 的提交紀錄 → 每天解了哪些題，id 例如 "abc489_a"
 * @param {any[]} submissions
 * @param {Map<string, string>} names  題目代號 → 題名
 */
export function transformAtCoderSolves(submissions, names) {
  if (!Array.isArray(submissions)) throw new Error('AtCoder Problems 回傳的不是陣列');
  return groupByDay(
    submissions
      .filter((s) => s.result === 'AC')
      .map((s) => ({
        id: s.problem_id,
        name: names.get(s.problem_id) ?? '',
        // 題目代號去掉最後一段通常就是比賽代號；不一樣時才另外記
        contest: s.contest_id === s.problem_id.replace(/_[^_]*$/, '') ? undefined : s.contest_id,
        time: s.epoch_second,
      })),
  );
}

export const countSolves = (days) => Object.values(days).reduce((n, list) => n + list.length, 0);

/** 一天一行：內容好讀，git 的差異也只有新的那幾天 */
export function formatSolves(data) {
  const json = (list) => `[${list.map((solve) => `[${solve.map((v) => JSON.stringify(v)).join(', ')}]`).join(', ')}]`;
  const platform = (v) =>
    v === null
      ? 'null'
      : `{\n    "handle": ${JSON.stringify(v.handle)},\n    "days": {\n${Object.entries(v.days)
          .map(([day, list]) => `      "${day}": ${json(list)}`)
          .join(',\n')}\n    }\n  }`;
  return `{\n${Object.entries(data)
    .map(([key, v]) => `  "${key}": ${platform(v)}`)
    .join(',\n')}\n}\n`;
}

/** 比較兩份 RatingsData 是否相同（忽略 updatedAt） */
export function sameData(a, b) {
  const strip = ({ updatedAt, ...rest } = {}) => rest;
  return JSON.stringify(strip(a)) === JSON.stringify(strip(b));
}

/* ------------------------------------------------------------------ */
/* 抓取                                                                */
/* ------------------------------------------------------------------ */

export async function fetchCodeforces(handle, opts = {}) {
  const h = encodeURIComponent(handle);
  const info = await getJson(`https://codeforces.com/api/user.info?handles=${h}`, opts);
  await sleep(opts.gapMs ?? CF_GAP_MS);
  const rating = await getJson(`https://codeforces.com/api/user.rating?handle=${h}`, opts);
  return transformCodeforces(handle, info, rating);
}

export async function fetchAtCoder(handle, { heuristic = false, ...opts } = {}) {
  const h = encodeURIComponent(handle);
  const qs = heuristic ? '?contestType=heuristic' : '';
  const history = await getJson(`https://atcoder.jp/users/${h}/history/json${qs}`, opts);
  return transformAtCoder(handle, history);
}

export async function fetchCodeforcesSolves(handle, opts = {}) {
  await sleep(opts.gapMs ?? CF_GAP_MS);
  return transformCodeforcesSolves(await getJson(`https://codeforces.com/api/user.status?handle=${encodeURIComponent(handle)}`, opts));
}

/**
 * @param {string} handle
 * @param {Map<string, string>} known  已經知道的題名（沒有題名的題目存空字串）
 */
export async function fetchAtCoderSolves(handle, known, opts = {}) {
  /** @type {Map<number, any>} */
  const all = new Map();
  let from = 0;
  for (let page = 0; ; page++) {
    if (page >= AC_MAX_PAGES) throw new Error('提交紀錄太多，沒有抓完');
    if (page > 0) await sleep(opts.gapMs ?? CF_GAP_MS);
    const list = await getJson(
      `https://kenkoooo.com/atcoder/atcoder-api/v3/user/submissions?user=${encodeURIComponent(handle)}&from_second=${from}`,
      opts,
    );
    if (!Array.isArray(list)) throw new Error('AtCoder Problems 回傳的不是陣列');
    for (const s of list) all.set(s.id, s);
    if (list.length < AC_PAGE) break;
    // 從最後一筆的同一秒接著抓（重複的靠 id 去掉），才不會漏掉同一秒的其他提交
    const last = list.reduce((m, s) => Math.max(m, s.epoch_second), from);
    from = last > from ? last : from + 1;
  }
  const submissions = [...all.values()];
  // 題名清單有 1 MB 以上，有新題目時才下載；抓不到就先沒有題名，下次再補
  const names = new Map(known);
  const recent = Date.now() / 1000 - NAME_RETRY_DAYS * 86_400;
  if (submissions.some((s) => s.result === 'AC' && !names.get(s.problem_id) && (!known.has(s.problem_id) || s.epoch_second > recent))) {
    try {
      for (const p of await getJson('https://kenkoooo.com/atcoder/resources/problems.json', opts)) names.set(p.id, String(p.name ?? '').trim());
    } catch (err) {
      (opts.warn ?? console.error)(`⚠ AtCoder 題名抓取失敗：${err?.message ?? err}`);
    }
  }
  return transformAtCoderSolves(submissions, names);
}

/* ------------------------------------------------------------------ */
/* 主流程                                                              */
/* ------------------------------------------------------------------ */

const EMPTY = { updatedAt: null, codeforces: null, atcoder: null, atcoderHeuristic: null };

async function readOld(ratingsPath) {
  try {
    return { ...EMPTY, ...JSON.parse(await readFile(ratingsPath, 'utf8')) };
  } catch {
    return { ...EMPTY };
  }
}

/**
 * @returns {Promise<{ status: 'written' | 'unchanged' | 'all-failed', data: object }>}
 */
export async function run({
  profilePath = PROFILE_PATH,
  ratingsPath = RATINGS_PATH,
  fetchImpl = fetch,
  gapMs = CF_GAP_MS,
  retryDelayMs = 1_500,
  now = () => new Date(),
  log = console.log,
  warn = console.error,
} = {}) {
  const profile = parse(await readFile(profilePath, 'utf8')) ?? {};
  const handles = profile.handles ?? {};
  const old = await readOld(ratingsPath);
  const next = { ...old };
  const opts = { fetchImpl, gapMs, retryDelayMs };

  /** @type {[key: string, enabled: boolean, job: () => Promise<object>][]} */
  const tasks = [
    ['codeforces', Boolean(handles.codeforces), () => fetchCodeforces(handles.codeforces, opts)],
    ['atcoder', Boolean(handles.atcoder), () => fetchAtCoder(handles.atcoder, opts)],
    [
      'atcoderHeuristic',
      Boolean(handles.atcoder && profile.atcoderHeuristic),
      () => fetchAtCoder(handles.atcoder, { ...opts, heuristic: true }),
    ],
  ];

  let attempted = 0;
  let failed = 0;
  for (const [key, enabled, job] of tasks) {
    if (!enabled) {
      next[key] = null;
      continue;
    }
    attempted++;
    try {
      next[key] = await job();
      log(`✓ ${key}: rating ${next[key].rating}（${next[key].contests.length} 場）`);
    } catch (err) {
      failed++;
      warn(`⚠ ${key} 抓取失敗，保留舊資料：${err?.message ?? err}`);
      next[key] = old[key];
    }
  }

  if (attempted > 0 && failed === attempted) {
    warn('✗ 所有平台都抓取失敗，不更新檔案。');
    return { status: 'all-failed', data: old };
  }

  if (sameData(old, next)) {
    log('沒有變化');
    return { status: 'unchanged', data: old };
  }

  const out = {
    updatedAt: now().toISOString(),
    codeforces: next.codeforces ?? null,
    atcoder: next.atcoder ?? null,
    atcoderHeuristic: next.atcoderHeuristic ?? null,
  };
  await writeFile(ratingsPath, JSON.stringify(out, null, 2) + '\n', 'utf8');
  log(`已更新 ${path.relative(process.cwd(), ratingsPath)}`);
  return { status: 'written', data: out };
}

/**
 * 更新 solves.json；失敗時保留舊資料
 * @returns {Promise<{ status: 'written' | 'unchanged', data: object }>}
 */
export async function runSolves({
  profilePath = PROFILE_PATH,
  solvesPath = SOLVES_PATH,
  fetchImpl = fetch,
  gapMs = CF_GAP_MS,
  retryDelayMs = 1_500,
  log = console.log,
  warn = console.error,
} = {}) {
  const handles = (parse(await readFile(profilePath, 'utf8')) ?? {}).handles ?? {};
  const opts = { fetchImpl, gapMs, retryDelayMs, warn };
  let text = '';
  /** @type {Record<string, any>} */
  let old = {};
  try {
    text = await readFile(solvesPath, 'utf8');
    old = JSON.parse(text);
  } catch {
    // 第一次執行還沒有檔案
  }

  const names = new Map(Object.values(old.atcoder?.days ?? {}).flat().map(([id, name]) => [id, name]));
  /** @type {[key: string, handle: string | undefined, job: (handle: string) => Promise<object>][]} */
  const tasks = [
    ['codeforces', handles.codeforces, (h) => fetchCodeforcesSolves(h, opts)],
    ['atcoder', handles.atcoder, (h) => fetchAtCoderSolves(h, names, opts)],
  ];
  /** @type {Record<string, any>} */
  const next = {};
  for (const [key, handle, job] of tasks) {
    next[key] = null;
    if (!handle) continue;
    // 換了帳號就不沿用舊帳號的紀錄
    const before = old[key]?.handle === handle ? old[key] : null;
    try {
      const days = await job(handle);
      const count = countSolves(days);
      const had = before ? countSolves(before.days) : 0;
      // 解題數不會變少；變少代表對方回傳的資料不完整
      if (count < had) throw new Error(`只拿到 ${count} 題，比原本的 ${had} 題少`);
      next[key] = { handle, days };
      log(`✓ ${key} 解題紀錄：${count} 題`);
    } catch (err) {
      warn(`⚠ ${key} 解題紀錄抓取失敗，保留舊資料：${err?.message ?? err}`);
      next[key] = before;
    }
  }

  const out = formatSolves(next);
  if (out === text) return { status: 'unchanged', data: next };
  await writeFile(solvesPath, out, 'utf8');
  log(`已更新 ${path.relative(process.cwd(), solvesPath)}`);
  return { status: 'written', data: next };
}

const isDirectRun =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectRun) {
  run()
    .then(async ({ status }) => {
      if (status === 'all-failed') process.exitCode = 1;
      await runSolves();
    })
    .catch((err) => {
      console.error(err);
      process.exitCode = 1;
    });
}
