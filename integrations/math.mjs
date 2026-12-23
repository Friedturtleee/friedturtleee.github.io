// 文章的數學公式：$O(n \log n)$ 寫在行內，$$ … $$ 自己一段就會置中放大。
//
// 公式在建置時就用 KaTeX 畫成 HTML（附 MathML 給螢幕閱讀器），讀者的瀏覽器不用執行任何程式。
// KaTeX 的樣式和字型放在 /katex/，只有真的有公式的文章才會載入（pages/blog/[...slug].astro 的 hasMath）。
// 後台的預覽用同一套規則（admin/public/math.js），改這裡時兩邊要一起改。
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { satteri } from '@astrojs/markdown-satteri';
import katex from 'katex';

const DIST = path.dirname(createRequire(import.meta.url).resolve('katex/dist/katex.min.css'));
const CJK = /[\u3000-\u30ff\u3400-\u9fff\uff00-\uffef]/;

const decode = (s) =>
  s.replace(/&(lt|gt|amp|quot|#39|#x27|#x([0-9a-f]+)|#(\d+));/gi, (m, name, hex, dec) => {
    if (hex) return String.fromCodePoint(parseInt(hex, 16));
    if (dec) return String.fromCodePoint(Number(dec));
    return { lt: '<', gt: '>', amp: '&', quot: '"', '#39': "'", '#x27': "'" }[name.toLowerCase()] ?? m;
  });

/**
 * 語法判斷：哪些 $…$ 真的是公式。
 * money：原文 → Map（$ 在第幾個字 → 是不是一般文字）。一般文字的 $ 要跳脫後重新解析，因為兩個 $ 中間的 Markdown 已經被當成公式吃掉了（見 createRenderer）
 */
const mathSyntax = (money) => ({
  name: 'math-syntax',
  options: { position: true },
  // 「價錢 $5 和 $10」：兩個 $ 中間有中文，是一般文字。公式裡真的要寫中文就放在 \text{…} 裡
  inlineMath(node, ctx) {
    if (!CJK.test(node.value.replace(/\\(?:text|mathrm|textbf|operatorname)\s*\{[^{}]*\}/g, ''))) return;
    const at = node.position?.start?.offset ?? -1;
    if (!money.has(ctx.source)) money.set(ctx.source, new Map());
    const places = money.get(ctx.source);
    if (ctx.source[at] === '$' && !places.has(at)) places.set(at, true);
    return { type: 'text', value: `$${node.value}$` };
  },
  // 一段裡只有 $$ … $$（寫在同一行）：和分三行寫一樣，置中放大
  paragraph(node, ctx) {
    const [only, more] = node.children;
    if (more || only?.type !== 'inlineMath') return;
    const at = only.position?.start?.offset ?? -1;
    if (!ctx.source.startsWith('$$', at)) return;
    // 自己一段的 $$ … $$ 一定是公式，就算裡面有中文（inlineMath 可能先看過、也可能還沒）
    if (!money.has(ctx.source)) money.set(ctx.source, new Map());
    money.get(ctx.source).set(at, false);
    return { type: 'math', value: only.value };
  },
});

/** 在這幾個位置的 $（或 $$）前面加上 \ */
const escapeDollars = (text, places) =>
  places.sort((a, b) => b - a).reduce((s, at) => s.slice(0, at) + s.slice(at).replace(/^\$+/, (run) => run.replaceAll('$', '\\$')), text);

const render = (tex, displayMode, where) => {
  try {
    return katex.renderToString(tex, { displayMode, throwOnError: true, strict: false, trust: false });
  } catch (err) {
    // 公式打錯不讓整個網站建置失敗：文章裡用紅字顯示原文，log 指出是哪一條
    console.warn(`[math] ${where} 的公式有錯：${tex}\n       ${err.message}`);
    return katex.renderToString(tex, { displayMode, throwOnError: false, strict: false, trust: false });
  }
};

/** Astro 內建的 Markdown 處理器＋數學公式 */
export function markdownWithMath() {
  const money = new Map();
  const base = satteri({ features: { math: true }, mdastPlugins: [mathSyntax(money)] });
  return {
    ...base,
    async createRenderer(shared) {
      const inner = await base.createRenderer(shared);
      return {
        ...inner,
        async render(content, opts) {
          // 金額的 $ 跳脫後重新解析，後面的粗體、連結、程式碼和真正的公式才會照常顯示。每次至少少一個 $，一定會停
          let text = content;
          let out;
          for (;;) {
            out = await inner.render(text, opts);
            const places = [...(money.get(text) ?? [])].filter(([, plain]) => plain).map(([at]) => at);
            if (places.length === 0) break;
            text = escapeDollars(text, places);
          }
          const where = opts?.fileURL ? path.basename(fileURLToPath(opts.fileURL)) : 'Markdown';
          // 等標題的 id 和目錄文字都產生之後才換成公式，目錄裡才會是「複雜度 O(n)」而不是一大串 HTML
          const code = out.code
            .replace(/<pre><code class="language-math math-display">([\s\S]*?)<\/code><\/pre>/g, (_, tex) => render(decode(tex), true, where))
            .replace(/<code class="language-math math-inline">([\s\S]*?)<\/code>/g, (_, tex) => render(decode(tex), false, where));
          return { ...out, code };
        },
      };
    },
  };
}

/** KaTeX 的樣式與字型 → /katex/（只留 woff2，現在的瀏覽器都支援） */
export default function mathAssets() {
  const css = async () => (await fs.readFile(path.join(DIST, 'katex.min.css'), 'utf8')).replace(/,url\([^)]*\) format\("(?:woff|truetype)"\)/g, '');
  const isFont = (name) => /^KaTeX_[A-Za-z0-9-]+\.woff2$/.test(name);
  return {
    name: 'math-assets',
    hooks: {
      'astro:server:setup': ({ server }) => {
        server.middlewares.use('/katex', async (req, res, next) => {
          const name = path.basename((req.url ?? '').split('?')[0]);
          try {
            if (name === 'katex.css') {
              res.setHeader('content-type', 'text/css; charset=utf-8');
              return res.end(await css());
            }
            if (isFont(name)) {
              res.setHeader('content-type', 'font/woff2');
              return res.end(await fs.readFile(path.join(DIST, 'fonts', name)));
            }
          } catch {}
          next();
        });
      },
      'astro:build:done': async ({ dir }) => {
        const out = path.join(fileURLToPath(dir), 'katex');
        await fs.mkdir(path.join(out, 'fonts'), { recursive: true });
        await fs.writeFile(path.join(out, 'katex.css'), await css());
        for (const f of await fs.readdir(path.join(DIST, 'fonts'))) if (isFont(f)) await fs.copyFile(path.join(DIST, 'fonts', f), path.join(out, 'fonts', f));
      },
    },
  };
}
