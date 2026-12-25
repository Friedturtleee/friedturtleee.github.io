// 建置完成後，替專案圖片產生剛好夠大的 WebP：使用者可以直接放幾 MB 的原始截圖，首頁還是很快。
//
// - 只處理有 data-fit="寬度" 的 <img> 和 <video>（封面圖 poster）（Projects.astro、專案頁）；寬度是畫面上最大寬度的兩倍
// - 縮好的圖放在 /thumbs/<內容雜湊>-<寬度>.webp；原圖留著，點開放大時用（data-full）
// - GIF、會動的 WebP、SVG 不處理；縮完沒有比較小就用原圖
// - 失敗時用原圖，網站照常，不會讓部署失敗；開發模式（npm start）直接用原圖
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { isOwnFile } from './own-files.mjs';

const kb = (n) => `${Math.round(n / 1024)} KB`;

export default function thumbs() {
  return {
    name: 'thumbs',
    hooks: {
      'astro:build:done': async ({ dir, logger }) => {
        const root = fileURLToPath(dir);
        const pages = (await fs.readdir(root, { recursive: true })).filter((f) => f.endsWith('.html') && isOwnFile(f));
        let sharp;
        let before = 0;
        let after = 0;
        const cache = new Map();

        const shrink = async (src, width) => {
          const file = path.join(root, decodeURIComponent(src));
          const data = await fs.readFile(file);
          sharp ??= (await import('sharp')).default;
          const meta = await sharp(data).metadata();
          if ((meta.pages ?? 1) > 1) return null;
          // rotate()：照片的方向記在 EXIF 裡，轉檔後會不見，先轉正
          const out = await sharp(data).rotate().resize({ width, withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
          if (out.length >= data.length) return null;
          const name = `/thumbs/${crypto.createHash('sha256').update(data).digest('hex').slice(0, 12)}-${width}.webp`;
          await fs.mkdir(path.join(root, 'thumbs'), { recursive: true });
          await fs.writeFile(path.join(root, name), out);
          before += data.length;
          after += out.length;
          return name;
        };

        for (const f of pages) {
          const file = path.join(root, f);
          const html = await fs.readFile(file, 'utf8');
          let out = '';
          let last = 0;
          // 屬性值裡可能有 >，所以引號內的內容整段跳過
          for (const m of html.matchAll(/<(?:img|video)\b(?:"[^"]*"|'[^']*'|[^>"'])*>/g)) {
            const width = Number(/\sdata-fit="(\d+)"/.exec(m[0])?.[1]);
            if (!width) continue;
            let tag = m[0].replace(/\sdata-fit="\d+"/, '');
            const attr = tag.startsWith('<video') ? 'poster' : 'src';
            const src = new RegExp(`\\s${attr}="(/(?!/)[^"?#]*\\.(?:png|jpe?g|webp|avif))"`, 'i').exec(tag)?.[1]?.replaceAll('&amp;', '&');
            if (src) {
              const key = `${width} ${src}`;
              if (!cache.has(key)) {
                cache.set(
                  key,
                  await shrink(src, width).catch((err) => {
                    logger.warn(`${src} 縮圖失敗，改用原圖：${err.message}`);
                    return null;
                  }),
                );
              }
              const small = cache.get(key);
              if (small) tag = tag.replace(new RegExp(`\\s${attr}="[^"]*"`), () => ` ${attr}="${small}"`);
            }
            out += html.slice(last, m.index) + tag;
            last = m.index + m[0].length;
          }
          if (last > 0) await fs.writeFile(file, out + html.slice(last));
        }
        if (after > 0) logger.info(`專案圖片 ${kb(before)} → ${kb(after)}`);
      },
    },
  };
}
