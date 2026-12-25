// 登入：後台自己處理 Google 登入（OpenID Connect），不需要 Cloudflare Zero Trust。
//
// 流程：
//   1. /auth/login：產生 state、nonce、PKCE，放進短效的簽章 cookie，再轉到 Google
//   2. Google 登入後回到 /auth/callback：核對 state → 用 code＋client secret＋PKCE 向 Google 換 ID token
//      → 驗 ID token 的簽章、issuer、audience、到期、nonce、email 已驗證、email 在白名單
//   3. 發 session cookie（HMAC 簽章、HttpOnly、Secure、SameSite=Lax、__Host- 前綴、12 小時到期）
//   之後每個請求都驗 session cookie，並再檢查一次 email 白名單。
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';
import type { Env } from './env';

export interface User {
  email: string;
  /** Google 帳號的固定 ID */
  sub: string;
  /** 這次登入的時間（秒）；CSRF token 綁在這次登入上 */
  iat: number;
  /** 本機開發 */
  dev?: boolean;
}

export const SESSION_COOKIE = '__Host-admin_session';
const OAUTH_COOKIE = '__Host-admin_oauth';
export const SESSION_TTL = 12 * 60 * 60; // 秒
const OAUTH_TTL = 10 * 60;

export const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

export const isLocalHttp = (base: string): boolean => {
  try {
    const u = new URL(base);
    return u.protocol === 'http:' && LOCAL_HOSTS.has(u.hostname);
  } catch {
    return false;
  }
};

const allowedEmails = (env: Env): string[] =>
  (env.ALLOWED_EMAILS ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

// ---------------- 小工具 ----------------

const enc = new TextEncoder();

const b64url = (bytes: ArrayBuffer | Uint8Array): string => {
  let s = '';
  for (const b of bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const b64urlText = (text: string) => b64url(enc.encode(text));

const fromB64urlText = (s: string): string => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
};

const randomToken = (bytes = 32) => b64url(crypto.getRandomValues(new Uint8Array(bytes)));

const hmac = async (secret: string, data: string): Promise<string> => {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(await crypto.subtle.sign('HMAC', key, enc.encode(data)));
};

/** 固定時間比較，避免從回應時間猜出內容 */
const safeEqual = (a: string, b: string): boolean => {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
};

const now = () => Math.floor(Date.now() / 1000);

/** 簽章過的 cookie 內容：base64url(JSON).HMAC(purpose|base64url(JSON)) */
const sign = async (secret: string, purpose: string, payload: Record<string, unknown>): Promise<string> => {
  const body = b64urlText(JSON.stringify(payload));
  return `${body}.${await hmac(secret, `${purpose}|${body}`)}`;
};

const unsign = async (secret: string, purpose: string, value: string | null): Promise<Record<string, unknown> | null> => {
  if (!value || value.length > 4096) return null;
  const dot = value.indexOf('.');
  if (dot <= 0) return null;
  const body = value.slice(0, dot);
  const sig = value.slice(dot + 1);
  if (!safeEqual(await hmac(secret, `${purpose}|${body}`), sig)) return null;
  try {
    const data = JSON.parse(fromB64urlText(body));
    if (typeof data !== 'object' || data === null || typeof data.exp !== 'number' || data.exp <= now()) return null;
    return data;
  } catch {
    return null;
  }
};

/** 同名的 cookie 可能有好幾個（例如被別的子網域塞了一個），全部拿出來，用第一個驗證得過的 */
const getCookies = (req: Request, name: string): string[] => {
  const out: string[] = [];
  for (const part of (req.headers.get('cookie') ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) out.push(part.slice(i + 1).trim());
    if (out.length >= 5) break;
  }
  return out;
};

const unsignFirst = async (secret: string, purpose: string, values: string[]) => {
  for (const v of values) {
    const data = await unsign(secret, purpose, v);
    if (data) return data;
  }
  return null;
};

/** 登入紀錄：寫進 Workers Logs（wrangler.jsonc 的 observability），在 Cloudflare 後台可以查 */
const logLogin = (req: Request, result: string, extra: Record<string, unknown> = {}) =>
  console.log(JSON.stringify({ event: 'admin-login', result, ip: req.headers.get('cf-connecting-ip'), country: req.headers.get('cf-ipcountry'), ...extra }));

const cookie = (name: string, value: string, maxAge: number) =>
  `${name}=${value}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`;

export const clearSessionCookie = () => cookie(SESSION_COOKIE, '', 0);

// ---------------- Google ----------------

interface GoogleEndpoints {
  authorize: string;
  token: string;
  jwks: string;
  issuers: string[];
}

/** 正式環境一律用 Google；GOOGLE_TEST_BASE 只接受本機網址（測試用的假 Google） */
const googleEndpoints = (env: Env): GoogleEndpoints => {
  const base = env.GOOGLE_TEST_BASE?.replace(/\/+$/, '');
  if (base && isLocalHttp(base)) {
    return { authorize: `${base}/o/oauth2/v2/auth`, token: `${base}/token`, jwks: `${base}/oauth2/v3/certs`, issuers: [base] };
  }
  return {
    authorize: 'https://accounts.google.com/o/oauth2/v2/auth',
    token: 'https://oauth2.googleapis.com/token',
    jwks: 'https://www.googleapis.com/oauth2/v3/certs',
    issuers: ['https://accounts.google.com', 'accounts.google.com'],
  };
};

const jwksCache = new Map<string, JWTVerifyGetKey>();
const jwksFor = (url: string) => {
  let j = jwksCache.get(url);
  if (!j) {
    j = createRemoteJWKSet(new URL(url));
    jwksCache.set(url, j);
  }
  return j;
};

/** 本機開發時（npm run dev）用實際網址，其他情況一律用 ADMIN_ORIGIN */
const originFor = (url: URL, env: Env) => (__DEV__ && LOCAL_HOSTS.has(url.hostname) ? url.origin : env.ADMIN_ORIGIN);

const configError = (env: Env): string | null => {
  if (!env.GOOGLE_CLIENT_ID || env.GOOGLE_CLIENT_ID.startsWith('REPLACE-ME')) return '後台還沒設定 GOOGLE_CLIENT_ID（wrangler.jsonc）。';
  if (!env.GOOGLE_CLIENT_SECRET) return '後台還沒設定 GOOGLE_CLIENT_SECRET（wrangler secret put）。';
  if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 32) return '後台還沒設定 SESSION_SECRET，或長度太短（wrangler secret put）。';
  if (!allowedEmails(env).length) return '後台還沒設定 ALLOWED_EMAILS。';
  return null;
};

// ---------------- 驗證每個請求 ----------------

export const authenticate = async (req: Request, env: Env): Promise<User | null> => {
  const url = new URL(req.url);

  // 本機開發捷徑：三個條件都要成立
  //   1. __DEV__：只有 npm run dev 建置的版本是 true，正式部署一律是 false
  //   2. 有設定 DEV_AUTH_EMAIL（只放在 .dev.vars，不會被部署）
  //   3. 網址是 localhost（npm run dev 用 --infer-origin-from-routes=false 保留真實網址，
  //      所以別的網站用 DNS rebinding 送來的請求 Host 不是 localhost，會被擋下）
  if (__DEV__ && env.DEV_AUTH_EMAIL && LOCAL_HOSTS.has(url.hostname)) {
    return { email: env.DEV_AUTH_EMAIL.toLowerCase(), sub: 'dev', iat: 0, dev: true };
  }

  if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 32) return null;
  const s = await unsignFirst(env.SESSION_SECRET, 'session', getCookies(req, SESSION_COOKIE));
  if (!s || typeof s.email !== 'string' || typeof s.sub !== 'string' || typeof s.iat !== 'number') return null;
  // 白名單每次都重新檢查：從 ALLOWED_EMAILS 移除的帳號立刻失效
  if (!allowedEmails(env).includes(s.email)) return null;
  return { email: s.email, sub: s.sub, iat: s.iat };
};

// ---------------- 登入流程頁面 ----------------

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** 登入相關的小頁面（只用 /auth.css，沒有 inline 樣式或程式，符合 CSP） */
export const authPage = (status: number, title: string, message: string, action?: { href: string; label: string }, headers: Record<string, string> = {}) =>
  new Response(
    `<!doctype html><html lang="zh-Hant" data-theme="dark"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>${escapeHtml(title)} · Admin</title><link rel="icon" href="/favicon.svg?v=2" type="image/svg+xml"><link rel="stylesheet" href="/gen/tokens.css"><link rel="stylesheet" href="/auth.css"></head><body><main class="auth"><img class="auth-turtle" src="/favicon.svg?v=2" width="44" height="44" alt=""><h1>${escapeHtml(title)}</h1><p>${escapeHtml(message)}</p>${action ? `<a class="auth-btn" href="${escapeHtml(action.href)}">${escapeHtml(action.label)}</a>` : ''}</main></body></html>`,
    { status, headers: { 'content-type': 'text/html; charset=utf-8', ...headers } },
  );

const redirect = (location: string, status = 302, setCookies: string[] = []) => {
  const headers = new Headers({ location });
  for (const c of setCookies) headers.append('set-cookie', c);
  return new Response(null, { status, headers });
};

const LOGIN_AGAIN = { href: '/auth/login', label: '重新登入' };

/** /auth/* 的路由；不是登入相關的路徑回傳 null */
export const handleAuthRoute = async (req: Request, env: Env, url: URL): Promise<Response | null> => {
  if (!url.pathname.startsWith('/auth/')) return null;
  if (req.method !== 'GET') return new Response('Method Not Allowed', { status: 405 });

  if (url.pathname === '/auth/logged-out') {
    return authPage(200, 'Signed out', '你已經登出後台。', { href: '/auth/login', label: '重新登入' });
  }

  const problem = configError(env);
  if (problem && (url.pathname === '/auth/login' || url.pathname === '/auth/callback')) {
    return authPage(500, 'Setup incomplete', `後台設定未完成：${problem}`);
  }

  if (url.pathname === '/auth/login') {
    const ep = googleEndpoints(env);
    const state = randomToken();
    const nonce = randomToken();
    const verifier = randomToken(48);
    const challenge = b64url(await crypto.subtle.digest('SHA-256', enc.encode(verifier)));
    const flow = await sign(env.SESSION_SECRET!, 'oauth', { state, nonce, verifier, exp: now() + OAUTH_TTL });
    const params = new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      redirect_uri: `${originFor(url, env)}/auth/callback`,
      response_type: 'code',
      scope: 'openid email',
      state,
      nonce,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      prompt: 'select_account',
      login_hint: allowedEmails(env)[0],
    });
    return redirect(`${ep.authorize}?${params}`, 302, [cookie(OAUTH_COOKIE, flow, OAUTH_TTL)]);
  }

  if (url.pathname === '/auth/callback') {
    const clearFlow = cookie(OAUTH_COOKIE, '', 0);
    const fail = (status: number, message: string, reason = message, extra: Record<string, unknown> = {}) => {
      logLogin(req, 'failed', { reason, ...extra });
      return authPage(status, 'Sign-in failed', `登入失敗：${message}`, LOGIN_AGAIN, { 'set-cookie': clearFlow });
    };

    if (url.searchParams.get('error')) return fail(403, 'Google 登入被取消或沒有完成。', 'google-error');
    const code = url.searchParams.get('code');
    const state = url.searchParams.get('state');
    const flow = await unsignFirst(env.SESSION_SECRET!, 'oauth', getCookies(req, OAUTH_COOKIE));
    if (!code || !state || !flow || typeof flow.state !== 'string' || !safeEqual(flow.state, state)) {
      return fail(400, '登入流程已過期或無效，請重新登入。', 'bad-state');
    }

    const ep = googleEndpoints(env);
    let idToken: unknown;
    try {
      const res = await fetch(ep.token, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
        body: new URLSearchParams({
          code,
          client_id: env.GOOGLE_CLIENT_ID,
          client_secret: env.GOOGLE_CLIENT_SECRET!,
          redirect_uri: `${originFor(url, env)}/auth/callback`,
          grant_type: 'authorization_code',
          code_verifier: String(flow.verifier),
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) {
        console.error('Google token exchange failed', res.status, (await res.text()).slice(0, 300));
        return fail(502, '向 Google 換取登入憑證失敗，請重新登入。');
      }
      idToken = ((await res.json()) as { id_token?: unknown }).id_token;
    } catch (err) {
      console.error('Google token exchange error', err);
      return fail(502, '連不到 Google，請稍後再試。');
    }
    if (typeof idToken !== 'string') return fail(502, 'Google 沒有回傳登入憑證，請重新登入。');

    let payload: Record<string, unknown>;
    try {
      ({ payload } = await jwtVerify(idToken, jwksFor(ep.jwks), {
        issuer: ep.issuers,
        audience: env.GOOGLE_CLIENT_ID,
        algorithms: ['RS256'],
        requiredClaims: ['exp', 'iat', 'sub', 'email', 'nonce'],
        maxTokenAge: '10m',
        clockTolerance: 30,
      }));
    } catch (err) {
      console.error('ID token verification failed', err);
      return fail(403, '登入憑證驗證失敗，請重新登入。');
    }
    if (typeof flow.nonce !== 'string' || payload.nonce !== flow.nonce) return fail(403, '登入憑證驗證失敗，請重新登入。', 'bad-nonce');
    if (payload.azp !== undefined && payload.azp !== env.GOOGLE_CLIENT_ID) return fail(403, '登入憑證驗證失敗，請重新登入。', 'bad-azp');
    if (payload.email_verified !== true) return fail(403, '這個 Google 帳號的 email 還沒有驗證。', 'email-not-verified');
    const email = String(payload.email).toLowerCase();
    if (!allowedEmails(env).includes(email)) {
      return fail(403, `${email} 沒有權限使用這個後台。請改用允許的 Google 帳號登入。`, 'not-allowed', { email });
    }

    logLogin(req, 'ok', { email });
    const t = now();
    const session = await sign(env.SESSION_SECRET!, 'session', { email, sub: String(payload.sub), iat: t, exp: t + SESSION_TTL });
    return redirect('/', 303, [cookie(SESSION_COOKIE, session, SESSION_TTL), clearFlow]);
  }

  return new Response('Not Found', { status: 404 });
};

// ---------------- CSRF ----------------
// token = HMAC(SESSION_SECRET, csrf|email|sub|iat)，綁在這次登入上（每次登入都不一樣）。
// 介面從 GET /api/session 拿到後，每個寫入請求都要放在 X-CSRF-Token 標頭。

export const csrfToken = (user: User, secret: string): Promise<string> => hmac(secret, `csrf|${user.email}|${user.sub}|${user.iat}`);

export const verifyCsrf = async (user: User, secret: string, given: string | null): Promise<boolean> => {
  if (!given) return false;
  return safeEqual(await csrfToken(user, secret), given);
};
