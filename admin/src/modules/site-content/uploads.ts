// 圖片上傳：檢查內容、決定檔名。圖片在瀏覽器裡就先縮小並重新編碼（public/upload.js），這裡再檢查一次。
import { HttpError } from '../../http';

/** 原始大小上限（bytes）。瀏覽器端會壓到 1 MB 以下；免費方案的 Worker 每個請求只有約 10ms CPU，不要放太大 */
export const MAX_IMAGE_BYTES = 1_500_000;
/** 請求 JSON 的上限：base64 是原始大小的 4/3，再加一點欄位 */
export const MAX_UPLOAD_BODY = Math.ceil((MAX_IMAGE_BYTES * 4) / 3) + 2_000;

/** 找「不是 base64 的字元」比整串比對快很多（Worker 免費方案的 CPU 時間很少） */
const NOT_BASE64 = /[^A-Za-z0-9+/]/;

/**
 * 看檔案開頭判斷真正的格式，不相信瀏覽器說的類型或副檔名。
 * 只收點陣圖：SVG 可以夾帶程式碼，放上網站會變成 XSS，所以不收。
 */
const sniff = (b: Uint8Array): 'webp' | 'png' | 'jpg' | null => {
  const ascii = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'webp';
  if (b[0] === 0x89 && ascii(1, 4) === 'PNG' && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return 'png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  return null;
};

/** 檔名：使用者給的名稱只留 a-z0-9 和 -，後面加內容的雜湊（同一張圖不會重複，也不會蓋掉別張） */
const baseName = (given: unknown): string => {
  const s = typeof given === 'string' ? given.toLowerCase().replace(/\.[a-z0-9]+$/, '') : '';
  return s.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '') || 'image';
};

export const checkImage = async (name: unknown, data: unknown): Promise<{ fileName: string; base64: string }> => {
  if (typeof data !== 'string' || data.length === 0 || data.length % 4 !== 0) throw new HttpError(400, '圖片格式錯誤。');
  if ((data.length * 3) / 4 > MAX_IMAGE_BYTES + 2) throw new HttpError(413, '圖片太大。');
  if (NOT_BASE64.test(data.replace(/={1,2}$/, ''))) throw new HttpError(400, '圖片格式錯誤。');
  const head = Uint8Array.from(atob(data.slice(0, 32)), (c) => c.charCodeAt(0));
  const ext = sniff(head);
  if (!ext) throw new HttpError(400, '只能上傳 WebP、PNG 或 JPEG 圖片。');
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(data)));
  const hash = [...digest.subarray(0, 4)].map((x) => x.toString(16).padStart(2, '0')).join('');
  return { fileName: `${baseName(name)}-${hash}.${ext}`, base64: data };
};
