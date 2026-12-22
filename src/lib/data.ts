// 讀取 src/data 底下的資料檔。元件一律從這裡 import，不要直接讀檔。
import { parse } from 'yaml';
import { z } from 'astro/zod';
import profileRaw from '../data/profile.yaml?raw';
import awardsRaw from '../data/awards.yaml?raw';
import projectsRaw from '../data/projects.yaml?raw';
import ratingsJson from '../data/ratings.json';
import solvesJson from '../data/solves.json';
import type { Award, Profile, Project, RatingsData, SolvesData } from './types';

// ---- 檢查資料檔 ----
// 欄位漏寫或格式錯誤時讓建置失敗（網站維持上一版），不要把壞掉的內容放上網。
// 規則和後台一樣（admin/src/modules/site-content/sites.ts），改欄位時兩邊要一起改。

/** 手寫的 `date: 2026` 會被 YAML 讀成數字，先轉成文字 */
const text = z.preprocess((v) => (typeof v === 'number' ? String(v) : v), z.string('要是文字').min(1, '不能空白'));
const month = z.preprocess((v) => (typeof v === 'number' ? String(v) : v), z.string('要寫日期').regex(/^\d{4}(-(0[1-9]|1[0-2]))?$/, '格式要是 YYYY-MM 或 YYYY'));
const optional = <T extends z.ZodType>(t: T) => z.preprocess((v) => (v === '' || v === null ? undefined : v), t.optional());

const awardSchema = z.looseObject({
  title: text,
  result: text,
  date: month,
  level: z.enum(['international', 'national', 'regional', 'school'], '要是 international、national、regional 或 school'),
  highlight: optional(z.boolean('要是 true 或 false')),
});
const projectSchema = z.looseObject({
  name: text,
  summary: text,
  date: optional(month),
  tags: optional(z.array(text, '要是清單，例如 [React, TypeScript]')),
});

function check(file: string, raw: string, schema: z.ZodType) {
  const items: unknown = parse(raw) ?? [];
  if (!Array.isArray(items)) throw new Error(`${file} 的內容不是清單`);
  const problems = items.flatMap((item, i) => {
    const r = schema.safeParse(item);
    if (r.success) return [];
    const name = (item as Record<string, unknown> | null)?.title ?? (item as Record<string, unknown> | null)?.name ?? '';
    return r.error.issues.map((e) => `  第 ${i + 1} 筆${name ? `「${name}」` : ''}的 ${e.path.join('.') || '內容'}：${e.message}`);
  });
  if (problems.length > 0) throw new Error(`${file} 有欄位需要修正：\n${problems.join('\n')}`);
  return items;
}

export const profile = parse(profileRaw) as Profile;

/** 依日期由新到舊排序；同日期維持檔案裡的順序（sort 是穩定排序），沒填日期的排在最後。
    後台（admin/）用同一套規則，那裡可以拖曳調整同日期的順序。 */
function byDate<T extends { date?: unknown }>(items: T[]): (T & { date: string })[] {
  return items
    .map((x) => ({ ...x, date: x.date === null || x.date === undefined ? '' : String(x.date) }))
    .sort((a, b) => (a.date === b.date ? 0 : a.date < b.date ? 1 : -1));
}

export const awards = byDate(check('src/data/awards.yaml', awardsRaw, awardSchema) as Award[]);

export const projects = byDate(check('src/data/projects.yaml', projectsRaw, projectSchema) as Project[]);

export const ratings = ratingsJson as RatingsData;

export const solves = solvesJson as unknown as SolvesData;

/** "2025-12" → "2025 年 12 月"；"2025" → "2025 年" */
export function formatYearMonth(date: string): string {
  const [y, m] = date.split('-');
  return m ? `${y} 年 ${Number(m)} 月` : `${y} 年`;
}

/** ISO → "2025/12/21"（台北時間） */
export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat('zh-TW', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(iso));
}
