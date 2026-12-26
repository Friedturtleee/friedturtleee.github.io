// 專案的完整資料。文字在 src/data/projects.yaml；檔案直接放在 public/projects/<slug>/，不用另外登記：
//
//   cover.*               縮圖（沒有就用第一張圖）
//   其他圖片、mp4、webm   成果展示，照檔名順序；檔名有中文就當成說明（01-主畫面.png → 主畫面）
//   demo/index.html       可以直接玩的網頁作品，多一個 Demo 按鈕
//   其他檔案（zip、pdf…） 下載
import fs from 'node:fs/promises';
import path from 'node:path';
import { imageMetadata } from 'astro/assets/utils';
import { projects as entries } from './data';
import { encodePath, findName, folderOf, PROJECTS_DIR, safeDecode } from './project-files';
import type { CodeModule, CompareModule, Project, TourModule } from './types';

export interface Shot {
  kind: 'image' | 'video';
  url: string;
  /** 畫面上的說明；檔名看不出來時沒有 */
  caption?: string;
  /** 讀不到尺寸時（外部網址、影片）是 0 */
  width: number;
  height: number;
  /** 向量圖放大不會糊 */
  vector: boolean;
}

/** 圖片的比例和原始寬度，給 CSS 用：最多一個畫面高、點陣圖不放大。讀不出尺寸就不限制 */
export const sizeStyle = (s: Shot) => (s.width ? `--r:${(s.width / s.height).toFixed(4)}${s.vector ? '' : `;--w:${s.width}px`}` : undefined);

export interface Download {
  name: string;
  url: string;
  /** bytes */
  size: number;
}

/** 互動模塊，圖片已經換成網址和尺寸 */
export type ModuleInfo = { type: 'code'; module: CodeModule } | { type: 'tour'; module: TourModule; image: Shot } | { type: 'compare'; module: CompareModule; before: Shot; after: Shot };

export interface ProjectInfo extends Omit<Project, 'modules'> {
  /** 專案頁：/projects/<slug>/ */
  url: string;
  cover?: Shot;
  /** 成果展示：影片在前，不含縮圖和互動模塊用到的圖。有影片時縮圖只是影片的封面，所以拿來當縮圖的截圖還是會列出來（cover.* 除外） */
  shots: Shot[];
  downloads: Download[];
  modules: ModuleInfo[];
  /** 可以直接玩的網頁作品 */
  play?: string;
}

const ROOT = path.join(process.cwd(), 'public');
const IMAGE = /\.(?:png|jpe?g|webp|avif|gif|svg)$/i;
const VIDEO = /\.(?:mp4|webm)$/i;
/** 系統產生的檔案不列出來 */
const JUNK = /^(?:\..*|thumbs\.db|desktop\.ini)$/i;

const warned = new Set<string>();
const warn = (message: string) => {
  if (!warned.has(message)) console.warn(`[projects] ${message}`);
  warned.add(message);
};

/** 01-主畫面.png → 主畫面；screenshot-1.png 這種沒有意義的檔名不當說明 */
export function captionOf(name: string): string | undefined {
  const text = name
    .replace(/\.[^.]+$/, '')
    .replace(/^\d+[\s._-]*/, '')
    .replace(/_/g, ' ')
    .trim();
  return /[\u3400-\u9fff]/.test(text) ? text : undefined;
}

/** 整頁網頁截圖這種很長的圖：照比例縮小會變成一條看不清楚的細線，改成只露出最上面 */
export const isLong = (s: Shot) => s.width > 0 && s.width / s.height < 0.4;

/** 站內圖片讀出尺寸，畫面先留好位置；外部網址和讀不出來的是 0 */
async function imageShot(url: string, caption?: string): Promise<Shot> {
  const shot: Shot = { kind: 'image', url, caption, width: 0, height: 0, vector: /\.svg$/i.test(url) };
  if (!url.startsWith('/') || url.startsWith('//')) return shot;
  try {
    const { width, height } = await imageMetadata(new Uint8Array(await fs.readFile(path.join(ROOT, decodeURIComponent(url)))), url);
    return { ...shot, width, height };
  } catch {
    warn(`找不到圖片或讀不出尺寸：public${url}`);
    return shot;
  }
}

async function load(p: Project): Promise<ProjectInfo> {
  const url = `/projects/${p.slug}/`;
  const folder = await folderOf(p.slug);
  const dir = path.join(PROJECTS_DIR, folder);
  const link = (name: string) => `/projects/${encodePath(folder)}/${encodePath(name)}`;
  const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
  const names = entries
    .filter((e) => e.isFile() && !JUNK.test(e.name))
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b, 'zh-Hant', { numeric: true }));

  // 專案頁的網址就是這個資料夾：這裡有 index.html 的話，Astro 會用它取代整個專案頁。先停下來，線上維持原本的版本
  if (findName(names, 'index.html')) throw new Error(`public/projects/${folder}/index.html 會蓋掉專案頁。網頁作品請整個移到 public/projects/${folder}/demo/ 裡面`);

  const images = names.filter((n) => IMAGE.test(n));
  const isCover = (n: string) => /^cover\./i.test(n);
  const hasVideo = names.some((n) => VIDEO.test(n));
  const coverName = images.find(isCover) ?? images[0];
  // 站內的網址重新編碼，才能和資料夾裡的檔案比對
  const image = p.image && /^\/(?!\/)/.test(p.image) ? encodePath(safeDecode(p.image)) : p.image;
  const cover = image || (coverName && link(coverName));
  const coverFile = images.find((n) => link(n) === cover);
  const demo = findName(entries.filter((e) => e.isDirectory()).map((e) => e.name), 'demo');
  const start = demo && findName(await fs.readdir(path.join(dir, demo)), 'index.html');
  const play = start && (start === 'index.html' && !import.meta.env.DEV ? `${link(demo)}/` : `${link(demo)}/${start}`);

  const modules: ModuleInfo[] = [];
  for (const m of p.modules ?? []) {
    if (m.type === 'code') {
      modules.push({ type: 'code', module: m });
      continue;
    }
    // 圖片被改名或刪掉時只少這個模塊，網站照常更新
    const files = m.type === 'tour' ? [m.image] : [m.before, m.after];
    const found = files.map((f) => findName(names, f));
    if (found.some((f) => !f)) {
      warn(`「${p.slug}」的 ${m.type} 模塊用到 ${files.join('、')}，但 public/projects/${folder}/ 裡沒有，先不顯示`);
      continue;
    }
    const [a, b] = await Promise.all(found.map((f) => imageShot(link(f!), captionOf(f!))));
    modules.push(m.type === 'tour' ? { type: 'tour', module: m, image: a } : { type: 'compare', module: m, before: a, after: b });
  }
  const used = new Set(modules.flatMap((m) => (m.type === 'tour' ? [m.image.url] : m.type === 'compare' ? [m.before.url, m.after.url] : [])));

  return {
    ...p,
    modules,
    url,
    cover: cover ? await imageShot(cover, coverFile && captionOf(coverFile)) : undefined,
    shots: [
      ...names.filter((n) => VIDEO.test(n)).map((n): Shot => ({ kind: 'video', url: link(n), caption: captionOf(n), width: 0, height: 0, vector: false })),
      ...(await Promise.all(images.filter((n) => !isCover(n) && (hasVideo || n !== coverFile) && !used.has(link(n))).map((n) => imageShot(link(n), captionOf(n))))),
    ],
    downloads: await Promise.all(
      names
        .filter((n) => !IMAGE.test(n) && !VIDEO.test(n))
        .map(async (n) => ({ name: n, url: link(n), size: (await fs.stat(path.join(dir, n))).size })),
    ),
    play: play || undefined,
  };
}

let built: Promise<ProjectInfo[]> | undefined;
/** 所有專案，由新到舊。建置時只讀一次；開發時每次重讀，剛放進去的檔案重新整理就看得到 */
export const getProjects = () => (import.meta.env.DEV ? loadAll() : (built ??= loadAll()));

async function loadAll(): Promise<ProjectInfo[]> {
  const known = new Set(entries.map((p) => p.slug));
  for (const e of await fs.readdir(PROJECTS_DIR, { withFileTypes: true }).catch(() => [])) {
    if (e.isDirectory() && !known.has(e.name.toLowerCase())) warn(`public/projects/${e.name}/ 沒有對應的專案（projects.yaml 裡沒有 slug: ${e.name}），不會出現在專案頁`);
  }
  return Promise.all(entries.map(load));
}

/** 12_900_000 → "12.3 MB" */
export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let n = bytes / 1024;
  let i = 0;
  while (n >= 999.5 && i < units.length - 1) {
    n /= 1024;
    i++;
  }
  return `${n < 10 ? n.toFixed(1).replace(/\.0$/, '') : Math.round(n)} ${units[i]}`;
}
