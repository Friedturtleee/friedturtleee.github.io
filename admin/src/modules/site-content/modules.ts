// 專案頁的互動模塊（projects.yaml 的 modules）。規則和網站的 src/lib/data.ts（moduleSchema）一樣：
// 這裡放過、那裡不過的話，整個網站會建置失敗。改格式時兩邊要一起改。

type Rec = Record<string, unknown>;

class Bad extends Error {}
const MAX_JSON = 120_000;

const rec = (v: unknown, where: string): Rec => {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new Bad(`${where}：格式錯誤`);
  return v as Rec;
};
const list = (v: unknown, where: string, what: string, max: number): unknown[] => {
  if (!Array.isArray(v) || v.length === 0) throw new Bad(`${where}：至少要有一個${what}`);
  if (v.length > max) throw new Bad(`${where}：最多 ${max} 個${what}`);
  return v;
};
/** 必填的文字。手寫 YAML 的 name: 1 讀進來是數字 */
const text = (o: Rec, key: string, where: string, label: string, { max = 300, keep = false } = {}): string => {
  const raw = typeof o[key] === 'number' ? String(o[key]) : o[key];
  if (raw !== undefined && raw !== null && typeof raw !== 'string') throw new Bad(`${where}：${label}要是文字`);
  const v = keep ? String(raw ?? '').replace(/\r\n/g, '\n').trimEnd() : String(raw ?? '').trim();
  if (!v.trim()) throw new Bad(`${where}：${label}必填`);
  if (v.length > max) throw new Bad(`${where}：${label}最多 ${max} 個字`);
  return v;
};
/** 選填的文字；空白就整個拿掉 */
const optional = (o: Rec, key: string, where: string, label: string, opts?: { max?: number; keep?: boolean }) => {
  const empty = o[key] === undefined || o[key] === null || (typeof o[key] === 'string' && !(o[key] as string).trim());
  return empty ? {} : { [key]: text(o, key, where, label, opts) };
};
const number = (o: Rec, key: string, where: string, label: string, min: number, max: number): number => {
  const v = o[key];
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) throw new Bad(`${where}：${label}要在 ${min} 到 ${max} 之間`);
  return v;
};
/** 沒有列在規則裡的欄位照原樣留著 */
const rest = (o: Rec, known: string[]): Rec => Object.fromEntries(Object.entries(o).filter(([k]) => !known.includes(k) && k !== '__proto__'));

const codeFile = (raw: unknown, where: string): Rec => {
  const f = rec(raw, where);
  const lang = text(f, 'lang', where, '語言', { max: 30 });
  if (!/^[a-z0-9+#._-]+$/i.test(lang)) throw new Bad(`${where}：語言的寫法不對，例如 cpp、python`);
  const code = text(f, 'code', where, '程式碼', { max: 20_000, keep: true });
  const lines = code.split('\n').length;
  return {
    name: text(f, 'name', where, '檔名', { max: 80 }),
    lang,
    ...optional(f, 'info', where, '小字', { max: 80 }),
    ...optional(f, 'run', where, '按鈕文字', { max: 30 }),
    ...rest(f, ['name', 'lang', 'info', 'run', 'code', 'cases']),
    code: `${code}\n`,
    cases: list(f.cases, where, '結果', 30).map((r, i) => {
      const at = `${where}的第 ${i + 1} 個結果`;
      const c = rec(r, at);
      if (!['good', 'warn', 'bad'].includes(c.tone as string)) throw new Bad(`${at}：要選顏色`);
      const marks = Array.isArray(c.marks) ? c.marks : [];
      const output = c.output === undefined || c.output === null ? [] : Object.entries(rec(c.output, at));
      if (marks.length > 100 || output.length > 8) throw new Bad(`${at}：項目太多`);
      return {
        name: text(c, 'name', at, '名稱', { max: 80 }),
        badge: text(c, 'badge', at, '結果文字', { max: 80 }),
        tone: c.tone,
        ...optional(c, 'info', at, '小字', { max: 80 }),
        ...optional(c, 'text', at, '說明', { max: 1000 }),
        ...rest(c, ['name', 'badge', 'tone', 'info', 'text', 'marks', 'output']),
        ...(marks.length > 0 && {
          marks: marks.map((m) => {
            const mark = rec(m, at);
            const line = number(mark, 'line', at, '行號', 1, lines);
            if (!Number.isInteger(line)) throw new Bad(`${at}：行號要是整數`);
            return { line, ...optional(mark, 'text', at, '那一行的說明', { max: 200 }) };
          }),
        }),
        ...(output.length > 0 && {
          output: Object.fromEntries(
            output.map(([k, v]) => {
              if (!k.trim() || k.length > 60 || k === '__proto__') throw new Bad(`${at}：輸出的標題必填，最多 60 個字`);
              return [k, text({ v }, 'v', at, `「${k}」的內容`, { max: 5000, keep: true })];
            }),
          ),
        }),
      };
    }),
  };
};

const checkOne = (raw: unknown, i: number): Rec => {
  const where = `第 ${i + 1} 個模塊`;
  const m = rec(raw, where);
  const title = optional(m, 'title', where, '標題', { max: 100 });
  if (m.type === 'code') {
    return { type: 'code', ...title, ...rest(m, ['type', 'title', 'files']), files: list(m.files, where, '檔案', 12).map((f, n) => codeFile(f, `${where}的第 ${n + 1} 個檔案`)) };
  }
  if (m.type === 'tour') {
    return {
      type: 'tour',
      ...title,
      image: text(m, 'image', where, '圖片'),
      ...rest(m, ['type', 'title', 'image', 'points']),
      points: list(m.points, where, '點', 30).map((r, n) => {
        const at = `${where}的第 ${n + 1} 個點`;
        const p = rec(r, at);
        return {
          x: number(p, 'x', at, '左右位置', 0, 100),
          y: number(p, 'y', at, '上下位置', 0, 100),
          title: text(p, 'title', at, '標題', { max: 100 }),
          text: text(p, 'text', at, '說明', { max: 1000 }),
          ...(p.zoom !== undefined && p.zoom !== null && p.zoom !== '' && { zoom: number(p, 'zoom', at, '放大倍數', 1, 5) }),
          ...rest(p, ['x', 'y', 'title', 'text', 'zoom']),
        };
      }),
    };
  }
  if (m.type === 'compare') {
    const labels = m.labels === undefined || m.labels === null ? [] : (m.labels as unknown[]);
    if (!Array.isArray(labels)) throw new Bad(`${where}：兩邊的名稱格式錯誤`);
    const names = labels.map((l) => String(l ?? '').trim());
    if (names.some(Boolean) && (names.length !== 2 || !names.every(Boolean))) throw new Bad(`${where}：兩邊的名稱要一起填，或都留空`);
    return { type: 'compare', ...title, before: text(m, 'before', where, '左邊的圖片'), after: text(m, 'after', where, '右邊的圖片'), ...(names.some(Boolean) && { labels: names }), ...rest(m, ['type', 'title', 'before', 'after', 'labels']) };
  }
  throw new Bad(`${where}：種類只能是 code、tour 或 compare`);
};

export const checkModules = (raw: unknown): { value?: unknown; error?: string } => {
  if (raw === undefined || raw === null || raw === '') return { value: [] };
  if (!Array.isArray(raw)) return { error: '格式錯誤' };
  if (raw.length > 10) return { error: '最多 10 個' };
  try {
    const value = raw.map(checkOne);
    return JSON.stringify(value).length > MAX_JSON ? { error: '內容太多，請刪掉一些' } : { value };
  } catch (err) {
    if (err instanceof Bad) return { error: err.message };
    throw err;
  }
};
