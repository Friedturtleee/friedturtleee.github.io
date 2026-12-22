// 功能模組：後台的每個功能（例如「網站內容」）都是一個模組。
// 新增功能 = 在 src/modules/ 加一個資料夾、實作 AdminModule、在 modules/index.ts 註冊，
// 再在 public/modules/<id>.js 寫它的介面（export function mount(el, app)）。
import type { Router } from '../router';
import type { Env } from '../env';

export interface AdminModule {
  /** 網址與 API 用的 id，例如 site-content → /api/m/site-content/...、#/m/site-content */
  id: string;
  /** 顯示的名稱 */
  name: string;
  /** 總覽頁的一句話說明 */
  description: string;
  /** 註冊 API 路由；router 已經掛在 /api/m/<id> 底下 */
  routes(router: Router): void;
  /** 總覽頁顯示的摘要（選用） */
  summary?(env: Env): Promise<string[]> | string[];
  /** 介面需要顯示圖片的其他網站（加進 CSP 的 img-src），例如 https://friedturtleee.me */
  imageOrigins?: string[];
}
