// 功能模組 System：後台本身的狀態（GitHub token、登入設定），只讀。
// 機密只回報「有沒有設定」，絕對不要把內容或片段放進回應。
import type { AdminModule } from '../types';
import { HttpError, json } from '../../http';
import { GitHub, type TokenInfo } from '../../lib/github';

export const system: AdminModule = {
  id: 'system',
  name: 'System',
  icon: 'settings',

  routes(r) {
    r.get('/status', async ({ env }) => {
      let github: (TokenInfo & { ok: true }) | { ok: false; error: string };
      try {
        github = { ok: true, ...(await GitHub.fromEnv(env).tokenInfo()) };
      } catch (err) {
        github = { ok: false, error: err instanceof HttpError ? err.message : '連不到 GitHub。' };
      }
      return json({
        github,
        login: {
          origin: env.ADMIN_ORIGIN,
          allowed: (env.ALLOWED_EMAILS ?? '').split(',').map((s) => s.trim()).filter(Boolean),
        },
        secrets: { GITHUB_TOKEN: Boolean(env.GITHUB_TOKEN), GOOGLE_CLIENT_SECRET: Boolean(env.GOOGLE_CLIENT_SECRET), SESSION_SECRET: Boolean(env.SESSION_SECRET) },
      });
    });
  },
};
