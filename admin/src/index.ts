// admin.friedturtleee.me 入口
//
// 每個請求的順序：
//   1. /auth/*：Google 登入流程（auth.ts）；登入頁用的樣式、圖示、字型（PUBLIC_FILES）不需要登入
//   2. 驗證 session cookie（簽章、到期、email 白名單）→ 沒登入：頁面轉到 /auth/login、API 回 401
//   3. /api/*：會改資料的請求（POST/PUT/DELETE）再檢查 Origin、Sec-Fetch-Site、Content-Type、CSRF token
//   4. 其他路徑：回傳 public/ 的介面檔案
//   5. 所有回應加上安全標頭（CSP、禁止被嵌入、快取規則…）
import type { Env } from './env';
import { LOCAL_HOSTS, SESSION_TTL, authenticate, clearSessionCookie, csrfToken, handleAuthRoute, verifyCsrf, type User } from './auth';
import { Router } from './router';
import { HttpError, errorResponse, json, withSecurityHeaders } from './http';
import { MODULES } from './modules';

const router = new Router('/api');

router.get('/session', async ({ env, user }) => {
  if (!env.SESSION_SECRET) throw new HttpError(500, '後台還沒設定 SESSION_SECRET。');
  return json({
    email: user.email,
    dev: Boolean(user.dev),
    csrf: await csrfToken(user, env.SESSION_SECRET),
    canLogout: !user.dev,
    // 這次登入什麼時候到期（本機開發沒有期限）
    expiresAt: user.dev ? null : new Date((user.iat + SESSION_TTL) * 1000).toISOString(),
  });
});

// 登出：清掉 session cookie（要經過 CSRF 檢查，避免別的網站把你登出）
router.post('/logout', () => {
  const res = json({ ok: true });
  res.headers.append('set-cookie', clearSessionCookie());
  return res;
});

router.get('/modules', () => json({ modules: MODULES.map(({ id, name, icon }) => ({ id, name, icon })) }));

for (const m of MODULES) m.routes(router.scope(`/m/${m.id}`));

/** 登入頁（還沒登入）也要能讀的檔案：樣式、圖示、字型，都不含任何資料。只列確切路徑，不用前綴比對 */
const PUBLIC_FILES = new Set(['/auth.css', '/favicon.svg', '/gen/tokens.css', '/gen/noto-sans-tc.woff2', '/gen/jetbrains-mono.woff2']);

const IMAGE_ORIGINS = MODULES.flatMap((m) => m.imageOrigins ?? []);

const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** 防止別的網站偽造請求（CSRF）：來源、瀏覽器標頭、內容格式、token 全部都要對 */
const guardWrite = async (req: Request, env: Env, url: URL, user: User) => {
  const expectedOrigin = user.dev ? url.origin : env.ADMIN_ORIGIN;
  if (req.headers.get('origin') !== expectedOrigin) throw new HttpError(403, '請求來源不正確。');
  const site = req.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin') throw new HttpError(403, '請求來源不正確。');
  const type = req.headers.get('content-type') ?? '';
  if (!type.toLowerCase().startsWith('application/json')) throw new HttpError(415, '請求格式錯誤。');
  if (!env.SESSION_SECRET) throw new HttpError(500, '後台還沒設定 SESSION_SECRET。');
  if (!(await verifyCsrf(user, env.SESSION_SECRET, req.headers.get('x-csrf-token')))) {
    throw new HttpError(403, '登入狀態已更新，請重新整理頁面後再試一次。');
  }
};

const handle = async (req: Request, env: Env): Promise<Response> => {
  const url = new URL(req.url);

  // 一律用 HTTPS（本機除外）：http 的請求直接轉址，不處理任何內容
  if (url.protocol === 'http:' && !LOCAL_HOSTS.has(url.hostname)) {
    return new Response(null, { status: 301, headers: { location: `https://${url.host}${url.pathname}${url.search}` } });
  }

  const authRes = await handleAuthRoute(req, env, url);
  if (authRes) return authRes;

  if (PUBLIC_FILES.has(url.pathname) && (req.method === 'GET' || req.method === 'HEAD')) {
    return env.ASSETS.fetch(req);
  }

  const user = await authenticate(req, env);
  if (!user) {
    const isApi = url.pathname === '/api' || url.pathname.startsWith('/api/');
    if (isApi) return json({ error: '登入已過期，請重新登入（沒存的內容會幫你留著）。' }, 401);
    if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Unauthorized', { status: 401 });
    return new Response(null, { status: 302, headers: { location: '/auth/login' } });
  }

  if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
    try {
      const fetchSite = req.headers.get('sec-fetch-site');
      if (fetchSite && fetchSite !== 'same-origin') throw new HttpError(403, '請求來源不正確。');
      if (UNSAFE.has(req.method)) await guardWrite(req, env, url, user);
      const m = router.match(req.method, url.pathname);
      if (m === null) throw new HttpError(404, '找不到這個 API。');
      if (m === 'method-not-allowed') throw new HttpError(405, '不支援這個操作。');
      return await m.handler({ req, env, url, user, params: m.params });
    } catch (err) {
      return errorResponse(err);
    }
  }

  // 介面只需要讀取
  if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Method Not Allowed', { status: 405 });
  return env.ASSETS.fetch(req);
};

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const res = await handle(req, env);
    return withSecurityHeaders(res, new URL(req.url), IMAGE_ORIGINS);
  },
} satisfies ExportedHandler<Env>;
