// 回應、錯誤與安全標頭

/** 會直接轉成 HTTP 錯誤回應的例外；message 會顯示在介面上，所以用中文、不放內部細節 */
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export const json = (data: unknown, status = 200): Response =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });

export const errorResponse = (err: unknown): Response => {
  if (err instanceof HttpError) {
    return json({ error: err.message, details: err.details }, err.status);
  }
  console.error(err);
  return json({ error: '伺服器發生錯誤，請稍後再試。' }, 500);
};

/** imageOrigins：可以顯示圖片的其他網站（後台管理的那些網站自己）；blob: 給剛選好、還沒上線的圖片預覽 */
const csp = (imageOrigins: string[]) => [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  `img-src ${["'self'", 'data:', 'blob:', ...imageOrigins].join(' ')}`,
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

/**
 * 快取：API、頁面和登入流程一律 no-store。介面的 css／js 可以存，但每次都要先向後台確認（no-cache＋ETag，
 * 登出後就拿不到）；字型不含任何資料，存 7 天，不用每次重新下載 1.6 MB。
 */
const cacheControl = (res: Response, pathname: string): string => {
  if (res.status !== 200 && res.status !== 304) return 'no-store';
  if (/^\/gen\/[a-z0-9-]+\.woff2$/.test(pathname)) return 'public, max-age=604800';
  if (!pathname.startsWith('/api') && !pathname.startsWith('/auth/') && /\.(css|js|svg)$/.test(pathname)) return 'private, no-cache';
  return 'no-store';
};

/** 所有回應都加上安全標頭 */
export const withSecurityHeaders = (res: Response, url: URL, imageOrigins: string[] = []): Response => {
  const out = new Response(res.body, res);
  const h = out.headers;
  h.set('content-security-policy', csp(imageOrigins));
  h.set('x-content-type-options', 'nosniff');
  h.set('x-frame-options', 'DENY');
  h.set('referrer-policy', 'no-referrer');
  h.set('permissions-policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  h.set('cross-origin-opener-policy', 'same-origin');
  h.set('cross-origin-resource-policy', 'same-origin');
  h.set('cache-control', cacheControl(res, url.pathname));
  if (url.protocol === 'https:') h.set('strict-transport-security', 'max-age=31536000; includeSubDomains');
  return out;
};

/** 讀取 JSON 請求內容（限制大小，避免異常大的請求） */
export const readJson = async <T>(req: Request, maxBytes = 1_000_000): Promise<T> => {
  const declared = Number(req.headers.get('content-length') ?? '0');
  if (declared > maxBytes) throw new HttpError(413, '內容太大。');
  const text = await req.text();
  if (text.length > maxBytes) throw new HttpError(413, '內容太大。');
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new HttpError(400, '請求格式錯誤。');
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) throw new HttpError(400, '請求格式錯誤。');
  return data as T;
};
