// 讓後台和個人網站長得一樣：從網站的原始碼產生 public/gen/（不進 git）。
// wrangler 在 dev 和 deploy 之前會自動執行（wrangler.jsonc 的 build.command），不用手動跑。
//
//   tokens.css           ← ../src/styles/global.css 的 @font-face、:root、淺色主題、手機尺寸；強調色＝目前的 CF 段位色
//   *.woff2              ← ../fonts/（完整的常用字，不裁字，因為後台會輸入任何文字）
//   fluid.js             ← ../src/components/FluidCursor.astro 的 script（同一份滑鼠流體效果）
//   katex.js、katex.css、katex-*.woff2 ← katex 套件（文章預覽的數學公式）
//
// 所以改網站的顏色、字級或流體效果後，重新部署後台就會跟著變，不用改兩個地方。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const admin = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const site = path.join(admin, '..');
const out = path.join(admin, 'public/gen');
const read = (p) => fs.readFileSync(path.join(site, p), 'utf8').replace(/\r\n/g, '\n');

/** 內容有變才寫，避免 wrangler dev 一直重新載入 */
const write = (name, data) => {
  const file = path.join(out, name);
  const buf = Buffer.from(data);
  if (fs.existsSync(file) && fs.readFileSync(file).equals(buf)) return;
  fs.writeFileSync(file, buf);
};

/** 從 start 開始找第一個 {…}，回傳含大括號的內容 */
const block = (css, start) => {
  const open = css.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}' && --depth === 0) return css.slice(open, i + 1);
  }
  throw new Error('global.css 的大括號不成對');
};
const need = (css, text) => {
  const i = css.indexOf(text);
  if (i < 0) throw new Error(`在 global.css 找不到「${text.trim()}」，請更新 admin/scripts/sync-site.mjs`);
  return i;
};

fs.mkdirSync(out, { recursive: true });

// ---------- 字型 ----------
const FONTS = { 'noto-sans-tc.woff2': 'fonts/noto-sans-tc-common.woff2', 'jetbrains-mono.woff2': 'fonts/jetbrains-mono-latin.woff2' };
for (const [name, src] of Object.entries(FONTS)) write(name, fs.readFileSync(path.join(site, src)));

// ---------- esbuild（wrangler 內附）：把網站的 TypeScript 轉成瀏覽器能跑的 JS ----------
let esbuild = null;
try {
  esbuild = await import('esbuild');
} catch {
  console.warn('[sync-site] 找不到 esbuild，這次沒有滑鼠流體效果，強調色用預設的藍色。');
}

// ---------- 設計變數 ----------
const css = read('src/styles/global.css');
const faces = [...css.matchAll(/@font-face\s*\{[^}]*\}/g)].map((m) => m[0].replaceAll("url('/fonts/", "url('/gen/"));
const base = block(css, need(css, '\n:root {'));
const light = block(css, need(css, "\n:root[data-theme='light'] {"));
const mobile = block(css, need(css, '\n@media (max-width: 720px) {'));

let accent = { color: '#5c84ff', light: '#2b50e6' };
if (esbuild) {
  try {
    const { code } = await esbuild.transform(read('src/lib/ranks.ts'), { loader: 'ts', format: 'esm' });
    const ranks = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
    const ratings = JSON.parse(read('src/data/ratings.json'));
    // 和網站的 Layout.astro 同一套規則：有 CF 就用 CF，沒有才用 AtCoder
    const { codeforces: cf, atcoder: ac } = ratings;
    if (cf?.contests?.length) accent = ranks.cfRank(cf.rating);
    else if (ac?.contests?.length) accent = ranks.acRank(ac.rating);
  } catch (err) {
    console.warn(`[sync-site] 算不出目前的段位色，用預設的藍色：${err.message}`);
  }
}

write(
  'tokens.css',
  `/* 自動產生（admin/scripts/sync-site.mjs），不要手改：來源是網站的 src/styles/global.css */
${faces.join('\n\n')}

:root ${base}

:root {
  --accent-d: ${accent.color};
  --accent-l: ${accent.light};
}

:root[data-theme='light'] ${light}

/* 沒有 JS 的登入頁：直接跟系統 */
@media (prefers-color-scheme: light) {
:root:not([data-theme]) ${light}
}

@media (max-width: 720px) ${mobile}
`,
);

// ---------- 滑鼠流體效果 ----------
let fluid = '/* 沒有產生流體效果 */\n';
if (esbuild) {
  const script = /<script>([\s\S]*?)<\/script>/.exec(read('src/components/FluidCursor.astro'))?.[1];
  if (script) fluid = (await esbuild.transform(script, { loader: 'ts', format: 'esm', minify: true })).code;
}
write('fluid.js', fluid);

// ---------- 數學公式（文章預覽，用到時才載入） ----------
const katexDir = [path.join(admin, 'node_modules/katex/dist'), path.join(site, 'node_modules/katex/dist')].find((d) => fs.existsSync(path.join(d, 'katex.mjs')));
if (katexDir) {
  const src = fs.readFileSync(path.join(katexDir, 'katex.mjs'), 'utf8');
  write('katex.js', esbuild ? (await esbuild.transform(src, { loader: 'js', format: 'esm', minify: true })).code : src);
  // 只留 woff2，檔名改成小寫放在同一層
  const fontName = (f) => f.toLowerCase().replaceAll('_', '-');
  const katexCss = fs.readFileSync(path.join(katexDir, 'katex.min.css'), 'utf8');
  write('katex.css', katexCss.replace(/,url\([^)]*\) format\("(?:woff|truetype)"\)/g, '').replace(/url\(fonts\/([^)]+)\)/g, (_, f) => `url(/gen/${fontName(f)})`));
  for (const f of fs.readdirSync(path.join(katexDir, 'fonts'))) if (f.endsWith('.woff2')) write(fontName(f), fs.readFileSync(path.join(katexDir, 'fonts', f)));
} else {
  console.warn('[sync-site] 找不到 katex，文章預覽會直接顯示公式原文。在 admin 資料夾執行一次 npm install 就會有。');
}

console.log(`[sync-site] public/gen 已更新（強調色 ${accent.color}）`);
