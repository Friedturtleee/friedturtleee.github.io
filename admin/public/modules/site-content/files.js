// 專案資料夾裡的檔案：上傳、改名、刪除、換縮圖。
// 選好檔案就先在背景傳到 GitHub 暫存，按「儲存」時才和文字一起變成一個 commit；沒儲存就離開，網站上什麼都不會變。
import { h, icon } from '../../ui.js';
import { publicCopy } from '../../strip-metadata.js';
import { pointerHeld } from './shared.js';

const IMAGE = /\.(?:png|jpe?g|webp|avif|gif|svg)$/i;
const VIDEO = /\.(?:mp4|webm)$/i;
const JUNK = /(?:^|\/)(?:\.[^/]*|thumbs\.db|desktop\.ini)(?:\/|$)|(?:^|\/)node_modules\//i;
const PARALLEL = 3;

/** Linux 的檔名最長 255 bytes（規則在伺服器的 files.ts） */
const tooLong = (name) => name.length > 120 || new TextEncoder().encode(name).length > 240;
const TOO_LONG = '檔名太長，中文最多大約 80 個字';

const extOf = (name) => /\.([^./]+)$/.exec(name)?.[1].toLowerCase() ?? '';
export const isImage = (path) => IMAGE.test(path) && !path.includes('/');
const isCover = (path) => /^cover\.[^./]+$/i.test(path) && IMAGE.test(path);
/** 和網站一樣的順序（src/lib/projects.ts） */
const byName = (a, b) => a.path.localeCompare(b.path, 'zh-Hant', { numeric: true });
export const encodeName = (path) => path.split('/').map(encodeURIComponent).join('/');

export const formatSize = (n) => (n < 1024 ? `${n} B` : n < 1024 * 999 ? `${Math.round(n / 1024)} KB` : `${(n / 1024 / 1024).toFixed(1).replace(/\.0$/, '')} MB`);

// ---------------- 上傳 ----------------

/** Blob → GitHub 建立 blob 要的 JSON（伺服器只轉送，不拆開） */
const blobBody = (blob) =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(new Blob(['{"encoding":"base64","content":"', String(r.result).split(',', 2)[1] ?? '', '"}'], { type: 'application/json' }));
    r.onerror = () => reject(new Error('讀不到這個檔案。'));
    r.readAsDataURL(blob);
  });

/** GitHub 每分鐘大約只收 80 次寫入，超過會被擋一陣子 */
const PER_MINUTE = 70;
let running = 0;
const waiting = [];
const started = [];
/** 同時最多傳幾個，其他的排隊 */
const slot = async (fn) => {
  // 位子直接交給下一個，中間不會被別人插隊
  if (running >= PARALLEL) await new Promise((r) => waiting.push(r));
  else running++;
  try {
    while (started.length >= PER_MINUTE) {
      const rest = started[0] + 60_000 - Date.now();
      if (rest <= 0) started.shift();
      else await new Promise((r) => setTimeout(r, rest));
    }
    started.push(Date.now());
    return await fn();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else running--;
  }
};

// ---------------- 一個資料夾 ----------------

/**
 * from：GitHub 上現在的資料夾名稱（沒有就是 null）；files：裡面現在的檔案 [{ path, sha, size }]。
 * urls：內容 → 網站上現在看得到的網址（整份清單共用）；slug()：存檔後的資料夾名稱；taken(dir, file)：dir 是別的專案的，而且那邊的不是同一個檔案。
 * onChange()：內容有變（要標成未儲存）；onSent()：傳好一個檔案（只更新草稿）；onRename(from, to)、onRemove(path)：改名、刪除之前，讓外面處理用到它的地方
 */
export function createFolder({ app, api, col, urls, slug, taken, from = null, files = [], onChange, onSent, onRename, onRemove }) {
  let base = new Map(files.map((f) => [f.path, f.sha]));
  /** { path, sha, size, url（還沒上線的預覽）, task, progress, error, el } */
  let list = files.map((f) => ({ ...f }));
  let render = () => {};
  const changed = () => {
    render();
    onChange?.();
  };
  const get = (path) => list.find((f) => f.path === path);
  const drop = (f) => {
    list = list.filter((x) => x !== f);
    if (f.url) URL.revokeObjectURL(f.url);
    f.gone = true;
  };

  const send = (f, file) => {
    f.error = '';
    f.progress = 0;
    f.task = slot(async () => {
      for (let attempt = 1; !f.gone; attempt++) {
        try {
          const { sha } = await app.upload(`${api}/blobs`, await blobBody(file), (p) => {
            f.progress = p;
            f.paint?.();
          });
          f.sha = sha;
          break;
        } catch (err) {
          // 傳得太快、網路斷一下：等一會再試
          if ((err.status !== 429 && err.status !== 0 && err.status !== 503) || attempt === 4) {
            f.error = err.message;
            f.retry = () => {
              send(f, file);
              render();
            };
            if (err.status === 401) app.toast(err.message, 'error', { label: '重新登入', onclick: app.relogin });
            break;
          }
          await new Promise((r) => setTimeout(r, err.status === 429 ? 30_000 : 3000 * attempt));
        }
      }
      f.task = null;
      render();
      if (f.sha) onSent?.(); // 草稿裡要記下傳好的內容
    });
  };

  const { rules } = col.files;
  const problem = (path, size) => {
    const ext = extOf(path);
    if (size > col.files.maxBytes) return `超過 ${col.files.maxBytes / 1e6} MB，請放到 GitHub Releases 或雲端硬碟，再把網址填在 Link`;
    if (size === 0) return '是空的檔案';
    if (/[\\:*?"<>|]/.test(path)) return '檔名不能有 \\ : * ? " < > |';
    if (path.split('/').some(tooLong)) return TOO_LONG;
    if (/(?:^|\/)\./.test(path)) return '不能放 . 開頭的檔案';
    if (path.startsWith('demo/')) return ext && !rules.demo.includes(ext) ? `網頁作品裡不能放 .${ext} 檔案` : '';
    if (ext.startsWith('svg')) return 'SVG 可以夾帶程式，請先存成 PNG';
    if (rules.active.includes(ext)) return '是網頁檔案，要整個資料夾一起放進「網頁作品」';
    return rules.top.includes(ext) ? '' : '這種檔案請先壓縮成 zip';
  };

  const folder = {
    get from() {
      return from;
    },
    get files() {
      return list;
    },
    get busy() {
      return list.some((f) => f.task);
    },
    images: () => list.filter((f) => isImage(f.path)).sort(byName).map((f) => f.path),
    /** 預覽用的網址；還沒上線的用剛選的檔案。接著改草稿時兩個都沒有 */
    url: (path) => {
      const f = get(path);
      return f ? (f.url ?? urls.get(f.sha) ?? null) : null;
    },
    /** 存檔後在網站上的路徑；還沒填資料夾名稱時是 null */
    sitePath: (path) => (slug() ? `${col.files.publicPath}${slug()}/${encodeName(path)}` : null),
    /** 這個網址（/projects/x/主畫面.png）指的是這個資料夾的哪個檔案；不是就回傳 null。名稱改到一半或複製出來的，前面可能還是舊的資料夾名稱 */
    match(value) {
      const at = String(value ?? '').trim();
      if (!at.startsWith(col.files.publicPath)) return null;
      const [dir, ...rest] = at.slice(col.files.publicPath.length).split('/');
      let name = rest.join('/');
      try {
        name = decodeURIComponent(name);
      } catch {}
      const f = get(name.normalize('NFC'));
      return f && (dir === slug() || !taken(dir, f)) ? f.path : null;
    },
    cover: () => list.find((f) => isCover(f.path))?.path ?? list.filter((f) => isImage(f.path)).sort(byName)[0]?.path,

    /** entries：[{ path, file }]。同名的會換掉。回傳沒有放進來的原因（quiet：不要跳提示） */
    async add(entries, quiet = false) {
      const refused = [];
      for (const { path: raw, file } of entries) {
        const path = raw.normalize('NFC');
        if (JUNK.test(path)) continue;
        const why = problem(path, file.size);
        if (why) {
          refused.push(`${path.split('/').pop()}：${why}`);
          continue;
        }
        const old = list.find((f) => f.path.toLowerCase() === path.toLowerCase());
        if (old) drop(old);
        const f = { path, sha: null, size: file.size };
        list.push(f);
        if (isImage(path)) f.url = URL.createObjectURL(file);
        f.task = Promise.resolve(); // 處理中就算「還沒傳好」，存檔會等
        changed();
        try {
          const clean = await publicCopy(file);
          f.size = clean.size;
          if (!f.gone) send(f, clean);
        } catch (err) {
          f.task = null;
          f.error = err.message;
        }
      }
      render();
      if (refused.length > 0 && !quiet) app.toast(refused.slice(0, 3).join('；') + (refused.length > 3 ? `；還有 ${refused.length - 3} 個` : ''), 'error');
      return refused;
    },
    /** 換成新的縮圖：原本的 cover 拿掉 */
    async setCover(file) {
      const ext = extOf(file.name) || file.type.split('/').pop().replace('jpeg', 'jpg');
      const path = `cover.${ext}`;
      if (!problem(path, file.size)) {
        for (const f of [...list]) {
          if (!isCover(f.path) || f.path.toLowerCase() === path) continue;
          onRename?.(f.path, path);
          drop(f);
        }
      }
      return (await folder.add([{ path, file }])).length === 0;
    },
    /** 換掉整個 demo/ */
    async setDemo(entries) {
      // 選到外面一層（專案資料夾）時，用裡面放 index.html 的那一層
      const pages = entries.filter((e) => /(?:^|\/)index\.html$/i.test(e.path) && !JUNK.test(e.path)).sort((a, b) => a.path.split('/').length - b.path.split('/').length);
      if (!pages[0]) return app.toast('這個資料夾裡沒有 index.html。要選建置好的那個資料夾（通常叫 dist 或 build）。', 'error');
      const root = pages[0].path.replace(/index\.html$/i, '');
      const inside = entries.filter((e) => e.path.startsWith(root) && !JUNK.test(e.path));
      if (inside.length > 300) return app.toast(`這個資料夾有 ${inside.length} 個檔案，太多了（最多 300 個）。確認選的是建置好的版本。`, 'error');
      for (const f of [...list]) if (f.path.startsWith('demo/')) drop(f);
      await folder.add(inside.map((e) => ({ path: `demo/${e.path.slice(root.length)}`, file: e.file })));
    },
    /** 整個換掉（匯入 zip） */
    async replaceAll(entries) {
      for (const f of [...list]) drop(f);
      return folder.add(entries, true);
    },
    remove(path) {
      if (get(path)) onRemove?.(path);
      for (const f of list.filter((x) => x.path === path || x.path.startsWith(`${path}/`))) drop(f);
      changed();
    },
    /** 改名成功回傳 '' ，不行就回傳原因 */
    rename(path, to) {
      const name = to.trim().normalize('NFC');
      const f = get(path);
      if (!f || name === path) return '';
      if (/^\.|^$/.test(name)) return '檔名不能是空的，也不能用 . 開頭';
      if (/[\\/:*?"<>|]/.test(name)) return '檔名不能有 \\ / : * ? " < > |';
      if (/[. ]$/.test(name)) return '檔名的最後不能是句點或空格';
      if (tooLong(name)) return TOO_LONG;
      if (list.some((x) => x !== f && x.path.toLowerCase() === name.toLowerCase())) return '已經有同名的檔案';
      onRename?.(path, name);
      f.path = name;
      changed();
      return '';
    },
    /** 等所有檔案傳完；有傳不上去的就回傳它的錯誤 */
    async ready() {
      for (let f = list.find((x) => x.task); f; f = list.find((x) => x.task)) {
        await f.task;
        await new Promise((r) => setTimeout(r)); // 讓處理中的檔案有機會開始傳
      }
      return list.find((f) => !f.sha)?.error ?? '';
    },
    /** 存檔要送的修改（files.ts 的 FolderChange）；沒有變就是 null */
    changes(to) {
      const add = list.filter((f) => f.sha && base.get(f.path) !== f.sha).map(({ path, sha }) => ({ path, sha }));
      const remove = [...base.keys()].filter((p) => !get(p));
      if (add.length === 0 && remove.length === 0 && (from === null || from === to)) return null;
      return { from, to, add, remove };
    },
    /** 存好了：sent 是送出時的樣子（存檔途中又改的不算） */
    saved(to, sent) {
      base = new Map(sent.map((f) => [f.path, f.sha]));
      from = sent.length > 0 ? to : null;
      render();
    },
    sent: () => list.filter((f) => f.sha).map(({ path, sha, size }) => ({ path, sha, size })),
    draft() {
      const c = folder.changes(from);
      return c && { add: c.add.map((a) => ({ ...a, size: get(a.path).size })), remove: c.remove };
    },
    restore(d) {
      for (const p of d?.remove ?? []) list = list.filter((f) => f.path !== p);
      for (const a of d?.add ?? []) list = [...list.filter((f) => f.path.toLowerCase() !== a.path.toLowerCase()), { ...a }];
      render();
    },
    /** 載入舊版本：那時候有、現在沒有的檔案放回來（內容還在 git 裡，不用重傳），之後才加的留著。回傳 [放回幾個, 幾個不能放] */
    bringBack(old) {
      const paths = new Set(old.map((f) => f.path));
      const shas = new Set(old.map((f) => f.sha));
      const missing = old.filter((f) => get(f.path)?.sha !== f.sha);
      const add = missing.filter((f) => !problem(f.path, f.size));
      // 內容一樣、只是後來改了檔名的：改回原本的檔名，不要變成兩份
      const renamed = list.filter((f) => !paths.has(f.path) && shas.has(f.sha) && add.some((a) => a.sha === f.sha));
      // 縮圖只能有一個：舊版本有 cover 的話，後來換的拿掉，網站才會用舊的
      const cover = old.some((f) => isCover(f.path)) ? list.filter((f) => isCover(f.path) && !paths.has(f.path)) : [];
      folder.restore({ add, remove: [...renamed, ...cover].map((f) => f.path) });
      return [add.length, missing.length - add.length];
    },
  };

  folder.redraw = () => render();

  // ---------- 畫面 ----------

  /** ctx：{ insert(path)：放進說明, setCover(path)：當成縮圖, coverPath()：目前的縮圖是哪一個 } */
  folder.panel = (ctx) => {
    const files = h('input', { type: 'file', multiple: true, hidden: true, tabindex: '-1' });
    const demo = h('input', { type: 'file', hidden: true, tabindex: '-1', webkitdirectory: true });
    const rows = h('ul', { class: 'files' });
    const total = h('span', { class: 'note' });
    const drop = h('p', { class: 'files-empty' }, '把圖片、影片或要給人下載的檔案拖進來');
    let editing = null;
    let editRow = null; // 正在改名的那一列：重畫時留在原位，打到一半的字和輸入法才不會被打斷
    let finish = null; // 收尾正在改的那個檔名
    const endEdit = () => (editing = editRow = finish = null);
    const addBtn = h('button', { class: 'btn', type: 'button', onclick: () => files.click() }, icon('upload'), h('span', {}, '加檔案'));
    const el = h(
      'div',
      { class: 'field is-wide files-box' },
      h(
        'div',
        { class: 'field-head' },
        h('span', { class: 'field-label' }, '檔案'),
        total,
      ),
      rows,
      drop,
      h('div', { class: 'files-actions' }, addBtn, h('button', { class: 'text-btn', type: 'button', onclick: () => demo.click() }, '放網頁作品（選資料夾）'), files, demo),
      h('p', { class: 'field-help' }, '照檔名排序，所以前面加編號。檔名有中文會變成圖片的說明：01-主畫面.png → 主畫面。'),
    );
    files.addEventListener('change', () => {
      folder.add([...files.files].map((file) => ({ path: file.name, file })));
      files.value = '';
    });
    demo.addEventListener('change', () => {
      folder.setDemo([...demo.files].map((file) => ({ path: file.webkitRelativePath || file.name, file })));
      demo.value = '';
    });
    el.addEventListener('dragover', (e) => {
      if (![...e.dataTransfer.items].some((i) => i.kind === 'file')) return;
      e.preventDefault();
      e.stopPropagation();
      el.classList.add('is-over');
    });
    el.addEventListener('dragleave', (e) => !el.contains(e.relatedTarget) && el.classList.remove('is-over'));
    el.addEventListener('drop', async (e) => {
      if (!e.dataTransfer.files.length) return;
      e.preventDefault();
      e.stopPropagation();
      el.classList.remove('is-over');
      const { loose, dirs } = await dropped(e.dataTransfer);
      if (dirs.length > 0) await folder.setDemo(dirs);
      if (loose.length > 0) await folder.add(loose);
    });

    const button = (label, name, onclick, cls = '') => h('button', { class: `icon-act ${cls}`, type: 'button', 'aria-label': label, title: label, onclick }, icon(name, 16));
    const row = (f, cover) => {
      const src = isImage(f.path) && folder.url(f.path);
      const what = f.path === cover ? '縮圖' : isImage(f.path) ? '' : VIDEO.test(f.path) ? '影片' : '下載';
      const state = h('span', { class: 'file-state note' });
      f.paint = () => {
        state.classList.toggle('is-bad', Boolean(f.error));
        state.textContent = f.error || (f.task ? (f.progress ? `${Math.round(f.progress * 100)}%` : '等待上傳') : `${formatSize(f.size)}${base.get(f.path) === f.sha ? '' : '　還沒儲存'}`);
      };
      f.paint();
      const name =
        editing === f
          ? renameBox(f)
          : h('button', { class: 'file-name mono', type: 'button', title: '改名', onclick: () => (finish?.(), (editing = f), render(), rows.querySelector('.file-rename')?.focus()) }, f.path);
      const li = h(
        'li',
        { class: 'file-row' },
        src ? h('img', { class: 'file-thumb', src, alt: '', loading: 'lazy', onerror: (e) => e.target.replaceWith(h('span', { class: 'file-thumb' }, icon('image', 16))) }) : h('span', { class: 'file-thumb' }, icon(isImage(f.path) ? 'image' : VIDEO.test(f.path) ? 'play' : 'file', 16)),
        h('span', { class: 'file-main' }, name, what && h('span', { class: 'cell-tag' }, what)),
        state,
        h(
          'span',
          { class: 'file-acts' },
          f.error && f.retry && h('button', { class: 'text-btn', type: 'button', onclick: f.retry }, '重試'),
          isImage(f.path) && f.path !== cover && button(`把 ${f.path} 當成縮圖`, 'cover', () => ctx.setCover(f.path)),
          isImage(f.path) && !isCover(f.path) && button(`把 ${f.path} 放進詳細說明`, 'insert', () => ctx.insert(f.path)),
          button(`刪除 ${f.path}`, 'trash', () => folder.remove(f.path), 'is-danger'),
        ),
      );
      li.file = f;
      if (editing === f) editRow = li;
      return li;
    };
    const renameBox = (f) => {
      const ext = /\.[^.]+$/.exec(f.path)?.[0] ?? '';
      const input = h('input', { class: 'input mono file-rename', type: 'text', value: f.path.slice(0, f.path.length - ext.length), 'aria-label': `${f.path} 的新檔名`, spellcheck: 'false' });
      /** stay：不能用的話留著給人改（按 Enter 的時候） */
      const done = (keep, stay) => {
        if (editing !== f) return;
        const why = keep ? folder.rename(f.path, input.value.trim() + ext) : '';
        if (why) app.toast(why, 'error');
        if (why && stay) return input.setAttribute('aria-invalid', 'true');
        endEdit();
        render();
      };
      input.addEventListener('keydown', (e) => {
        if (e.isComposing || e.keyCode === 229) return;
        if (e.key === 'Enter') (e.preventDefault(), done(true, true));
        if (e.key === 'Escape') (e.stopPropagation(), done(false));
      });
      finish = () => done(true);
      input.addEventListener('blur', () => {
        // 用滑鼠點別的地方：等那一下點完再重畫，不然按鈕會在放開之前被換掉
        if (pointerHeld()) for (const t of ['pointerup', 'pointercancel']) window.addEventListener(t, () => setTimeout(done, 0, true), { once: true });
        else done(true);
      });
      return h('span', { class: 'file-edit' }, input, h('span', { class: 'mono note' }, ext));
    };
    render = () => {
      if (!el.isConnected && rows.childElementCount) return; // 收起來了，下次展開會重畫
      // 重畫之後鍵盤焦點要留在同一個檔案上（刪掉的話就是下一個）
      const was = rows.contains(document.activeElement) ? document.activeElement : null;
      const wasRow = was?.closest('li');
      const at = wasRow ? [...rows.children].indexOf(wasRow) : -1;
      const inDemo = list.filter((f) => f.path.startsWith('demo/'));
      const others = list.filter((f) => !f.path.startsWith('demo/')).sort(byName);
      const cover = ctx.coverPath();
      if (editing && !others.includes(editing)) endEdit();
      const next = others.map((f) => (f === editing && editRow ? editRow : row(f, cover)));
      if (editRow?.isConnected) {
        editing.paint();
        for (const x of [...rows.children]) if (x !== editRow) x.remove();
        const i = next.indexOf(editRow);
        editRow.before(...next.slice(0, i));
        editRow.after(...next.slice(i + 1));
      } else rows.replaceChildren(...next);
      if (inDemo.length > 0) {
        const left = inDemo.filter((f) => f.task).length;
        const failed = inDemo.find((f) => f.error);
        for (const f of inDemo) f.paint = null;
        rows.append(
          h(
            'li',
            { class: 'file-row' },
            h('span', { class: 'file-thumb' }, icon('play', 16)),
            h('span', { class: 'file-main' }, h('span', { class: 'mono' }, 'demo/'), h('span', { class: 'cell-tag' }, `網頁作品，${inDemo.length} 個檔案`)),
            h('span', { class: `file-state note${failed ? ' is-bad' : ''}` }, failed ? failed.error : left ? `還有 ${left} 個要傳` : formatSize(inDemo.reduce((n, f) => n + f.size, 0))),
            h('span', { class: 'file-acts' }, failed?.retry && h('button', { class: 'text-btn', type: 'button', onclick: () => inDemo.filter((f) => f.error).forEach((f) => f.retry?.()) }, '重試'), button('刪除整個 demo', 'trash', () => folder.remove('demo'), 'is-danger')),
          ),
        );
      }
      rows.hidden = list.length === 0;
      drop.hidden = list.length > 0;
      total.textContent = list.length ? `${list.length} 個檔案，${formatSize(list.reduce((n, f) => n + f.size, 0))}` : '';
      if (was && !rows.contains(document.activeElement)) {
        const label = was.getAttribute('aria-label');
        const same = label && [...rows.querySelectorAll('button')].find((x) => x.getAttribute('aria-label') === label);
        const li = [...rows.children].find((x) => x.file === wasRow.file) ?? rows.children[Math.min(at, rows.childElementCount - 1)];
        (same || li?.querySelector('button') || addBtn).focus({ preventScroll: true });
      }
      ctx.onRender?.();
    };
    render();
    return el;
  };
  return folder;
}

/** 拖進來的東西：單獨的檔案和資料夾分開。要在事件裡馬上取出 entry，之後就拿不到了 */
async function dropped(transfer) {
  const entries = [...transfer.items].map((i) => i.webkitGetAsEntry?.()).filter(Boolean);
  if (entries.length === 0) return { loose: [...transfer.files].map((file) => ({ path: file.name, file })), dirs: [] };
  const loose = [];
  const dirs = [];
  const read = async (entry, into, prefix) => {
    if (into.length > 5000 || JUNK.test(entry.name)) return;
    if (entry.isFile) return void into.push({ path: prefix + entry.name, file: await new Promise((ok, no) => entry.file(ok, no)) });
    const reader = entry.createReader();
    // readEntries 一次最多給 100 個，要讀到空的為止
    for (;;) {
      const batch = await new Promise((ok, no) => reader.readEntries(ok, no));
      if (batch.length === 0) break;
      for (const e of batch) await read(e, into, `${prefix}${entry.name}/`);
    }
  };
  for (const e of entries) await read(e, e.isFile ? loose : dirs, '');
  return { loose, dirs };
}
