// 依欄位設定檢查與整理資料（伺服器端一定要再檢查一次，不能只靠介面）
import type { Field } from './schema';
import { checkModules } from './modules';

export interface FieldError {
  path: string;
  message: string;
}

const MONTH = /^\d{4}(-(0[1-9]|1[0-2]))?$/;
const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const isUrl = (v: string): boolean => {
  if (v.startsWith('/') && !v.startsWith('//')) return !/\s/.test(v);
  try {
    const u = new URL(v);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
};

export const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const isEmpty = (v: unknown) => v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);

/** 檢查單一欄位；回傳整理後的值，或錯誤訊息 */
const checkField = (f: Field, raw: unknown): { value?: unknown; error?: string } => {
  if (f.type === 'boolean') {
    if (raw === undefined || raw === null || raw === '') return { value: Boolean(f.default ?? false) };
    if (typeof raw !== 'boolean') return { error: '要是 是／否' };
    return { value: raw };
  }

  if (f.type === 'tags') {
    if (raw === undefined || raw === null || raw === '') return { value: [] };
    if (!Array.isArray(raw)) return { error: '格式錯誤' };
    // 手寫的 [2026, React] 裡，2026 讀進來會是數字，先轉成文字（和下面的文字欄位、網站的 src/lib/data.ts 一樣）
    const texts = raw.map((t) => (typeof t === 'number' && Number.isFinite(t) ? String(t) : t));
    if (texts.some((t) => typeof t !== 'string')) return { error: '每個標籤都要是文字' };
    const tags = texts.map((t: string) => t.trim()).filter(Boolean);
    if (tags.length > 30) return { error: '最多 30 個' };
    if (tags.some((t) => t.length > 50)) return { error: '每個最多 50 個字' };
    if (f.required && tags.length === 0) return { error: '必填' };
    return { value: [...new Set(tags)] };
  }

  if (f.type === 'modules') return checkModules(raw);

  // 其他都是字串。YAML 裡手寫的 `date: 2026` 讀進來會是數字，先轉成文字
  if (raw === undefined || raw === null) raw = '';
  if (typeof raw === 'number' && Number.isFinite(raw)) raw = String(raw);
  if (typeof raw !== 'string') return { error: '要是文字' };
  const v = f.type === 'textarea' ? raw.replace(/\r\n/g, '\n').replace(/\s+$/, '') : raw.trim();
  if (v === '') return f.required ? { error: '必填' } : { value: '' };

  const max = f.max ?? (f.type === 'textarea' ? 20000 : 300);
  if (v.length > max) return { error: `最多 ${max} 個字` };

  switch (f.type) {
    case 'text':
      if (/[\r\n]/.test(v)) return { error: '不能換行' };
      return { value: v };
    case 'textarea':
      return { value: v };
    case 'slug':
      return SLUG.test(v) && v.length <= 60 ? { value: v } : { error: '只能用小寫英文、數字和 -，最多 60 個字' };
    case 'url':
    case 'image':
      return isUrl(v) ? { value: v } : { error: '要是 http(s):// 開頭的網址，或 / 開頭的站內路徑' };
    case 'email':
      return EMAIL.test(v) ? { value: v } : { error: 'Email 格式錯誤' };
    case 'month':
      return MONTH.test(v) ? { value: v } : { error: '格式要是 YYYY-MM 或 YYYY' };
    case 'date':
      return DATE.test(v) ? { value: v } : { error: '格式要是 YYYY-MM-DD' };
    case 'select':
      return f.options?.some((o) => o.value === v) ? { value: v } : { error: '不是可以選的值' };
  }
  return { error: '不支援的欄位' };
};

/**
 * 檢查一筆資料。
 * - mode 'item'（清單項目、文章 frontmatter）：選填且空白的欄位直接省略；不在設定裡的欄位原樣保留。
 * - mode 'object'（個人資料）：回傳每個欄位的值（空白就是空字串），由呼叫端寫回原檔。
 */
export const validateRecord = (
  fields: Field[],
  input: unknown,
  path: string,
  mode: 'item' | 'object',
): { value: Record<string, unknown>; errors: FieldError[] } => {
  const errors: FieldError[] = [];
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return { value: {}, errors: [{ path, message: '格式錯誤' }] };
  }
  const src = input as Record<string, unknown>;
  const out: Record<string, unknown> = {};

  for (const f of fields) {
    const raw = mode === 'object' ? src[f.key] : src[f.key];
    const r = checkField(f, raw);
    if (r.error) {
      errors.push({ path: `${path}.${f.key}`, message: `${f.label}：${r.error}` });
      continue;
    }
    if (mode === 'item' && f.type !== 'boolean' && isEmpty(r.value)) continue;
    out[f.key] = r.value;
  }

  if (mode === 'item') {
    // 設定裡沒有的欄位（例如手動加在 YAML 裡的）原樣保留
    const known = new Set(fields.map((f) => f.key));
    for (const [k, v] of Object.entries(src)) {
      if (known.has(k)) continue;
      // 不能保留的就明確報錯，不要默默丟掉使用者的內容
      if (k === '__proto__' || k.length > 100) {
        errors.push({ path: `${path}.${k.slice(0, 40)}`, message: `不支援的欄位名稱：${k.slice(0, 40)}` });
        continue;
      }
      if (JSON.stringify(v ?? null).length > 20000) {
        errors.push({ path: `${path}.${k}`, message: `${k}：內容太大` });
        continue;
      }
      out[k] = v;
    }
  }

  return { value: out, errors };
};

/** 清單裡的 slug 欄位不能重複：網站會用它當網址，重複時整個網站建置失敗 */
export const checkUnique = (fields: Field[], items: Record<string, unknown>[]): FieldError[] =>
  fields
    .filter((f) => f.type === 'slug')
    .flatMap((f) => {
      const seen = new Map<unknown, number>();
      return items.flatMap((it, i) => {
        const v = it[f.key];
        if (v === undefined) return [];
        const first = seen.get(v);
        if (first === undefined) {
          seen.set(v, i);
          return [];
        }
        return [{ path: `items[${i}].${f.key}`, message: `第 ${i + 1} 筆的${f.label}：和第 ${first + 1} 筆重複` }];
      });
    });
