// 專案資料夾裡實際有哪些檔案。Windows 不分大小寫，部署用的 Linux 和 GitHub Pages 會分：
// 自己電腦上看得到 Game/，線上的 /projects/game/ 卻找不到。所以網址一律用硬碟上真正的名稱來組。
import fs from 'node:fs/promises';
import path from 'node:path';

export const PROJECTS_DIR = path.join(process.cwd(), 'public', 'projects');

/** 解不開的 %（檔名裡真的有 %）就照原樣 */
export const safeDecode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

/** 每一段各自編碼：中文、空白、#、% 都能用 */
export const encodePath = (p: string) => p.split(/[\\/]/).map(encodeURIComponent).join('/');

/** 完全相同的優先，其次是只差大小寫的 */
export const findName = (names: string[], want: string) => names.find((n) => n === want) ?? names.find((n) => n.toLowerCase() === want.toLowerCase());

/** public/projects/ 底下 slug 的資料夾真正的名稱；沒有這個資料夾就是 slug 本身 */
export async function folderOf(slug: string) {
  const dirs = (await fs.readdir(PROJECTS_DIR, { withFileTypes: true }).catch(() => [])).filter((e) => e.isDirectory()).map((e) => e.name);
  return findName(dirs, slug) ?? slug;
}
