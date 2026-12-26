// 讀寫 YAML／Markdown，盡量保留原檔的註解與格式
import { parseDocument, Document, isPair, isScalar, isSeq, visit, type Node, type Scalar } from 'yaml';
import { HttpError } from '../../http';
import type { Field } from './schema';

const TO_STRING = { lineWidth: 0 } as const;

const parse = (text: string, path: string) => {
  const doc = parseDocument(text);
  if (doc.errors.length > 0) throw new HttpError(422, `${path} 的 YAML 格式有錯，請先在 GitHub 上修正。`);
  return doc;
};

// ---------- 清單 ----------

export const readList = (text: string, path: string): Record<string, unknown>[] => {
  const v = parse(text, path).toJS();
  if (v === null || v === undefined) return [];
  if (!Array.isArray(v)) throw new HttpError(422, `${path} 的內容不是清單。`);
  return v.map((item) => (item && typeof item === 'object' && !Array.isArray(item) ? item : { value: item }));
};

/** 依日期由新到舊；同日期維持原本的先後，沒填日期的排最後（和網站 src/lib/data.ts 的 byDate 同一套規則） */
export const sortByDate = <T extends Record<string, unknown>>(items: T[], key: string): T[] => {
  const of = (x: T) => (x[key] === undefined || x[key] === null ? '' : String(x[key]));
  return [...items].sort((a, b) => (of(a) === of(b) ? 0 : of(a) < of(b) ? 1 : -1));
};

/** 比較內容用：不管欄位順序和文字結尾的空白。模塊的 output 照順序並排顯示，順序也算內容 */
const canonical = (v: unknown): string =>
  JSON.stringify(v, (k, x) => {
    if (typeof x === 'string') return x.replace(/\r\n/g, '\n').trimEnd();
    if (typeof x === 'object' && x !== null && !Array.isArray(x)) return k === 'output' ? Object.entries(x) : Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1)));
    return x;
  });

/** 換掉整個清單。保留檔案開頭的註解；內容沒有變的項目照原本的寫法（引號、欄位順序、裡面的註解），不重新排版 */
export const writeList = (text: string, items: Record<string, unknown>[], path: string): string => {
  const doc = parse(text, path);
  // 開頭的註解可能掛在文件、清單或第一個項目上（看有沒有空行），三個地方都收集
  const contents = doc.contents as { commentBefore?: string | null; items?: { commentBefore?: string | null }[] } | null;
  const top = [doc.commentBefore, contents?.commentBefore, isSeq(doc.contents) ? contents?.items?.[0]?.commentBefore : null]
    .filter(Boolean)
    .join('\n');
  // 有用到參照（*a）的檔案不能單獨搬動其中一筆，全部重寫
  let linked = false;
  visit(doc, { Alias: () => ((linked = true), visit.BREAK) });
  const before: unknown[] = isSeq(doc.contents) && !linked ? doc.contents.items : [];
  const kept = new Map<string, number[]>();
  before.forEach((n, i) => {
    const key = canonical((n as Node).toJS(doc));
    kept.set(key, [...(kept.get(key) ?? []), i]);
  });
  const from = items.map((it) => kept.get(canonical(it))?.shift());
  if (before.length > 0 && from.length === before.length && from.every((n, i) => n === i)) return text;
  const same = new Set<unknown>();
  doc.contents = doc.createNode(items) as typeof doc.contents;
  if (isSeq(doc.contents)) {
    const list: unknown[] = doc.contents.items;
    from.forEach((n, i) => {
      if (n === undefined) return;
      const node = before[n] as Node;
      if (n === 0) node.commentBefore = null; // 已經收在最上面了
      list[i] = node;
      same.add(node);
    });
    // 純文字陣列（例如 tags）用 [a, b] 的寫法，比較好讀
    for (const item of list) {
      if (item && typeof item === 'object' && 'items' in item && !same.has(item)) {
        for (const pair of (item as { items: { value: unknown }[] }).items) {
          const v = pair.value;
          if (isSeq(v) && v.items.every((x) => isScalar(x))) v.flow = true;
        }
      }
    }
  }
  doc.commentBefore = top || null;
  return doc.toString(TO_STRING);
};

// ---------- 物件 ----------

const keyPath = (key: string) => key.split('.');

/** omitMissing：檔案裡根本沒有的欄位不回傳（讀舊版本時用，才分得出「那時還沒有這個欄位」和「刻意留空」） */
export const readObject = (text: string, keys: string[], path: string, omitMissing = false): Record<string, unknown> => {
  const doc = parse(text, path);
  const out: Record<string, unknown> = {};
  for (const k of keys) {
    const v = doc.getIn(keyPath(k));
    if (v === undefined && omitMissing) continue;
    out[k] = v === null || v === undefined ? '' : v;
  }
  return out;
};

/** 只改指定的欄位：已有的值直接換掉（保留同一行的註解），沒有的欄位才新增 */
export const writeObject = (text: string, values: Record<string, unknown>, path: string): string => {
  const doc = parse(text, path);
  for (const [k, value] of Object.entries(values)) {
    const p = keyPath(k);
    const node = doc.getIn(p, true);
    if (isScalar(node)) {
      const s = node as Scalar;
      s.value = value;
      if (typeof value === 'string' && value.includes('\n')) s.type = 'BLOCK_LITERAL';
      else if (s.type === 'BLOCK_LITERAL' || s.type === 'BLOCK_FOLDED') s.type = undefined;
    } else if (value !== '') {
      // 上一層是空的（例如只寫了 `links:`）：先變成物件才放得進去
      for (let i = 1; i < p.length; i++) {
        const parent = doc.getIn(p.slice(0, i), true);
        if (parent === undefined || (isScalar(parent) && (parent as Scalar).value === null)) doc.setIn(p.slice(0, i), doc.createNode({}));
      }
      doc.setIn(p, value);
    }
  }
  return doc.toString(TO_STRING);
};

// ---------- Markdown（frontmatter ＋ 內文） ----------

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)([\s\S]*)$/;

export const readMarkdown = (text: string, path: string): { data: Record<string, unknown>; body: string } => {
  const m = FRONTMATTER.exec(text);
  if (!m) return { data: {}, body: text };
  const data = parse(m[1], path).toJS() ?? {};
  if (typeof data !== 'object' || Array.isArray(data)) throw new HttpError(422, `${path} 的 frontmatter 格式有錯。`);
  return { data, body: m[2].replace(/^\r?\n/, '') };
};

/** Astro 讀 frontmatter 時，沒加引號的 2026-12-21 會變成日期物件（這裡用的 yaml 預設不會） */
const readsAsDate = (s: string) => {
  // 只看整段文字是不是一個日期，不要 toJS()：「2026-12-21: *ABC*」會被當成參照（alias）而丟錯
  const node = parseDocument(s, { schema: 'core', customTags: ['timestamp'] }).contents;
  return isScalar(node) && node.value instanceof Date;
};

/** fields：欄位設定。標題、摘要、標籤剛好是一個日期時要加引號，不然網站會建置失敗；日期欄位照舊不加 */
export const writeMarkdown = (data: Record<string, unknown>, body: string, fields: Field[]): string => {
  const doc = new Document(data);
  const texts = new Set(fields.filter((f) => f.type !== 'date').map((f) => f.key));
  if (doc.contents && 'items' in doc.contents) {
    for (const pair of doc.contents.items) {
      if (!isPair(pair)) continue;
      if (isSeq(pair.value) && pair.value.items.every((x) => isScalar(x))) pair.value.flow = true;
      if (!isScalar(pair.key) || !texts.has(String(pair.key.value))) continue;
      visit(pair.value as Node, {
        Scalar(_, node) {
          if (typeof node.value === 'string' && /^\d{4}-\d/.test(node.value) && readsAsDate(node.value)) node.type = 'QUOTE_DOUBLE';
        },
      });
    }
  }
  const fm = doc.toString(TO_STRING);
  const content = body.replace(/\r\n/g, '\n').replace(/^\n+/, '').replace(/\s+$/, '');
  return `---\n${fm}---\n\n${content}\n`;
};
