// 清單（獎項、專案）與物件（個人資料）的編輯
// 清單是表格：每個欄位一直行，點一列就在原地展開表單。
// 有 sortField 的清單依日期由新到舊自動排序，同日期的項目可以拖曳（或用上下鍵）調整順序。
import { h, icon, reducedMotion } from '../../ui.js';
import { draftStore } from '../../drafts.js';
import { fieldsForm, tidyMonth } from './form.js';
import { BASE, collectionApi, draftNotice, failed, filterBox, metaRow, saveBar } from './shared.js';

const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';

// 滑鼠或手指現在是不是按著
let held = false;
window.addEventListener('pointerdown', () => (held = true), true);
for (const t of ['pointerup', 'pointercancel']) window.addEventListener(t, () => (held = false), true);
const pointerHeld = () => held;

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
const WIDTH = { month: '5.5rem', date: '6.5rem', select: '5rem', tags: 'minmax(7rem, 15rem)', text: 'minmax(6rem, 11rem)' };

/** 搜尋結果用來指定一筆的 key：同名的獎項每年都有，所以連日期一起比對 */
export const itemKey = (col, data) => [col.sortField && data[col.sortField], data[col.titleField]].filter(Boolean).join(' ');

/** openKey：進來就打開這一筆（itemKey） */
export async function listEditor(page, app, site, col, alive, openKey) {
  const api = collectionApi(site, col);
  const res = await app.api('GET', api);
  if (!alive()) return;
  let sha = res.sha;
  /** 網站上現在的內容（最後一次讀到或存好的） */
  let live = res.items;
  let keySeq = 0;
  /** 每一筆：{ key, data（原始物件，含設定以外的欄位）, li, form（展開後才有）, open, isNew, edited, refresh() } */
  let rows = [];

  const draft = draftStore(`${site.id}/${col.id}`);
  const sortKey = col.sortField;
  /** 當作網址的欄位（專案的資料夾名稱） */
  const slugKey = col.fields.find((f) => f.type === 'slug')?.key;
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
  const snapshot = () => ({ sha, items: rows.map((r) => r.data), ...(slugKey && { slugs: rows.map((r) => r.slug ?? null) }) });

  /** 載入舊版本（或沒有記下名稱的草稿）時，每一筆是網站上的哪一個資料夾：名稱相同的，不然就是標題相同的 */
  const slugsOf = (items) => {
    const left = new Set(live.map((d) => d[slugKey]));
    const same = items.map((d) => (left.delete(d[slugKey]) ? d[slugKey] : null));
    return items.map((d, i) => {
      if (same[i]) return same[i];
      const old = live.find((x) => left.has(x[slugKey]) && x[col.titleField] === d[col.titleField]);
      if (old) left.delete(old[slugKey]);
      return old?.[slugKey] ?? null;
    });
  };
  const bar = saveBar(app, site, {
    draft,
    snapshot,
    reload: async () => {
      const fresh = await app.api('GET', api).catch((err) => failed(app, err));
      if (!fresh) return false;
      sha = fresh.sha;
      live = fresh.items;
      setRows(live);
      return true;
    },
    onSave: async (message) => {
      settle();
      // 改了資料夾名稱（網址）：檔案不會跟著搬，先問清楚
      const renamed = rows.filter((r) => slugKey && r.data[slugKey] && r.slug !== r.data[slugKey] && live.some((d) => d[slugKey] === r.slug));
      const changes = renamed.map((r) => `「${titleOf(r)}」的${field(slugKey).label}從 ${r.slug} 改成 ${r.data[slugKey]}`).join('；');
      if (changes && !(await app.confirm(`${changes}。舊網址會失效，repo 裡的資料夾也要一起改名，不然圖片和下載會不見。確定要儲存？`, '儲存'))) return null;
      const sent = [...rows]; // 錯誤訊息的「第幾筆」對應送出當下的順序
      // 先當成存好了，失敗再標回來：這樣存檔途中又改的那幾筆，標記才會留著
      const edited = new Set(sent.filter((r) => r.edited));
      const items = sent.map((r) => r.data);
      for (const r of sent) r.edited = false;
      try {
        const out = await app.api('PUT', api, { sha, items, message });
        sha = out.sha;
        live = items;
        for (const [i, r] of sent.entries()) {
          r.isNew = false;
          r.slug = slugKey && items[i][slugKey];
          r.form?.clearErrors();
          r.refresh();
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
          first ??= r.form.showErrors(mine);
        });
        applyFilter(); // 有錯的那幾筆可能正被篩選藏起來
        first?.focus();
        app.toast(err.message, 'error');
        return null;
      }
    },
  });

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

  const makeRow = (data, flags = {}) => {
    // slug：網站上現在的資料夾名稱，用來看有沒有被改掉；新的一筆沒有
    const r = { key: ++keySeq, data, slug: undefined, form: null, open: false, isNew: false, edited: false, ...flags };
    const name = h('span', { class: 'item-name' });
    const mark = h('span', { class: 'item-flag' });
    const star = col.highlightField ? h('span', { class: 'item-star', title: field(col.highlightField)?.label }, icon('star', 14), h('span', { class: 'sr-only' }, field(col.highlightField)?.label)) : null;
    const summary = col.summaryField ? h('span', { class: 'item-summary' }) : null;
    // 窄螢幕放不下其他欄位，改接在標題下面
    const sub = summary || rest.length === 0 ? null : h('span', { class: 'item-summary is-narrow' });
    const date = sortKey ? h('span', { class: 'item-date mono' }) : null;
    const cells = rest.map((k) => ({ k, el: h('span', { class: `item-cell c-lo${field(k)?.type === 'tags' ? ' mono' : ''}` }) }));
    const head = h('button', { class: 'item-head', type: 'button', 'aria-expanded': 'false', onclick: () => toggle(r, !r.open) }, date, h('span', { class: 'item-title' }, h('span', { class: 'item-line' }, name, star, mark), summary, sub), cells.map((c) => c.el), icon('chevron', 16));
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
      if (star) star.hidden = r.data[col.highlightField] !== true;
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
    const form = fieldsForm({ app, site, col }, col.fields, r.data, (f, { value, changed, committed }) => {
      if (!rows.includes(r)) return; // 圖片傳完時，這一筆已經被捨棄、刪掉，或換成舊版本了
      if (changed) {
        // 只更新這一個欄位。上傳圖片期間這一筆可能被收合又打開，所以用自己的 form，再同步到目前那份表單
        r.data = { ...r.data, [f.key]: value };
        r.edited = true;
        if (r.form && r.form !== form) r.form.set(f.key, value);
        bar.markDirty();
        r.refresh();
      }
      // 日期改完（離開欄位）才重新排序，打字打到一半不會跳來跳去
      if (f.key === sortKey && committed) arrangeSoon(r);
    });
    r.form = form;
    r.up = h('button', { class: 'text-btn', type: 'button', onclick: () => move(r, -1, r.up) }, '上移');
    r.down = h('button', { class: 'text-btn', type: 'button', onclick: () => move(r, 1, r.down) }, '下移');
    r.moves = h('span', { class: 'moves' }, r.up, r.down);
    r.panel.replaceChildren(r.form.el, h('div', { class: 'item-actions' }, r.moves, h('button', { class: 'text-btn', type: 'button', onclick: () => duplicate(r) }, '複製'), h('button', { class: 'text-btn is-danger', type: 'button', onclick: () => remove(r) }, '刪除')));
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
    if (!(await app.confirm(`確定要刪除「${titleOf(r)}」？按「儲存」後才會真的刪除。`, '刪除'))) return;
    const i = rows.indexOf(r);
    if (i < 0) return;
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

  /** 用同樣的內容新增一筆（例如每年都有的比賽），放在原本那筆的下面 */
  const duplicate = (from) => {
    settle();
    const data = structuredClone(from.data);
    if (slugKey) delete data[slugKey]; // 不能重複，留空讓人自己填
    const r = makeRow(data, { isNew: true });
    rows.splice(rows.indexOf(from) + 1, 0, r);
    toggle(from, false, false);
    openNew(r);
    r.form.control(col.titleField)?.select();
    app.announce('已複製一筆，儲存後生效');
  };
  addBtn.addEventListener('click', add);

  const setRows = (items, slugs) => {
    layout = '';
    slugs ??= slugKey ? slugsOf(items) : [];
    rows = items.map((data, i) => makeRow(data, { slug: slugs[i] ?? undefined }));
    arrange();
    app.enter(list);
  };

  // ---------- 組合 ----------

  const headBox = page.querySelector('.page-head');
  headBox.querySelector('.actions').replaceChildren(addBtn);
  headBox.append(
    h('p', { class: 'page-desc' }, col.description),
    ...metaRow(app, site, {
      source: col.source,
      historyPath: `${api}/history`,
      onLoad: ({ items }) => {
        setRows(items);
        bar.markDirty();
      },
    }),
  );
  const tools = h('div', { class: 'toolbar' }, filter.el, total);
  const saved = draft.load();
  const notice =
    saved && Array.isArray(saved.items) && JSON.stringify(saved.items) !== JSON.stringify(res.items)
      ? draftNotice(app, saved, saved.sha !== sha, {
          lock: [headBox.querySelector('.actions'), headBox.querySelector('.page-meta'), tools, table, empty],
          onRestore: () => {
            setRows(saved.items, saved.slugs);
            bar.markDirty();
          },
          onDrop: draft.clear,
        })
      : null;
  if (saved && !notice) draft.clear();
  page.replaceChildren(headBox, ...(notice ? [notice] : []), tools, empty, table, none);
  setRows(res.items);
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
      setData(fresh.data);
      return true;
    },
    onSave: async (message) => {
      form.clearErrors();
      try {
        const out = await app.api('PUT', api, { sha, data: form.get(), message });
        sha = out.sha;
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
      onLoad: ({ data }) => {
        setData(data);
        bar.markDirty();
      },
    }),
  );
  setData(res.data);
  const saved = draft.load();
  // 草稿和目前內容一樣就不用問
  const same = !saved?.data || JSON.stringify(saved.data) === JSON.stringify(form.get());
  if (saved && same) draft.clear();
  page.replaceChildren(
    headBox,
    ...(saved && !same
      ? [
          draftNotice(app, saved, saved.sha !== sha, {
            lock: [headBox.querySelector('.page-meta'), box],
            onRestore: () => {
              setData(saved.data);
              bar.markDirty();
            },
            onDrop: draft.clear,
          }),
        ]
      : []),
    box,
  );
}
