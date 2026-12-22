// 功能模組：後台的每個功能（例如 Websites）都是一個模組。
// 新增功能 = 在 src/modules/ 加一個資料夾、實作 AdminModule、在 modules/index.ts 註冊，
// 再在 public/modules/<id>.js 寫它的介面（要匯出哪些函式見 public/app.js 開頭）。
// 側欄、總覽、搜尋都是從模組清單長出來的，不用改後台本身的程式。
import type { Router } from '../router';

export interface AdminModule {
  /** 網址與 API 用的 id，例如 site-content → /api/m/site-content/...、#/m/site-content */
  id: string;
  /** 側欄與標題顯示的名稱（英文，例如 Websites） */
  name: string;
  /** 側欄圖示：public/ui.js 的 ICONS 其中一個 */
  icon: string;
  /** 註冊 API 路由；router 已經掛在 /api/m/<id> 底下 */
  routes(router: Router): void;
  /** 介面需要顯示圖片的其他網站（加進 CSP 的 img-src），例如 https://friedturtleee.me */
  imageOrigins?: string[];
}
