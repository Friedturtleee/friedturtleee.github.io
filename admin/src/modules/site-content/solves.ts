// 解題紀錄：自動抓的（solves.json，只讀）和自己匯出的（imports/<judge>.json，可以換掉）
import { HttpError } from '../../http';
import type { SolvesCollection } from './schema';

type Days = Record<string, string[][]>;
export interface SolveFile {
  handle: string;
  days: Days;
}

const DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const MAX_SOLVES = 5000;

/** 這個檔案有幾題、最早和最近的日期 */
export const summary = (f: SolveFile | null) => {
  const days = f ? Object.keys(f.days).filter((d) => f.days[d].length > 0).sort() : [];
  return { count: days.reduce((n, d) => n + f!.days[d].length, 0), first: days[0] ?? '', last: days.at(-1) ?? '' };
};

/** 讀 repo 裡的檔案；格式不對就當成沒有，不要讓整頁打不開 */
export const parseSolves = (v: unknown): SolveFile | null => {
  const f = v as Partial<SolveFile> | null;
  if (typeof f !== 'object' || f === null || typeof f.days !== 'object' || f.days === null) return null;
  const days = Object.fromEntries(Object.entries(f.days).filter(([, l]) => Array.isArray(l)));
  return { handle: typeof f.handle === 'string' ? f.handle : '', days };
};

/** 檢查要存的紀錄，規則和網站的 src/lib/data.ts（importSchema）一樣，再加上長度和重複的檢查 */
export const checkSolves = (raw: { handle?: unknown; days?: unknown }): SolveFile => {
  const fail = (m: string) => new HttpError(400, m);
  const handle = typeof raw.handle === 'string' ? raw.handle.trim() : '';
  if (handle.length > 60 || /[\s<>"']/.test(handle)) throw fail('帳號的格式不對。');
  if (typeof raw.days !== 'object' || raw.days === null || Array.isArray(raw.days)) throw fail('內容格式錯誤。');
  const seen = new Set<string>();
  const days: Days = {};
  // 台北比 UTC 早 8 小時，用明天當上限就不會擋到今天的
  const limit = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  for (const day of Object.keys(raw.days).sort()) {
    const list = (raw.days as Record<string, unknown>)[day];
    // 2026-02-31 會被 Date 當成 3 月 3 日，換算回來比對才知道
    if (!DAY.test(day) || new Date(day).toISOString().slice(0, 10) !== day || day > limit) throw fail(`日期「${day.slice(0, 20)}」不對。`);
    if (!Array.isArray(list)) throw fail('內容格式錯誤。');
    days[day] = list.map((s: unknown) => {
      if (!Array.isArray(s) || s.length < 2 || s.length > 3 || s.some((x) => typeof x !== 'string')) throw fail(`${day} 的內容格式錯誤。`);
      const [id, name, contest] = (s as string[]).map((x) => x.trim());
      // 題號和比賽編號會放進網址
      if (!/^[\w.-]{1,80}$/.test(id) || (contest !== undefined && !/^[\w.-]{1,80}$/.test(contest))) throw fail(`${day} 的題號不對。`);
      if (!name || name.length > 200) throw fail(`題目 ${id} 的名稱是空的或太長。`);
      if (seen.has(id)) throw fail(`題目 ${id} 出現兩次。`);
      seen.add(id);
      return contest === undefined ? [id, name] : [id, name, contest];
    });
    if (days[day].length === 0) delete days[day];
  }
  if (seen.size === 0) throw fail('裡面沒有任何題目。');
  if (seen.size > MAX_SOLVES) throw fail(`最多 ${MAX_SOLVES} 題。`);
  return { handle, days };
};

/** 一天一行，之後看修改紀錄比較清楚 */
export const writeSolves = (f: SolveFile): string =>
  `{\n "handle": ${JSON.stringify(f.handle)},\n "days": {\n${Object.entries(f.days)
    .map(([d, l]) => `  "${d}": ${JSON.stringify(l)}`)
    .join(',\n')}\n }\n}\n`;

/** 能匯入的 judge；其他的不能寫 */
export const importTarget = (col: SolvesCollection, id: string) => {
  const j = col.judges.find((x) => x.id === id && x.import);
  if (!j) throw new HttpError(404, '這個 judge 不能匯入。');
  return { judge: j, path: `${col.dir}/${j.id}.json` };
};
