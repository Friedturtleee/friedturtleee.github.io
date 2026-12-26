// 建置完成後，把網站用到的程式寫進每一頁的 <head>：
//
// - <meta name="page-scripts">：整個網站的程式清單。Layout.astro 在頁面閒下來時先在背景載入，
//   換頁時才不用等下載，按鈕馬上有反應。清單也用來分辨版本：網站更新過就重新載入，不會新舊兩套程式一起跑
// - <link rel="modulepreload">：這一頁的程式還會再載入哪些檔案。瀏覽器要讀完上一層才知道有下一層，先寫出來就能一起下載
//
// 失敗時網站照常，只是換到新的一種頁面時按鈕會晚一點有反應。開發模式沒有這個步驟
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isOwnFile } from './own-files.mjs';

const META = '<meta name="page-scripts" content="">';

/** 一個檔案還會載入哪些檔案（只看同一個資料夾裡的靜態 import） */
export const importsOf = (code) => [...code.matchAll(/(?:\bfrom|\bimport)\s*["']\.\/([\w.-]+\.js)["']/g)].map((m) => m[1]);

/** 這些檔案和它們會載入的所有檔案，被用到的排前面 */
export function withImports(files, graph) {
  const done = new Set();
  const visit = (file, path = new Set()) => {
    if (done.has(file) || path.has(file) || !graph.has(file)) return;
    path.add(file);
    for (const f of graph.get(file)) visit(f, path);
    done.add(file);
  };
  for (const f of files) visit(f);
  return [...done];
}

export default function pageScripts() {
  return {
    name: 'page-scripts',
    hooks: {
      'astro:build:done': async ({ dir, logger }) => {
        try {
          const root = fileURLToPath(dir);
          const assets = path.join(root, '_astro');
          const graph = new Map();
          for (const f of (await fs.readdir(assets)).filter((f) => f.endsWith('.js'))) graph.set(f, importsOf(await fs.readFile(path.join(assets, f), 'utf8')));

          const pages = [];
          for (const f of (await fs.readdir(root, { recursive: true })).filter((f) => f.endsWith('.html') && isOwnFile(f)).sort()) {
            const html = await fs.readFile(path.join(root, f), 'utf8');
            if (!html.includes(META)) continue;
            pages.push({ f, html, scripts: [...html.matchAll(/<script type="module" src="\/_astro\/([\w.-]+\.js)">/g)].map((m) => m[1]) });
          }
          const url = (f) => `/_astro/${f}`;
          const all = withImports(pages.flatMap((p) => p.scripts), graph).map(url).join(' ');
          for (const { f, html, scripts } of pages) {
            const deps = withImports(scripts, graph).filter((s) => !scripts.includes(s));
            const links = deps.map((s) => `<link rel="modulepreload" href="${url(s)}" fetchpriority="low">`).join('');
            await fs.writeFile(path.join(root, f), html.replace(META, `<meta name="page-scripts" content="${all}">${links}`));
          }
          logger.info(`${pages.length} 頁，${all.split(' ').length} 個程式檔`);
        } catch (e) {
          logger.warn(`程式清單沒有寫進頁面，換頁時按鈕會晚一點才有反應：${e.message}`);
        }
      },
    },
  };
}
