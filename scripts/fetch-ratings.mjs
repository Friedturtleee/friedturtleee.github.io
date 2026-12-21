#!/usr/bin/env node
// 抓取 Codeforces / AtCoder 的 rating 與歷史，寫入 src/data/ratings.json。
// 輸出格式對應 src/lib/types.ts 的 RatingsData。
//
// 用法：node scripts/fetch-ratings.mjs
// - 每個平台獨立處理，失敗就保留舊資料。
// - 資料（不含 updatedAt）沒有變化時不寫檔。
// - 所有平台都失敗時 exit code 為 1，且不覆寫檔案。

import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { parse } from 'yaml';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const PROFILE_PATH = path.join(ROOT, 'src/data/profile.yaml');
export const RATINGS_PATH = path.join(ROOT, 'src/data/ratings.json');

const USER_AGENT = 'friedturtleee.github.io rating fetcher';
const TIMEOUT_MS = 20_000;
const RETRIES = 2;
const CF_GAP_MS = 2_100;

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

const isDirectRun =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectRun) {
  run()
    .then(({ status }) => {
      if (status === 'all-failed') process.exitCode = 1;
    })
    .catch((err) => {
      console.error(err);
      process.exitCode = 1;
    });
}
