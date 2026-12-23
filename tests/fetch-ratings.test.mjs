// 抓取腳本的測試（用假的回應，不連網路）：npm test
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { SOLVES_PATH, countSolves, formatSolves, groupByDay, run, runSolves, toDay, transformCodeforcesSolves } from '../scripts/fetch-ratings.mjs';

const seconds = (iso) => Date.parse(iso) / 1000;
const ok = (body) => ({ ok: true, json: async () => body });

/** 1201 筆提交，每三筆同一秒，單數 id 是 AC，共 400 種題目 */
const acSubmissions = Array.from({ length: 1201 }, (_, i) => ({
  id: i,
  epoch_second: seconds('2026-01-01T00:00:00Z') + Math.floor(i / 3) * 60,
  contest_id: 'abc001',
  problem_id: `abc001_${i % 400}`,
  result: i % 2 ? 'AC' : 'WA',
}));
const cfSubmissions = [
  { verdict: 'OK', creationTimeSeconds: seconds('2026-03-02T00:00:00Z'), problem: { contestId: 1, index: 'A', name: 'One' } },
  { verdict: 'OK', creationTimeSeconds: seconds('2026-03-01T00:00:00Z'), problem: { contestId: 1, index: 'A', name: 'One' } },
  { verdict: 'OK', creationTimeSeconds: seconds('2026-03-01T17:00:00Z'), problem: { contestId: 2, index: 'B1', name: 'Two "x","y" ' } },
  { verdict: 'WRONG_ANSWER', creationTimeSeconds: 1, problem: { contestId: 3, index: 'C', name: 'Three' } },
];

const setup = async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'ratings-'));
  const profilePath = path.join(dir, 'profile.yaml');
  await writeFile(profilePath, 'handles:\n  codeforces: x\n  atcoder: y\n');
  const site = { cf: cfSubmissions, ac: acSubmissions, names: [{ id: 'abc001_1', name: 'First ' }], down: false, nameRequests: 0 };
  const fetchImpl = async (url) => {
    if (site.down) return { ok: false, status: 503 };
    if (url.includes('user.info')) return ok({ status: 'OK', result: [{ handle: 'x', rating: 1500, maxRating: 1600 }] });
    if (url.includes('user.rating')) return ok({ status: 'OK', result: [] });
    if (url.includes('user.status')) return site.cf ? ok({ status: 'OK', result: site.cf }) : { ok: false, status: 503 };
    if (url.includes('/history/json')) return ok([]);
    if (url.includes('problems.json')) {
      site.nameRequests++;
      return site.names ? ok(site.names) : { ok: false, status: 503 };
    }
    if (url.includes('kenkoooo.com')) {
      if (!Array.isArray(site.ac)) return ok(site.ac);
      const from = Number(new URL(url).searchParams.get('from_second'));
      return ok(site.ac.filter((s) => s.epoch_second >= from).slice(0, 500));
    }
    throw new Error(`沒有準備這個網址的回應：${url}`);
  };
  const ratingsPath = path.join(dir, 'ratings.json');
  const solvesPath = path.join(dir, 'solves.json');
  const opts = { profilePath, ratingsPath, solvesPath, fetchImpl, gapMs: 0, retryDelayMs: 0, log() {}, warn() {} };
  return { site, ratings: () => run(opts), solves: () => runSolves(opts), profilePath, readRatings: () => readFile(ratingsPath, 'utf8'), readSolves: () => readFile(solvesPath, 'utf8') };
};

test('以台北時間分日', () => {
  assert.equal(toDay(seconds('2025-12-31T15:59:59Z')), '2025-12-31');
  assert.equal(toDay(seconds('2025-12-31T16:00:00Z')), '2026-01-01');
});

test('同一題只算第一次 AC 的那一天，同一天照時間排', () => {
  const at = (id, iso) => ({ id, name: id, time: seconds(iso) });
  assert.deepEqual(groupByDay([at('a', '2026-02-02T00:00:00Z'), at('b', '2026-02-01T02:00:00Z'), at('a', '2026-02-01T03:00:00Z')]), {
    '2026-02-01': [['b', 'b'], ['a', 'a']],
  });
});

test('Codeforces：沒過的不算，題名去掉多餘空白', () => {
  assert.deepEqual(transformCodeforcesSolves({ status: 'OK', result: cfSubmissions }), {
    '2026-03-01': [['1A', 'One']],
    '2026-03-02': [['2B1', 'Two "x","y"']],
  });
});

test('solves.json 的格式：一天一行，讀回來和原本一樣', async () => {
  const data = { codeforces: { handle: 'x', days: transformCodeforcesSolves({ status: 'OK', result: cfSubmissions }) }, atcoder: null };
  // 題名裡的引號、逗號、括號都不能弄壞內容
  data.codeforces.days['2026-03-03'] = [['3A', 'a","b],[c'], ['4A', '日本語', 'x-y']];
  assert.deepEqual(JSON.parse(formatSolves(data)), data);
  // Windows 上 git 取出的檔案可能是 CRLF，比較內容就好
  const real = (await readFile(SOLVES_PATH, 'utf8')).replaceAll('\r\n', '\n');
  assert.equal(formatSolves(JSON.parse(real)), real);
});

test('AtCoder：超過 500 筆時分頁抓完，同一秒的提交不會漏', async () => {
  const { solves } = await setup();
  const { status, data } = await solves();
  assert.equal(status, 'written');
  assert.equal(countSolves(data.atcoder.days), new Set(acSubmissions.filter((s) => s.result === 'AC').map((s) => s.problem_id)).size);
});

test('AtCoder：比賽代號和題目代號不同時才另外記', async () => {
  const { site, solves } = await setup();
  site.ac = [
    { id: 1, epoch_second: 1, contest_id: 'dp', problem_id: 'dp_a', result: 'AC' },
    { id: 2, epoch_second: 2, contest_id: 'joig2025-open', problem_id: 'joig2025_c', result: 'AC' },
  ];
  assert.deepEqual(Object.values((await solves()).data.atcoder.days).flat(), [['dp_a', ''], ['joig2025_c', '', 'joig2025-open']]);
});

test('題名清單只在有新題目時下載，抓不到時先留空', async () => {
  const { site, solves } = await setup();
  site.names = null;
  const first = await solves();
  assert.ok(Object.values(first.data.atcoder.days).flat().every(([, name]) => name === ''));
  const asked = site.nameRequests;
  site.names = [{ id: 'abc001_1', name: 'First ' }];
  await solves(); // 都是很久以前的題目：不再重查
  assert.equal(site.nameRequests, asked);
  site.ac = [...acSubmissions, { id: 9999, epoch_second: seconds('2026-02-01T00:00:00Z'), contest_id: 'abc002', problem_id: 'abc002_a', result: 'AC' }];
  site.names = [{ id: 'abc001_1', name: 'First ' }, { id: 'abc002_a', name: 'New' }];
  const { data } = await solves();
  assert.equal(site.nameRequests, asked + 1);
  assert.deepEqual(data.atcoder.days['2026-02-01'], [['abc002_a', 'New']]);
  assert.ok(Object.values(data.atcoder.days).flat().some(([id, name]) => id === 'abc001_1' && name === 'First'));
});

test('資料沒變時不寫檔', async () => {
  const { ratings, solves } = await setup();
  await ratings();
  await solves();
  assert.equal((await ratings()).status, 'unchanged');
  assert.equal((await solves()).status, 'unchanged');
});

test('抓失敗、格式不對、題數變少時都保留舊的', async () => {
  const { site, solves, readSolves } = await setup();
  await solves();
  const before = await readSolves();
  for (const broken of [{ cf: null }, { cf: [] }, { ac: {} }, { ac: acSubmissions.slice(0, 700) }, { ac: [] }, { down: true }]) {
    Object.assign(site, { cf: cfSubmissions, ac: acSubmissions, down: false }, broken);
    assert.equal((await solves()).status, 'unchanged', JSON.stringify(broken).slice(0, 40));
    assert.equal(await readSolves(), before);
  }
});

test('Codeforces：AC 後來被 hack 的題目會移除，新解的題目照樣加入', async () => {
  const { site, solves } = await setup();
  await solves();
  const hacked = cfSubmissions.map((s) => (s.problem.contestId === 1 && s.verdict === 'OK' ? { ...s, verdict: 'CHALLENGED' } : s));
  site.cf = hacked;
  let { status, data } = await solves();
  assert.equal(status, 'written');
  assert.deepEqual(data.codeforces.days, { '2026-03-02': [['2B1', 'Two "x","y"']] });
  assert.ok(countSolves(data.atcoder.days) > 0);
  site.cf = [{ verdict: 'OK', creationTimeSeconds: seconds('2026-03-05T04:00:00Z'), problem: { contestId: 9, index: 'C', name: 'Nine' } }, ...hacked];
  ({ data } = await solves());
  assert.deepEqual(data.codeforces.days['2026-03-05'], [['9C', 'Nine']]);
});

test('Codeforces：解過的題目查不到提交時保留，新解的題目照樣加入', async () => {
  const { site, solves } = await setup();
  await solves();
  const solved = (contestId, iso) => ({ verdict: 'OK', creationTimeSeconds: seconds(iso), problem: { contestId, index: 'A', name: 'New' } });
  // 例如 gym 被設成不公開：之後永遠查不到 1A 的提交，不能因此再也不更新
  site.cf = [solved(50, '2026-03-05T04:00:00Z'), solved(51, '2026-02-28T17:00:00Z'), ...cfSubmissions.filter((s) => s.problem.contestId !== 1)];
  const { status, data } = await solves();
  assert.equal(status, 'written');
  assert.deepEqual(Object.entries(data.codeforces.days), [
    ['2026-03-01', [['1A', 'One'], ['51A', 'New']]],
    ['2026-03-02', [['2B1', 'Two "x","y"']]],
    ['2026-03-05', [['50A', 'New']]],
  ]);
  assert.equal((await solves()).status, 'unchanged');
  // 又查得到時照解題時間排回去
  site.cf = [...site.cf, ...cfSubmissions.filter((s) => s.problem.contestId === 1)];
  assert.deepEqual((await solves()).data.codeforces.days['2026-03-01'], [['51A', 'New'], ['1A', 'One']]);
});

test('Codeforces：還在重測時保留舊的，就算同一題之前錯過', async () => {
  const { site, solves, readSolves } = await setup();
  const wrong = { verdict: 'WRONG_ANSWER', creationTimeSeconds: seconds('2026-02-28T17:00:00Z'), problem: { contestId: 1, index: 'A', name: 'One' } };
  site.cf = [...cfSubmissions, wrong];
  await solves();
  const before = await readSolves();
  for (const verdict of ['TESTING', 'SUBMITTED', 'FAILED', undefined]) {
    site.cf = [...cfSubmissions.map((s) => (s.problem.contestId === 1 ? { ...s, verdict } : s)), wrong];
    assert.equal((await solves()).status, 'unchanged', String(verdict));
  }
  // 別天錯過不代表 AC 那天的提交被改判
  site.cf = [...cfSubmissions.filter((s) => s.problem.contestId !== 1), { ...wrong, creationTimeSeconds: seconds('2026-02-20T04:00:00Z') }];
  assert.equal((await solves()).status, 'unchanged');
  assert.equal(await readSolves(), before);
  // 重測結果出來是錯的：移除
  site.cf = cfSubmissions.map((s) => (s.problem.contestId === 1 ? { ...s, verdict: 'WRONG_ANSWER' } : s));
  assert.equal((await solves()).data.codeforces.days['2026-03-01'], undefined);
});

test('換帳號後不沿用舊帳號的紀錄', async () => {
  const { site, solves, profilePath } = await setup();
  await solves();
  site.cf = cfSubmissions.slice(0, 1);
  await writeFile(profilePath, 'handles:\n  codeforces: new\n  atcoder: y\n');
  const { data } = await solves();
  assert.equal(data.codeforces.handle, 'new');
  assert.equal(countSolves(data.codeforces.days), 1);
});

test('rating 全部抓不到時回報失敗，檔案不動', async () => {
  const { site, ratings, readRatings } = await setup();
  await ratings();
  const before = await readRatings();
  site.down = true;
  assert.equal((await ratings()).status, 'all-failed');
  assert.equal(await readRatings(), before);
});
