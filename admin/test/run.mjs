// 後台的整合測試：假 GitHub＋假 Google ＋ 兩個本機 Worker（一個本機開發登入、一個走完整的 Google 登入流程）
// 執行：npm test（需要先 npm install）
import { spawn } from 'node:child_process';
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateKeyPair, exportJWK, SignJWT } from 'jose';
import { parse as parseYaml, parseDocument } from 'yaml';
import { startMock, seedFromSite } from './mock-github.mjs';
import { commands } from '../public/modules/site-content/markdown.js';
import { mergeExport, parseExport, toDay, withKnown } from '../public/modules/site-content/solves-data.js';
import { decodeNames, readZip } from '../public/zip.js';
import { stripJpeg, stripMp4, stripPng } from '../public/strip-metadata.js';
import { makeZip } from './make-zip.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const REPO = 'Friedturtleee/friedturtleee.github.io';
const TOKEN = 'test-token';
const SECRET = 'test-session-secret-0123456789abcdef-xyz';
const CLIENT_ID = 'test-client.apps.googleusercontent.com';
const CLIENT_SECRET = 'test-google-secret';
const EMAIL = 'friedturtleee@gmail.com';

let passed = 0;
let failed = 0;
const check = (name, cond, extra = '') => {
  if (cond) passed++;
  else failed++;
  console.log(`${cond ? '  ok ' : '  FAIL'} ${name}${!cond && extra ? `  → ${extra}` : ''}`);
};

// ---------------- 內文編輯的 Markdown 工具（純函式） ----------------
{
  console.log('\n[Markdown 工具]');
  // 用 ‹ › 標出選取範圍，沒有選取時只寫一個 ‹
  const parseSel = (t) => {
    const s = t.indexOf('‹');
    const e = t.includes('›') ? t.indexOf('›') - 1 : s;
    return [t.replace(/[‹›]/g, ''), s, e];
  };
  const mark = (v, s, e) => (s === e ? `${v.slice(0, s)}‹${v.slice(s)}` : `${v.slice(0, s)}‹${v.slice(s, e)}›${v.slice(e)}`);
  const md = (name, input, expected, ...args) => {
    const [v, s, e] = parseSel(input);
    const c = commands[name](v, s, e, ...args);
    const got = c ? mark(v.slice(0, c.from) + c.text + v.slice(c.to), c.start, c.end) : null;
    check(`${name}：${JSON.stringify(input)}`, got === expected, `得到 ${JSON.stringify(got)}，應該是 ${JSON.stringify(expected)}`);
  };
  md('bold', 'a ‹字› b', 'a **‹字›** b');
  md('bold', 'a **‹字›** b', 'a ‹字› b');
  md('bold', 'a ‹**字**› b', 'a ‹字› b');
  md('bold', 'a ‹字 ›b', 'a **‹字›** b');
  md('bold', 'a‹b', 'a**‹**b');
  md('bold', 'a**b‹**c', 'a**b**‹c');
  md('italic', 'a*b‹*c', 'a*b*‹c');
  md('code', 'a`b‹`c', 'a`b`‹c');
  md('italic', '**‹字›**', '***‹字›***');
  md('italic', '***‹字›***', '**‹字›**');
  md('bold', '*‹字›*', '***‹字›***');
  md('code', '‹x+1›', '`‹x+1›`');
  md('code', 'a\n‹x\ny›\nb', 'a\n\n```‹cpp›\nx\ny\n```\n\nb');
  md('link', '看‹這裡›', '看[這裡](‹https://›)');
  md('link', '‹https://a.b/c›', '[‹連結文字›](https://a.b/c)');
  md('link', '‹', '[‹連結文字›](https://)');
  md('codeblock', '前面‹', '前面\n\n```cpp\n‹\n```');
  md('codeblock', '‹a ``` b›', '````‹cpp›\na ``` b\n````');
  md('heading', '段‹落', '## 段‹落');
  md('heading', '## 段‹落', '### 段‹落');
  md('heading', '### 段‹落', '段‹落');
  md('list', '‹a\n\nb›\nc', '‹- a\n\n- b›\nc');
  md('list', '‹- a\n- b›', '‹a\nb›');
  md('quote', '‹a\nb›', '‹> a\n> b›');
  md('quote', '> a‹', 'a‹');
  md('math', '時間 ‹n^2›', '時間 $‹n^2›$');
  md('math', '時間 ‹', '時間 $‹$');
  md('math', '上\n\n‹', '上\n\n$$\n‹\n$$');
  md('indent', '一般文字‹', null);
  md('indent', '- a‹', '  - a‹');
  md('indent', '1. a‹', '   1. a‹');
  md('indent', '```cpp\n‹x;\n```', '```cpp\n    ‹x;\n```');
  md('indent', '```js\nif {\n  a;\n‹b\n```', '```js\nif {\n  a;\n  ‹b\n```');
  md('outdent', '```cpp\n    x‹;\n```', '```cpp\nx‹;\n```');
  md('outdent', '```cpp\nx‹;\n```', null);
  md('indent', '```cpp\nx\n```\n後面‹', null);
  md('indent', '‹a\nb›', '‹  a\n  b›');
  md('newline', '- a‹', '- a\n- ‹');
  md('newline', '9. a‹b', '9. a\n10. ‹b');
  md('newline', '- a\n- ‹', '- a\n‹');
  md('newline', '> 引‹', '> 引\n> ‹');
  md('newline', '一般‹', null);
  md('newline', '‹- a', null);
  md('newline', '```\n  - a‹\n```', '```\n  - a\n  ‹\n```');
  md('pasteUrl', '看‹這裡›', '看[這裡](https://a.b)‹', 'https://a.b');
  md('pasteUrl', '[a](‹https://›)', '[a](https://a.b‹)', 'https://a.b');
  md('pasteUrl', '看‹這裡›', null, '不是網址');
  md('pasteUrl', '看‹', null, 'https://a.b');
}

// ---------------- 匯入解題紀錄（純函式） ----------------
{
  console.log('\n[匯入解題紀錄]');
  const throws = (fn) => {
    try {
      fn();
      return '';
    } catch (err) {
      return err.message;
    }
  };
  check('芬蘭冬天的時間換成台北（+6）', toDay('2026-01-01 17:59:59', 'Europe/Helsinki') === '2026-01-01' && toDay('2026-01-01 18:00:00', 'Europe/Helsinki') === '2026-01-02');
  check('芬蘭夏天的時間換成台北（+5）', toDay('2026-07-01 18:59:59', 'Europe/Helsinki') === '2026-07-01' && toDay('2026-07-01 19:00:00', 'Europe/Helsinki') === '2026-07-02');
  check('台北、UTC', toDay('2026-07-01 23:59:59', 'Asia/Taipei') === '2026-07-01' && toDay('2026-07-01 16:00:00', 'UTC') === '2026-07-02');
  const S = (partial, ...solves) => ({ handle: 'a', partial, solves });
  const old = { '2026-01-01': [['1', 'A']], '2026-01-05': [['2', 'B']] };
  let m = mergeExport(S(true, { id: '3', name: 'C', time: '2026-01-05 10:00:00' }), old, 'Asia/Taipei');
  check('只查新題目：和原本的合在一起', m.total === 3 && m.added.length === 1 && m.lost.length === 0 && m.days['2026-01-05'].length === 2, JSON.stringify(m));
  m = mergeExport(S(false, { id: '3', name: 'C', time: '2026-01-06 10:00:00' }, { id: '2', name: 'B', time: '2026-01-04 10:00:00' }), old, 'Asia/Taipei');
  check('全部重查：少了的、日期變了的都算出來', m.total === 2 && m.lost.length === 1 && m.lost[0].solve[1] === 'A' && m.moved === 1);
  m = mergeExport(S(false, { id: '9', name: 'I', time: '2026-01-06 12:00:00' }, { id: '8', name: 'H', time: '2026-01-06 09:00:00' }), {}, 'Asia/Taipei');
  check('同一天的照時間排', m.days['2026-01-06'].map((s) => s[0]).join() === '8,9');
  check('以前的匯出格式也能用', mergeExport(parseExport('{"handle":"a","days":{"2026-01-01":[["1","A"]]}}'), {}, 'UTC').days['2026-01-01'][0][1] === 'A');
  check('貼到腳本本身、空的、別的文字都有說明', throws(() => parseExport('// CSES…')).includes('腳本本身') && throws(() => parseExport(' ')).includes('空的') && throws(() => parseExport('hello')) !== '');
  check('ZeroJudge 的結果：知道是哪個 judge，日期直接用', parseExport('{"judge":"zerojudge","handle":"a","days":{"2026-01-01":[["a001","哈囉"]]}}').judge === 'zerojudge');
  const script = fs.readFileSync(path.join(root, 'public/export/cses.js'), 'utf8');
  check('題號填進腳本', withKnown(script, ['1068', '1083']).includes('const KNOWN = new Set(["1068","1083"]);') && withKnown(script, []).includes('new Set([])'));
}

// ---------------- zip 與隱藏資訊（純函式） ----------------
{
  console.log('\n[zip 與照片資訊]');
  const zip = makeZip([['projects.yaml', '- name: a\n'], ['projects/a/01-主畫面.png', 'x'.repeat(5000)], ['projects/a/', ''], ['__MACOSX/a', 'junk'], ['projects/a/.DS_Store', 'junk'], ['projects/a/stored.bin', 'raw', { store: true }]]);
  const list = await readZip(new Blob([zip]));
  check('讀 zip：略過資料夾和系統檔案、中文檔名正確', list.map((e) => e.path).join() === 'projects.yaml,projects/a/01-主畫面.png,projects/a/stored.bin', list.map((e) => e.path).join());
  check('解開壓縮和沒壓縮的內容', (await (await list[1].file()).text()) === 'x'.repeat(5000) && (await (await list[2].file()).text()) === 'raw');
  const big5 = Buffer.from([0xa5, 0x44, 0xb5, 0x65, 0xad, 0xb1, 0x2e, 0x70, 0x6e, 0x67]); // 主畫面.png
  check('Big5 檔名', (await readZip(new Blob([makeZip([[big5, 'x']])])))[0].path === '主畫面.png');
  // 系統語言是簡體中文的 Windows：檔案總管和 7-Zip 用 GBK
  const gbk = (hex) => Buffer.concat([Buffer.from(hex, 'hex'), Buffer.from('.png')]);
  check('GBK 檔名', (await readZip(new Blob([makeZip([[gbk('d6f7ae8bc3e6'), 'x']])])))[0].path === '主畫面.png');
  check('兩種編碼都解得開：出現罕用字就是 GBK（主页）', decodeNames([gbk('d6f7d2b3')])[0] === '主页.png', decodeNames([gbk('d6f7d2b3')])[0]);
  check('兩種編碼都解得開：看清單裡寫的是哪一個（功能）', decodeNames([gbk('b9a6c4dc')], '![x](功能.png)')[0] === '功能.png' && decodeNames([Buffer.from([0xac, 0x5b, 0xba, 0x63, 0xb9, 0xcf])])[0] === '架構圖');
  // 03-設定（深色）.png：全形標點在兩種編碼都有，不能因此當成 GBK
  check('Big5 檔名有全形標點', decodeNames([big5, Buffer.from('30332db35da977a15db260a6e2a15e2e706e67', 'hex')]).join() === '主畫面.png,03-設定（深色）.png', decodeNames([big5, Buffer.from('30332db35da977a15db260a6e2a15e2e706e67', 'hex')]).join());
  const fails = async (buf) => {
    try {
      for (const e of await readZip(new Blob([buf]))) await e.file();
      return '';
    } catch (err) {
      return err.message;
    }
  };
  check('不是 zip', (await fails(Buffer.from('hello'))).includes('不是 zip'));
  check('有密碼的 zip', (await fails(makeZip([['a.txt', 'x', { flags: 1 }]]))).includes('密碼'));
  check('標示的大小是假的（解壓縮炸彈）', (await fails(makeZip([['a.txt', 'x'.repeat(100000), { size: 10 }]]))).includes('壞掉'));
  check('標示的大小太大', (await fails(makeZip([['a.txt', 'x', { size: 500_000_000 }]]))).includes('太大'));

  const seg = (marker, body) => Buffer.concat([Buffer.from([0xff, marker, (body.length + 2) >> 8, (body.length + 2) & 255]), body]);
  const exif = (o) => Buffer.concat([Buffer.from('Exif\0\0II*\0\x08\0\0\0\x01\0', 'latin1'), Buffer.from([0x12, 0x01, 3, 0, 1, 0, 0, 0, o, 0, 0, 0, 0, 0, 0, 0]), Buffer.from('GPS-SECRET')]);
  const jpg = (o) => Buffer.concat([Buffer.from([0xff, 0xd8]), seg(0xe1, exif(o)), seg(0xe2, Buffer.from('ICC')), seg(0xfe, Buffer.from('note')), seg(0xda, Buffer.from('s')), Buffer.from('PIXELS\xff\xd9', 'latin1')]);
  const outJpg = Buffer.from(stripJpeg(new Uint8Array(jpg(1))));
  check('JPEG：地點拿掉、色彩設定和畫面留著', !outJpg.includes('GPS') && !outJpg.includes('note') && outJpg.includes('ICC') && outJpg.includes('PIXELS'));
  check('JPEG：需要轉向的要重新存', stripJpeg(new Uint8Array(jpg(6))) === null);
  const chunk = (type, body) => Buffer.concat([Buffer.from([0, 0, 0, body.length]), Buffer.from(type), Buffer.from(body), Buffer.alloc(4)]);
  const outPng = Buffer.from(stripPng(new Uint8Array(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', 'h'), chunk('eXIf', 'GPS'), chunk('tEXt', 'who'), chunk('IDAT', 'PIXELS'), chunk('IEND', '')]))));
  const turned = (o) => stripPng(new Uint8Array(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('eXIf', exif(o).subarray(6)), chunk('IDAT', 'PIXELS')])));
  check('PNG：需要轉向的要重新存', turned(6) === null && turned(1)?.length > 0);
  check('PNG：Exif 和文字拿掉、畫面留著', !outPng.includes('GPS') && !outPng.includes('who') && outPng.includes('PIXELS') && outPng.includes('IEND'));
  const box = (type, ...body) => {
    const b = Buffer.concat(body);
    const head = Buffer.alloc(8);
    head.writeUInt32BE(b.length + 8);
    head.write(type, 4, 'latin1');
    return Buffer.concat([head, b]);
  };
  const mp4 = Buffer.concat([box('ftyp', Buffer.from('isom')), box('moov', box('mvhd', Buffer.from('H')), box('trak', box('tkhd', Buffer.from('T')), box('udta', Buffer.from('CAM'))), box('udta', box('\xa9xyz', Buffer.from('+25.0+121.5')))), box('mdat', Buffer.from('udta VIDEO'))]);
  const outMp4 = Buffer.from(stripMp4(new Uint8Array(mp4)));
  check('MP4：地點拿掉、長度不變、影片內容不動', outMp4.length === mp4.length && !outMp4.includes('+25.0') && !outMp4.includes('CAM') && outMp4.includes('udta VIDEO') && outMp4.includes('mvhd'));
}

const mock = await startMock({ token: TOKEN, repo: REPO, branch: 'master', seed: seedFromSite(path.join(here, 'fixtures')), tokenExpires: '2027-03-21 21:00:00 +0800', extraRuns: [{ name: 'Update ratings', status: 'completed', conclusion: 'failure', event: 'schedule', created_at: '2026-01-01T00:00:00Z', run_started_at: '2026-01-01T00:00:05Z', updated_at: '2026-01-01T00:00:35Z', html_url: 'https://github.com/x/y/actions/runs/1', display_title: 'Update ratings', head_sha: 'a'.repeat(40) }], google: { clientId: CLIENT_ID, clientSecret: CLIENT_SECRET } });
const MOCK = `http://127.0.0.1:${mock.port}`;

const procs = [];
const startWorker = (port, inspector, vars) =>
  new Promise((resolve, reject) => {
    const args = [path.join(root, 'node_modules/wrangler/bin/wrangler.js'), 'dev', '--ip', '127.0.0.1', '--port', String(port), '--inspector-port', String(inspector), '--infer-origin-from-routes=false', '--show-interactive-dev-session=false', '--persist-to', path.join(root, '.wrangler/test', String(port))]; // 各用各的資料夾，同時啟動才不會搶同一個資料庫（SQLITE_BUSY）
    if (port === 8791) args.push('--define', '__DEV__:true');
    for (const [k, v] of Object.entries(vars)) args.push('--var', `${k}:${v}`);
    const p = spawn(process.execPath, args, { cwd: root, env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1', NO_COLOR: '1', NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost' }, stdio: ['ignore', 'pipe', 'pipe'] });
    procs.push(p);
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (out += d));
    p.on('exit', (code) => reject(new Error(`wrangler dev 提早結束（${code}）：\n${out}`)));
    const started = Date.now();
    const poll = async () => {
      try {
        await fetch(`http://127.0.0.1:${port}/`);
        return resolve();
      } catch {}
      if (Date.now() - started > 60000) return reject(new Error(`wrangler dev 沒有啟動：\n${out}`));
      setTimeout(poll, 400);
    };
    poll();
  });

const common = { SESSION_SECRET: SECRET, GITHUB_TOKEN: TOKEN, GITHUB_API_BASE: MOCK, GOOGLE_CLIENT_ID: CLIENT_ID, GOOGLE_CLIENT_SECRET: CLIENT_SECRET };
const A = 'http://127.0.0.1:8791'; // 本機開發登入
const B = 'http://127.0.0.1:8792'; // 和正式版一樣：Google 登入

try {
  await Promise.all([
    startWorker(8791, 9331, { ...common, DEV_AUTH_EMAIL: EMAIL, ADMIN_ORIGIN: A }),
    // B 和正式部署一樣 __DEV__=false；故意也設 DEV_AUTH_EMAIL，確認捷徑不會生效
    startWorker(8792, 9332, { ...common, GOOGLE_TEST_BASE: MOCK, ADMIN_ORIGIN: B, DEV_AUTH_EMAIL: EMAIL }),
  ]);

  // ---------------- A：功能 ----------------
  console.log('\n[功能]');
  const session = await (await fetch(`${A}/api/session`)).json();
  check('GET /api/session 回傳 email 與 csrf', session.email === EMAIL && typeof session.csrf === 'string' && session.csrf.length > 20);

  const api = (method, p, body, headers = {}) =>
    fetch(`${A}/api${p}`, {
      method,
      headers: { 'content-type': 'application/json', origin: A, 'x-csrf-token': session.csrf, ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  const mods = await (await fetch(`${A}/api/modules`)).json();
  check('模組清單：網站只是其中一個功能', mods.modules.map((m) => m.id).join() === 'site-content,deployments,system' && mods.modules.every((m) => m.name && m.icon), JSON.stringify(mods));
  for (const m of mods.modules) check(`模組 ${m.id} 有介面檔`, (await fetch(`${A}/modules/${m.id}.js`)).status === 200);

  const sites = await (await fetch(`${A}/api/m/site-content/sites`)).json();
  check('網站設定：個人網站有 5 個類別', sites.sites[0]?.collections.length === 5);

  const SC = '/m/site-content/sites/personal/collections';
  let awards = await (await fetch(`${A}/api${SC}/awards`)).json();
  check('讀取獎項', Array.isArray(awards.items) && awards.items.length === 3 && /^[0-9a-f]{40}$/.test(awards.sha));

  const items = structuredClone(awards.items);
  items[0].title = '全國資訊學科能力競賽（測試修改）';
  items.unshift({ title: 'APIO', result: '銀牌', date: '2026-05', level: 'international', type: 'contest', link: 'https://apio2026.org' });
  let r = await api('PUT', `${SC}/awards`, { sha: awards.sha, items, message: '測試\n第二行' });
  let j = await r.json();
  check('儲存獎項', r.status === 200 && j.sha, JSON.stringify(j));
  const awardsText = mock.text('src/data/awards.yaml');
  check('YAML 開頭註解保留', awardsText.startsWith('# 獎項清單'), awardsText.slice(0, 80));
  const parsed = parseYaml(awardsText);
  check('YAML 內容正確', parsed.length === 4 && parsed[0].title === 'APIO' && parsed[0].type === 'contest' && parsed[1].title.includes('測試修改'));
  check('日期維持 YYYY-MM 文字', /date: 2026-05\n/.test(awardsText));
  check('commit 訊息以 admin: 開頭且只有一行', mock.commits.at(-1)?.message === 'admin: 測試 第二行', mock.commits.at(-1)?.message);
  check('commit 沒有附加 email', mock.commits.at(-1)?.author === undefined);

  r = await api('PUT', `${SC}/awards`, { sha: awards.sha, items });
  check('舊的 sha → 409 衝突', r.status === 409);

  const fresh = await (await fetch(`${A}/api${SC}/awards`)).json();
  r = await api('PUT', `${SC}/awards`, { sha: fresh.sha, items: fresh.items });
  j = await r.json();
  check('內容沒變 → 不 commit', j.unchanged === true && mock.commits.length === 1);

  const bad = structuredClone(fresh.items);
  bad[1].date = '2025/12';
  bad[2].level = 'galaxy';
  bad[0].link = 'javascript:alert(1)';
  r = await api('PUT', `${SC}/awards`, { sha: fresh.sha, items: bad });
  j = await r.json();
  check('欄位錯誤 → 400 並指出位置', r.status === 400 && j.details?.some((d) => d.path === 'items[1].date') && j.details?.some((d) => d.path === 'items[2].level') && j.details?.some((d) => d.path === 'items[0].link'), JSON.stringify(j));

  // 個人資料：只改指定欄位、保留註解與其他設定
  const profile = await (await fetch(`${A}/api${SC}/profile`)).json();
  check('讀取個人資料（含巢狀欄位）', profile.data.name === 'friedturtleee' && profile.data['handles.codeforces'] === 'friedturtleee');
  r = await api('PUT', `${SC}/profile`, { sha: profile.sha, data: { ...profile.data, about: '第一段\n\n第二段', 'links.email': 'me@example.com' } });
  check('儲存個人資料', r.status === 200, await r.clone().text());
  const profText = mock.text('src/data/profile.yaml');
  const prof = parseYaml(profText);
  check('個人資料：改到的欄位正確', prof.about === '第一段\n\n第二段' && prof.links.email === 'me@example.com');
  check('個人資料：註解與其他欄位保留', profText.includes('# 顯示名稱') && profText.includes('# 競程帳號') && prof.handles.atcoder === 'friedturtleee');

  // 文章
  const posts = await (await fetch(`${A}/api${SC}/blog`)).json();
  check('文章列表（新到舊）', posts.entries.length === 2 && posts.entries[0].data.date >= posts.entries[1].data.date);
  check('文章列表用 GraphQL 一次讀完', mock.log.some((l) => l.path === '/graphql') && !posts.truncated);
  const dep = await (await fetch(`${A}/api/m/site-content/sites/personal/deploys`)).json();
  check('部署狀態只看 deploy.yml', dep.available === true && mock.log.some((l) => l.path.endsWith('/actions/workflows/deploy.yml/runs')));
  check('部署狀態帶著 commit，前端才分得出是不是這次存檔的', /^[0-9a-f]{40}$/.test(dep.runs[0]?.commit ?? ''));
  const one = await (await fetch(`${A}/api${SC}/blog/entries/${posts.entries[0].slug}`)).json();
  check('讀取文章', typeof one.body === 'string' && one.body.length > 20 && one.data.title);

  const newPost = { sha: null, data: { title: '測試文章', date: '2026-12-21', summary: '摘要', tags: ['測試', 'DSU'], draft: true }, body: '## 標題\n\n內文 `code`\n' };
  r = await api('PUT', `${SC}/blog/entries/test-post`, newPost);
  j = await r.json();
  check('新增文章', r.status === 200 && j.created === true, JSON.stringify(j));
  check('存檔回傳 commit', /^[0-9a-f]{40}$/.test(j.commit ?? ''));
  r = await api('PUT', `${SC}/blog/entries/updated-post`, { ...newPost, data: { ...newPost.data, updated: '2026/12/22' } });
  check('更新日期格式不對 → 400', r.status === 400);
  r = await api('PUT', `${SC}/blog/entries/updated-post`, { ...newPost, data: { ...newPost.data, updated: '2026-12-22' } });
  const upd = await r.json();
  check('更新日期寫在發布日期後面', /\ndate: 2026-12-21\nupdated: 2026-12-22\nsummary: /.test(mock.text('src/content/blog/updated-post.md')), mock.text('src/content/blog/updated-post.md'));
  r = await api('DELETE', `${SC}/blog/entries/updated-post`, { sha: upd.sha });
  check('刪除也回傳 commit', /^[0-9a-f]{40}$/.test((await r.json()).commit ?? ''));
  const postText = mock.text('src/content/blog/test-post.md');
  check('文章 frontmatter 格式', postText.startsWith('---\ntitle: 測試文章\ndate: 2026-12-21\n') && postText.includes('tags: [ 測試, DSU ]') && postText.includes('draft: true') && postText.endsWith('內文 `code`\n'), postText);
  r = await api('PUT', `${SC}/blog/entries/test-post`, newPost);
  check('同檔名再新增 → 409', r.status === 409);
  r = await api('PUT', `${SC}/blog/entries/test-post`, { ...newPost, sha: j.sha, body: '改過的內文' });
  const j2 = await r.json();
  check('更新文章', r.status === 200 && mock.text('src/content/blog/test-post.md').includes('改過的內文'));
  r = await api('DELETE', `${SC}/blog/entries/test-post`, { sha: j.sha });
  check('用舊 sha 刪除 → 409', r.status === 409);
  r = await api('DELETE', `${SC}/blog/entries/test-post`, { sha: j2.sha });
  check('刪除文章', r.status === 200 && !mock.files.has('src/content/blog/test-post.md'));

  // 標題剛好是一個日期：Astro 讀 frontmatter 時會把沒加引號的日期變成日期物件，網站就建置失敗
  const asAstro = (slug) => parseDocument(mock.text(`src/content/blog/${slug}.md`).split('---\n')[1], { schema: 'core', customTags: ['timestamp'], merge: true }).toJS();
  const dated = { title: '2026-12-21', date: '2026-12-21', summary: '2026-12-21 10:00:00', tags: ['2026-1-5', '2026', 'DSU'], draft: true };
  r = await api('PUT', `${SC}/blog/entries/dated-post`, { ...newPost, data: dated });
  let datedSha = (await r.json()).sha;
  let fm = asAstro('dated-post');
  check('標題、摘要、標籤是日期時，Astro 讀到的還是文字', r.status === 200 && fm.title === dated.title && fm.summary === dated.summary && fm.tags[0] === '2026-1-5', mock.text('src/content/blog/dated-post.md'));
  check('日期欄位照舊不加引號', fm.date instanceof Date && mock.text('src/content/blog/dated-post.md').includes('\ndate: 2026-12-21\n'));
  r = await api('PUT', `${SC}/blog/entries/dated-post`, { ...newPost, data: (await (await fetch(`${A}/api${SC}/blog/entries/dated-post`)).json()).data, sha: datedSha, body: '只改內文' });
  datedSha = (await r.json()).sha;
  fm = asAstro('dated-post');
  check('只改內文再存一次，標題還是文字', r.status === 200 && fm.title === dated.title && fm.tags[0] === '2026-1-5');
  // 日期後面接「: *文字*」：整段當成 YAML 解析會是一個不存在的參照，不能因此存不了
  const log = '2026-12-21: 打了 ABC\n2026-12-22: *補題*';
  r = await api('PUT', `${SC}/blog/entries/dated-post`, { ...newPost, data: { ...dated, title: '2026-12-21: *ABC* 賽後心得', summary: log }, sha: datedSha });
  j = await r.json();
  fm = r.status === 200 ? asAstro('dated-post') : {};
  check('標題是「日期: *文字*」也存得了', fm.title === '2026-12-21: *ABC* 賽後心得' && fm.summary === log, JSON.stringify(j));
  datedSha = j.sha ?? datedSha;
  // 標題裡有 [skip ci]：GitHub 看到 commit 訊息裡有這個字就不會部署
  r = await api('PUT', `${SC}/blog/entries/dated-post`, { ...newPost, data: { ...dated, title: 'Actions 的 [skip ci] 和 [CI Skip]' }, sha: datedSha, body: '只改內文' });
  datedSha = (await r.json()).sha;
  check('標題裡的 [skip ci] 不會讓網站不更新', mock.commits.at(-1).message === 'admin: 更新文章「Actions 的 ［skip ci］ 和 ［CI Skip］」', mock.commits.at(-1).message);

  // 內文圖片用相對路徑：Astro 找不到檔案，整個網站會建置失敗
  const withBody = (body) => api('PUT', `${SC}/blog/entries/dated-post`, { sha: datedSha, data: dated, body });
  for (const [name, body, src] of [
    ['相對路徑', '文字\n\n![圖](images/a.png)', 'images/a.png'],
    ['有標題、在清單裡', '- 項目\n\n  ![圖 [1]](./a.png "標題")', './a.png'],
    ['網址用 <> 包起來', '> ![圖](<my pic.png>)', 'my pic.png'],
    ['接在程式碼區塊後面', '```\n![x](x.png)\n```\n![圖](b.png)', 'b.png'],
    ['網址裡有單獨的 %', '![圖](https://example.com/100%.png)', 'https://example.com/100%.png'],
    ['清單裡的程式碼有 > 開頭的行，圖片在後面', '- 編譯\n\n  ```\n  > node a.js\n  ```\n\n  ![結果](result.png)', 'result.png'],
    ['表格裡有落單的 $', '| 價錢 | 圖 |\n|---|---|\n| $5 | ![A](a.png) |\n| $10 | 無 |', 'a.png'],
    ['說明裡有兩層 []', '![nxt[nxt[i]] 的跳法](kmp.png)', 'kmp.png'],
    ['註腳的第二段', '文字[^1]\n\n[^1]: 說明\n\n    ![圖](note.png)', 'note.png'],
    ['清單裡的引用後面', '- 步驟\n  > 注意\n\n    ![圖](step.png)', 'step.png'],
    ['前面是全形空格', '　　　　![圖](wide.png)', 'wide.png'],
    ['在兩個價錢中間', '原價 $5，![圖](sale.png) 特價 $3', 'sale.png'],
  ]) {
    r = await withBody(body);
    const { error } = await r.json();
    check(`擋下會讓網站壞掉的圖片：${name}`, r.status === 400 && JSON.stringify(error).includes(`「${src}」`), JSON.stringify(error));
  }
  r = await withBody('![圖](https://example.com/100%.png)');
  check('% 寫錯時說明怎麼改，不是叫人用完整網址', (await r.text()).includes('%25'));
  r = await withBody('![圖](a.png) ![圖](b.png)');
  check('有好幾張時說明共幾個', r.status === 400 && (await r.text()).includes('等 2 個'));
  check('被擋下來的內容沒有寫進 repo', mock.text('src/content/blog/dated-post.md').includes('只改內文'));
  const okBody = [
    '![站內](/images/blog/a.webp) ![外部](https://example.com/a%20b.png "標題") ![空的]() [連結](notes.html) \\![不是圖片](a.png)',
    '行內 `![x](a.png)` 和 `` ` ![x](a.png) ``，公式 $![x](a.png)$，註解 <!-- ![x](a.png) -->',
    '```md\n![x](a.png)\n\n![x](a.png)\n```',
    '    ![縮排的程式碼](a.png)',
    '- 清單\n\n  ~~~\n  ![x](a.png)\n  ~~~',
    '- 引用和圖片：\n\n  ```md\n  > 引用一段文字\n\n  ![說明](圖片網址)\n  ```',
    '| 語法 | 說明 |\n|---|---|\n| $ | 公式，例如 `$n$` |\n| ! | 圖片，例如 `![說明](網址)` |',
    '$$\n![x](a.png)\n$$',
    '<div>\n![x](a.png)\n<img src="a.png">\n</div>',
    '![沒有寫完](a.png',
  ].join('\n\n');
  r = await withBody(okBody);
  j = await r.json();
  check('正常的圖片和程式碼裡的範例不會被擋', r.status === 200 && mock.text('src/content/blog/dated-post.md').includes(okBody), JSON.stringify(j));
  r = await api('DELETE', `${SC}/blog/entries/dated-post`, { sha: j.sha });
  check('刪除測試用的文章', r.status === 200);

  // ---- 日期排序 ----
  console.log('\n[日期排序]');
  let projects = await (await fetch(`${A}/api${SC}/projects`)).json();
  check('專案有日期欄位、讀進來是新到舊', projects.items.length === 2 && projects.items[0].date >= projects.items[1].date);
  let n = 0;
  const P = (name, date) => ({ name, slug: `p-${++n}`, summary: 's', ...(date === undefined ? {} : { date }) });
  r = await api('PUT', `${SC}/projects`, { sha: projects.sha, items: [P('沒日期'), P('舊', '2024-03'), P('同月 B', '2026-12'), P('只有年份', '2026'), P('同月 A', '2026-12'), P('手寫數字', 2025)] });
  j = await r.json();
  check('儲存專案', r.status === 200, JSON.stringify(j));
  const order = parseYaml(mock.text('src/data/projects.yaml')).map((x) => x.name).join();
  check('依日期新到舊；同日期維持送來的順序；沒日期的排最後', order === '同月 B,同月 A,只有年份,手寫數字,舊,沒日期', order);
  check('年份存成文字（不會變成數字）', /date: "2026"\n/.test(mock.text('src/data/projects.yaml')) && /date: "2025"\n/.test(mock.text('src/data/projects.yaml')));
  check('專案檔開頭的註解保留', mock.text('src/data/projects.yaml').startsWith('# 專案清單'));
  r = await api('PUT', `${SC}/projects`, { sha: j.sha, items: [P('x', '2026-13')] });
  check('不合法的月份 → 400', r.status === 400);

  // 資料夾名稱就是網址：寫錯或重複都會讓網站建置失敗，要在存檔時擋下來
  const slugOf = async (...slugs) => {
    const res = await api('PUT', `${SC}/projects`, { sha: j.sha, items: slugs.map((slug, i) => ({ ...P(`s${i}`), slug })) });
    return { status: res.status, details: (await res.json()).details ?? [] };
  };
  for (const bad of [undefined, '', 'My App', '中文', '../etc', 'a--b', '-a', 'a'.repeat(61)]) check(`資料夾名稱不合法 → 400：${String(bad).slice(0, 12)}`, (await slugOf(bad)).status === 400);
  const dup = await slugOf('same', 'other', 'same');
  check('資料夾名稱重複 → 400，指出是哪一筆', dup.status === 400 && dup.details.length === 1 && dup.details[0].path === 'items[2].slug' && dup.details[0].message === '第 3 筆的資料夾名稱：和第 1 筆重複', JSON.stringify(dup));

  // 設定以外的欄位（手動加在 YAML 裡的）要原樣保留
  projects = await (await fetch(`${A}/api${SC}/projects`)).json();
  const extra = { ...P('有額外欄位', '2023-01'), 備註: '中文欄位', _private: 1, 'has space': [1, { a: null }], star: 5 };
  r = await api('PUT', `${SC}/projects`, { sha: projects.sha, items: [...projects.items, extra] });
  j = await r.json();
  const kept = parseYaml(mock.text('src/data/projects.yaml')).find((x) => x.name === '有額外欄位');
  check('設定以外的欄位原樣保留（中文、底線開頭、含空白）', r.status === 200 && kept?.備註 === '中文欄位' && kept._private === 1 && kept['has space']?.[1]?.a === null && kept.star === 5, JSON.stringify(kept ?? j));
  r = await fetch(`${A}/api${SC}/projects`, { method: 'PUT', headers: { 'content-type': 'application/json', origin: A, 'x-csrf-token': session.csrf }, body: `{"sha":"${j.sha}","items":[{"name":"x","slug":"x","summary":"s","__proto__":{"polluted":1}}]}` });
  check('__proto__ 欄位 → 400', r.status === 400);
  // 手寫的 tags: [2026, React]：2026 讀進來是數字，不能因此連別的專案都存不了
  r = await api('PUT', `${SC}/projects`, { sha: j.sha, items: projects.items.map((p, i) => (i === 0 ? { ...p, tags: [2026, 'React'] } : p)) });
  j = await r.json();
  check('標籤是數字時當成文字存', r.status === 200 && parseYaml(mock.text('src/data/projects.yaml')).some((p) => p.tags?.[0] === '2026' && p.tags[1] === 'React'), JSON.stringify(j));
  check('標籤是別的東西 → 400', (await api('PUT', `${SC}/projects`, { sha: j.sha, items: [{ name: 'x', slug: 'x', summary: 's', tags: [{ a: 1 }] }] })).status === 400);
  r = await api('PUT', `${SC}/projects`, { sha: j.sha, items: projects.items });
  check('改回原本的專案', r.status === 200);

  // profile.yaml 的上一層是空的（只寫了 links:）
  const goodProfile = mock.files.get('src/data/profile.yaml');
  mock.files.set('src/data/profile.yaml', Buffer.from('name: a\nlinks:\n# 註解\nhandles:\n  codeforces: x\n'));
  const p2 = await (await fetch(`${A}/api${SC}/profile`)).json();
  r = await api('PUT', `${SC}/profile`, { sha: p2.sha, data: { ...p2.data, 'links.github': 'https://github.com/x' } });
  check('巢狀欄位的上一層是空的也能存', r.status === 200 && parseYaml(mock.text('src/data/profile.yaml')).links.github === 'https://github.com/x', mock.text('src/data/profile.yaml'));
  mock.files.set('src/data/profile.yaml', goodProfile);

  // ---- 總覽、歷史版本 ----
  console.log('\n[總覽與歷史版本]');
  // 一篇草稿、一篇格式有誤；最近 35 個 commit 都是自動更新 rating
  mock.files.set('src/content/blog/zz-draft.md', Buffer.from('---\ntitle: 草稿\ndate: 2020-01-01\nsummary: s\ndraft: true\n---\n\n內文\n'));
  mock.files.set('src/content/blog/zz-broken.md', Buffer.from('---\ntitle: "沒有關\n---\n\n內文\n'));
  for (let i = 0; i < 35; i++) mock.record('chore: update ratings', ['src/data/ratings.json']);
  const ov = await (await fetch(`${A}/api/m/site-content/sites/personal/overview`)).json();
  mock.files.delete('src/content/blog/zz-draft.md');
  mock.files.delete('src/content/blog/zz-broken.md');
  check('總覽：筆數與最新一筆', ov.collections.find((c) => c.id === 'projects')?.count === 6 && ov.collections.find((c) => c.id === 'projects')?.latest === '同月 B', JSON.stringify(ov.collections));
  check('總覽：最近的修改不含自動更新 rating', ov.commits.length > 0 && ov.commits.length <= 10 && !ov.commits.some((c) => c.title.startsWith('chore: update ratings')));
  const blogSum = ov.collections.find((c) => c.id === 'blog');
  check('總覽：草稿與格式有誤的篇數', blogSum?.drafts === 1 && blogSum?.broken === 1 && blogSum?.count === 4, JSON.stringify(blogSum));

  // ---- Deployments、System ----
  console.log('\n[Deployments 與 System]');
  const runs = await (await fetch(`${A}/api/m/deployments/runs`)).json();
  const sched = runs.runs.find((x) => x.name === 'Update ratings');
  check('執行紀錄：所有工作都列出來，帶著 repo、觸發方式、耗時', runs.unavailable.length === 0 && runs.runs.some((x) => x.name === 'Deploy to GitHub Pages') && sched?.repo === REPO && sched.event === 'schedule' && sched.seconds === 30 && sched.conclusion === 'failure', JSON.stringify(sched));
  check('執行紀錄：新到舊', runs.runs.every((x, i) => i === 0 || runs.runs[i - 1].createdAt >= x.createdAt));
  check('還在跑的工作沒有耗時', runs.runs.every((x) => x.status === 'completed' || x.seconds === null));
  const sysRes = await (await fetch(`${A}/api/m/system/status`)).text();
  const sys = JSON.parse(sysRes);
  check('系統狀態：token 到期日（含時區）與剩餘次數', sys.github.ok === true && sys.github.expiresAt === '2027-03-21T13:00:00.000Z' && sys.github.rate.remaining === 4987, sysRes);
  check('系統狀態：機密只說有沒有設定', Object.values(sys.secrets).every((v) => v === true) && ![TOKEN, SECRET, CLIENT_SECRET].some((x) => sysRes.includes(x)));

  const hist = await (await fetch(`${A}/api${SC}/projects/history`)).json();
  check('歷史版本：只列改過這個檔案的 commit', hist.commits.length === 5 && hist.commits.every((c) => /^[0-9a-f]{40}$/.test(c.sha)), JSON.stringify(hist));
  const old = await (await fetch(`${A}/api${SC}/projects/history/${hist.commits.at(-1).sha}`)).json();
  check('讀舊版本的內容', old.items?.length === 2 && old.items[0].name.startsWith('範例'));
  // 後來才加的欄位（例如 handles.tioj）：舊版本裡沒有就不能回傳空白，不然載入舊版本再儲存會把現在的帳號清掉
  const profHist = await (await fetch(`${A}/api${SC}/profile/history`)).json();
  const oldProfile = await (await fetch(`${A}/api${SC}/profile/history/${profHist.commits.at(-1).sha}`)).json();
  check('舊版本的個人資料：那時還沒有的欄位不回傳，刻意留空的照樣回傳', oldProfile.data.name === 'friedturtleee' && !('handles.tioj' in oldProfile.data) && 'handles.tioj' in profile.data && Object.values(oldProfile.data).every((v) => v !== undefined), JSON.stringify(oldProfile));
  const phist = await (await fetch(`${A}/api${SC}/blog/entries/dsu-notes/history`)).json();
  const pold = await (await fetch(`${A}/api${SC}/blog/entries/dsu-notes/history/${phist.commits[0].sha}`)).json();
  check('文章的歷史版本', phist.commits.length === 1 && typeof pold.body === 'string' && pold.data.title);
  for (const c of ['master', 'HEAD', `${'a'.repeat(39)}`, `${'a'.repeat(40)}%2F..`, `${'A'.repeat(40)}`]) {
    r = await fetch(`${A}/api${SC}/projects/history/${c}`);
    check(`不合法的版本編號 ${c.slice(0, 12)} → 400`, r.status === 400, String(r.status));
  }
  check('不存在的版本 → 404', (await fetch(`${A}/api${SC}/projects/history/${'0'.repeat(40)}`)).status === 404);

  // ---- 上傳圖片 ----
  console.log('\n[上傳圖片]');
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), crypto.randomBytes(200)]);
  const up = (body, headers) => api('POST', `${SC}/blog/uploads`, body, headers);
  r = await up({ name: '../../Evil Name.SVG', data: png.toString('base64') });
  j = await r.json();
  check('上傳 PNG，檔名只留安全字元、副檔名看內容', r.status === 200 && /^\/images\/blog\/evil-name-[0-9a-f]{8}\.png$/.test(j.url ?? ''), JSON.stringify(j));
  check('圖片寫進 public/images/blog/，內容正確', mock.files.get(`public${j.url}`)?.equals(png));
  check('圖片的 commit 有 [skip ci]（不單獨觸發部署）', mock.commits.at(-1).message.endsWith('[skip ci]') && mock.commits.at(-1).message.startsWith('admin: '));
  const nCommits = mock.commits.length;
  r = await up({ name: 'evil-name', data: png.toString('base64') });
  check('同一張圖再傳一次 → 用原本的檔案，不再 commit', r.status === 200 && (await r.json()).url === j.url && mock.commits.length === nCommits);
  mock.failNextPut(409);
  r = await up({ name: 'other', data: Buffer.concat([png, Buffer.from('x')]).toString('base64') });
  check('GitHub 同時有別的寫入（409）→ 回報失敗，不能假裝成功', r.status === 503);
  const b64 = (t) => Buffer.from(t).toString('base64');
  const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.from([1, 0, 0, 0]), Buffer.from('WEBP'), crypto.randomBytes(60)]);
  r = await api('POST', `${SC}/blog/uploads`, { name: '中文檔名.jpg', data: webp.toString('base64') });
  check('文章圖片寫進 public/images/blog/', r.status === 200 && /^\/images\/blog\/image-[0-9a-f]{8}\.webp$/.test((await r.json()).url));
  check('SVG → 400（可以夾帶程式碼）', (await up({ name: 'a.png', data: b64('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>') })).status === 400);
  check('HTML 假裝成圖片 → 400', (await up({ name: 'a.png', data: b64('<!doctype html><script>alert(1)</script>') })).status === 400);
  check('GIF → 400', (await up({ name: 'a.gif', data: b64('GIF89a..........') })).status === 400);
  check('不是 base64 → 400', (await up({ name: 'a.png', data: '!!!!' })).status === 400);
  check('沒有內容 → 400', (await up({ name: 'a.png' })).status === 400);
  check('太大 → 413', (await up({ name: 'a.png', data: Buffer.concat([png, Buffer.alloc(1_600_000)]).toString('base64') })).status === 413);
  check('沒開放上傳的類別 → 404', (await api('POST', `${SC}/awards/uploads`, { name: 'a', data: png.toString('base64') })).status === 404);
  check('上傳也要 CSRF token', (await up({ name: 'a', data: png.toString('base64') }, { 'x-csrf-token': 'x' })).status === 403);
  check('上傳也檢查 Origin', (await up({ name: 'a', data: png.toString('base64') }, { origin: 'https://evil.example' })).status === 403);

  // ---- 專案的檔案 ----
  console.log('\n[專案的檔案]');
  const blob = (content, headers = {}, body) =>
    fetch(`${A}/api${SC}/projects/blobs`, { method: 'POST', headers: { 'content-type': 'application/json', origin: A, 'x-csrf-token': session.csrf, ...headers }, body: body ?? `{"encoding":"base64","content":"${Buffer.from(content).toString('base64')}"}` });
  const put = async (text) => (await (await blob(text)).json()).sha;
  const DIR = 'public/projects';
  const has = (p) => mock.files.has(`${DIR}/${p}`);
  const saveFiles = async (folders, items) => {
    const now = await (await fetch(`${A}/api${SC}/projects`)).json();
    const res = await api('PUT', `${SC}/projects`, { sha: now.sha, items: items ? items(now.items) : now.items, folders });
    return { status: res.status, ...(await res.json()) };
  };
  r = await api('PUT', `${SC}/projects`, { sha: (await (await fetch(`${A}/api${SC}/projects`)).json()).sha, items: [{ name: '視覺化', slug: 'example-visualizer', summary: 's', date: '2026-12' }, { name: '機器人', slug: 'bot', summary: 's' }] });
  check('準備測試用的專案', r.status === 200);
  let tree = (await (await fetch(`${A}/api${SC}/projects/files`)).json()).folders;
  check('列出每個專案的檔案（含 demo 裡的）', tree['example-visualizer']?.map((f) => f.path).sort().join() === '01-主畫面.png,cover.png,demo/index.html,logo.svg' && tree['Old-Stuff']?.length === 1 && tree['example-visualizer'].every((f) => /^[0-9a-f]{40}$/.test(f.sha) && f.size > 0), JSON.stringify(tree));

  const bigFile = crypto.randomBytes(3_000_000);
  r = await blob(bigFile);
  j = await r.json();
  check('傳大檔案：內容完整', r.status === 200 && mock.blobs.get(j.sha)?.equals(bigFile), JSON.stringify(j));
  const treeBefore = mock.commits.length;
  check('傳檔案不會產生 commit', mock.commits.length === treeBefore && !has('example-visualizer/x.zip'));
  r = await saveFiles([{ from: 'example-visualizer', to: 'example-visualizer', add: [{ path: '02-結果.png', sha: await put('new') }, { path: 'app.zip', sha: j.sha }], remove: ['01-主畫面.png'] }], (its) => its.map((it, i) => (i === 0 ? { ...it, summary: '改過' } : it)));
  check('文字和檔案變成一個 commit', r.status === 200 && mock.commits.length === treeBefore + 1 && has('example-visualizer/02-結果.png') && mock.files.get(`${DIR}/example-visualizer/app.zip`).equals(bigFile) && !has('example-visualizer/01-主畫面.png') && mock.text('src/data/projects.yaml').includes('改過'), JSON.stringify(r));
  check('commit 訊息以 admin: 開頭，會觸發部署', mock.commits.at(-1).message === 'admin: 更新專案（3 個檔案）', mock.commits.at(-1).message);
  let after = await (await fetch(`${A}/api${SC}/projects`)).json();
  check('回傳的版本編號可以接著存', after.sha === r.sha, `${after.sha} ${r.sha}`);
  r = await saveFiles([{ from: 'example-visualizer', to: 'example-visualizer', add: [{ path: 'cover.png', sha: tree['example-visualizer'].find((f) => f.path === 'cover.png').sha }], remove: [] }]);
  check('內容沒有變就不 commit', r.status === 200 && r.unchanged === true);

  // 改資料夾名稱：檔案一起搬
  r = await saveFiles([{ from: 'example-visualizer', to: 'visualizer', add: [], remove: [] }], (its) => its.map((it, i) => (i === 0 ? { ...it, slug: 'visualizer' } : it)));
  check('改資料夾名稱：所有檔案一起搬（含手動放的 SVG）', r.status === 200 && has('visualizer/cover.png') && has('visualizer/demo/index.html') && has('visualizer/logo.svg') && ![...mock.files.keys()].some((k) => k.startsWith(`${DIR}/example-visualizer/`)), JSON.stringify(r));

  // 同時有別的 commit（自動更新 rating）
  const moved = await put('second');
  mock.beforeNextCommit(() => {
    mock.files.set('src/data/ratings.json', Buffer.from('{}'));
    mock.record('chore: update ratings', ['src/data/ratings.json']);
  });
  r = await saveFiles([{ from: 'visualizer', to: 'visualizer', add: [{ path: '03.png', sha: moved }], remove: [] }]);
  check('存檔時剛好有別的 commit → 重做一次，兩邊都留著', r.status === 200 && has('visualizer/03.png') && mock.files.has('src/data/ratings.json'), JSON.stringify(r));
  mock.beforeNextCommit(() => {
    mock.files.set('src/data/projects.yaml', Buffer.from('- name: 別處改的\n  slug: other\n  summary: s\n'));
    mock.record('別處改的', ['src/data/projects.yaml']);
  });
  const keepYaml = mock.files.get('src/data/projects.yaml');
  r = await saveFiles([{ from: 'visualizer', to: 'visualizer', add: [{ path: '04.png', sha: moved }], remove: [] }]);
  check('同一時間清單被別處改過 → 409，不會蓋掉', r.status === 409 && mock.text('src/data/projects.yaml').includes('別處改的') && !has('visualizer/04.png'), JSON.stringify(r));
  mock.files.set('src/data/projects.yaml', keepYaml);
  mock.record('還原', ['src/data/projects.yaml']);
  r = await saveFiles([{ from: 'visualizer', to: 'visualizer', add: [{ path: '05.png', sha: 'a'.repeat(40) }], remove: [] }]);
  check('GitHub 上沒有這個檔案內容（過期）→ 409 並說明', r.status === 409 && r.error.includes('重新載入'));

  // 不能放的檔案、不能寫的地方
  const tiny = await put('tiny');
  const count = mock.commits.length;
  const refused = async (name, folders, status = 400) => check(name, (await saveFiles(folders)).status === status);
  const into = (path) => [{ from: 'visualizer', to: 'visualizer', add: [{ path, sha: tiny }], remove: [] }];
  for (const p of ['../../../src/data/profile.yaml', 'demo/../../x.png', 'demo\\..\\x.png', '/etc.png', 'a/b.png', '.env', 'demo/.htaccess', 'x.svg', 'X.SVG', 'index.html', 'page.htm', 'evil.js', 'data.xml', 'noext', 'con.png', 'a\u202egnp.zip', 'a .', 'demo/node_modules/a.js', 'demo/run.php5', 'demo//a.js', 'VISUAL.PNG/../a.png']) await refused(`不能放：${JSON.stringify(p)}`, into(p));
  await refused('只差大小寫的檔名', into('COVER.png'));
  await refused('檔名超過 Linux 的長度上限（中文一個字 3 bytes）', into(`${'圖'.repeat(100)}.png`));
  await refused('資料夾名稱要和專案一樣', [{ from: null, to: 'nobody', add: [{ path: 'a.png', sha: tiny }], remove: [] }]);
  await refused('不能刪掉還有專案在用的資料夾', [{ from: 'visualizer', to: null }]);
  await refused('不能把別的專案的資料夾搬走', [{ from: 'visualizer', to: 'bot', add: [], remove: [] }]);
  await refused('資料夾名稱不能是路徑', [{ from: '..', to: 'bot', add: [], remove: [] }]);
  await refused('資料夾名稱不能是路徑（二）', [{ from: '../src', to: null }]);
  await refused('同一個資料夾改兩次', [into('a.png')[0], into('b.png')[0]]);
  await refused('格式不對', { from: 'x' });
  await refused('不是合法的內容編號', [{ from: 'visualizer', to: 'visualizer', add: [{ path: 'a.png', sha: '../x' }], remove: [] }]);
  check('以上都沒有寫入 GitHub', mock.commits.length === count);
  r = await saveFiles(into('demo/main.js'));
  check('demo/ 裡可以放網頁檔案', r.status === 200 && has('visualizer/demo/main.js'));
  r = await saveFiles([{ from: 'Old-Stuff', to: null }]);
  check('刪掉沒有專案在用的資料夾', r.status === 200 && !has('Old-Stuff/a.zip'));
  r = await saveFiles([{ from: null, to: 'bot', add: [{ path: 'cover.png', sha: tiny }], remove: [] }]);
  check('幫還沒有資料夾的專案放檔案', r.status === 200 && has('bot/cover.png'));
  r = await saveFiles([{ from: 'bot', to: null }], (its) => its.filter((it) => it.slug !== 'bot'));
  check('刪除專案時一起刪掉資料夾', r.status === 200 && !has('bot/cover.png') && !mock.text('src/data/projects.yaml').includes('slug: bot'));

  // 空出來的資料夾名稱，同一次存檔就可以給別的專案用
  const botCover = await put('other');
  r = await saveFiles([{ from: null, to: 'bot', add: [{ path: 'cover.png', sha: botCover }], remove: [] }], (its) => [...its, { name: '機器人', slug: 'bot', summary: 's' }]);
  check('準備對調用的專案', r.status === 200 && has('bot/cover.png'));
  const swapNames = (its) => its.map((it) => ({ ...it, slug: { bot: 'visualizer', visualizer: 'bot' }[it.slug] ?? it.slug }));
  r = await saveFiles([{ from: 'bot', to: 'visualizer', add: [], remove: [] }, { from: 'visualizer', to: 'bot', add: [], remove: [] }], swapNames);
  check('兩個專案對調資料夾名稱：檔案跟著對調', r.status === 200 && has('bot/demo/main.js') && !has('visualizer/demo/main.js') && String(mock.files.get(`${DIR}/visualizer/cover.png`)) === 'other', JSON.stringify(r));
  r = await saveFiles([{ from: 'bot', to: 'visualizer', add: [], remove: [] }, { from: 'visualizer', to: 'bot', add: [], remove: [] }], swapNames);
  check('再對調回來', r.status === 200 && has('visualizer/demo/main.js') && String(mock.files.get(`${DIR}/bot/cover.png`)) === 'other');
  r = await saveFiles([{ from: null, to: 'bot', add: [{ path: '01.png', sha: tiny }], remove: [] }, { from: 'bot', to: null }]);
  check('刪掉再用同一個名稱重建：舊檔案清掉、新檔案放進去', r.status === 200 && has('bot/01.png') && !has('bot/cover.png'), JSON.stringify(r));
  r = await saveFiles([{ from: 'bot', to: null }], (its) => its.filter((it) => it.slug !== 'bot'));
  check('收掉測試用的專案', r.status === 200 && !has('bot/01.png'));

  // 沒動過的內容不重新排版：手寫的引號、註解、欄位順序都留著
  const tidyYaml = mock.files.get('src/data/projects.yaml');
  const handmade = '# 開頭的說明\n\n- slug: "visualizer" # 不要改\n  name: "視覺化"\n  tags: ["C++", "JS"]\n  summary: "s"\n  description: |\n    int &x = *a;\n\n# 第二筆的註解\n- { name: 機器人, slug: bot, summary: s }\n';
  mock.files.set('src/data/projects.yaml', Buffer.from(handmade));
  mock.record('手動改', ['src/data/projects.yaml']);
  r = await saveFiles([{ from: 'visualizer', to: 'visualizer', add: [{ path: '06.png', sha: moved }], remove: [] }]);
  check('只加檔案：清單一個字都沒變', r.status === 200 && has('visualizer/06.png') && mock.text('src/data/projects.yaml') === handmade, JSON.stringify(r));
  r = await saveFiles(undefined, (its) => its.map((it) => (it.slug === 'bot' ? { ...it, summary: '改過' } : it)));
  check('只改一筆：另一筆維持原本的寫法', r.status === 200 && mock.text('src/data/projects.yaml').includes('- slug: "visualizer" # 不要改\n  name: "視覺化"') && mock.text('src/data/projects.yaml').startsWith('# 開頭的說明\n') && parseYaml(mock.text('src/data/projects.yaml'))[1].summary === '改過', mock.text('src/data/projects.yaml'));
  mock.files.set('src/data/projects.yaml', tidyYaml);
  mock.record('還原', ['src/data/projects.yaml']);

  // 誤刪的檔案：只動到檔案的那一次也列在歷史版本裡，舊版本帶著那時候的檔案清單
  r = await saveFiles([{ from: 'visualizer', to: 'visualizer', add: [], remove: ['03.png'] }]);
  check('刪掉一個檔案', r.status === 200 && !has('visualizer/03.png'));
  const versions = (await (await fetch(`${A}/api${SC}/projects/history`)).json()).commits;
  check('歷史版本：只動到檔案的也列出來，不重複、新到舊', versions[0].title === 'admin: 更新專案（1 個檔案）' && new Set(versions.map((c) => c.sha)).size === versions.length && versions.every((c, i) => i === 0 || versions[i - 1].date >= c.date), JSON.stringify(versions.slice(0, 4)));
  const before = await (await fetch(`${A}/api${SC}/projects/history/${versions[1].sha}`)).json();
  const lost = before.folders?.visualizer?.find((f) => f.path === '03.png');
  check('舊版本帶著那時候的檔案清單', Boolean(lost) && before.items.some((it) => it.slug === 'visualizer'), JSON.stringify(before).slice(0, 300));
  r = await saveFiles([{ from: 'visualizer', to: 'visualizer', add: [{ path: '03.png', sha: lost?.sha }], remove: [] }]);
  check('用舊的內容編號就能放回來，不用重傳', r.status === 200 && String(mock.files.get(`${DIR}/visualizer/03.png`)) === 'second', JSON.stringify(r));

  // 上傳端點
  const nBlobs = mock.blobs.size;
  check('上傳檔案要 CSRF token', (await blob('x1', { 'x-csrf-token': 'x' })).status === 403);
  check('上傳檔案檢查 Origin', (await blob('x2', { origin: 'https://evil.example' })).status === 403);
  check('上傳檔案檢查 Sec-Fetch-Site', (await blob('x3', { 'sec-fetch-site': 'cross-site' })).status === 403);
  check('內容不是固定的開頭 → 400', (await blob('', {}, '{"content":"aaaa","encoding":"utf-8"}')).status === 400);
  check('太短的內容 → 400', (await blob('', {}, '{"enc')).status === 400);
  check('以上都沒有傳到 GitHub', mock.blobs.size === nBlobs);
  check('沒有檔案功能的類別 → 404', (await api('POST', `${SC}/awards/blobs`, {})).status === 404 && (await fetch(`${A}/api${SC}/blog/files`)).status === 404);
  mock.failNextBlob(422);
  check('GitHub 說太大 → 413 並說明', (await blob('x4')).status === 413);
  mock.failNextBlob(403);
  check('GitHub 說太快 → 429', (await blob('x5')).status === 429);

  mock.files.set('public/projects/constructor/a.zip', Buffer.from('zip'));
  r = await fetch(`${A}/api${SC}/projects/files`);
  check('資料夾叫 constructor 也列得出來', r.status === 200 && (await r.json()).folders.constructor?.length === 1);
  mock.files.delete('public/projects/constructor/a.zip');

  // ---- 互動模塊 ----
  console.log('\n[互動模塊]');
  const withModules = (modules) => saveFiles(undefined, (its) => its.map((it, i) => (i === 0 ? { ...it, modules } : it)));
  const code = { type: 'code', title: '試試看', files: [{ name: 'a.cpp', lang: 'cpp', code: 'int main() {\n  return 0;\n}\n', cases: [{ name: '#1', badge: 'AC', tone: 'good', marks: [{ line: 2, text: '這行' }], output: { Expected: '1' }, extra: 5 }] }] };
  const tour = { type: 'tour', image: '02-結果.png', points: [{ x: 10.5, y: 20, title: 't', text: 'x', zoom: 2 }] };
  r = await withModules([code, tour, { type: 'compare', before: 'cover.png', after: '03.png', labels: ['前', '後'] }]);
  const savedModules = parseYaml(mock.text('src/data/projects.yaml'))[0].modules;
  check('存互動模塊，沒列在表單上的欄位也留著', r.status === 200 && savedModules?.length === 3 && savedModules[0].files[0].code === code.files[0].code && savedModules[0].files[0].cases[0].extra === 5, JSON.stringify(r));
  check('程式碼在 YAML 裡是多行的寫法', /code: \|/.test(mock.text('src/data/projects.yaml')));
  const twoOutputs = (output) => withModules([{ ...code, files: [{ ...code.files[0], cases: [{ ...code.files[0].cases[0], output }] }] }]);
  await twoOutputs({ Expected: '1', Output: '2' });
  r = await twoOutputs({ Output: '2', Expected: '1' });
  check('只換輸出的先後也算有修改', r.status === 200 && Object.keys(parseYaml(mock.text('src/data/projects.yaml'))[0].modules[0].files[0].cases[0].output).join() === 'Output,Expected', JSON.stringify(r));
  for (const [name, m] of [
    ['沒有這種模塊', { type: 'iframe' }],
    ['沒有圖片', { ...tour, image: '' }],
    ['座標超過 100', { ...tour, points: [{ ...tour.points[0], x: 101 }] }],
    ['沒有任何點', { ...tour, points: [] }],
    ['顏色不對', { type: 'code', files: [{ ...code.files[0], cases: [{ name: 'a', badge: 'b', tone: 'pink' }] }] }],
    ['行號不是整數', { type: 'code', files: [{ ...code.files[0], cases: [{ name: 'a', badge: 'b', tone: 'good', marks: [{ line: 1.5 }] }] }] }],
    ['沒有結果', { type: 'code', files: [{ ...code.files[0], cases: [] }] }],
    ['只有一張圖', { type: 'compare', before: 'a.png' }],
  ]) check(`模塊寫錯 → 400：${name}`, (await withModules([m])).status === 400);
  r = await withModules([]);
  check('清空模塊', r.status === 200 && !mock.text('src/data/projects.yaml').includes('modules'), mock.text('src/data/projects.yaml').slice(-200));

  // ---- 專案包 ----
  r = await (await fetch(`${A}/api${SC}/projects/pack-guide`)).json();
  check('拿得到給 AI 的整理說明', r.text?.startsWith('# 專案整理說明'));
  r = await (await api('POST', `${SC}/projects/parse`, { text: '- name: 新專案\n  slug: New App\n  summary: s\n  date: 2026-12\n' })).json();
  check('檢查 zip 裡的 projects.yaml：回傳內容和要修正的地方', r.items?.[0]?.name === '新專案' && r.errors?.[0]?.length === 1, JSON.stringify(r));
  check('projects.yaml 格式錯誤 → 400', (await api('POST', `${SC}/projects/parse`, { text: 'a: [' })).status === 400);

  // ---- 匯入解題紀錄 ----
  console.log('\n[匯入解題紀錄 API]');
  const solves = async () => (await (await fetch(`${A}/api${SC}/solves`)).json()).judges;
  let js = await solves();
  check('每個 judge 的題數', js.length === 12 && js.find((x) => x.id === 'codeforces').count === 3 && js.find((x) => x.id === 'codeforces').last === '2026-02-03' && js.find((x) => x.id === 'cses').sha === null, JSON.stringify(js));
  const days = { '2026-02-01': [['1068', 'Weird Algorithm']], '2026-01-31': [['1083', 'Missing Number'], ['1069', 'Repetitions']] };
  r = await api('PUT', `${SC}/solves/imports/cses`, { sha: null, handle: 'friedturtleee', days });
  j = await r.json();
  const written = mock.text('src/data/imports/cses.json');
  check('匯入 CSES：一天一行、日期由舊到新', r.status === 200 && Object.keys(JSON.parse(written).days).join() === '2026-01-31,2026-02-01' && written.split('\n').length === 8, written);
  check('匯入的 commit 訊息', mock.commits.at(-1).message === 'admin: 匯入 CSES 解題紀錄（3 題）');
  js = (await solves()).find((x) => x.id === 'cses');
  check('讀回來', js.count === 3 && js.sha === j.sha && js.handle === 'friedturtleee' && js.days['2026-02-01'][0][0] === '1068');
  check('一樣的內容不再 commit', (await (await api('PUT', `${SC}/solves/imports/cses`, { sha: j.sha, handle: 'friedturtleee', days })).json()).unchanged === true);
  check('舊的版本編號 → 409', (await api('PUT', `${SC}/solves/imports/cses`, { sha: null, handle: 'x', days })).status === 409);
  for (const [name, d] of [
    ['沒有題目', {}],
    ['日期不存在', { '2026-02-31': [['1', 'a']] }],
    ['未來的日期', { '2999-01-01': [['1', 'a']] }],
    ['題號不對', { '2026-01-01': [['../x', 'a']] }],
    ['重複的題目', { '2026-01-01': [['1', 'a']], '2026-01-02': [['1', 'a']] }],
    ['格式不對', { '2026-01-01': ['1'] }],
  ]) check(`匯入的內容不對 → 400：${name}`, (await api('PUT', `${SC}/solves/imports/cses`, { sha: j.sha, handle: 'a', days: d })).status === 400);
  for (const id of ['codeforces', 'nope', '..%2Fprofile', '__proto__']) check(`不能匯入到 ${id} → 404`, (await api('PUT', `${SC}/solves/imports/${id}`, { sha: null, handle: 'a', days })).status === 404);
  check('匯入也要 CSRF token', (await api('PUT', `${SC}/solves/imports/cses`, { sha: j.sha, handle: 'a', days }, { 'x-csrf-token': 'x' })).status === 403);
  r = await api('DELETE', `${SC}/solves/imports/cses`, { sha: j.sha });
  check('ZeroJudge 也能匯入', (await api('PUT', `${SC}/solves/imports/zerojudge`, { sha: null, handle: 'a', days: { '2026-01-01': [['a001', '哈囉']] } })).status === 200 && mock.files.has('src/data/imports/zerojudge.json'));
  check('移除匯入的紀錄', r.status === 200 && !mock.files.has('src/data/imports/cses.json'));
  r = await fetch(`${A}/export/cses.js`);
  check('拿得到匯出腳本', r.status === 200 && (await r.text()).includes('const KNOWN = new Set([]);'));

  // 路徑與輸入檢查
  console.log('\n[輸入檢查]');
  const asked = mock.log.length;
  for (const slug of ['..%2F..%2Fsecret', 'UPPER', 'a_b', '-x', 'x'.repeat(81)]) {
    r = await fetch(`${A}/api${SC}/blog/entries/${slug}`);
    check(`不合法的檔名 ${slug.slice(0, 20)} → 400`, r.status === 400);
  }
  r = await api('PUT', `${SC}/blog/entries/..%2Fevil`, newPost);
  check('寫入不合法檔名 → 400', r.status === 400);
  // 路徑裡的 .. 在送出前就會被 fetch 化簡掉，看紀錄裡有沒有 .. 沒有用；不合法的檔名應該一個請求都不送
  check('不合法的檔名不會向 GitHub 送出任何請求', mock.log.length === asked, JSON.stringify(mock.log.slice(asked)));
  check('不存在的類別 → 404', (await fetch(`${A}/api${SC}/nope`)).status === 404);
  check('不存在的網站 → 404', (await fetch(`${A}/api/m/site-content/sites/nope/collections/awards`)).status === 404);
  check('不存在的 API → 404', (await fetch(`${A}/api/nope`)).status === 404);
  check('不支援的方法 → 405', (await api('POST', `${SC}/awards`, {})).status === 405);
  r = await api('PUT', `${SC}/awards`, null);
  check('格式錯誤的內容 → 400', r.status === 400);
  r = await fetch(`${A}/api${SC}/awards`, { method: 'PUT', headers: { 'content-type': 'application/json', origin: A, 'x-csrf-token': session.csrf }, body: '{bad json' });
  check('壞掉的 JSON → 400', r.status === 400);

  // CSRF
  console.log('\n[偽造請求防護]');
  const cur = await (await fetch(`${A}/api${SC}/awards`)).json();
  const body = { sha: cur.sha, items: cur.items };
  const putsBefore = mock.commits.length;
  check('沒有 CSRF token → 403', (await api('PUT', `${SC}/awards`, body, { 'x-csrf-token': '' })).status === 403);
  check('錯的 CSRF token → 403', (await api('PUT', `${SC}/awards`, body, { 'x-csrf-token': session.csrf.slice(0, -2) + 'xx' })).status === 403);
  check('別的網站的 Origin → 403', (await api('PUT', `${SC}/awards`, body, { origin: 'https://evil.example' })).status === 403);
  check('沒有 Origin → 403', (await fetch(`${A}/api${SC}/awards`, { method: 'PUT', headers: { 'content-type': 'application/json', 'x-csrf-token': session.csrf }, body: JSON.stringify(body) })).status === 403);
  check('Sec-Fetch-Site: cross-site → 403', (await api('PUT', `${SC}/awards`, body, { 'sec-fetch-site': 'cross-site' })).status === 403);
  check('表單格式（text/plain）→ 415', (await api('PUT', `${SC}/awards`, body, { 'content-type': 'text/plain' })).status === 415);
  check('以上都沒有寫入 GitHub', mock.commits.length === putsBefore);

  // DNS rebinding：別的網站把自己的網域解析到 127.0.0.1，請求的 Host 會是那個網域
  const rawGet = (port, p, host) =>
    new Promise((resolve) => {
      http.get({ host: '127.0.0.1', port, path: p, headers: { host } }, (res) => {
        res.resume();
        resolve(res.statusCode);
      });
    });
  check('DNS rebinding（Host: evil.example）→ 拿不到資料（轉到 https，沒有本機捷徑）', [301, 401].includes(await rawGet(8791, '/api/session', 'evil.example:8791')));
  check('跨站 GET（Sec-Fetch-Site: cross-site）→ 403', (await fetch(`${A}/api${SC}/blog`, { headers: { 'sec-fetch-site': 'cross-site' } })).status === 403);
  check('同站 GET（Sec-Fetch-Site: same-origin）→ 200', (await fetch(`${A}/api${SC}/awards`, { headers: { 'sec-fetch-site': 'same-origin' } })).status === 200);

  // 安全標頭
  console.log('\n[安全標頭]');
  r = await fetch(`${A}/`);
  const html = await r.text();
  check('介面可以載入', r.status === 200 && html.includes('<title>Admin'));
  check('CSP', (r.headers.get('content-security-policy') ?? '').includes("script-src 'self'") && r.headers.get('content-security-policy').includes("frame-ancestors 'none'"));
  check('禁止被嵌入', r.headers.get('x-frame-options') === 'DENY');
  check('不快取', r.headers.get('cache-control') === 'no-store');
  check('nosniff', r.headers.get('x-content-type-options') === 'nosniff');
  check('CSP：圖片只多開放自己的網站與 blob:', /img-src 'self' data: blob: https:\/\/friedturtleee\.me;/.test(r.headers.get('content-security-policy')), r.headers.get('content-security-policy'));
  check('API 不快取', (await fetch(`${A}/api/session`)).headers.get('cache-control') === 'no-store');
  check('介面的 js 每次都要重新確認', (await fetch(`${A}/app.js`)).headers.get('cache-control') === 'private, no-cache');
  r = await fetch(`${A}/gen/noto-sans-tc.woff2`);
  check('字型可以快取 7 天', r.status === 200 && r.headers.get('cache-control') === 'public, max-age=604800');
  r = await fetch(`${A}/gen/tokens.css`);
  const tokens = await r.text();
  check('設計變數由網站產生（顏色、淺色主題、強調色）', tokens.includes('--c-bg: #000000') && tokens.includes(":root[data-theme='light']") && /--accent-d: #[0-9a-f]{6}/.test(tokens));
  check('介面不接受 POST', (await fetch(`${A}/`, { method: 'POST' })).status === 405);

  // ---------------- B：Google 登入（和正式版一樣 __DEV__=false） ----------------
  console.log('\n[Google 登入]');
  const gKey = await generateKeyPair('RS256');
  const other = await generateKeyPair('RS256');
  mock.setJwks({ keys: [{ ...(await exportJWK(gKey.publicKey)), kid: 'g1', alg: 'RS256', use: 'sig' }] });

  const cookiesOf = (res) => res.headers.getSetCookie();
  const cookieNamed = (res, name) => cookiesOf(res).find((c) => c.startsWith(`${name}=`));
  const cookiePair = (c) => c.split(';')[0];

  const startLogin = async () => {
    const res = await fetch(`${B}/auth/login`, { redirect: 'manual' });
    const loc = new URL(res.headers.get('location'));
    const oauth = cookieNamed(res, '__Host-admin_oauth');
    return { res, loc, oauth, oauthPair: oauth && cookiePair(oauth), state: loc.searchParams.get('state'), nonce: loc.searchParams.get('nonce'), challenge: loc.searchParams.get('code_challenge'), redirectUri: loc.searchParams.get('redirect_uri') };
  };
  const idToken = (flow, claims = {}, opts = {}) =>
    new SignJWT({ email: EMAIL, email_verified: true, nonce: flow.nonce, ...claims })
      .setProtectedHeader({ alg: 'RS256', kid: 'g1' })
      .setIssuer(opts.iss ?? MOCK)
      .setAudience(opts.aud ?? CLIENT_ID)
      .setSubject('google-sub-1')
      .setIssuedAt(opts.iat ?? Math.floor(Date.now() / 1000))
      .setExpirationTime(opts.exp ?? '1h')
      .sign(opts.key ?? gKey.privateKey);
  let codeN = 0;
  const finish = async (flow, token, opt = {}) => {
    const code = opt.code ?? `code-${++codeN}`;
    if (!opt.code) mock.issueCode(code, { challenge: opt.challenge ?? flow.challenge, redirectUri: flow.redirectUri, idToken: token });
    const headers = opt.cookie === null ? {} : { cookie: opt.cookie ?? flow.oauthPair };
    return fetch(`${B}/auth/callback?code=${encodeURIComponent(code)}&state=${encodeURIComponent(opt.state ?? flow.state)}`, { redirect: 'manual', headers });
  };
  const loginFails = async (name, res, status) => check(name, res.status === status && !cookieNamed(res, '__Host-admin_session')?.includes('Max-Age=43200'), `${res.status}`);

  r = await fetch(`${B}/`, { redirect: 'manual' });
  check('沒登入打開介面 → 轉到 /auth/login', r.status === 302 && r.headers.get('location') === '/auth/login');
  r = await fetch(`${B}/api/session`);
  check('沒登入呼叫 API → 401', r.status === 401 && (await r.json()).error.includes('登入'));
  check('沒登入拿靜態檔案 → 轉到登入', (await fetch(`${B}/app.js`, { redirect: 'manual' })).status === 302);
  check('登入頁的 auth.css 不用登入', (await fetch(`${B}/auth.css`)).status === 200);
  check('登入頁的字型與設計變數不用登入', (await fetch(`${B}/gen/tokens.css`)).status === 200 && (await fetch(`${B}/gen/jetbrains-mono.woff2`)).status === 200);
  for (const p of ['/gen/katex.js', '/shell.js', '/palette.js', '/index.html', '/modules/system.js', '/modules/site-content.js', '/gen/', '/gen/../app.js', '/gen/tokens.css/', '/GEN/tokens.css']) {
    check(`其他檔案還是要登入：${p}`, (await fetch(`${B}${p}`, { redirect: 'manual' })).status === 302);
  }
  check('沒登入上傳圖片 → 401', (await fetch(`${B}/api/m/site-content/sites/personal/collections/projects/uploads`, { method: 'POST', body: '{}' })).status === 401);
  for (const p of ['/api/m/deployments/runs', '/api/m/system/status']) check(`沒登入 ${p} → 401`, (await fetch(`${B}${p}`)).status === 401);
  check('正式版（__DEV__=false）就算設了 DEV_AUTH_EMAIL 也沒有本機捷徑', (await fetch(`${B}/api/modules`)).status === 401);
  check('/auth/login 只接受 GET', (await fetch(`${B}/auth/login`, { method: 'POST' })).status === 405);

  const f1 = await startLogin();
  check('/auth/login 轉到 Google，帶 PKCE（S256）', f1.res.status === 302 && f1.loc.origin === MOCK && f1.loc.pathname === '/o/oauth2/v2/auth' && f1.loc.searchParams.get('client_id') === CLIENT_ID && f1.loc.searchParams.get('code_challenge_method') === 'S256' && f1.challenge?.length === 43 && f1.loc.searchParams.get('scope') === 'openid email');
  check('回呼網址是 ADMIN_ORIGIN/auth/callback', f1.redirectUri === `${B}/auth/callback`);
  check('state、nonce 是長隨機值', f1.state?.length >= 40 && f1.nonce?.length >= 40 && f1.state !== f1.nonce);
  check('登入流程 cookie：__Host-、HttpOnly、Secure、SameSite=Lax、10 分鐘', /^__Host-admin_oauth=[^;]+; Path=\/; Secure; HttpOnly; SameSite=Lax; Max-Age=600$/.test(f1.oauth ?? ''), f1.oauth);
  check('登入流程 cookie 裡沒有明文的 PKCE verifier 以外的機密', !(f1.oauth ?? '').includes(CLIENT_SECRET));

  r = await finish(f1, await idToken(f1));
  const sess = cookieNamed(r, '__Host-admin_session');
  check('完整登入 → 303 回到首頁', r.status === 303 && r.headers.get('location') === '/');
  check('session cookie：__Host-、HttpOnly、Secure、SameSite=Lax、12 小時', /^__Host-admin_session=[^;]+; Path=\/; Secure; HttpOnly; SameSite=Lax; Max-Age=43200$/.test(sess ?? ''), sess);
  check('登入後清掉登入流程 cookie', (cookieNamed(r, '__Host-admin_oauth') ?? '').includes('Max-Age=0'));
  const sessPair = cookiePair(sess);
  r = await fetch(`${B}/api/session`, { headers: { cookie: sessPair } });
  const sB = await r.json();
  check('登入後可以使用 API', r.status === 200 && sB.email === EMAIL && sB.canLogout === true && sB.csrf.length > 20 && Date.parse(sB.expiresAt) > Date.now() + 11 * 3600e3);
  check('登入後可以載入介面', (await fetch(`${B}/`, { headers: { cookie: sessPair } })).status === 200);

  // 登入流程本身的攻擊
  let f = await startLogin();
  await loginFails('state 不對 → 400', await finish(f, await idToken(f), { state: 'x'.repeat(43) }), 400);
  f = await startLogin();
  await loginFails('沒有登入流程 cookie → 400', await finish(f, await idToken(f), { cookie: null }), 400);
  f = await startLogin();
  const f2 = await startLogin();
  await loginFails('拿別次登入流程的 cookie → 400', await finish(f, await idToken(f), { cookie: f2.oauthPair }), 400);
  f = await startLogin();
  await loginFails('竄改登入流程 cookie → 400', await finish(f, await idToken(f), { cookie: f.oauthPair.replace(/.(\.[^.]+)$/, 'A$1') }), 400);
  f = await startLogin();
  await finish(f, await idToken(f), { code: undefined });
  await loginFails('同一個 code 用第二次 → 502', await finish(f, null, { code: `code-${codeN}` }), 502);
  f = await startLogin();
  await loginFails('PKCE 不符（code 被別人攔截）→ 502', await finish(f, await idToken(f), { challenge: 'A'.repeat(43) }), 502);
  f = await startLogin();
  r = await fetch(`${B}/auth/callback?error=access_denied&state=${f.state}`, { redirect: 'manual', headers: { cookie: f.oauthPair } });
  await loginFails('使用者在 Google 取消 → 403', r, 403);

  // ID token 的檢查
  const tokenCase = async (name, claims, opts = {}) => {
    const fl = await startLogin();
    await loginFails(name, await finish(fl, await idToken(fl, claims, opts)), 403);
  };
  await tokenCase('別的 Google 帳號 → 403', { email: 'someone@gmail.com' });
  await tokenCase('email 沒驗證 → 403', { email_verified: false });
  await tokenCase('沒有 email_verified → 403', { email_verified: undefined });
  await tokenCase('nonce 不對 → 403', { nonce: 'wrong-nonce' });
  await tokenCase('沒有 nonce → 403', { nonce: undefined });
  await tokenCase('audience 是別的 app → 403', {}, { aud: 'other-app.apps.googleusercontent.com' });
  await tokenCase('issuer 不是 Google → 403', {}, { iss: 'https://evil.example' });
  await tokenCase('過期的 ID token → 403', {}, { iat: Math.floor(Date.now() / 1000) - 7200, exp: Math.floor(Date.now() / 1000) - 3600 });
  await tokenCase('別的金鑰簽的 → 403', {}, { key: other.privateKey });
  await tokenCase('ID token 簽發太久以前（超過 10 分鐘）→ 403', {}, { iat: Math.floor(Date.now() / 1000) - 1200, exp: '1h' });
  await tokenCase('azp 是別的 app → 403', { azp: 'other-app.apps.googleusercontent.com' });
  {
    const fl = await startLogin();
    const good = await idToken(fl);
    const [, pl] = good.split('.');
    const noneHeader = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    await loginFails('alg: none → 403', await finish(fl, `${noneHeader}.${pl}.`), 403);
  }
  {
    const fl = await startLogin();
    r = await finish(fl, await idToken(fl, { email: 'FriedTurtleee@Gmail.com' }));
    check('email 大小寫不同也可以登入', r.status === 303);
  }

  // session cookie 的檢查
  const signSession = (payload, secret = SECRET, purpose = 'session') => {
    const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
    return `__Host-admin_session=${body}.${crypto.createHmac('sha256', secret).update(`${purpose}|${body}`).digest('base64url')}`;
  };
  const nowS = Math.floor(Date.now() / 1000);
  const sessionStatus = async (cookie) => (await fetch(`${B}/api/session`, { headers: { cookie } })).status;
  const [sBody, sig] = sessPair.split('=').slice(1).join('=').split('.');
  const evilBody = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(sBody, 'base64url').toString()), email: 'evil@x.com' })).toString('base64url');
  check('竄改 session cookie → 401', (await sessionStatus(`__Host-admin_session=${evilBody}.${sig}`)) === 401);
  check('用錯的金鑰簽的 session → 401', (await sessionStatus(signSession({ email: EMAIL, sub: 's', iat: nowS, exp: nowS + 3600 }, 'wrong-secret-wrong-secret-wrong-secret'))) === 401);
  check('過期的 session → 401', (await sessionStatus(signSession({ email: EMAIL, sub: 's', iat: nowS - 50000, exp: nowS - 10 }))) === 401);
  check('不在白名單的 email（簽章正確）→ 401', (await sessionStatus(signSession({ email: 'someone@gmail.com', sub: 's', iat: nowS, exp: nowS + 3600 }))) === 401);
  check('登入流程 cookie 不能當 session 用 → 401', (await sessionStatus(signSession({ email: EMAIL, sub: 's', iat: nowS, exp: nowS + 3600 }, SECRET, 'oauth'))) === 401);
  check('正確簽章的 session → 200（對照組）', (await sessionStatus(signSession({ email: EMAIL, sub: 's', iat: nowS, exp: nowS + 3600 }))) === 200);
  check('同名 cookie 有一個是假的，仍然用得到正確的那個', (await sessionStatus(`__Host-admin_session=junk.junk; ${signSession({ email: EMAIL, sub: 's', iat: nowS, exp: nowS + 3600 })}`)) === 200);

  // CSRF 綁在這次登入
  const putB = (cookie, csrf) =>
    fetch(`${B}/api${SC}/awards`, {
      method: 'PUT',
      headers: { cookie, 'content-type': 'application/json', origin: B, 'x-csrf-token': csrf },
      body: JSON.stringify({ sha: 'x', items: [] }),
    });
  const otherLogin = signSession({ email: EMAIL, sub: 'google-sub-1', iat: nowS - 5, exp: nowS + 3600 });
  check('CSRF token 綁在這次登入：別次登入的 token → 403', (await putB(otherLogin, sB.csrf)).status === 403);
  r = await putB(sessPair, sB.csrf);
  check('同一次登入的 token 可以通過檢查（之後因 sha 錯而 409）', r.status === 409, String(r.status));
  r = await putB(sessPair, sB.csrf.slice(0, -1) + (sB.csrf.endsWith('A') ? 'B' : 'A'));
  check('錯的 CSRF token → 403', r.status === 403);

  // 登出
  r = await fetch(`${B}/api/logout`, { method: 'POST', headers: { cookie: sessPair, 'content-type': 'application/json', origin: B, 'x-csrf-token': sB.csrf }, body: '{}' });
  check('登出會清掉 session cookie', r.status === 200 && (cookieNamed(r, '__Host-admin_session') ?? '').includes('Max-Age=0'));
  r = await fetch(`${B}/api/logout`, { method: 'POST', headers: { cookie: sessPair, 'content-type': 'application/json', origin: 'https://evil.example', 'x-csrf-token': sB.csrf }, body: '{}' });
  check('別的網站不能把你登出（Origin 檢查）', r.status === 403);
  check('/auth/logged-out 不用登入', (await fetch(`${B}/auth/logged-out`)).status === 200);
} catch (err) {
  failed++;
  console.error(err);
} finally {
  for (const p of procs) p.kill('SIGTERM');
  mock.close();
}

console.log(`\n${passed} 通過，${failed} 失敗`);
process.exit(failed ? 1 : 0);
