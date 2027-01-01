// 抓取腳本的測試（用假的回應，不連網路）：npm test
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { SOLVES_PATH, countSolves, formatSolves, groupByDay, run, runSolves, toDay, transformCodeforcesSolves } from '../scripts/fetch-ratings.mjs';
import { addDifficulty } from '../scripts/difficulty.mjs';
import { FETCHERS, fetchLeetCodeSolves, fetchTiojSolves, parseCodeChefTime } from '../scripts/judges.mjs';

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
  const opts = { profilePath, ratingsPath, solvesPath, fetchImpl, gapMs: 0, retryDelayMs: 0, clistKey: '', log() {}, warn() {} };
  return { site, ratings: () => run(opts), solves: () => runSolves(opts), profilePath, solvesPath, readRatings: () => readFile(ratingsPath, 'utf8'), readSolves: () => readFile(solvesPath, 'utf8') };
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

/* ---- TIOJ 系列（網頁）和 LeetCode ---- */

const page = (html) => ({ ok: true, text: async () => html });
const row = (id, pid, time, { user = 'turtle', verdict = 'AC', contest = '' } = {}) => `<tr>
  <td><a href="${contest}/submissions/${id}">${id}</a></td><td><a href="${contest}/problems/${pid}">${pid}</a></td><td><a href="/users/${user}">${user}</a></td>
  <td id="verdict-${id}" class="text-${verdict === 'AC' ? 'success' : 'warning'}">${verdict}</td><td>1.66 KB</td><td>${time}</td></tr>`;
const table = (rows) => page(`<table><thead><tr><th>x</th></tr></thead><tbody>${rows.join('')}</tbody></table>`);

/** 假的 TIOJ：general 是一般提交（新的在上面），contests 是比賽清單，inContest 是比賽裡的提交 */
const tiojSite = () => ({
  count: 3,
  ids: ['1001', '1002', '7'],
  names: { 1001: 'Hello &amp; World', 1002: 'A+B' },
  contestNames: { 7: '小丑 魚' },
  general: [row(5, 1002, '2026-02-03 00:10:00'), row(4, 1001, '2026-02-02 10:00:00'), row(3, 1002, '2026-02-01 23:59:59'), row(2, 9, '2026-01-01 00:00:00', { user: 'someone' })],
  contests: [
    ['8', '2026-01-10 14:00', '14d0:00'],
    ['1', '2020-01-01 14:00', '5:00'],
  ],
  inContest: { 8: [row(1, 7, '2026-01-12 08:00:00', { contest: '/contests/8' }), row(0, 1001, '2026-01-11 08:00:00', { contest: '/contests/8' })] },
  requests: [],
  down: false,
});
const tiojFetch = (site) => async (url) => {
  if (site.down) return { ok: false, status: 503 };
  const { pathname, searchParams } = new URL(url);
  site.requests.push(pathname);
  const at = Number(searchParams.get('page') ?? 1);
  if (pathname === '/users/turtle')
    return page(`<td>Tried and accepted (+contests):</td>\n<td class="col">${site.count}</td> Signed up at: 2025-06-01 ${site.ids.map((id) => `<a class="text-success" href="/problems/${id}/submissions?filter_user_id=1">${id}</a>`).join('')}`);
  if (pathname === '/submissions') return table(site.general.slice((at - 1) * 2, at * 2));
  if (pathname === '/contests') return table(at > 1 ? [] : site.contests.map(([id, start, length]) => `<tr><td>名稱</td><td><a href="/contests/${id}">View</a></td><td>Ended</td><td>${start}</td><td>${length}</td></tr>`));
  const [, contest] = /^\/contests\/(\d+)\/submissions$/.exec(pathname) ?? [];
  if (contest) return table(at > 1 ? [] : (site.inContest[contest] ?? []));
  const [, id] = /\/problems\/(\d+)$/.exec(pathname) ?? [];
  const name = pathname.startsWith('/contests/') ? site.contestNames[id] : site.names[id];
  return name ? page(`<title>${id} - ${name} | TIOJ</title>`) : { ok: false, status: 404 };
};
const quiet = { pageGapMs: 0, retryDelayMs: 0, retries: 0, warn() {} };

test('TIOJ：一般提交和比賽裡的都算，留最早的那一天', async () => {
  const site = tiojSite();
  const { days, seen } = await fetchTiojSolves('https://tioj.test', 'Turtle'.toLowerCase(), null, { ...quiet, fetchImpl: tiojFetch(site) });
  assert.equal(seen, 3);
  // 只在比賽裡看得到的題目記下比賽編號；別人的提交不算
  assert.deepEqual(days, { '2026-01-11': [['1001', 'Hello & World']], '2026-01-12': [['7', '小丑 魚', '8']], '2026-02-01': [['1002', 'A+B']] });
  assert.ok(!site.requests.includes('/contests/1/submissions'), '註冊以前就結束的比賽不用看');
});

test('TIOJ：題數沒變就只看個人頁；有新題目時舊的紀錄留著', async () => {
  const site = tiojSite();
  const fetchImpl = tiojFetch(site);
  const before = await fetchTiojSolves('https://tioj.test', 'turtle', null, { ...quiet, fetchImpl });
  site.requests.length = 0;
  assert.deepEqual(await fetchTiojSolves('https://tioj.test', 'turtle', before, { ...quiet, fetchImpl }), before);
  assert.deepEqual(site.requests, ['/users/turtle']);

  site.count = 4;
  site.ids.push('1003');
  site.names[1003] = '新題目';
  site.general.unshift(row(6, 1003, '2026-03-01 12:00:00'));
  const after = await fetchTiojSolves('https://tioj.test', 'turtle', before, { ...quiet, fetchImpl });
  assert.deepEqual(after, { seen: 4, days: { ...before.days, '2026-03-01': [['1003', '新題目']] } });
  assert.ok(!site.requests.some((p) => p.startsWith('/contests')), '一般提交就找得到，不用翻比賽');
});

test('TIOJ：比賽的提交還看不到時，下次會再找；原本的題目後來不算 AC 也不影響', async () => {
  const site = tiojSite();
  const fetchImpl = tiojFetch(site);
  const run = (before) => fetchTiojSolves('https://tioj.test', 'turtle', before, { ...quiet, fetchImpl });
  let now = await run(null);

  // 多了一題，但只在還沒公開提交紀錄的比賽裡
  site.count = 4;
  site.contests.unshift(['9', '2026-04-01 14:00', '5:00']);
  now = await run(now);
  assert.equal(now.seen, 3, '還沒找齊，不記下新的題數');
  site.inContest[9] = [row(9, 70, '2026-04-01 15:00:00', { contest: '/contests/9' })];
  site.contestNames[70] = '比賽題';
  now = await run(now);
  assert.equal(now.seen, 4);
  assert.deepEqual(now.days['2026-04-01'], [['70', '比賽題', '9']]);

  // 一題重測後不算 AC：題目留著。之後比賽裡又解出一題，總數看起來沒有少，還是要找到
  site.count = 3;
  now = await run(now);
  assert.equal(countSolves(now.days), 4);
  site.count = 4;
  site.inContest[9].push(row(10, 71, '2026-04-01 16:00:00', { contest: '/contests/9' }));
  site.contestNames[71] = '第二題';
  now = await run(now);
  assert.equal(countSolves(now.days), 5);
  site.requests.length = 0;
  assert.deepEqual(await run(now), now);
  assert.deepEqual(site.requests, ['/users/turtle'], '找齊之後又回到一次只發一個請求');
});

test('TIOJ：連不上、沒有這個帳號時是錯誤，不會變成零題', async () => {
  const site = tiojSite();
  site.down = true;
  await assert.rejects(fetchTiojSolves('https://tioj.test', 'turtle', null, { ...quiet, fetchImpl: tiojFetch(site) }), /503/);
  await assert.rejects(fetchTiojSolves('https://tioj.test', 'nobody', null, { ...quiet, fetchImpl: async () => page('<title>Users</title>') }), /找不到這個帳號/);
});

test('LeetCode：只給最近幾題，所以加進原本的紀錄，日期留比較早的', async () => {
  const recent = [
    { title: 'Two Sum', titleSlug: 'two-sum', timestamp: String(seconds('2026-02-05T00:00:00Z')) },
    { title: 'New', titleSlug: 'new', timestamp: String(seconds('2026-02-06T00:00:00Z')) },
  ];
  const fetchImpl = async () => ok({ data: { recentAcSubmissionList: recent, matchedUser: { submitStatsGlobal: { acSubmissionNum: [{ difficulty: 'All', count: 9 }] } } } });
  const before = { days: { '2026-01-01': [['two-sum', 'Two Sum'], ['old', 'Old']] } };
  assert.deepEqual(await fetchLeetCodeSolves('x', before, { ...quiet, fetchImpl }), { seen: 9, days: { ...before.days, '2026-02-06': [['new', 'New']] } });
  await assert.rejects(fetchLeetCodeSolves('x', null, { ...quiet, fetchImpl: async () => ok({ data: { matchedUser: null } }) }), /找不到這個帳號/);
});

test('多個 judge：檔案裡的順序固定，一個失敗不影響其他的', async () => {
  const { profilePath, solves, readSolves, site } = await setup();
  await writeFile(profilePath, 'handles:\n  codeforces: x\n  atcoder: y\n  tioj: turtle\n  leetcode: z\n');
  await solves(); // 假網站沒有準備 TIOJ 和 LeetCode 的回應，兩個都會失敗
  const data = JSON.parse(await readSolves());
  assert.deepEqual(Object.keys(data), ['codeforces', 'atcoder', 'tioj', 'leetcode']);
  assert.equal(data.tioj, null);
  assert.ok(countSolves(data.codeforces.days) > 0 && site.nameRequests === 1);
});

test('改了帳號但抓不到：先留著原本的紀錄，抓到新帳號才換掉', async () => {
  const { profilePath, solves, readSolves, solvesPath } = await setup();
  const saved = { codeforces: null, atcoder: null, leetcode: { handle: 'Turtle', seen: 60, days: { '2026-01-01': [['old', 'Old']] } } };
  await writeFile(solvesPath, JSON.stringify(saved));
  await writeFile(profilePath, 'handles:\n  leetcode: tutrle\n'); // 打錯字；假網站沒有準備 LeetCode 的回應，會失敗
  await solves();
  assert.deepEqual(JSON.parse(await readSolves()).leetcode, saved.leetcode);
});

test('難度：只用 clist；金鑰只送到 clist；失敗時保留舊的', async () => {
  const days = { '2026-01-01': [['1A', 'One'], ['2B', 'Shared']], '2026-01-02': [['3C', 'Old']] };
  const asked = [];
  let down = false;
  const fetchImpl = async (url, { headers }) => {
    asked.push({ url, auth: headers.Authorization });
    if (down) return { ok: false, status: 503 };
    const u = new URL(url);
    assert.equal(u.hostname, 'clist.by');
    return ok({ meta: { next: null }, objects: u.searchParams.get('resource') === 'atcoder.jp' ? [{ url: 'https://atcoder.jp/contests/abc001/tasks/abc001_a', rating: 312 }] : [{ url: 'https://codeforces.com/contest/1/problem/A', rating: 790 }, { url: 'https://codeforces.com/contest/2/problem/B', rating: null }] });
  };
  const fresh = () => ({ codeforces: { handle: 'x', days }, atcoder: { handle: 'y', days: { '2026-01-01': [['abc001_a', 'a'], ['abc001_b', 'b']] } }, tioj: null });
  const opts = { fetchImpl, retries: 0, clistGapMs: 0, retryDelayMs: 0, log() {}, warn() {} };
  const old = { codeforces: { clist: { '3C': 1500, '9Z': 1 } } };
  const next = fresh();
  await addDifficulty(next, old, { ...opts, clistKey: 'me:secret' });
  assert.deepEqual(next.codeforces.clist, { '1A': 790, '3C': 1500 }); // 沒解過的不留
  assert.deepEqual(next.atcoder.clist, { abc001_a: 312 });
  assert.equal(asked.length, 2);
  for (const { auth } of asked) assert.equal(auth, 'ApiKey me:secret');
  assert.deepEqual(JSON.parse(formatSolves(next)), next);

  down = true;
  const again = fresh();
  await addDifficulty(again, next, { ...opts, clistKey: 'me:secret' });
  assert.deepEqual(again, next);
  // 沒有金鑰：不發請求，原本的留著
  down = false;
  asked.length = 0;
  const noKey = fresh();
  await addDifficulty(noKey, next, opts);
  assert.equal(asked.length, 0);
  assert.deepEqual(noKey.codeforces.clist, next.codeforces.clist);
});

/** 依網址開頭回應；沒準備的是 404 */
const fake = (answers, asked = []) => ({
  fetchImpl: async (url) => {
    asked.push(url);
    const hit = Object.entries(answers).find(([start]) => url.startsWith(start));
    return hit ? { ...ok(hit[1]), text: async () => hit[1] } : { ok: false, status: 404 };
  },
  retries: 0,
  retryDelayMs: 0,
  pageGapMs: 0,
});

test('DOJ：只算自己完全答對的，沒有新題目就只看第一頁，帳號不存在要報錯', async () => {
  const row = (id, createdAt, rest) => ({ handle: 'me', problemDisplayId: id, problemTitle: ` 題 ${id} `, solved: true, createdAt, ...rest });
  const list = 'https://doj.kr/api/judge-status?locale=en&limit=50&page=';
  const asked = [];
  const opts = fake(
    {
      'https://doj.kr/api/v1/users/me': { user: {} },
      [`${list}1&user=me`]: { hasNextPage: true, rows: [row(7, '2026-12-31T16:00:00Z'), row(8, '2026-12-31T15:00:00Z', { solved: false }), row(9, '2026-12-31T15:00:00Z', { handle: 'Me' })] },
      [`${list}2&user=me`]: { hasNextPage: false, rows: [row(7, '2026-12-30T00:00:00Z')] },
    },
    asked,
  );
  const { days } = await FETCHERS.doj('me', null, opts);
  assert.deepEqual(days, { '2026-12-30': [['7', '題 7']] });
  asked.length = 0;
  assert.deepEqual((await FETCHERS.doj('me', { days }, opts)).days, days);
  assert.equal(asked.length, 2);
  await assert.rejects(FETCHERS.doj('nobody', null, opts), /404/);
});

test('CodeChef：印度時間、補題名、帳號不存在要報錯', async () => {
  assert.equal(toDay(parseCodeChefTime('09:29 PM 06/08/24')), '2024-08-06');
  assert.equal(toDay(parseCodeChefTime('09:30 PM 06/08/24')), '2024-08-07');
  assert.equal(toDay(parseCodeChefTime('12:05 AM 06/08/24')), '2024-08-06');
  assert.equal(parseCodeChefTime('5 min ago', 1_000_000), 700);
  assert.ok(Number.isNaN(parseCodeChefTime('yesterday')));
  const tr = (time, id, result) => `<tr ><td  title='${time}'><span></span></td><td  title='${id}'><a href='/START1A/problems/${id}' title=''>${id}</a></td><td  title=''><span title='${result}'style=''></span></td></tr>`;
  const opts = fake({
    'https://www.codechef.com/recent/user?page=0&user_handle=me': { max_page: 1, content: `<tr><th>Time</th></tr>${tr('01:52 AM 06/08/24', 'SUMS', 'accepted')}${tr('01:50 AM 06/08/24', 'NOPE', 'wrong answer')}` },
    'https://www.codechef.com/api/contests/PRACTICE/problems/SUMS': { problem_name: 'Sums' },
    'https://www.codechef.com/recent/user?page=0&user_handle=nobody': { max_page: 1, content: '' },
    'https://www.codechef.com/users/nobody': '<title>CodeChef</title>', // 首頁
  });
  assert.deepEqual((await FETCHERS.codechef('me', null, opts)).days, { '2024-08-06': [['SUMS', 'Sums']] });
  await assert.rejects(FETCHERS.codechef('nobody', null, opts), /找不到這個帳號/);
});

test('DMOJ 補題名、yukicoder 直接用', async () => {
  const opts = fake({
    'https://dmoj.ca/api/v2/user/me': {},
    'https://dmoj.ca/api/v2/submissions?user=me&result=AC&page=1': { data: { has_more: false, objects: [{ problem: 'aplusb', date: '2026-01-01T17:00:00+00:00' }] } },
    'https://dmoj.ca/api/v2/problem/aplusb': { data: { object: { name: 'A Plus B' } } },
    'https://yukicoder.me/api/v1/solved/name/me': [{ No: 1, Title: 'X', Date: '2026-01-02T00:30:00+09:00' }],
  });
  assert.deepEqual((await FETCHERS.dmoj('me', null, opts)).days, { '2026-01-02': [['aplusb', 'A Plus B']] });
  assert.deepEqual((await FETCHERS.yukicoder('me', null, opts)).days, { '2026-01-01': [['1', 'X']] });
});
