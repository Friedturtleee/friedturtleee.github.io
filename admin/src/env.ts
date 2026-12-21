export interface Env {
  /** 靜態檔案（public/） */
  ASSETS: Fetcher;
  /** Google OAuth client ID（不是機密，寫在 wrangler.jsonc） */
  GOOGLE_CLIENT_ID: string;
  /** 允許登入的 Google 帳號，逗號分隔 */
  ALLOWED_EMAILS: string;
  /** 後台網址，例如 https://admin.friedturtleee.me；Google 回呼網址＝這個＋/auth/callback */
  ADMIN_ORIGIN: string;

  /** 機密：Google OAuth client secret */
  GOOGLE_CLIENT_SECRET?: string;
  /** 機密：簽 session cookie 與 CSRF token 用的隨機字串（至少 32 個字元）；換掉它＝所有人登出 */
  SESSION_SECRET?: string;
  /** 機密：GitHub fine-grained token（只給需要管理的 repo：Contents 讀寫、Actions 唯讀） */
  GITHUB_TOKEN?: string;

  /** 測試用：改成模擬的 GitHub API 位址（只接受本機網址） */
  GITHUB_API_BASE?: string;
  /** 測試用：改成模擬的 Google 登入位址（只接受本機網址） */
  GOOGLE_TEST_BASE?: string;
  /**
   * 只給本機開發（.dev.vars）：不經 Google 登入，直接當成這個 email。
   * 要同時符合：建置時 __DEV__ 是 true（只有 npm run dev）、網址是 localhost / 127.0.0.1。
   * 正式部署 __DEV__ 一律是 false，設了也不會有作用。
   */
  DEV_AUTH_EMAIL?: string;
}
