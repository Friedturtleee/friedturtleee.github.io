// 讀取 src/data 底下的資料檔。元件一律從這裡 import，不要直接讀檔。
import { parse } from 'yaml';
import { z } from 'astro/zod';
import profileRaw from '../data/profile.yaml?raw';
import awardsRaw from '../data/awards.yaml?raw';
import projectsRaw from '../data/projects.yaml?raw';
import ratingsJson from '../data/ratings.json';
import solvesJson from '../data/solves.json';
import { mergeDays } from '../../scripts/solves-util.mjs';
import { JUDGES } from './activity';
import type { Award, AwardType, PlatformSolves, Profile, Project, RatingsData, SolvesData } from './types';

// ---- 檢查資料檔 ----
// 欄位漏寫或格式錯誤時讓建置失敗（網站維持上一版），不要把壞掉的內容放上網。
// 規則和後台一樣（admin/src/modules/site-content/sites.ts），改欄位時兩邊要一起改。

/** 手寫的 `date: 2026` 會被 YAML 讀成數字，先轉成文字 */
const text = z.preprocess((v) => (typeof v === 'number' ? String(v) : v), z.string('要是文字').min(1, '不能空白'));
const month = z.preprocess((v) => (typeof v === 'number' ? String(v) : v), z.string('要寫日期').regex(/^\d{4}(-(0[1-9]|1[0-2]))?$/, '格式要是 YYYY-MM 或 YYYY'));
const optional = <T extends z.ZodType>(t: T) => z.preprocess((v) => (v === '' || v === null ? undefined : v), t.optional());

const awardSchema = z
  .looseObject({
    title: text,
    result: text,
    date: month,
    level: z.enum(['international', 'national', 'regional', 'school'], '要是 international、national、regional 或 school'),
    type: optional(z.enum(['contest', 'project'], '要是 contest（競程）或 project（專案）')),
  })
  // 沒寫 type 就是漏了；只有以前的格式（有 highlight）例外，見下面的 awards
  .refine((a) => a.type || typeof a.highlight === 'boolean', { path: ['type'], message: '要是 contest（競程）或 project（專案）' });
const percent = z.number('要是 0 到 100 的數字').min(0, '要在 0 到 100 之間').max(100, '要在 0 到 100 之間');
const moduleSchema = z.discriminatedUnion(
  'type',
  [
    z.object({
      type: z.literal('code'),
      title: optional(text),
      files: z
        .array(
          z
            .object({
              name: text,
              lang: text,
              code: text,
              run: optional(text),
              info: optional(text),
              cases: z
                .array(
                  z.object({
                    name: text,
                    badge: text,
                    tone: z.enum(['good', 'warn', 'bad'], '只能是 good、warn 或 bad'),
                    info: optional(text),
                    text: optional(text),
                    marks: optional(z.array(z.object({ line: z.int('要是第幾行').min(1), text: optional(text) }))),
                    output: optional(z.record(z.string(), text)),
                  }),
                )
                .min(1, '至少要有一筆'),
            })
            .refine((f) => f.cases.every((c) => (c.marks ?? []).every((m) => m.line <= f.code.trimEnd().split('\n').length)), 'marks 的 line 超過程式碼的行數'),
        )
        .min(1, '至少要有一個檔案'),
    }),
    z.object({ type: z.literal('tour'), title: optional(text), image: text, points: z.array(z.object({ x: percent, y: percent, title: text, text, zoom: optional(z.number().min(1).max(5)) })).min(1, '至少要有一個點') }),
    z.object({ type: z.literal('compare'), title: optional(text), before: text, after: text, labels: optional(z.tuple([text, text])) }),
  ],
  '只能是 code、tour 或 compare',
);

const projectSchema = z.looseObject({
  name: text,
  slug: z.string('要寫資料夾名稱，例如 my-app').regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, '只能用小寫英文、數字和 -，例如 my-app').max(60, '最多 60 個字'),
  summary: text,
  date: optional(month),
  tags: optional(z.array(text, '要是清單，例如 [React, TypeScript]')),
  modules: optional(z.array(moduleSchema, '要是清單')),
});

function check(file: string, raw: string, schema: z.ZodType) {
  const items: unknown = parse(raw) ?? [];
  if (!Array.isArray(items)) throw new Error(`${file} 的內容不是清單`);
  // slug: 2048 會被 YAML 讀成數字，和其他文字欄位一樣可以不加引號
  for (const x of items) if (typeof x?.slug === 'number') x.slug = String(x.slug);
  const results = items.map((item) => schema.safeParse(item));
  const problems = results.flatMap((r, i) => {
    if (r.success) return [];
    const item: unknown = items[i];
    const name = (item as Record<string, unknown> | null)?.title ?? (item as Record<string, unknown> | null)?.name ?? '';
    return r.error.issues.map((e) => `  第 ${i + 1} 筆${name ? `「${name}」` : ''}的 ${e.path.join('.') || '內容'}：${e.message}`);
  });
  const slugs = items.map((x) => (x as { slug?: unknown } | null)?.slug);
  slugs.forEach((s, i) => {
    if (s !== undefined && slugs.indexOf(s) !== i) problems.push(`  第 ${i + 1} 筆的 slug：和第 ${slugs.indexOf(s) + 1} 筆重複（${s}）`);
  });
  if (problems.length > 0) throw new Error(`${file} 有欄位需要修正：\n${problems.join('\n')}`);
  // 回傳檢查過的資料：name: 2048 這種被 YAML 讀成數字的欄位，這裡已經是文字
  return results.map((r) => r.data);
}

export const profile = parse(profileRaw) as Profile;

/** 依日期由新到舊排序；同日期維持檔案裡的順序（sort 是穩定排序），沒填日期的排在最後。
    後台（admin/）用同一套規則，那裡可以拖曳調整同日期的順序。 */
function byDate<T extends { date?: unknown }>(items: T[]): (T & { date: string })[] {
  return items
    .map((x) => ({ ...x, date: x.date === null || x.date === undefined ? '' : String(x.date) }))
    .sort((a, b) => (a.date === b.date ? 0 : a.date < b.date ? 1 : -1));
}

/** 競程、專案的中文名稱 */
export const awardTypeLabel: Record<AwardType, string> = { contest: '競程', project: '專案' };

// 2026-12-26 以前的檔案沒有 type，只有 highlight（重點獎項，當時標的都是競程）：從後台還原舊版本時照這個換算
type RawAward = Omit<Award, 'type'> & { type?: AwardType; highlight?: unknown };
export const awards: Award[] = byDate(check('src/data/awards.yaml', awardsRaw, awardSchema) as RawAward[]).map(({ highlight, ...a }) => ({
  ...a,
  type: a.type ?? (highlight === true ? 'contest' : 'project'),
}));

export const projects = byDate(check('src/data/projects.yaml', projectsRaw, projectSchema) as Project[]);

export const ratings = ratingsJson as RatingsData;

/** 自己匯出的紀錄（要登入才看得到的 judge，例如 CSES）：src/data/imports/<judge>.json */
const importSchema = z.object({
  handle: z.string().optional(),
  days: z.record(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '日期要是 YYYY-MM-DD'), z.array(z.array(z.string()).min(2, '要有題號和題名').max(3))),
});
const imported = import.meta.glob('../data/imports/*.json', { eager: true, import: 'default' });

/** solves.json 是自動抓的，再加上自己匯出的；兩邊都有的題目留比較早的那一天 */
export const solves: SolvesData = { ...(solvesJson as unknown as SolvesData) };
for (const [file, json] of Object.entries(imported)) {
  const key = /([^/]+)\.json$/.exec(file)![1];
  const where = `src/data/imports/${key}.json`;
  if (!(key in JUDGES)) throw new Error(`${where}：檔名要是 ${Object.keys(JUDGES).join('、')} 其中一個`);
  const result = importSchema.safeParse(json);
  if (!result.success) throw new Error(`${where} 的內容有問題：${result.error.issues[0].path.join(' › ')} ${result.error.issues[0].message}`);
  const { handle = '', days } = result.data as PlatformSolves;
  solves[key] = { ...solves[key], handle: solves[key]?.handle ?? handle, days: mergeDays(solves[key]?.days ?? {}, days) as PlatformSolves['days'] };
}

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
