// 建置時產生分享預覽圖（1200×630）：貼連結到 Discord、LINE、X 時顯示的那張圖。
//
// - 首頁和一般頁面用 /og.png；每篇文章有自己的 /og/<檔名>.png，每個專案有 /og/projects/<slug>.png，上面是標題、日期、標籤
// - 內容從建置好的 HTML 裡的 JSON-LD 讀，不用另外維護
// - 文字用網站自己的字型轉成 SVG 路徑再輸出 PNG，不受電腦上裝了什麼字型影響
// - sharp、fontkitten 是 Astro 帶進來的套件；萬一不能用，文章會改用 public/og.png，不會讓部署失敗
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isOwnFile } from './own-files.mjs';

const W = 1200;
const H = 630;
const PAD = 100;
const FONTS = ['fonts/jetbrains-mono-latin.woff2', 'fonts/noto-sans-tc-common.woff2'];
/** 右下角的四條短線：Codeforces 的 Pupil 到 Candidate Master */
const BARS = ['#3fe060', '#1fe6d4', '#5c84ff', '#ea5cf2'];

/** 讀出頁面的 JSON-LD */
const jsonLd = (html) => {
  const m = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html);
  try {
    return m ? JSON.parse(m[1]) : null;
  } catch {
    return null;
  }
};

async function loadFonts(root, text) {
  const { default: subsetFont } = await import('subset-font');
  const { create } = await import('fontkitten');
  const load = (wght) =>
    Promise.all(
      FONTS.map(async (f) => create(await subsetFont(await fs.readFile(path.join(root, f)), text, { targetFormat: 'truetype', variationAxes: { wght } }))),
    );
  const [bold, regular] = await Promise.all([load(700), load(400)]);
  return { bold, regular };
}

/** 一個字的外框與寬度：先找等寬字（英數），沒有才用中文字型；兩個都沒有就跳過 */
function glyphOf(fonts, ch) {
  for (const font of fonts) {
    const g = font.glyphForCodePoint(ch.codePointAt(0));
    if (g && g.id !== 0) return { path: g.path.toSVG(), advance: g.advanceWidth / font.unitsPerEm, scale: 1 / font.unitsPerEm };
  }
  return null;
}

const widthOf = (fonts, text) => [...text].reduce((w, ch) => w + (glyphOf(fonts, ch)?.advance ?? 0), 0);

/** 一行文字 → SVG。x、y 是左邊與基線 */
function drawText(fonts, text, x, y, size, color) {
  let out = '';
  // 行首的「（」左半邊是空白，往左移一點才會和其他行對齊
  if (/^[（「『《【〈]/.test(text)) x -= size * 0.45;
  for (const ch of text) {
    const g = glyphOf(fonts, ch);
    if (!g) continue;
    if (g.path) out += `<path transform="translate(${x.toFixed(2)} ${y}) scale(${g.scale * size} ${-g.scale * size})" d="${g.path}"/>`;
    x += g.advance * size;
  }
  return `<g fill="${color}">${out}</g>`;
}

/** 依寬度斷行；英文單字不拆開（規則和網站的大標題一樣） */
function wrap(fonts, segments, maxEm) {
  const lines = [''];
  let width = 0;
  for (const s of segments) {
    const text = s.kind === 'space' ? ' ' : s.chars.join('');
    const w = widthOf(fonts, text);
    if (width + w > maxEm && lines.at(-1) !== '') {
      lines.push('');
      width = 0;
    }
    if (s.kind === 'space' && lines.at(-1) === '') continue;
    lines[lines.length - 1] += text;
    width += w;
  }
  return lines.map((l) => l.trimEnd()).filter(Boolean);
}

/** 行數不變的情況下盡量讓每行一樣長，最後一行才不會只剩一兩個字 */
function balance(fonts, segments, maxEm) {
  let best = wrap(fonts, segments, maxEm);
  for (let w = maxEm - 0.5; w > maxEm / 2; w -= 0.5) {
    const next = wrap(fonts, segments, w);
    if (next.length > best.length || next.some((l) => widthOf(fonts, l) > maxEm)) break;
    best = next;
  }
  return best;
}

export default function ogImage() {
  let root = process.cwd();
  let host = '';
  return {
    name: 'og-image',
    hooks: {
      'astro:config:done': ({ config }) => {
        root = fileURLToPath(config.root);
        host = config.site ? new URL(config.site).host : '';
      },

      'astro:build:done': async ({ dir, logger }) => {
        const out = fileURLToPath(dir);
        const htmls = (await fs.readdir(out, { recursive: true })).filter((f) => f.endsWith('.html') && isOwnFile(f));
        /** @type {{ file: string, title?: string, lines?: string[], meta: string[] }[]} */
        const jobs = [];
        for (const f of htmls) {
          const html = await fs.readFile(path.join(out, f), 'utf8');
          const image = /<meta property="og:image" content="([^"]+)"/.exec(html)?.[1];
          const ld = jsonLd(html);
          if (!image || !ld) continue;
          const file = decodeURIComponent(new URL(image).pathname);
          if (ld['@type'] === 'Person') jobs.push({ file, lines: ["Hello, I'm", String(ld.name)], meta: [] });
          else if (ld['@type'] === 'BlogPosting' || ld['@type'] === 'CreativeWork') {
            const isPost = ld['@type'] === 'BlogPosting';
            const tags = [ld.keywords ?? []].flat().map((t) => (isPost ? `#${t}` : String(t)));
            const date = isPost ? ld.datePublished : ld.dateCreated;
            // 字型裡沒有 emoji，先拿掉
            const title = String(isPost ? ld.headline : ld.name)
              .replace(/\p{Extended_Pictographic}|\p{Regional_Indicator}|[\u200d\u20e3\ufe0f\u{1f3fb}-\u{1f3ff}\u{e0020}-\u{e007f}]/gu, '')
              .replace(/\s+/g, ' ')
              .trim();
            jobs.push({ file, title, meta: [...(date ? [String(date).replaceAll('-', '/')] : []), ...tags] });
          }
        }
        if (jobs.length === 0) return;

        try {
          const [{ default: sharp }, { splitWords }, turtleSource] = await Promise.all([
            import('sharp'),
            import(new URL('../src/lib/words.ts', import.meta.url).href),
            fs.readFile(path.join(root, 'src/components/Turtle.astro'), 'utf8'),
          ]);
          const turtle = /`(<path[\s\S]*?)`/.exec(turtleSource)?.[1] ?? '';
          const text = [...new Set(jobs.map((j) => (j.title ?? j.lines.join('')) + j.meta.join('')).join('') + host + ' …')].join('');
          const { bold, regular } = await loadFonts(root, text);

          const drawable = (fonts, text) => [...text].every((ch) => ch === ' ' || glyphOf(fonts, ch));
          for (const j of jobs) {
            const target = path.join(out, j.file);
            await fs.mkdir(path.dirname(target), { recursive: true });
            // 標題有畫不出來的字時，用共用的圖，不要放一張漏字的
            if (!j.lines && (!j.title || !drawable(bold, j.title))) {
              logger.warn(`${j.file}：標題有字型裡沒有的字（${[...j.title].filter((ch) => !drawable(bold, ch)).join('')}），改用 public/og.png`);
              await fs.copyFile(path.join(root, 'public/og.png'), target);
              continue;
            }
            let lines = j.lines;
            let size = 106;
            if (j.title) {
              // 標題越長字越小，最多四行；再長就截斷
              // 比一行還長的英文字才從中間斷
              const segments = splitWords(j.title).flatMap((s) => (s.kind === 'word' && !s.keep ? s.chars.map((c) => ({ kind: 'word', chars: [c], keep: true })) : [s]));
              for (size = 84; size > 52; size -= 4) if (wrap(bold, segments, (W - PAD * 2) / size).length <= (size > 68 ? 2 : 3)) break;
              lines = balance(bold, segments, (W - PAD * 2) / size);
              if (lines.length > 4) lines = [...lines.slice(0, 3), `${[...lines[3]].slice(0, -1).join('')}…`];
            }
            // 標籤太多放不下時，從後面開始省略
            const meta = j.meta.filter((m) => drawable(regular, m));
            while (meta.length > 1 && widthOf(regular, meta.join('   ')) * 28 > W - PAD * 2) meta.pop();
            const lead = size * (j.title ? 1.32 : 1.1);
            const top = PAD + size * 0.8;
            const body = lines.map((l, i) => drawText(bold, l, PAD - 4, Math.round(top + i * lead), size, '#fff')).join('');
            const metaY = Math.round(top + (lines.length - 1) * lead + 76);
            const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#000"/>${body}${
              meta.length ? drawText(regular, meta.join('   '), PAD, metaY, 28, '#9c9c9c') : ''
            }<svg x="${PAD - 4}" y="506" width="44" height="44" viewBox="0 0 32 32" fill="#fff">${turtle}</svg>${drawText(regular, host, PAD + 58, 538, 28, '#c4c4c4')}${BARS.map(
              (c, i) => `<rect x="${898 + i * 54}" y="525" width="44" height="6" rx="3" fill="${c}"/>`,
            ).join('')}</svg>`;
            await fs.writeFile(target, await sharp(Buffer.from(svg)).png({ palette: true, colours: 64 }).toBuffer());
          }
          logger.info(`產生 ${jobs.length} 張分享預覽圖`);
        } catch (err) {
          logger.warn(`分享預覽圖產生失敗，改用 public/og.png：${err.message}`);
          for (const j of jobs) {
            const target = path.join(out, j.file);
            if (j.file === '/og.png') continue;
            await fs.mkdir(path.dirname(target), { recursive: true });
            await fs.copyFile(path.join(root, 'public/og.png'), target);
          }
        }
      },
    },
  };
}
