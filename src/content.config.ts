// 內容集合：部落格文章放在 src/content/blog/，一篇一個 .md 檔；專案的說明在 src/data/projects.yaml
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { parse } from 'yaml';
import { encodePath, folderOf, PROJECTS_DIR, safeDecode } from './lib/project-files';

const blog = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/blog' }),
  schema: z.object({
    title: z.string(),
    /** 發布日期，例如 2026-12-21 */
    // 空白和數字（例如只寫 2026）會被轉成 1970 年，先擋下來讓建置失敗
    date: z.preprocess((v) => (typeof v === 'string' || v instanceof Date ? v : undefined), z.coerce.date('要寫日期，例如 2026-12-21')),
    /** 之後有大幅修改時的日期，可以不寫；空白也當成沒填 */
    updated: z.preprocess((v) => (v === '' || v === null ? undefined : v), z.coerce.date().optional()),
    /** 列表上顯示的一兩句摘要 */
    summary: z.string(),
    tags: z.array(z.string()).default([]),
    /** true 時不會出現在網站上 */
    draft: z.boolean().default(false),
  }),
});

const attr = (s: string) => s.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');

/** 說明裡的圖片和連結可以只寫檔名（![](01.png)、[說明書](manual.pdf)），指的是 public/projects/<slug>/ 裡的檔案 */
const projectHtml = (html: string, toUrl: (src: string) => string | undefined) =>
  html
    // Astro 把相對路徑的圖片留給自己處理（只認 src/ 裡的檔案），換回一般的 <img>
    .replace(/__ASTRO_IMAGE_="([^"]*)"/g, (_, json: string) => {
      const { src, alt = '', title } = JSON.parse(json.replaceAll('&quot;', '"').replaceAll('&#x22;', '"').replaceAll('&#34;', '"').replaceAll('&#39;', "'").replaceAll('&#x27;', "'").replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&')) as { src: string; alt?: string; title?: string };
      const url = toUrl(src) ?? src;
      return `src="${attr(url)}" alt="${attr(alt)}"${title ? ` title="${attr(title)}"` : ''}${url.startsWith('/projects/') ? ` data-fit="1500" data-full="${attr(url)}"` : ''}`;
    })
    // ![說明][編號] 和自己寫的 <img> 沒有上面的記號，只有 src
    .replace(/(<img\b[^>]*?\ssrc=")([^"]*)"/gi, (all, start: string, src: string) => {
      const url = toUrl(src.replaceAll('&amp;', '&'));
      return url ? `${start}${attr(url)}" data-fit="1500" data-full="${attr(url)}"` : all;
    })
    .replace(/(<a [^>]*?href=")([^"]*)(?=")/gi, (all, start: string, href: string) => {
      const url = toUrl(href.replaceAll('&amp;', '&'));
      return url ? start + url.replaceAll('&', '&amp;') : all;
    })
    // 連到檔案（zip、pdf…）的連結：滑鼠移上去時不要先下載
    .replace(/<a (?=[^>]*href="[^":]*\.[a-z0-9]{1,8}(?:[?#][^"]*)?")/gi, '<a data-astro-prefetch="false" ');

/** 專案說明：Markdown 先轉成 HTML，專案頁用 render() 顯示。其他欄位由 lib/data.ts 讀 */
const projects = defineCollection({
  loader: {
    name: 'projects-yaml',
    async load({ store, config, watcher, logger, renderMarkdown, generateDigest }) {
      const file = path.join(fileURLToPath(config.root), 'src/data/projects.yaml');
      const sync = async () => {
        const items: unknown = parse(await fs.readFile(file, 'utf8')) ?? [];
        store.clear();
        for (const p of Array.isArray(items) ? items : []) {
          // 欄位的錯誤由 lib/data.ts 說明
          const slug = typeof p?.slug === 'number' ? String(p.slug) : p?.slug;
          if (typeof slug !== 'string') continue;
          const description = typeof p.description === 'string' ? p.description : '';
          const folder = await folderOf(slug);
          // 小寫 → 真正的檔名
          const files = new Map((await fs.readdir(path.join(PROJECTS_DIR, folder), { recursive: true }).catch(() => [])).map((f) => [f.replaceAll('\\', '/').toLowerCase(), f]));
          const toUrl = (src: string) => {
            // 其他網站、站內絕對路徑、頁內連結不用改
            if (/^(?:[a-z][a-z0-9+.-]*:|[/#?]|$)/i.test(src)) return undefined;
            const whole = src.replace(/^\.\//, '');
            const find = (n: string) => files.get(n.toLowerCase()) ?? files.get(safeDecode(n).toLowerCase());
            // 先當成完整的檔名找（C#範例.zip）；找不到才把 manual.pdf#page=1、demo/?level=2 後面那段分開
            const tail = find(whole) ? '' : (/[?#].*$/.exec(whole)?.[0] ?? '');
            const target = whole.slice(0, whole.length - tail.length);
            // demo/ 這種資料夾：線上會打開裡面的 index.html，開發模式不會，所以寫完整
            const name = target.replace(/\/+$/, '');
            const slash = target === name ? '' : import.meta.env.DEV && find(`${name}/index.html`) ? '/index.html' : '/';
            const hit = find(name);
            if (!hit) logger.warn(`「${slug}」的說明用到 ${safeDecode(name)}，但 public/projects/${folder}/ 裡沒有這個檔案`);
            return `/projects/${encodePath(folder)}/${encodePath(hit ?? safeDecode(name))}${slash}${tail}`;
          };
          // 檔名裡的 %（50%折扣.png）不是網址編碼。Astro 解不開就會讓整個建置失敗，所以先跳脫
          // 程式碼先整段認出來、照原樣留著，裡面的 a[i](n%2) 不是連結
          const text = description.replace(/(```|~~~)[\s\S]*?\1|(`+)[\s\S]*?\2|(\]\(\s*)(<[^>\n]*>|(?:[^\s()<]|\([^\s()]*\))+)/g, (all: string, _fence: string, _tick: string, start?: string, url?: string) => (start && url && safeDecode(url) === url ? start + url.replaceAll('%', '%25') : all));
          const rendered = await renderMarkdown(text).catch((err: unknown) => {
            if (!(err instanceof URIError)) throw err;
            logger.warn(`「${slug}」的說明有解不開的網址（單獨的 % 要寫成 %25）`);
            return renderMarkdown(description.replaceAll('%', '%25'));
          });
          rendered.html = projectHtml(rendered.html, toUrl);
          store.set({ id: slug, data: {}, body: description, rendered, digest: generateDigest(`${folder} ${description}`) });
        }
      };
      await sync();
      watcher?.add(file);
      watcher?.on('change', (changed) => {
        if (path.resolve(changed) === file) sync().catch((err) => logger.error(`projects.yaml：${err.message}`));
      });
    },
  },
  schema: z.object({}),
});

export const collections = { blog, projects };
