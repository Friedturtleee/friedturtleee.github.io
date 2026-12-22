// 建置完成後，替 HTML 裡的站內圖片（專案截圖、文章圖片，放在 public/ 底下的）補上 width／height，
// 瀏覽器在圖片下載完之前就能留好位置，版面不會跳動；順便加上延後載入。
// 開發模式（npm start）不處理，只影響正式建置。
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { imageMetadata } from 'astro/assets/utils';

export default function imageSize() {
  return {
    name: 'image-size',
    hooks: {
      'astro:build:done': async ({ dir, logger }) => {
        const root = fileURLToPath(dir);
        const files = (await fs.readdir(root, { recursive: true })).filter((f) => f.endsWith('.html'));
        const cache = new Map();
        const sizeOf = async (src) => {
          if (!cache.has(src)) {
            const file = path.join(root, decodeURIComponent(src.split(/[?#]/)[0]));
            cache.set(
              src,
              await fs
                .readFile(file)
                .then((data) => imageMetadata(new Uint8Array(data), src))
                .catch(() => null),
            );
            if (!cache.get(src)) logger.warn(`找不到圖片或讀不出尺寸：${src}`);
          }
          return cache.get(src);
        };
        let count = 0;
        for (const f of files) {
          const file = path.join(root, f);
          const html = await fs.readFile(file, 'utf8');
          let out = '';
          let last = 0;
          // 屬性值裡可能有 >，所以引號內的內容整段跳過
          for (const m of html.matchAll(/<img\b(?:"[^"]*"|'[^']*'|[^>"'])*>/g)) {
            const tag = m[0];
            const src = /\ssrc="(\/(?!\/)[^"]*)"/.exec(tag)?.[1]?.replaceAll('&amp;', '&');
            if (!src || /\swidth=/.test(tag)) continue;
            const size = await sizeOf(src);
            if (!size) continue;
            const extra = [`width="${size.width}"`, `height="${size.height}"`];
            if (!/\sloading=/.test(tag)) extra.push('loading="lazy"');
            if (!/\sdecoding=/.test(tag)) extra.push('decoding="async"');
            out += `${html.slice(last, m.index)}<img ${extra.join(' ')}${tag.slice(4)}`;
            last = m.index + tag.length;
            count++;
          }
          if (last > 0) await fs.writeFile(file, out + html.slice(last));
        }
        if (count > 0) logger.info(`替 ${count} 張圖片補上尺寸`);
      },
    },
  };
}
