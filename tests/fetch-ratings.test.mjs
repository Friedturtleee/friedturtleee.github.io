// 抓取腳本的測試（用假的回應，不連網路）：npm test
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { countByDay, run, toDay, transformCodeforcesActivity } from '../scripts/fetch-ratings.mjs';

const seconds = (iso) => Date.parse(iso) / 1000;
const ok = (body) => ({ ok: true, json: async () => body });

/** 1201 筆提交，每三筆同一秒，單數 id 是 AC，共 400 種題目 */
const acSubmissions = Array.from({ length: 1201 }, (_, i) => ({
  id: i,
  epoch_second: seconds('2026-01-01T00:00:00Z') + Math.floor(i / 3) * 60,
  problem_id: `p${i % 400}`,
  result: i % 2 ? 'AC' : 'WA',
}));
const cfSubmissions = [
  { verdict: 'OK', creationTimeSeconds: seconds('2026-03-02T00:00:00Z'), problem: { contestId: 1, index: 'A', rating: 800 } },
  { verdict: 'OK', creationTimeSeconds: seconds('2026-03-01T00:00:00Z'), problem: { contestId: 1, index: 'A', rating: 800 } },
  { verdict: 'OK', creationTimeSeconds: seconds('2026-03-01T17:00:00Z'), problem: { contestId: 2, index: 'B' } },
  { verdict: 'WRONG_ANSWER', creationTimeSeconds: 1, problem: { contestId: 3, index: 'C', rating: 900 } },
];

const setup = async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'ratings-'));
  const profilePath = path.join(dir, 'profile.yaml');
  await writeFile(profilePath, 'handles:\n  codeforces: x\n  atcoder: y\n');
  const site = { cf: cfSubmissions, ac: acSubmissions, down: false };
  const fetchImpl = async (url) => {
    if (site.down) return { ok: false, status: 503 };
    if (url.includes('user.info')) return ok({ status: 'OK', result: [{ handle: 'x', rating: 1500, maxRating: 1600 }] });
    if (url.includes('user.rating')) return ok({ status: 'OK', result: [] });
    if (url.includes('user.status')) return site.cf ? ok({ status: 'OK', result: site.cf }) : { ok: false, status: 503 };
    if (url.includes('/history/json')) return ok([]);
    if (url.includes('kenkoooo.com')) {
      if (!Array.isArray(site.ac)) return ok(site.ac);
      const from = Number(new URL(url).searchParams.get('from_second'));
      return ok(site.ac.filter((s) => s.epoch_second >= from).slice(0, 500));
    }
    throw new Error(`沒有準備這個網址的回應：${url}`);
  };
  const ratingsPath = path.join(dir, 'ratings.json');
  const go = () => run({ profilePath, ratingsPath, fetchImpl, gapMs: 0, retryDelayMs: 0, log() {}, warn() {} });
  return { site, go, profilePath, read: () => readFile(ratingsPath, 'utf8') };
};

test('以台北時間分日', () => {
  assert.equal(toDay(seconds('2025-12-31T15:59:59Z')), '2025-12-31');
  assert.equal(toDay(seconds('2025-12-31T16:00:00Z')), '2026-01-01');
});

test('同一題只算第一次 AC 的那一天', () => {
  assert.deepEqual(countByDay([{ key: 'a', time: seconds('2026-02-02T00:00:00Z') }, { key: 'a', time: seconds('2026-02-01T00:00:00Z') }]), {
    solved: 1,
    days: { '2026-02-01': 1 },
  });
});

test('Codeforces：沒過的不算，沒有難度的題目算解題數但不列進難度', () => {
  assert.deepEqual(transformCodeforcesActivity({ status: 'OK', result: cfSubmissions }), {
    solved: 2,
    days: { '2026-03-01': 1, '2026-03-02': 1 },
    difficulty: { 800: 1 },
  });
});

test('AtCoder：超過 500 筆時分頁抓完，同一秒的提交不會漏', async () => {
  const { go } = await setup();
  const { status, data } = await go();
  assert.equal(status, 'written');
  assert.equal(data.activity.atcoder.solved, new Set(acSubmissions.filter((s) => s.result === 'AC').map((s) => s.problem_id)).size);
});

test('資料沒變時不寫檔', async () => {
  const { go } = await setup();
  await go();
  assert.equal((await go()).status, 'unchanged');
});

test('練習紀錄抓失敗、格式不對、題數變少、沒有難度時都保留舊的', async () => {
  const { site, go, read } = await setup();
  await go();
  const before = await read();
  for (const broken of [{ cf: null }, { ac: {} }, { ac: acSubmissions.slice(0, 700) }, { ac: [] }, { cf: cfSubmissions.map((s) => ({ ...s, problem: { ...s.problem, rating: undefined } })) }]) {
    Object.assign(site, { cf: cfSubmissions, ac: acSubmissions }, broken);
    assert.equal((await go()).status, 'unchanged', JSON.stringify(broken).slice(0, 40));
    assert.equal(await read(), before);
  }
});

test('換帳號後不沿用舊帳號的紀錄', async () => {
  const { site, go, profilePath } = await setup();
  await go();
  site.cf = cfSubmissions.slice(0, 1);
  await writeFile(profilePath, 'handles:\n  codeforces: new\n  atcoder: y\n');
  const { data } = await go();
  assert.equal(data.activity.codeforces.handle, 'new');
  assert.equal(data.activity.codeforces.solved, 1);
});

test('全部抓不到時回報失敗，檔案不動', async () => {
  const { site, go, read } = await setup();
  await go();
  const before = await read();
  site.down = true;
  assert.equal((await go()).status, 'all-failed');
  assert.equal(await read(), before);
});
