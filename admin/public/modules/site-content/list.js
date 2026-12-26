// 清單（獎項、專案）與物件（個人資料）的編輯
// 清單是表格：每個欄位一直行，點一列就在原地展開表單。
// 有 sortField 的清單依日期由新到舊自動排序，同日期的項目可以拖曳（或用上下鍵）調整順序。
import { h, icon, reducedMotion, renderMarkdown } from '../../ui.js';
import { draftStore } from '../../drafts.js';
import { fieldsForm, tidyMonth } from './form.js';
import { BASE, collectionApi, draftNotice, failed, filterBox, metaRow, pointerHeld, saveBar } from './shared.js';
import { createFolder, encodeName, formatSize } from './files.js';
import { modulesUsing, renameInModules } from './modules.js';
import { markdownTools } from './markdown.js';
import { previewUrl } from '../../upload.js';
import { renderMath } from '../../math.js';

const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';

/** 展開／收合：高度平滑變化 */
function slide(el, open) {
  if (reducedMotion()) return Promise.resolve();
  const full = el.scrollHeight;
  el.style.overflow = 'clip';
  const from = { height: open ? '0px' : `${full}px`, opacity: open ? 0 : 1 };
  const to = { height: open ? `${full}px` : '0px', opacity: open ? 1 : 0 };
  const anim = el.animate([from, to], { duration: open ? 340 : 240, easing: EASE });
  return anim.finished.then(
    () => (el.style.overflow = ''),
    () => (el.style.overflow = ''),
  );
}

/** 每個欄位在表格裡的寬度 */
const WIDTH = { month: '5.5rem', date: '6.5rem', select: '3.5rem', tags: 'minmax(7rem, 15rem)', text: 'minmax(6rem, 11rem)' };

/** 比較兩份清單：伺服器會整理欄位順序和結尾的空白，那些不算不一樣（規則同伺服器 yamlio.ts 的 canonical） */
const canonical = (v) =>
  JSON.stringify(v, (k, x) => {
    if (typeof x === 'string') return x.replace(/\r\n/g, '\n').trimEnd();
    if (typeof x !== 'object' || x === null || Array.isArray(x)) return x;
    return k === 'output' ? Object.entries(x) : Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1)));
  });

/** 搜尋結果用來指定一筆的 key：同名的獎項每年都有，所以連日期一起比對 */
export const itemKey = (col, data) => [col.sortField && data[col.sortField], data[col.titleField]].filter(Boolean).join(' ');

/** openKey：進來就打開這一筆（itemKey） */
export async function listEditor(page, app, site, col, alive, openKey) {
  const api = collectionApi(site, col);
  /** 每個資料夾現在有哪些檔案（專案）。讀不到時文字照樣可以改 */
  const readFolders = () => (col.files ? app.api('GET', `${api}/files`).then((r) => Object.assign(Object.create(null), r.folders), (err) => ((filesError = err.message), null)) : null);
  let filesError = '';
  const [res, first] = await Promise.all([app.api('GET', api), readFolders()]);
  if (!alive()) return;
  let folders = first;
  /** 內容 → 網站上現在看得到的網址（改名、搬資料夾之後，部署完成前舊網址還在） */
  const urls = new Map();
  const learnUrls = () => {
    for (const [name, files] of Object.entries(folders ?? {})) for (const f of files) urls.set(f.sha, `${site.url}${col.files.publicPath}${encodeName(name)}/${encodeName(f.path)}`);
  };
  learnUrls();
  /** 按了刪除的專案，資料夾也要一起刪掉 */
  let removed = [];
  let sha = res.sha;
  /** 當作網址的欄位（專案的資料夾名稱） */
  const slugKey = col.fields.find((f) => f.type === 'slug')?.key;
  /** YAML 裡沒加引號的 2048 會讀成數字；網站是當成文字用的 */
  const named = (items) => (slugKey ? items.map((d) => (typeof d[slugKey] === 'number' ? { ...d, [slugKey]: String(d[slugKey]) } : d)) : items);
  /** 網站上現在的內容（最後一次讀到或存好的） */
  let live = named(res.items);
  let keySeq = 0;
  /** 每一筆：{ key, data（原始物件，含設定以外的欄位）, li, form（展開後才有）, open, isNew, edited, refresh() } */
  let rows = [];

  const draft = draftStore(`${site.id}/${col.id}`);
  const sortKey = col.sortField;
  const dateOf = (r) => (sortKey ? tidyMonth(String(r.data[sortKey] ?? '')) : '');
  const titleOf = (r) => String(r.data[col.titleField] ?? '').trim() || '（未命名）';
  /** 可以互相調整順序的項目：同日期的；沒有日期欄位的清單就是全部 */
  const siblings = (r) => (sortKey ? rows.filter((x) => dateOf(x) === dateOf(r)) : rows);

  // 欄位順序：日期、標題、其他。標題那一欄用剩下的寬度
  const field = (key) => col.fields.find((f) => f.key === key);
  const rest = (col.metaFields ?? []).filter((k) => k !== sortKey);
  const list = h('ol', { class: 'rows', 'aria-label': `${col.label}清單` });
  const headRow = h('div', { class: 'rows-head', 'aria-hidden': 'true' }, sortKey && h('span', {}, field(sortKey)?.label), h('span', {}, field(col.titleField)?.label), rest.map((k) => h('span', { class: 'c-lo' }, field(k)?.label ?? '')));
  const table = h('div', { class: 'rows-table' }, headRow, list);
  table.style.setProperty('--cols', [sortKey && WIDTH.month, 'minmax(0, 1fr)', ...rest.map((k) => WIDTH[field(k)?.type] ?? WIDTH.text)].filter(Boolean).join(' '));
  const addBtn = h('button', { class: 'btn is-primary', type: 'button' }, icon('plus'), h('span', {}, `新增${col.label}`));
  const empty = h('div', { class: 'empty', hidden: true }, h('p', {}, `還沒有任何${col.label}，按「新增${col.label}」開始。`));
  const none = h('p', { class: 'empty', hidden: true }, '沒有符合的項目。');
  const total = h('span', { class: 'note' });

  // 篩選：只藏起來，不影響順序；篩選時不能拖曳（中間藏著別的項目）
  let match = null;
  const applyFilter = () => {
    let shown = 0;
    for (const r of rows) {
      const ok = !match || r.open || r.isNew || match(`${JSON.stringify(Object.values(r.data))} ${cellText(r)}`.toLowerCase());
      r.li.hidden = !ok;
      if (ok) shown++;
    }
    list.classList.toggle('is-filtered', Boolean(match));
    none.hidden = !match || shown > 0;
    total.textContent = match ? `${shown} / ${rows.length} 筆` : `${rows.length} 筆`;
  };
  /** 搜尋要找得到畫面上的字：檔案裡是 national、2026-12，畫面上是「全國」、2026/12 */
  const cellText = (r) => [sortKey, ...rest].flatMap((k) => (k ? cellOf(k, r.data[k]) : [])).join(' ');
  const filter = filterBox(`篩選${col.label}`, (fn, on) => {
    match = on ? fn : null;
    applyFilter();
  });

  // slugs：每一筆在網站上原本的資料夾名稱。草稿接著改時還要看得出改過名稱
  const snapshot = () => ({ sha, items: rows.map((r) => r.data), ...(slugKey && { slugs: rows.map((r) => r.slug ?? null) }), ...(col.files && { files: rows.map((r) => r.folder?.draft() ?? null), removed, copied: rows.map((r) => r.copied ?? null) }) });

  /**
   * 每一筆是網站上的哪一個資料夾。載入舊版本時從內容猜：名稱和標題都相同的，再來標題相同的（後來改過名稱），最後才是只有名稱相同的。
   * 草稿有記下來（known），但可能已經不對：存檔其實成功、只是回應斷線或馬上重新整理，網站上已經是新的名稱了。
   */
  const slugsOf = (items, known, gone = []) => {
    const left = new Set(live.map((d) => d[slugKey]));
    const out = items.map((_, i) => (known?.[i] && left.delete(known[i]) ? known[i] : null));
    const sameName = (x, d) => x[slugKey] === d[slugKey];
    const sameTitle = (x, d) => x[col.titleField] === d[col.titleField];
    for (const same of [(x, d) => sameName(x, d) && sameTitle(x, d), sameTitle, sameName]) {
      items.forEach((d, i) => {
        // 草稿裡新增的、複製出來的：只看標題會認錯人；刪掉重建同名的也不是原本那個
        if (out[i] || (known && !known[i] && (same === sameTitle || gone.includes(d[slugKey])))) return;
        const hit = live.find((x) => left.has(x[slugKey]) && same(x, d));
        if (hit && left.delete(hit[slugKey])) out[i] = hit[slugKey];
      });
    }
    return out;
  };
  const bar = saveBar(app, site, {
    draft,
    snapshot,
    reload: async () => {
      const [fresh, tree] = await Promise.all([app.api('GET', api).catch((err) => failed(app, err)), readFolders()]);
      if (!fresh) return false;
      sha = fresh.sha;
      live = named(fresh.items);
      folders = tree;
      learnUrls();
      setRows(live);
      return true;
    },
    onSave: async (message) => {
      settle();
      // 改了資料夾名稱（網址）：檔案會一起搬，但舊網址會失效，先問清楚
      const renamed = rows.filter((r) => slugKey && r.data[slugKey] && r.slug !== r.data[slugKey] && live.some((d) => d[slugKey] === r.slug));
      const changes = renamed.map((r) => `「${titleOf(r)}」的${field(slugKey).label}從 ${r.slug} 改成 ${r.data[slugKey]}`).join('；');
      if (changes && !(await app.confirm(`${changes}。檔案會一起搬過去，但舊網址會失效。確定要儲存？`, '儲存'))) return null;
      if (col.files && !(await filesReady(renamed.length > 0))) return null;
      const sent = [...rows]; // 錯誤訊息的「第幾筆」對應送出當下的順序
      // 先當成存好了，失敗再標回來：這樣存檔途中又改的那幾筆，標記才會留著
      const edited = new Set(sent.filter((r) => r.edited));
      const items = sent.map((r) => r.data);
      const contents = sent.map((r) => r.folder?.sent());
      const changed = col.files ? folderChanges(sent) : [];
      const gone = removed;
      for (const r of sent) r.edited = false;
      try {
        const out = await app.api('PUT', api, { sha, items, message, ...(changed.length > 0 && { folders: changed }) });
        sha = out.sha;
        live = items;
        removed = removed.filter((x) => !gone.includes(x));
        for (const [i, r] of sent.entries()) {
          r.isNew = false;
          r.slug = slugKey && items[i][slugKey];
          r.tried = r.copied = null;
          r.folder?.saved(items[i][slugKey], contents[i]);
          r.form?.clearErrors();
          r.refresh();
        }
        if (folders) {
          // 記下存好之後每個資料夾有什麼：同一頁接著刪除、再改名、載入舊版本時都要用
          for (const c of changed) if (c.from) delete folders[c.from];
          for (const [i, r] of sent.entries()) {
            const now = r.folder.from;
            if (!now) continue;
            folders[now] = contents[i];
            if (r.removed) removed = [...removed.filter((x) => x !== now), now]; // 存檔途中被刪掉的：要刪的是搬好之後的資料夾
          }
          removed = removed.filter((x) => folders[x]);
          drawOrphans();
        }
        return out;
      } catch (err) {
        for (const r of edited) {
          r.edited = true;
          r.refresh(); // 等待時可能重畫過（例如收合），標記要補回來
        }
        if (err.status !== 400 || !Array.isArray(err.details)) {
          failed(app, err);
          return null;
        }
        // 展開有錯的那幾筆，把錯誤標在欄位旁邊
        let first = null;
        sent.forEach((r, i) => {
          const prefix = `items[${i}].`;
          const mine = err.details.filter((d) => d.path.startsWith(prefix)).map((d) => ({ ...d, path: d.path.slice(prefix.length) }));
          if (mine.length === 0) return r.form?.clearErrors();
          if (!r.open) toggle(r, true, false);
          const bad = r.form.showErrors(mine); // 每一筆都要標，不能只標第一筆
          first ??= bad;
        });
        applyFilter(); // 有錯的那幾筆可能正被篩選藏起來
        first?.focus();
        app.toast(err.message, 'error');
        return null;
      }
    },
  });

  /** 這次存檔要搬、刪、加哪些檔案（伺服器 files.ts 的 FolderChange） */
  const folderChanges = (sent) => {
    const out = [...sent.map((r) => r.folder?.changes(r.data[slugKey])).filter(Boolean), ...removed.map((from) => ({ from, to: null }))];
    // 空出來的名稱由另一個專案接手，但它沒有檔案要放：也要說一聲，伺服器才知道舊的可以清掉
    for (const { from, to } of [...out]) {
      const name = from?.toLowerCase();
      if (name && name !== to && sent.some((r) => r.data[slugKey] === name) && !out.some((c) => c.to === name)) out.push({ from: null, to: name, add: [], remove: [] });
    }
    return out;
  };

  /** 存檔前：等檔案傳完，網址裡的舊資料夾名稱換成新的 */
  const filesReady = async (moving) => {
    if (!folders) {
      if (!moving) return true;
      app.toast(`讀不到專案的檔案（${filesError}），現在不能改資料夾名稱。`, 'error');
      return false;
    }
    for (const r of rows) {
      const why = await r.folder.ready();
      if (!why) continue;
      if (!r.open) toggle(r, true, false);
      app.toast(`「${titleOf(r)}」有檔案沒有傳成功：${why}`, 'error');
      return false;
    }
    for (const r of rows) {
      const to = r.data[slugKey];
      if (!to) continue;
      const base = (name) => `${col.files.publicPath}${name}/`;
      // 上次想改成別的名稱但沒有存成功的話，內容裡可能是那個名稱
      const olds = [r.slug, ...[...(r.tried ?? [])].filter((x) => !rows.some((o) => o !== r && o.data[slugKey] === x))].filter((x) => x && x !== to);
      if (r.slug !== to) (r.tried ??= new Set()).add(to);
      for (const f of col.fields) {
        if (typeof r.data[f.key] !== 'string') continue;
        let v = olds.reduce((t, old) => t.replaceAll(base(old), base(to)), r.data[f.key]);
        // 縮圖：名稱改到一半時指定的、從別的專案複製來的，改成指向自己的檔案
        const own = f.type === 'image' && !v.startsWith(base(to)) && r.folder.match(v);
        if (own) v = r.folder.sitePath(own);
        if (v === r.data[f.key]) continue;
        r.data = { ...r.data, [f.key]: v };
        r.form?.set(f.key, v);
      }
    }
    return true;
  };

  // ---------- 一筆的畫面 ----------

  /** 一格的內容 */
  const cellOf = (key, v) => {
    const f = field(key);
    if (v === undefined || v === null || v === '') return [];
    if (f?.type === 'tags') return [(Array.isArray(v) ? v : [v]).join('、')];
    if (f?.type === 'select') return [f.options.find((o) => o.value === v)?.label ?? String(v)];
    if (f?.type === 'month') return [tidyMonth(String(v)).replace('-', '/')];
    return [String(v)];
  };

  /** 說明裡用到一個檔案的寫法：](檔名)、](<檔名>)，檔名可能編碼過 */
  const refs = (name) => [...new Set([name, encodeURI(name), encodeURIComponent(name)])].flatMap((x) => [`](${x})`, `](<${x}>)`]);

  /** 這一筆的資料夾。真正的名稱可能有大寫（Game），網站比對時不分大小寫 */
  const folderOf = (r) => {
    const from = r.slug ? (Object.keys(folders).find((n) => n.toLowerCase() === r.slug) ?? null) : null;
    /** 從這裡改欄位：資料、表單、「已修改」一起更新 */
    r.put = (key, value) => {
      if (value === '' || (Array.isArray(value) && value.length === 0 && !(key in r.data))) {
        const { [key]: _, ...rest } = r.data;
        r.data = rest;
      } else r.data = { ...r.data, [key]: value };
      r.form?.set(key, value);
      touch();
    };
    const touch = () => {
      if (!rows.includes(r)) return;
      r.edited = true;
      bar.markDirty();
      r.refresh();
    };
    return createFolder({
      app,
      api,
      col,
      urls,
      slug: () => r.data[slugKey],
      taken: (dir, f) => dir !== r.copied && rows.some((x) => x !== r && x.data[slugKey] === dir && !(f.sha && x.folder?.files.some((y) => y.path === f.path && y.sha === f.sha))),
      from,
      files: from ? folders[from] : [],
      onChange: touch,
      onSent: () => bar.keepDraft(),
      onRemove: (path) => {
        const used = [];
        for (const f of col.fields) {
          const v = r.data[f.key];
          if (f.type === 'image' && v && r.folder.match(v) === path) r.put(f.key, '');
          else if (f.type === 'textarea' && typeof v === 'string' && refs(path).some((x) => v.includes(x))) used.push(f.label);
          else if (f.type === 'modules') used.push(...modulesUsing(v, path).map((name) => `互動模塊「${name}」`));
        }
        if (used.length > 0) app.toast(`${used.join('、')}還在用 ${path}，記得一起改。`, 'info');
      },
      onRename: (a, b) => {
        for (const f of col.fields) {
          const v = r.data[f.key];
          if (f.type === 'modules') {
            const next = renameInModules(v, a, b);
            if (JSON.stringify(next) !== JSON.stringify(v)) r.put(f.key, next);
          } else if (f.type === 'textarea' && typeof v === 'string') {
            // 說明裡的圖片和連結：](檔名)、](<檔名>)、](編碼過的檔名)
            const next = refs(a).reduce((t, old) => t.replaceAll(old, `](${/[\s()]/.test(b) || old.includes('<') ? `<${b}>` : b})`), v);
            if (next !== v) r.put(f.key, next);
          } else if (f.type === 'image' && v && r.folder.match(v) === a) r.put(f.key, r.folder.sitePath(b) ?? v.slice(0, v.lastIndexOf('/') + 1) + encodeName(b)); // 還沒填資料夾名稱：先只換檔名
        }
      },
    });
  };

  const makeRow = (data, flags = {}) => {
    // slug：網站上現在的資料夾名稱，用來看有沒有被改掉；新的一筆沒有
    const r = { key: ++keySeq, data, slug: undefined, form: null, open: false, isNew: false, edited: false, ...flags };
    if (folders) r.folder = folderOf(r);
    const name = h('span', { class: 'item-name' });
    const mark = h('span', { class: 'item-flag' });
    const summary = col.summaryField ? h('span', { class: 'item-summary' }) : null;
    // 窄螢幕放不下其他欄位，改接在標題下面
    const sub = summary || rest.length === 0 ? null : h('span', { class: 'item-summary is-narrow' });
    const date = sortKey ? h('span', { class: 'item-date mono' }) : null;
    const cells = rest.map((k) => ({ k, el: h('span', { class: `item-cell c-lo${field(k)?.type === 'tags' ? ' mono' : ''}` }) }));
    const head = h('button', { class: 'item-head', type: 'button', 'aria-expanded': 'false', onclick: () => toggle(r, !r.open) }, date, h('span', { class: 'item-title' }, h('span', { class: 'item-line' }, name, mark), summary, sub), cells.map((c) => c.el), icon('chevron', 16));
    const handle = h('button', { class: 'handle', type: 'button', title: '拖曳調整順序（也可以按上下鍵）' }, icon('grip', 16));
    r.panel = h('div', { class: 'item-panel', id: `panel-${r.key}`, hidden: true });
    r.li = h('li', { class: 'item' }, head, handle, r.panel);
    r.head = head;
    r.handle = handle;
    head.setAttribute('aria-controls', r.panel.id);

    handle.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      e.preventDefault();
      move(r, e.key === 'ArrowUp' ? -1 : 1);
      handle.focus();
    });
    handle.addEventListener('pointerdown', (e) => startDrag(r, e));

    r.refresh = () => {
      name.textContent = titleOf(r);
      if (summary) summary.textContent = String(r.data[col.summaryField] ?? '');
      if (date) date.replaceChildren(...cellOf(sortKey, r.data[sortKey]));
      for (const c of cells) c.el.replaceChildren(...cellOf(c.k, r.data[c.k]));
      if (sub) sub.textContent = rest.flatMap((k) => cellOf(k, r.data[k])).join('　');
      mark.textContent = r.isNew ? '新增' : r.edited ? '已修改' : '';
      r.li.classList.toggle('is-open', r.open);
      const sib = siblings(r);
      const i = sib.indexOf(r);
      handle.hidden = sib.length < 2;
      handle.setAttribute('aria-label', `調整「${titleOf(r)}」的順序：${sortKey ? '同日期' : ''}第 ${i + 1} 筆，共 ${sib.length} 筆，按上下鍵移動`);
      if (r.moves) {
        r.moves.hidden = sib.length < 2;
        r.up.disabled = i === 0;
        r.down.disabled = i === sib.length - 1;
      }
    };
    return r;
  };

  const toggle = (r, open, animate = true) => {
    if (r.open === open) return;
    r.open = open;
    r.head.setAttribute('aria-expanded', String(open));
    if (open) {
      buildPanel(r);
      r.panel.hidden = false;
      r.form.fit(); // 先把文字框撐到正確的高度，展開的動畫才不會停在一半再跳一下
      if (animate) slide(r.panel, true);
    } else {
      const done = () => {
        if (r.open) return;
        r.panel.hidden = true;
        r.panel.replaceChildren();
        r.form = null;
        r.moves = null;
      };
      if (animate) slide(r.panel, false).then(done);
      else done();
    }
    r.refresh();
  };

  const buildPanel = (r) => {
    const form = fieldsForm({ app, site, col, folder: r.folder }, col.fields, r.data, (f, { value, changed, committed }) => {
      if (!rows.includes(r)) return; // 圖片傳完時，這一筆已經被捨棄、刪掉，或換成舊版本了
      if (changed) {
        // 只更新這一個欄位。上傳圖片期間這一筆可能被收合又打開，所以用自己的 form，再同步到目前那份表單
        r.data = { ...r.data, [f.key]: value };
        r.edited = true;
        if (r.form && r.form !== form) r.form.set(f.key, value);
        bar.markDirty();
        r.refresh();
        if (f.type === 'image') r.folder?.redraw(); // 檔案清單上的「縮圖」標籤
      }
      // 日期改完（離開欄位）才重新排序，打字打到一半不會跳來跳去
      if (f.key === sortKey && committed) arrangeSoon(r);
    });
    r.form = form;
    if (col.files) buildFiles(r, form);
    r.up = h('button', { class: 'text-btn', type: 'button', onclick: () => move(r, -1, r.up) }, '上移');
    r.down = h('button', { class: 'text-btn', type: 'button', onclick: () => move(r, 1, r.down) }, '下移');
    r.moves = h('span', { class: 'moves' }, r.up, r.down);
    r.panel.replaceChildren(r.form.el, h('div', { class: 'item-actions' }, r.moves, h('button', { class: 'text-btn', type: 'button', onclick: () => duplicate(r) }, '複製'), h('button', { class: 'text-btn is-danger', type: 'button', onclick: () => remove(r) }, '刪除')));
  };

  /** 詳細說明的工具列和預覽；圖片直接寫檔名，所以要從資料夾裡找 */
  const addPreview = (r, box, wrap) => {
    const doc = h('div', { class: 'prose desc-preview', role: 'region', 'aria-label': '詳細說明預覽', hidden: true });
    const tools = markdownTools(box);
    const image = (src) => {
      let name = src;
      try {
        name = decodeURIComponent(src);
      } catch {}
      const file = r.folder?.images().find((n) => n.toLowerCase() === name.replace(/^\.\//, '').toLowerCase());
      return file ? r.folder.url(file) : previewUrl(src, site);
    };
    const btn = h('button', { class: 'text-btn', type: 'button', 'aria-pressed': 'false' }, '預覽');
    btn.addEventListener('click', () => {
      const show = doc.hidden;
      if (show) {
        const out = box.value.trim() ? renderMarkdown(box.value, { headingOffset: 1, image, folder: true }) : h('p', { class: 'note' }, '還沒有內容。');
        renderMath(out);
        doc.replaceChildren(out);
      }
      doc.hidden = !show;
      box.hidden = tools.hidden = show;
      btn.textContent = show ? '編輯' : '預覽';
      btn.setAttribute('aria-pressed', String(show));
    });
    wrap.querySelector('.field-head').append(btn);
    box.before(tools);
    box.after(doc);
  };

  /** 檔案區塊：放在詳細說明和互動模塊上面（它們會用到這裡的圖片；說明很長，放下面會找不到） */
  const buildFiles = (r, form) => {
    const imageKey = col.fields.find((f) => f.type === 'image')?.key;
    const textKey = col.fields.find((f) => f.type === 'textarea')?.key;
    const modules = col.fields.find((f) => f.type === 'modules')?.key;
    const before = form.field(textKey);
    form.field(modules).before(before);
    addPreview(r, form.control(textKey), before);
    if (!r.folder) return before.before(h('div', { class: 'field is-wide' }, h('span', { class: 'field-label' }, '檔案'), h('p', { class: 'field-error' }, `讀不到檔案清單：${filesError}`)));
    before.before(
      r.folder.panel({
        coverPath: () => (r.data[imageKey] ? r.folder.match(r.data[imageKey]) : r.folder.cover()),
        setCover: (path) => {
          const to = /^cover\./i.test(path) ? '' : r.folder.sitePath(path);
          if (to === null) {
            app.toast(`先填${field(slugKey).label}，才能指定縮圖。`, 'info');
            return form.control(slugKey).focus();
          }
          r.put(imageKey, to);
          r.folder.redraw();
        },
        insert: (path) => {
          const box = form.control(textKey);
          const caption = path.replace(/\.[^.]+$/, '').replace(/^\d+[\s._-]*/, '').replaceAll('_', ' ');
          const md = `![${caption}](${/[\s()]/.test(path) ? `<${path}>` : path})`;
          // 游標有放在說明裡就接在那一段後面，不然加在最後
          const at = box.selectionEnd > 0 && box.selectionEnd < box.value.length ? box.value.indexOf('\n', box.selectionEnd) : -1;
          const cut = at < 0 ? box.value.length : at;
          const text = [box.value.slice(0, cut).trimEnd(), md, box.value.slice(cut).trimStart()].filter(Boolean).join('\n\n');
          r.put(textKey, text);
          box.dispatchEvent(new Event('input'));
          app.toast('已放進詳細說明。', 'ok');
        },
        onRender: () => {
          form.control(modules).editor.refresh();
          form.control(imageKey).dispatchEvent(new Event('sync'));
        },
      }),
    );
  };

  // ---------- 排序與畫面更新 ----------

  // 改完日期直接點別的地方時，要等那一下點完再搬動項目，不然滑鼠底下的東西換了，點擊會落空
  let waiting = null;
  const settle = () => {
    if (!waiting) return;
    const r = waiting;
    waiting = null;
    arrange(r);
  };
  const arrangeSoon = (r) => {
    waiting = r;
    if (!pointerHeld()) return settle();
    window.addEventListener('pointerup', () => setTimeout(settle, 40), { once: true });
  };

  let layout = '';
  /**
   * 依日期重排（同日期維持目前順序）再放進畫面；順序沒變就只更新文字。
   * anchor：這一筆在畫面上的位置保持不動（正在編輯它），其他項目平滑移到新位置。
   */
  const arrange = (anchor = null) => {
    if (sortKey) {
      rows = rows
        .map((r) => ({ r, d: dateOf(r) }))
        .sort((a, b) => (a.d === b.d ? 0 : a.d < b.d ? 1 : -1))
        .map((x) => x.r);
    }
    empty.hidden = rows.length > 0;
    table.hidden = rows.length === 0;
    const next = rows.map((r) => r.key).join();
    if (next !== layout) {
      layout = next;
      const active = document.activeElement;
      const top = anchor?.li.isConnected ? anchor.li.getBoundingClientRect().top : null;
      const before = new Map(rows.filter((r) => r.li.isConnected).map((r) => [r, r.li.getBoundingClientRect().top]));
      list.replaceChildren(...rows.map((r) => r.li));
      if (top !== null) window.scrollBy(0, anchor.li.getBoundingClientRect().top - top);
      if (active && active !== document.activeElement && list.contains(active)) active.focus({ preventScroll: true });
      flip(before);
    }
    for (const r of rows) r.refresh();
    applyFilter();
  };

  /** FLIP：讓移動過的項目從原本位置滑到新位置 */
  const flip = (before, skip) => {
    if (reducedMotion()) return;
    for (const [r, top] of before) {
      if (r === skip || !r.li.isConnected) continue;
      const dy = top - r.li.getBoundingClientRect().top;
      if (Math.abs(dy) >= 1) r.li.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 320, easing: EASE });
    }
  };

  /** 和同日期的上一筆／下一筆交換 */
  const swap = (r, d) => {
    const sib = siblings(r);
    const other = sib[sib.indexOf(r) + d];
    if (!other) return null;
    const i = rows.indexOf(r);
    const j = rows.indexOf(other);
    [rows[i], rows[j]] = [rows[j], rows[i]];
    r.edited = true;
    bar.markDirty();
    return other;
  };

  const say = (r) => {
    const sib = siblings(r);
    app.announce(`已移到${sortKey ? '同日期的' : ''}第 ${sib.indexOf(r) + 1} 筆，共 ${sib.length} 筆`);
  };

  const move = (r, d, focus) => {
    if (!swap(r, d)) return;
    arrange();
    say(r);
    if (focus) (focus.disabled ? (d < 0 ? r.down : r.up) : focus).focus();
  };

  // 拖曳：項目跟著指標走，超過相鄰項目的一半就交換位置；只能在同日期的範圍內移動
  const startDrag = (r, e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    r.handle.focus({ preventScroll: true });
    r.handle.setPointerCapture(e.pointerId);
    let startY = e.pageY;
    let moved = false;
    r.li.classList.add('is-dragging');

    // 位置都用 offsetTop（不受動畫中的 transform 影響）
    const onMove = (ev) => {
      let dy = ev.pageY - startY;
      const d = dy > 0 ? 1 : -1;
      const sib = siblings(r);
      const other = sib[sib.indexOf(r) + d];
      if (other) {
        const mid = other.li.offsetTop + other.li.offsetHeight / 2;
        const passed = d > 0 ? r.li.offsetTop + r.li.offsetHeight + dy > mid : r.li.offsetTop + dy < mid;
        if (passed) {
          const before = new Map([[other, other.li.getBoundingClientRect().top]]);
          const old = r.li.offsetTop;
          swap(r, d);
          // 只搬對方，自己不離開 DOM，指標才不會斷掉
          if (d > 0) r.li.before(other.li);
          else r.li.after(other.li);
          startY += r.li.offsetTop - old;
          dy = ev.pageY - startY;
          flip(before);
          moved = true;
          for (const x of sib) x.refresh();
        }
      }
      // 到頂或到底時只能再多拉一點點（有阻力）
      const now = siblings(r);
      const stuck = !now[now.indexOf(r) + (dy > 0 ? 1 : -1)];
      r.li.style.transform = `translateY(${stuck ? Math.sign(dy) * Math.min(14, Math.abs(dy) * 0.25) : dy}px)`;
    };
    const onEnd = () => {
      r.handle.removeEventListener('pointermove', onMove);
      r.handle.removeEventListener('pointerup', onEnd);
      r.handle.removeEventListener('pointercancel', onEnd);
      const from = r.li.style.transform;
      r.li.style.transform = '';
      r.li.classList.remove('is-dragging');
      if (from && !reducedMotion()) r.li.animate([{ transform: from }, { transform: 'none' }], { duration: 260, easing: EASE });
      if (moved) {
        layout = ''; // DOM 已經直接改過，重新對齊一次
        arrange();
        say(r);
      }
    };
    r.handle.addEventListener('pointermove', onMove);
    r.handle.addEventListener('pointerup', onEnd);
    r.handle.addEventListener('pointercancel', onEnd);
  };

  // ---------- 新增、刪除、換掉整份 ----------

  const remove = async (r) => {
    const own = r.folder?.from ? folders[r.folder.from]?.length : 0;
    if (!(await app.confirm(`確定要刪除「${titleOf(r)}」？${own ? `資料夾裡的 ${own} 個檔案也會一起刪除。` : ''}按「儲存」後才會真的刪除。`, '刪除'))) return;
    const i = rows.indexOf(r);
    if (i < 0) return;
    r.removed = true;
    if (own) removed = [...removed, r.folder.from];
    rows.splice(i, 1);
    bar.markDirty();
    arrange();
    (rows[i] ?? rows[i - 1])?.head.focus({ preventScroll: true });
    if (rows.length === 0) addBtn.focus();
    app.announce('已刪除這一筆，儲存後生效');
  };

  /** 新的一筆放好之後：展開、捲到畫面中間、直接開始打標題 */
  const openNew = (r) => {
    bar.markDirty();
    arrange();
    toggle(r, true);
    r.li.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
    r.form.control(col.titleField)?.focus({ preventScroll: true });
  };

  const add = () => {
    const data = {};
    for (const f of col.fields) if (f.default !== undefined) data[f.key] = f.default;
    // 新的一筆先填這個月，會排在最上面；改日期後自動移到對的位置
    if (sortKey) data[sortKey] = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Taipei' }).slice(0, 7);
    const r = makeRow(data, { isNew: true });
    rows.unshift(r);
    openNew(r);
  };

  /** 用同樣的內容新增一筆（例如每年都有的比賽），放在原本那筆的下面。檔案也一起複製（內容已經在 GitHub 上，不用重傳），說明和模塊裡的圖才不會斷 */
  const duplicate = (from) => {
    settle();
    const data = structuredClone(from.data);
    if (slugKey) delete data[slugKey]; // 不能重複，留空讓人自己填
    const r = makeRow(data, { isNew: true });
    r.folder?.restore({ add: from.folder.sent() });
    r.copied = from.data[slugKey] ?? null; // 縮圖的網址還是原本那個資料夾，存檔時才換成自己的
    if (from.folder?.busy) app.toast('還在上傳的檔案不會一起複製。', 'info');
    rows.splice(rows.indexOf(from) + 1, 0, r);
    toggle(from, false, false);
    openNew(r);
    r.form.control(col.titleField)?.select();
    app.announce('已複製一筆，儲存後生效');
  };
  addBtn.addEventListener('click', add);

  /** from：草稿（還有 slugs、files、removed、copied） */
  const setRows = (items, from = {}) => {
    layout = '';
    removed = (from.removed ?? []).filter((x) => folders?.[x]);
    const slugs = slugKey ? slugsOf(items, from.slugs, from.removed) : [];
    rows = items.map((data, i) => makeRow(data, { slug: slugs[i] ?? undefined, copied: from.copied?.[i] ?? null }));
    if (folders) rows.forEach((r, i) => from.files?.[i] && r.folder.restore(from.files[i]));
    arrange();
    if (folders) drawOrphans();
    app.enter(list);
  };

  // ---------- 匯入整理好的 zip ----------

  const notes = h('div', { class: 'pack-notes', hidden: true });
  const packButtons = () => {
    const pick = h('input', { type: 'file', accept: '.zip,application/zip', hidden: true, tabindex: '-1' });
    const importBtn = h('button', { class: 'btn', type: 'button', onclick: () => pick.click() }, icon('upload'), h('span', {}, '匯入 zip'));
    pick.addEventListener('change', () => {
      const f = pick.files[0];
      pick.value = '';
      if (f) importPack(f, importBtn);
    });
    // 整頁都可以把 zip 拖進來（拖到檔案區塊上是當成給人下載的檔案）
    page.addEventListener('dragover', (e) => [...e.dataTransfer.items].some((i) => i.kind === 'file') && e.preventDefault());
    page.addEventListener('drop', (e) => {
      if (!e.dataTransfer.files.length) return;
      e.preventDefault();
      const f = [...e.dataTransfer.files].find((x) => /\.zip$/i.test(x.name));
      if (f) importPack(f, importBtn);
      else app.toast('圖片和其他檔案要拖到專案的「檔案」裡。', 'info');
    });
    const guide = h('button', { class: 'btn', type: 'button', title: '貼給其他專案的 AI，它會整理出可以匯入的 zip' }, icon('copy'), h('span', {}, '複製提示詞'));
    let text = null;
    const load = () => (text ??= app.api('GET', `${api}/pack-guide`).then((r) => r.text));
    // 先讀好，按下去才寫得進剪貼簿
    guide.addEventListener('pointerenter', () => load().catch(() => (text = null)));
    guide.addEventListener('focus', () => load().catch(() => (text = null)));
    guide.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(await load());
        guide.lastChild.textContent = '已複製';
        app.announce('提示詞已複製');
        setTimeout(() => (guide.lastChild.textContent = '複製提示詞'), 1600);
      } catch (err) {
        text = null;
        app.toast(err.name === 'NotAllowedError' ? '瀏覽器不讓網頁寫入剪貼簿，請再按一次。' : err.message, 'error');
      }
    });
    return [guide, importBtn, pick];
  };

  /** zip 裡的 projects.yaml 變成清單裡的專案，檔案放進各自的資料夾。按「儲存」才會放上網站 */
  const importPack = async (file, button) => {
    if (button.disabled) return;
    if (!folders) return app.toast(`讀不到專案的檔案（${filesError}），請重新整理後再匯入。`, 'error');
    button.disabled = true;
    try {
      const { readZip } = await import('../../zip.js');
      const name = col.source.slice(col.source.lastIndexOf('/') + 1);
      const find = (all) => all.filter((e) => e.path === name || e.path.endsWith(`/${name}`)).sort((a, b) => a.path.length - b.path.length)[0];
      const entries = await readZip(file, async (all) => (await find(all)?.file())?.text());
      const list = find(entries);
      if (!list) throw new Error(`zip 裡沒有 ${name}。要用「複製提示詞」讓 AI 整理出來的 zip；只是要給人下載的檔案，請拖到專案的「檔案」裡。`);
      const root = list.path.slice(0, -name.length);
      const { items, errors } = await app.api('POST', `${api}/parse`, { text: await (await list.file()).text() });
      if (items.length === 0) throw new Error(`zip 裡的 ${name} 是空的。`);
      const memo = entries.find((e) => e.path.toLowerCase() === `${root}notes.md`.toLowerCase());
      const memoText = memo ? await (await memo.file()).text() : '';
      // 全部解開了才開始改清單：有一個檔案壞掉時，什麼都不會變
      const packs = [];
      for (const item of named(items)) {
        const slug = String(item[slugKey] ?? '');
        const base = `${root}projects/${slug}/`;
        const inside = entries.filter((e) => e.path.startsWith(base));
        packs.push({ item, slug, files: await Promise.all(inside.map(async (e) => ({ path: e.path.slice(base.length), file: await e.file() }))) });
      }
      let last = null;
      let used = 0;
      const refused = [];
      for (const { item, slug, files } of packs) {
        const old = rows.find((r) => r.data[slugKey] === slug);
        if (old && !(await app.confirm(`已經有「${titleOf(old)}」（${slug}）。要換成 zip 裡的版本嗎？文字和檔案都會換掉。`, '換掉'))) continue;
        if (!page.isConnected) return;
        const r = old ?? makeRow(item, { isNew: true });
        if (old) {
          if (old.open) toggle(old, false, false);
          old.data = item;
          old.edited = true;
        } else rows.unshift(r);
        refused.push(...(await r.folder.replaceAll(files)));
        used += r.folder.files.length;
        last = r;
      }
      if (!last || !page.isConnected) return;
      bar.markDirty();
      arrange();
      for (const r of rows) if (r.open && r !== last) toggle(r, false, false);
      toggle(last, true, false);
      const wrong = errors.flat();
      notes.replaceChildren(
        h('div', { class: 'pack-head' }, h('p', {}, `已放進清單，${used} 個檔案。看過沒問題再按「儲存」。`), h('button', { class: 'text-btn is-quiet', type: 'button', onclick: () => (notes.hidden = true) }, '關閉')),
        wrong.length > 0 ? h('p', { class: 'field-error' }, `要修正：${wrong.join('；')}`) : '',
        ...refused.map((why) => h('p', { class: 'field-error' }, `沒有放進來：${why}`)),
        memoText.trim() ? h('details', { open: true }, h('summary', {}, '整理的 AI 留給你的話（不會放上網站）'), h('pre', {}, memoText.trim())) : '',
      );
      notes.hidden = false;
      scrollTo({ top: 0 });
    } catch (err) {
      failed(app, err);
    } finally {
      button.disabled = false;
    }
  };

  /** 沒有專案在用的資料夾：檔案還在網站上，但沒有頁面會連過去 */
  const orphans = h('div', { class: 'orphans' });
  const drawOrphans = () => {
    const used = new Set(rows.map((r) => r.folder?.from).filter(Boolean));
    const left = Object.keys(folders ?? {}).filter((n) => !used.has(n) && !removed.includes(n));
    orphans.replaceChildren(
      ...left.map((n) =>
        h('p', { class: 'note' }, `資料夾 ${n} 沒有專案在用（${folders[n].length} 個檔案，${formatSize(folders[n].reduce((s, f) => s + f.size, 0))}）`, h('button', { class: 'text-btn is-danger', type: 'button', onclick: async () => {
          if (!(await app.confirm(`確定要刪除資料夾 ${n} 和裡面的 ${folders[n].length} 個檔案？按「儲存」後才會真的刪除。`, '刪除'))) return;
          removed = [...removed, n];
          bar.markDirty();
          drawOrphans();
        } }, '刪除')),
      ),
    );
  };

  // ---------- 組合 ----------

  const headBox = page.querySelector('.page-head');
  headBox.querySelector('.actions').replaceChildren(...(col.packGuide ? packButtons() : []), addBtn);
  headBox.append(
    h('p', { class: 'page-desc' }, col.description),
    ...metaRow(app, site, {
      source: col.source,
      historyPath: `${api}/history`,
      busy: () => bar.saving,
      onLoad: ({ items, folders: then }) => {
        setRows(named(items));
        bar.markDirty();
        if (!folders || !then) return '';
        let back = 0;
        let lost = 0;
        for (const r of rows) {
          const name = Object.keys(then).find((n) => n.toLowerCase() === r.data[slugKey]);
          if (!name) continue;
          const [a, b] = r.folder.bringBack(then[name]);
          back += a;
          lost += b;
        }
        drawOrphans();
        return [back > 0 && `放回 ${back} 個檔案`, lost > 0 && `${lost} 個檔案的類型現在不能放`].filter(Boolean).join('，');
      },
    }),
  );
  const tools = h('div', { class: 'toolbar' }, filter.el, total);
  const saved = draft.load();
  /** 草稿裡的檔案有沒有還沒存的。存檔成功但沒收到回應時，草稿會留著，內容其實都在網站上了 */
  const filesLeft = (d) => {
    if (!folders) return Boolean(d.files?.some(Boolean) || d.removed?.length > 0);
    if (d.removed?.some((x) => folders[x])) return true;
    const slugs = slugsOf(d.items, d.slugs, d.removed);
    return Boolean(d.files?.some((f, i) => {
      const now = f && (folders[Object.keys(folders).find((n) => n.toLowerCase() === slugs[i])] ?? []);
      return f && (f.add.some((a) => !now.some((x) => x.path === a.path && x.sha === a.sha)) || f.remove.some((p) => now.some((x) => x.path === p)));
    }));
  };
  const notice =
    saved && Array.isArray(saved.items) && (canonical(saved.items) !== canonical(live) || filesLeft(saved))
      ? draftNotice(app, saved, saved.sha !== sha, {
          lock: [headBox.querySelector('.actions'), headBox.querySelector('.page-meta'), tools, table, empty, orphans],
          // 讀不到檔案清單時接著改，草稿裡傳好的檔案會被蓋掉
          blocked: () => (!folders && filesLeft(saved) ? `讀不到專案的檔案（${filesError}）。先重新整理，再接著改。` : ''),
          onRestore: () => {
            setRows(named(saved.items), saved);
            bar.markDirty();
          },
          onDrop: draft.clear,
        })
      : null;
  if (saved && !notice) draft.clear();
  page.replaceChildren(headBox, ...(notice ? [notice] : []), notes, tools, empty, table, none, orphans);
  setRows(live);
  // 幾筆而已就不需要篩選
  filter.el.hidden = res.items.length < 6;
  if (openKey) {
    const hit = rows.find((r) => itemKey(col, r.data) === openKey);
    app.replaceHash(`${BASE}/${site.id}/${col.id}`);
    if (hit) {
      toggle(hit, true, false);
      hit.li.scrollIntoView({ block: 'center' });
      hit.head.focus({ preventScroll: true });
    }
  }
}

// ---------------- 物件（個人資料） ----------------

export async function objectEditor(page, app, site, col, alive) {
  const api = collectionApi(site, col);
  const res = await app.api('GET', api);
  if (!alive()) return;
  let sha = res.sha;
  let form = null;
  /** GitHub 上目前的內容。舊版本和舊草稿裡沒有的欄位（後來才加的）用這個補，不能變成空白存回去 */
  let current = res.data;
  const draft = draftStore(`${site.id}/${col.id}`);
  const box = h('div', { class: 'form-narrow' });
  const setData = (data) => {
    form = fieldsForm({ app, site, col }, col.fields, data, (_, { changed }) => changed && bar.markDirty());
    box.replaceChildren(form.el);
    app.enter(form.el);
  };
  const bar = saveBar(app, site, {
    draft,
    snapshot: () => ({ sha, data: form.get() }),
    reload: async () => {
      const fresh = await app.api('GET', api).catch((err) => failed(app, err));
      if (!fresh) return false;
      sha = fresh.sha;
      current = fresh.data;
      setData(fresh.data);
      return true;
    },
    onSave: async (message) => {
      form.clearErrors();
      try {
        const data = form.get();
        const out = await app.api('PUT', api, { sha, data, message });
        sha = out.sha;
        current = data;
        return out;
      } catch (err) {
        failed(app, err, form);
        return null;
      }
    },
  });
  const headBox = page.querySelector('.page-head');
  headBox.append(
    h('p', { class: 'page-desc' }, col.description),
    ...metaRow(app, site, {
      source: col.source,
      historyPath: `${api}/history`,
      busy: () => bar.saving,
      onLoad: ({ data }) => {
        setData({ ...current, ...data });
        bar.markDirty();
      },
    }),
  );
  setData(res.data);
  const saved = draft.load();
  const drafted = { ...current, ...saved?.data };
  // 草稿和目前內容一樣就不用問
  const same = !saved?.data || JSON.stringify(drafted) === JSON.stringify(form.get());
  if (saved && same) draft.clear();
  page.replaceChildren(
    headBox,
    ...(saved && !same
      ? [
          draftNotice(app, saved, saved.sha !== sha, {
            lock: [headBox.querySelector('.page-meta'), box],
            onRestore: () => {
              setData(drafted);
              bar.markDirty();
            },
            onDrop: draft.clear,
          }),
        ]
      : []),
    box,
  );
}
