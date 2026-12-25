// 建置時把字型裁成「只含網站用到的字」，中文字型從約 740 KB 降到約 100 KB。
//
// - 原始字型放在 fonts/（Noto Sans TC 常用字＋JetBrains Mono 拉丁字母，可變字重 400–700）
// - CSS 與 <head> 用固定網址 /fonts/noto-sans-tc.woff2、/fonts/jetbrains-mono.woff2
// - 開發模式（npm start）：直接提供 fonts/ 裡的原始字型
// - 建置（npm run build）：掃 dist 裡所有 html／js／css／xml 的文字 → 裁字 → 存成有 hash 的檔名 → 把網址換掉
// - 裁字失敗時改用原始字型（網站照常運作，只是比較大），不會讓部署失敗
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { isOwnFile } from './own-files.mjs';

export const FONTS = [
  { url: '/fonts/noto-sans-tc.woff2', source: 'fonts/noto-sans-tc-common.woff2' },
  { url: '/fonts/jetbrains-mono.woff2', source: 'fonts/jetbrains-mono-latin.woff2' },
];

async function walk(dir) {
  const out = [];
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walk(p)));
    else out.push(p);
  }
  return out;
}

export default function fontSubset() {
  let root = process.cwd();
  return {
    name: 'font-subset',
    hooks: {
      'astro:config:done': ({ config }) => {
        root = fileURLToPath(config.root);
      },

      'astro:server:setup': ({ server }) => {
        server.middlewares.use(async (req, res, next) => {
          const f = FONTS.find((x) => req.url?.split('?')[0] === x.url);
          if (!f) return next();
          res.setHeader('content-type', 'font/woff2');
          res.setHeader('cache-control', 'no-cache');
          res.end(await fs.readFile(path.join(root, f.source)));
        });
      },

      'astro:build:done': async ({ dir, logger }) => {
        const out = fileURLToPath(dir);
        const files = (await walk(out)).filter((f) => /\.(html|js|css|xml)$/.test(f) && isOwnFile(path.relative(out, f)));
        let text = ' ';
        for (const f of files) text += await fs.readFile(f, 'utf8');
        const chars = [...new Set(text)].join('');

        let subsetFont = null;
        try {
          ({ default: subsetFont } = await import('subset-font'));
        } catch (err) {
          logger.warn(`找不到 subset-font（請執行 npm install），改用完整字型：${err.message}`);
        }

        const renamed = {};
        for (const f of FONTS) {
          const src = await fs.readFile(path.join(root, f.source));
          let buf = src;
          if (subsetFont) {
            try {
              buf = await subsetFont(src, chars, { targetFormat: 'woff2' });
            } catch (err) {
              logger.warn(`${f.source} 裁字失敗，改用完整字型：${err.message}`);
              buf = src;
            }
          }
          const hash = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 10);
          const name = f.url.replace(/\.woff2$/, `.${hash}.woff2`);
          await fs.mkdir(path.join(out, path.dirname(name)), { recursive: true });
          await fs.writeFile(path.join(out, name), buf);
          renamed[f.url] = name;
          logger.info(`${name}：${(buf.length / 1024).toFixed(1)} KB（原始 ${(src.length / 1024).toFixed(0)} KB）`);
        }

        // 把 html／css 裡的字型網址換成有 hash 的檔名（內容變了網址就變，瀏覽器不會用到舊字型）
        for (const file of files.filter((f) => /\.(html|css)$/.test(f))) {
          let s = await fs.readFile(file, 'utf8');
          let changed = false;
          for (const [from, to] of Object.entries(renamed)) {
            if (s.includes(from)) {
              s = s.split(from).join(to);
              changed = true;
            }
          }
          if (changed) await fs.writeFile(file, s);
        }
      },
    },
  };
}
