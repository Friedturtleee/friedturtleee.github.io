// 內容集合：部落格文章放在 src/content/blog/，一篇一個 .md 檔
import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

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

export const collections = { blog };
