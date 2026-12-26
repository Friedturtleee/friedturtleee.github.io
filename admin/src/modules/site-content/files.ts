// 每一筆自己的資料夾（專案的 public/projects/<slug>/）：可以放哪些檔案、存檔時要改哪些路徑。
//
// 流程：瀏覽器先把每個檔案傳成 GitHub 的 blob（只是暫存內容，還不在 repo 裡），按「儲存」時才和 YAML 一起變成一個 commit。
// 能寫到哪裡、能用什麼檔名，都在這裡（存檔時）決定；上傳那一步不決定路徑，所以傳了什麼都不會直接出現在網站上。
import { HttpError } from '../../http';
import type { TreeFile } from '../../lib/github';
import { SLUG } from './validate';

/** 單一檔案上限（bytes）。Cloudflare 的請求上限是 100 MB，而 base64 會變成 4/3 倍 */
export const MAX_FILE_BYTES = 50_000_000;
export const BLOB_PREFIX = '{"encoding":"base64","content":"';
export const MAX_BLOB_BODY = Math.ceil((MAX_FILE_BYTES * 4) / 3) + 100;
/** 一次存檔最多動幾個檔案 */
const MAX_CHANGES = 1000;

/** 放在最上層的檔案：圖片、影片、給人下載的檔案。只列看得懂的，其他的請使用者壓成 zip */
const TOP = new Set(
  ('png jpg jpeg webp gif avif mp4 webm ' +
    'zip 7z rar gz tgz tar xz pdf txt md csv json yaml yml epub doc docx ppt pptx xls xlsx odt ods odp ' +
    'exe msi msix apk aab ipa dmg pkg deb rpm appimage jar vsix crx xpi whl iso bin hex uf2 ' +
    'mp3 wav ogg flac m4a mid ttf otf woff woff2 stl obj step 3mf glb gltf blend psd ai fig sketch ' +
    'c cc cpp h hpp cs java kt py ipynb rs go rb php swift lua sh bat ps1 sql ino tex').split(' '),
);
/** 會被瀏覽器當成網頁執行的檔案，只能放在 demo/ 裡（那裡本來就是給人玩的網頁作品） */
const ACTIVE = new Set('html htm xhtml xht shtml svg svgz xml xsl xslt mht mhtml js mjs css'.split(' '));
const DEMO = new Set([...TOP, ...ACTIVE, ...'ico cur map wasm webmanifest manifest appcache vtt srt atlas fnt pck data mem unityweb br ktx ktx2 basis hdr exr dds tga bmp tif tiff opus aac flv mov m4v frag vert glsl wgsl tmx tsx ts jsx scss less license rtf plist dat pak nes gb gba swf ply fbx dae mtl usdz geojson topojson topology parquet arrow npy onnx tflite safetensors'.split(' ')]);

/** 介面先擋一次用的，最後還是以 badPath() 為準 */
export const RULES = { top: [...TOP], active: [...ACTIVE], demo: [...DEMO] };

export const extOf = (name: string) => /\.([^./]+)$/.exec(name)?.[1].toLowerCase() ?? '';

/** 一段名稱（資料夾或檔名）不能用時的原因 */
const badSegment = (s: string): string | null => {
  if (!s) return '名稱是空的';
  // Linux 的檔名最長 255 bytes（中文一個字 3 bytes），超過的話 GitHub Actions 抓不下 repo，網站就不能更新了
  if (s.length > 120 || new TextEncoder().encode(s).length > 240) return '檔名太長，中文最多大約 80 個字';
  if (/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff\ufffd]/.test(s)) return '名稱裡有看不見的字元';
  if (/[\\/:*?"<>|]/.test(s)) return '名稱不能有 \\ / : * ? " < > |';
  if (s.startsWith('.')) return '不能放 . 開頭的檔案';
  if (/[. ]$/.test(s) || s.startsWith(' ')) return '名稱的頭尾不能是空格或句點';
  // Windows 不能用的名稱：repo 抓到電腦上會失敗
  if (/^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(s)) return '這個名稱在 Windows 上不能用';
  return null;
};

/** 資料夾裡的一個路徑（主畫面.png、demo/main.js）能不能放；可以的話回傳 null */
export const badPath = (path: string): string | null => {
  if (path !== path.normalize('NFC')) return '檔名的編碼不對，請重新選擇檔案';
  if (path.length > 300) return '路徑太長';
  const parts = path.split('/');
  for (const p of parts) {
    const why = badSegment(p);
    if (why) return why;
  }
  const ext = extOf(path);
  if (parts.length === 1) {
    if (/^(?:thumbs\.db|desktop\.ini)$/i.test(path)) return '這是系統產生的檔案';
    if (ACTIVE.has(ext)) return ext.startsWith('svg') ? 'SVG 可以夾帶程式，請先存成 PNG' : '網頁檔案要整個資料夾一起放進「網頁作品」';
    return TOP.has(ext) ? null : '這種檔案請先壓縮成 zip';
  }
  if (parts[0] !== 'demo') return '只有網頁作品（demo）可以有子資料夾';
  if (parts.some((p) => p === 'node_modules')) return '不要放 node_modules，請放建置好的版本';
  // 沒有副檔名的（LICENSE）只是文字，不會被執行
  return ext === '' || DEMO.has(ext) ? null : `網頁作品裡不能放 .${ext} 檔案`;
};

export interface FolderChange {
  /** 現在的資料夾名稱；null＝新的 */
  from: string | null;
  /** 存檔後的資料夾名稱（這一筆的 slug）；null＝整個刪掉 */
  to: string | null;
  add: { path: string; sha: string }[];
  remove: string[];
}

const bad = (message: string) => new HttpError(400, message);
const SHA = /^[0-9a-f]{40}$/;

/** 檢查請求裡的 folders；slugs：存檔後所有項目的資料夾名稱 */
export const readChanges = (raw: unknown, slugs: Set<string>): FolderChange[] => {
  if (raw === undefined) return [];
  if (!Array.isArray(raw) || raw.length > 200) throw bad('請求格式錯誤。');
  const out: FolderChange[] = [];
  const froms = new Set<string>();
  const tos = new Set<string>();
  let count = 0;
  for (const c of raw as Partial<FolderChange>[]) {
    if (typeof c !== 'object' || c === null) throw bad('請求格式錯誤。');
    const { from = null, to = null, add = [], remove = [] } = c;
    if (from !== null && (typeof from !== 'string' || badSegment(from))) throw bad('資料夾名稱錯誤。');
    if (to !== null && (typeof to !== 'string' || !SLUG.test(to) || !slugs.has(to))) throw bad('資料夾名稱要和專案一樣。');
    if ((from === null && to === null) || !Array.isArray(add) || !Array.isArray(remove)) throw bad('請求格式錯誤。');
    if ((from !== null && froms.has(from.toLowerCase())) || (to !== null && tos.has(to))) throw bad('同一個資料夾只能改一次。');
    if (from !== null) froms.add(from.toLowerCase());
    if (to !== null) tos.add(to);
    count += add.length + remove.length;
    if (count > MAX_CHANGES) throw bad(`一次最多改 ${MAX_CHANGES} 個檔案。`);
    for (const f of add) {
      if (typeof f?.path !== 'string' || typeof f.sha !== 'string' || !SHA.test(f.sha)) throw bad('請求格式錯誤。');
    }
    if (remove.some((p) => typeof p !== 'string')) throw bad('請求格式錯誤。');
    out.push({ from, to, add: to === null ? [] : add.map(({ path, sha }) => ({ path, sha })), remove });
  }
  // 不能把別的專案正在用的資料夾搬走或刪掉；除非這次存檔有另一個專案接手這個名稱（刪掉重建、兩個專案對調名稱）
  for (const { from, to } of out) {
    const name = from?.toLowerCase();
    if (name && name !== to && slugs.has(name) && !tos.has(name)) throw bad(`資料夾 ${from} 還有專案在用，不能搬走或刪除。`);
  }
  return out;
};

/**
 * 換算成要改的路徑（null＝刪掉）。files：dir 底下現在所有的檔案，路徑從 dir 算起（cph-ft/cover.png）
 */
export const planChanges = (dir: string, files: TreeFile[], changes: FolderChange[]): Map<string, string | null> => {
  const byFolder = new Map<string, TreeFile[]>();
  for (const f of files) {
    const top = f.path.split('/', 1)[0];
    byFolder.set(top, [...(byFolder.get(top) ?? []), f]);
  }
  const moving = new Set(changes.map((c) => c.from).filter(Boolean));
  const out = new Map<string, string | null>();
  // 先刪、後加：同一個路徑又刪又加時，以加的為準
  const added = new Map<string, string>();
  for (const { from, to, add, remove } of changes) {
    const now = from === null ? [] : (byFolder.get(from) ?? []);
    const rel = new Map(now.map((f) => [f.path.slice(from!.length + 1), f.sha]));
    if (to === null) {
      for (const p of rel.keys()) out.set(`${dir}/${from}/${p}`, null);
      continue;
    }
    // 新名稱已經有別的資料夾：混在一起會分不清楚是誰的檔案
    for (const name of byFolder.keys()) {
      if (name.toLowerCase() === to && name !== from && !moving.has(name)) throw new HttpError(409, `public/projects 裡已經有 ${name} 這個資料夾。請換一個名稱，或先在專案清單下面刪掉那個資料夾。`);
    }
    const extBefore = new Map([...rel].map(([p, sha]) => [sha, extOf(p)]));
    const next = new Map(rel);
    for (const p of remove) next.delete(p);
    for (const { path, sha } of add) {
      // 原本就在這裡、只是改名的檔案（例如以前手動放的 SVG）不用符合新檔案的規則，但不能換副檔名
      const why = badPath(path);
      if (why && !(extBefore.get(sha) === extOf(path) && !path.includes('/') && !badSegment(path))) throw bad(`「${path.slice(0, 120)}」${why}。`);
      next.set(path, sha);
    }
    // 只差大小寫的兩個檔案，在 Windows 上會互相蓋掉
    const seen = new Map<string, string>();
    for (const p of next.keys()) {
      const other = seen.get(p.toLowerCase());
      if (other !== undefined) throw bad(`「${other}」和「${p}」只差大小寫，請改一個名稱。`);
      seen.set(p.toLowerCase(), p);
      if (/^index\.html?$/i.test(p)) throw bad('專案資料夾最上層不能有 index.html，會蓋掉專案頁。');
    }
    for (const p of rel.keys()) if (from !== to || !next.has(p)) out.set(`${dir}/${from}/${p}`, null);
    for (const [p, sha] of next) if (from !== to || rel.get(p) !== sha) added.set(`${dir}/${to}/${p}`, sha);
  }
  for (const [p, sha] of added) out.set(p, sha);
  return out;
};
