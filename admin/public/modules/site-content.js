// 「網站內容」介面
// 路由：#/m/site-content                     → 網站清單
//       #/m/site-content/<site>              → 第一個內容類別
//       #/m/site-content/<site>/<col>        → 編輯清單／物件／文章列表
//       #/m/site-content/<site>/<col>/<slug> → 編輯文章（new＝新文章）
import { h, ext, timeAgo, reducedMotion, renderMarkdown } from '../ui.js';

const BASE = '#/m/site-content';
const IS_MAC = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
let sitesCache = null;

export async function mount(el, app, route) {
  if (!sitesCache) sitesCache = (await app.api('GET', '/m/site-content/sites')).sites;
  const [siteId, colId, slug] = route;

  if (!siteId) {
    if (sitesCache.length === 1) return app.navigate(`${BASE}/${sitesCache[0].id}`);
    return renderSites(el);
  }
  const site = sitesCache.find((s) => s.id === siteId);
  if (!site) return notFound(el, '找不到這個網站。', BASE, '所有網站');
  if (!colId) return app.navigate(`${BASE}/${site.id}/${site.collections[0].id}`);
  const col = site.collections.find((c) => c.id === colId);
  if (!col) return notFound(el, '找不到這個內容類別。', `${BASE}/${site.id}`, site.name);

  const body = h('div', { class: 'col-body' }, h('p', { class: 'loading' }, '載入中…'));
  el.replaceChildren(siteHeader(app, site, col, Boolean(slug)), body);

  if (col.type === 'yaml-list') return listEditor(body, app, site, col);
  if (col.type === 'yaml-object') return objectEditor(body, app, site, col);
  if (slug) return postEditor(body, app, site, col, slug);
  return postList(body, app, site, col);
}

// ---------------- 共用 ----------------

function notFound(el, text, href, label) {
  el.replaceChildren(h('div', { class: 'view empty-state' }, h('p', {}, text), h('a', { class: 'link', href }, `回到${label}`)));
}

function renderSites(el) {
  el.replaceChildren(
    h(
      'div',
      { class: 'view' },
      h('header', { class: 'page-head' }, h('h1', { class: 'page-title' }, '網站內容')),
      h(
        'ul',
        { class: 'module-list' },
        sitesCache.map((s) =>
          h(
            'li',
            { class: 'module-item' },
            h('a', { class: 'module-link', href: `${BASE}/${s.id}` }, h('span', { class: 'module-name' }, s.name), h('span', { class: 'arrow', 'aria-hidden': 'true' }, '→')),
            h('p', { class: 'module-desc mono' }, s.url.replace(/^https?:\/\//, ''), ' · ', s.repo),
          ),
        ),
      ),
    ),
  );
}

function siteHeader(app, site, col, inEntry) {
  const deploy = h('p', { class: 'deploy', 'aria-live': 'polite' });
  loadDeploys(app, site, deploy);
  return h(
    'header',
    { class: 'page-head' },
    h('div', { class: 'page-title-row' }, h('h1', { class: 'page-title' }, site.name), h('div', { class: 'head-links' }, ext(site.url, '網站'), ext(site.repoUrl, 'GitHub'))),
    deploy,
    h(
      'nav',
      { class: 'tabs', 'aria-label': '內容類別' },
      site.collections.map((c) =>
        h('a', { class: 'tab', href: `${BASE}/${site.id}/${c.id}`, 'aria-current': c.id === col.id && !inEntry ? 'page' : c.id === col.id ? 'true' : undefined }, c.label),
      ),
    ),
  );
}

/** 類別說明＋檔案位置（點了開 GitHub） */
function intro(site, col) {
  const path = col.source.replace(/\/$/, '');
  const href = `${site.repoUrl}/${col.type === 'markdown-folder' ? 'tree' : 'blob'}/${site.branch}/${path}`;
  return h('div', { class: 'col-intro' }, col.description && h('p', { class: 'col-desc' }, col.description), h('p', { class: 'col-source' }, ext(href, col.source, 'link link-quiet mono')));
}

// 部署狀態：載入一次；剛存檔後每 8 秒更新，最多 4 分鐘
let pollTimer = null;
async function loadDeploys(app, site, el, until = 0) {
  clearTimeout(pollTimer);
  try {
    const { available, runs } = await app.api('GET', `/m/site-content/sites/${site.id}/deploys`);
    if (!el.isConnected) return;
    if (!available) {
      el.replaceChildren('部署狀態：token 沒有 Actions 讀取權限，無法顯示。');
      return;
    }
    const run = runs[0];
    if (!run) {
      el.replaceChildren('還沒有部署紀錄。');
    } else {
      const running = run.status !== 'completed';
      const label = running ? '部署中…' : run.conclusion === 'success' ? '已部署' : run.conclusion === 'cancelled' ? '部署已取消' : '部署失敗';
      const cls = running ? 'is-running' : run.conclusion === 'success' ? 'is-ok' : 'is-bad';
      el.replaceChildren(
        h('span', { class: `dot ${cls}`, 'aria-hidden': 'true' }),
        h('span', {}, `${label}・${run.name}・${timeAgo(run.createdAt)}`),
        ' ',
        ext(run.url, '紀錄', 'link link-quiet'),
      );
      if (running && !until) until = Date.now() + 4 * 60_000;
    }
  } catch {
    if (el.isConnected) el.replaceChildren('無法取得部署狀態。');
  }
  if (until && Date.now() < until && el.isConnected) {
    pollTimer = setTimeout(() => loadDeploys(app, site, el, until), 8000);
  }
}

function startDeployWatch(app, site) {
  const el = document.querySelector('.deploy');
  if (el) setTimeout(() => loadDeploys(app, site, el, Date.now() + 4 * 60_000), 2500);
}

/** 存檔失敗：欄位錯誤標在欄位旁邊，衝突提供重新載入 */
function failed(app, err, form) {
  if (err.status === 400 && Array.isArray(err.details) && form) {
    form.showErrors(err.details)?.focus();
    app.toast(err.message, 'error');
    return;
  }
  if (err.status === 409) {
    app.toast(err.message, 'error', { label: '重新載入', onclick: () => location.reload() });
    return;
  }
  app.toast(err.message ?? '發生錯誤。', 'error');
}

/**
 * 底部存檔列：commit 說明、「未儲存的變更」提示、Ctrl/⌘+S、儲存按鈕（儲存中／已儲存狀態）。
 * 平常跟在內容後面；有未儲存的變更時才固定在畫面底部。
 * onSave(message) 成功時回傳 API 結果，失敗時自己顯示錯誤並回傳 null。
 */
function saveBar(app, site, { label = '儲存變更', ready = false, onSave, onSaved }) {
  const msg = h('input', { class: 'input savebar-msg', type: 'text', maxlength: 120, placeholder: '這次改了什麼？（選填，會寫進 commit）', 'aria-label': '這次修改的說明（選填）' });
  const text = h('span', { class: 'save-text' }, label);
  const btn = h('button', { class: 'btn btn-primary save-btn', type: 'button', 'aria-keyshortcuts': 'Control+S Meta+S' }, h('span', { class: 'save-icon', 'aria-hidden': 'true' }), text);
  const hint = h('span', { class: 'save-hint mono', 'aria-hidden': 'true' }, IS_MAC ? '⌘S' : 'Ctrl+S');
  const state = h('span', { class: 'save-state' }, '未儲存的變更');
  let phase = 'idle';
  let changedWhileSaving = false;
  let doneTimer = 0;

  const el = h('div', { class: 'savebar' }, msg, h('div', { class: 'savebar-actions' }, state, hint, btn));

  // 儲存中、剛存好時存檔列維持固定在底部，讓人看得到結果；回到 idle 時淡出再放回原位
  const unpin = () => {
    if (!el.classList.contains('is-pinned')) return;
    const r = el.getBoundingClientRect();
    const stuck = Math.abs(r.bottom - innerHeight) < 2 && !document.documentElement.classList.contains('is-dirty');
    if (!stuck || reducedMotion()) return el.classList.remove('is-pinned');
    el.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(8px)' }], { duration: 200, easing: 'ease-in' }).finished.then(
      () => phase === 'idle' && el.classList.remove('is-pinned'),
      () => {},
    );
  };

  // idle：沒有變更　ready：可以儲存　saving：儲存中　done：剛存好（1.6 秒後回到 idle）
  const set = (p) => {
    phase = p;
    clearTimeout(doneTimer);
    if (p === 'saving' || p === 'done') el.classList.add('is-pinned');
    else if (p === 'ready') el.classList.remove('is-pinned');
    else unpin();
    btn.dataset.phase = p;
    btn.setAttribute('aria-disabled', String(p !== 'ready'));
    if (p === 'saving') btn.setAttribute('aria-busy', 'true');
    else btn.removeAttribute('aria-busy');
    text.textContent = p === 'saving' ? '儲存中…' : p === 'done' ? '已儲存' : label;
    if (p === 'done') doneTimer = setTimeout(() => phase === 'done' && set('idle'), 1600);
  };
  set(ready ? 'ready' : 'idle');

  const run = async () => {
    if (!btn.isConnected || phase === 'saving') return;
    if (phase !== 'ready') {
      app.toast('目前沒有需要儲存的變更。', 'info');
      return;
    }
    changedWhileSaving = false;
    set('saving');
    let res = null;
    try {
      res = await onSave(msg.value.trim());
    } catch (err) {
      app.toast(err?.message ?? '發生錯誤。', 'error');
    }
    if (!res) {
      set('ready');
      return;
    }
    msg.value = '';
    if (changedWhileSaving) {
      set('ready');
    } else {
      app.setDirty(false);
      set(res.unchanged ? 'idle' : 'done');
    }
    if (res.unchanged) app.toast('內容沒有變化，不用存檔。', 'info');
    else {
      app.toast('已儲存，網站約 1–2 分鐘後更新。', 'ok');
      startDeployWatch(app, site);
    }
    onSaved?.(res);
  };
  btn.addEventListener('click', run);
  app.onSave(run);

  return {
    el,
    get message() {
      return msg.value.trim();
    },
    markDirty() {
      app.setDirty(true);
      if (phase === 'saving') changedWhileSaving = true;
      else set('ready');
    },
  };
}

// ---------------- 欄位表單 ----------------

let uid = 0;

/** 依欄位設定產生表單；回傳 { el, get(), clearErrors(), showErrors() } */
function fieldsForm(fields, values, onChange) {
  const controls = new Map();
  const errorEls = new Map();

  const nodes = fields.map((f) => {
    const id = `f${++uid}`;
    const v = values?.[f.key];
    let control;
    switch (f.type) {
      case 'textarea':
        control = h('textarea', { class: 'input textarea', id, rows: 3, value: v ?? '', maxlength: f.max });
        break;
      case 'boolean':
        control = h('input', { class: 'check', id, type: 'checkbox', checked: Boolean(v ?? f.default) });
        break;
      case 'select':
        control = h(
          'select',
          { class: 'input select', id },
          !f.required && h('option', { value: '' }, '（未選）'),
          f.options.map((o) => h('option', { value: o.value, selected: (v ?? f.default) === o.value }, o.label)),
        );
        break;
      case 'tags':
        control = h('input', { class: 'input', id, type: 'text', value: Array.isArray(v) ? v.join(', ') : v ?? '', placeholder: f.placeholder ?? '' });
        break;
      case 'date':
        control = h('input', { class: 'input input-short', id, type: 'date', value: v ?? '' });
        break;
      default:
        control = h('input', {
          class: `input${f.type === 'month' ? ' input-short mono' : ''}`,
          id,
          type: f.type === 'url' ? 'url' : f.type === 'email' ? 'email' : 'text',
          value: v ?? '',
          placeholder: f.placeholder ?? (f.type === 'month' ? 'YYYY-MM' : f.type === 'url' ? 'https://…' : ''),
          inputmode: f.type === 'month' ? 'numeric' : undefined,
          spellcheck: f.type === 'url' || f.type === 'email' ? 'false' : undefined,
        });
    }
    control.addEventListener('input', () => onChange?.());
    control.addEventListener('change', () => onChange?.());
    if (control.tagName === 'TEXTAREA') autoGrow(control);
    controls.set(f.key, { f, control });
    const err = h('p', { class: 'field-error', id: `${id}-err` });
    errorEls.set(f.key, { err, control, label: f.label });
    const help = f.help ? h('p', { class: 'field-help', id: `${id}-help` }, f.help) : null;
    control.setAttribute('aria-describedby', [help && `${id}-help`, `${id}-err`].filter(Boolean).join(' '));
    if (f.required) control.setAttribute('aria-required', 'true');

    if (f.type === 'boolean') {
      return h('div', { class: 'field field-check' }, h('label', { class: 'check-label', for: id }, control, h('span', {}, f.label)), help, err);
    }
    // 有字數上限的欄位，在標籤右邊顯示「12 / 500」
    let counter = null;
    if (f.max) {
      counter = h('span', { class: 'counter mono', 'aria-hidden': 'true' });
      const sync = () => {
        counter.textContent = `${control.value.length} / ${f.max}`;
        counter.classList.toggle('is-near', control.value.length > f.max * 0.9);
      };
      control.addEventListener('input', sync);
      sync();
    }
    return h(
      'div',
      { class: 'field' },
      h('div', { class: 'field-head' }, h('label', { class: 'field-label', for: id }, f.label, f.required && h('span', { class: 'req', 'aria-hidden': 'true' }, ' *')), counter),
      control,
      help,
      err,
    );
  });

  return {
    el: h('div', { class: 'fields' }, nodes),
    get() {
      const out = {};
      for (const [key, { f, control }] of controls) {
        if (f.type === 'boolean') out[key] = control.checked;
        else if (f.type === 'tags') out[key] = control.value.split(/[,，、]/).map((s) => s.trim()).filter(Boolean);
        else out[key] = control.value;
      }
      return out;
    },
    clearErrors() {
      for (const { err, control } of errorEls.values()) {
        err.textContent = '';
        control.removeAttribute('aria-invalid');
      }
    },
    /** details: [{ path: 'data.title' 或已去掉前綴的 'title', message }]；回傳第一個有錯的欄位 */
    showErrors(details) {
      this.clearErrors();
      let first = null;
      for (const d of details) {
        const key = d.path.replace(/^data\./, '');
        const hit = errorEls.get(key);
        if (!hit) continue;
        // 錯誤就顯示在欄位底下，開頭的「第 N 筆的」「欄位名稱：」都是多餘的
        let text = d.message.replace(/^第 \d+ 筆的/, '');
        if (text.startsWith(`${hit.label}：`)) text = text.slice(hit.label.length + 1);
        hit.err.textContent = text;
        hit.control.setAttribute('aria-invalid', 'true');
        first ??= hit.control;
      }
      return first;
    },
  };
}

/** 文字框跟著內容長高（不在框內另外捲動） */
function autoGrow(ta) {
  const fit = () => {
    if (!ta.isConnected || ta.hidden) return;
    ta.style.height = 'auto';
    ta.style.height = `${ta.scrollHeight + 2}px`;
  };
  ta.addEventListener('input', fit);
  requestAnimationFrame(fit);
  return fit;
}

// ---------------- 清單（獎項、專案） ----------------

async function listEditor(el, app, site, col) {
  const { sha: initialSha, items: initial } = await app.api('GET', `/m/site-content/sites/${site.id}/collections/${col.id}`);
  let sha = initialSha;
  let keySeq = 0;
  // 每一筆：{ key（畫面用的固定編號）, data（原始物件，含設定以外的欄位）, form（展開後才建立）, open, isNew, edited, entering }
  let rows = initial.map((data) => ({ key: ++keySeq, data, form: null, open: false, isNew: false, edited: false }));
  const list = h('ol', { class: 'rows', 'aria-label': `${col.label}清單` });
  const count = h('span', { class: 'count' });
  const addBtn = h('button', { class: 'btn', type: 'button' }, h('span', { 'aria-hidden': 'true' }, '＋'), '新增一筆');
  const emptyAdd = h('button', { class: 'btn', type: 'button' }, h('span', { 'aria-hidden': 'true' }, '＋'), '新增第一筆');
  const empty = h(
    'div',
    { class: 'empty-state', hidden: true },
    h('p', {}, `還沒有任何${col.label}。`),
    h('p', { class: 'empty-hint' }, '新增後填好欄位，再按「儲存變更」寫回網站。'),
    emptyAdd,
  );
  const toolbar = h('div', { class: 'toolbar' }, count, addBtn);

  const bar = saveBar(app, site, {
    onSave: async (message) => {
      collect();
      try {
        const res = await app.api('PUT', `/m/site-content/sites/${site.id}/collections/${col.id}`, { sha, items: rows.map((r) => r.data), message });
        sha = res.sha;
        // 不重畫整個清單，免得焦點跑掉；只拿掉「新增／已修改」記號和錯誤
        for (const r of rows) {
          r.isNew = false;
          r.edited = false;
          r.form?.clearErrors();
        }
        list.querySelectorAll('.row').forEach((li) => li.classList.remove('is-new', 'is-edited'));
        return res;
      } catch (err) {
        if (err.status === 400 && Array.isArray(err.details)) {
          // 展開有錯的那幾筆，把錯誤標在欄位旁邊
          const bad = new Set(err.details.map((d) => Number(/^items\[(\d+)\]/.exec(d.path)?.[1])).filter((n) => !Number.isNaN(n)));
          rows.forEach((r, i) => {
            if (bad.has(i)) r.open = true;
          });
          draw();
          let first = null;
          rows.forEach((r, i) => {
            if (!r.form) return;
            const mine = err.details.filter((d) => d.path.startsWith(`items[${i}].`)).map((d) => ({ ...d, path: d.path.slice(`items[${i}].`.length) }));
            first ??= r.form.showErrors(mine);
          });
          first?.focus();
          app.toast(err.message, 'error');
        } else {
          failed(app, err);
        }
        return null;
      }
    },
  });

  const titleOf = (data) => String(data[col.titleField] ?? '').trim() || '（未命名）';
  const subOf = (data) =>
    (col.subtitleFields ?? [])
      .map((k) => {
        const f = col.fields.find((x) => x.key === k);
        const v = data[k];
        if (f?.type === 'select') return f.options.find((o) => o.value === v)?.label ?? v;
        return v;
      })
      .filter((v) => v !== undefined && v !== '')
      .join('・');

  // 先把展開中的表單內容收回 data
  const collect = () => {
    for (const r of rows) if (r.form) r.data = { ...r.data, ...r.form.get() };
  };

  const indexOf = (key) => rows.findIndex((r) => r.key === key);

  /** focus：{ key, sel } 重畫後把焦點放回這一筆的某個元素；{ add: true } 放到新增按鈕 */
  const draw = (focus) => {
    collect();
    count.textContent = `共 ${rows.length} 筆`;
    // 沒有資料時只留空狀態（裡面有新增按鈕），不另外顯示工具列
    empty.hidden = rows.length > 0;
    list.hidden = rows.length === 0;
    toolbar.hidden = rows.length === 0;
    list.replaceChildren(
      ...rows.map((r, i) => {
        const panelId = `row-${r.key}-panel`;
        const sub = h('span', { class: 'row-sub' }, subOf(r.data));
        const title = h('span', { class: 'row-title' }, titleOf(r.data));
        const head = h(
          'button',
          {
            class: 'row-head',
            type: 'button',
            'aria-expanded': String(r.open),
            'aria-controls': r.open ? panelId : undefined,
            onclick: () => {
              r.open = !r.open;
              r.entering = r.open;
              draw({ key: r.key, sel: '.row-head' });
            },
          },
          h(
            'span',
            { class: 'row-main' },
            title,
            r.data.highlight === true && h('span', { class: 'tag tag-accent' }, '重點'),
            h('span', { class: 'tag tag-new' }, '新增'),
            h('span', { class: 'row-mark' }, h('span', { class: 'sr-only' }, '（已修改）')),
          ),
          sub,
          h('span', { class: 'chev', 'aria-hidden': 'true' }),
        );
        let panel = null;
        if (r.open) {
          r.form = fieldsForm(col.fields, r.data, () => {
            bar.markDirty();
            r.edited = true;
            const now = { ...r.data, ...r.form.get() };
            title.textContent = titleOf(now);
            sub.textContent = subOf(now);
            li.classList.add('is-edited');
          });
          panel = h(
            'div',
            { class: `row-panel${r.entering ? ' is-entering' : ''}`, id: panelId },
            r.form.el,
            h(
              'div',
              { class: 'row-actions' },
              h('button', { class: 'btn-text', type: 'button', dataset: { act: 'up' }, disabled: i === 0, onclick: () => move(r.key, -1) }, '上移'),
              h('button', { class: 'btn-text', type: 'button', dataset: { act: 'down' }, disabled: i === rows.length - 1, onclick: () => move(r.key, 1) }, '下移'),
              h('button', { class: 'btn-text btn-text-danger', type: 'button', onclick: () => remove(r.key) }, '刪除這筆'),
            ),
          );
        } else {
          r.form = null;
        }
        r.entering = false;
        const li = h(
          'li',
          { class: `row${r.open ? ' is-open' : ''}${r.isNew ? ' is-new' : ''}${r.edited ? ' is-edited' : ''}`, dataset: { key: String(r.key) } },
          head,
          panel,
        );
        return li;
      }),
    );
    if (focus?.add) (rows.length ? addBtn : emptyAdd).focus();
    else if (focus) {
      const li = list.querySelector(`[data-key="${focus.key}"]`);
      let target = li?.querySelector(focus.sel);
      // 移到最上／最下之後那顆按鈕會停用，改把焦點放在另一顆
      if (target?.disabled) target = li.querySelector(`[data-act="${target.dataset.act === 'up' ? 'down' : 'up'}"]:not(:disabled)`) ?? li.querySelector('.row-head');
      target?.focus();
    }
  };

  // 移動時，讓相關的列從原本位置平滑滑到新位置（FLIP）
  const positions = () => new Map([...list.children].map((li) => [li.dataset.key, li.getBoundingClientRect().top]));
  const flip = (before) => {
    if (reducedMotion()) return;
    for (const li of list.children) {
      const prev = before.get(li.dataset.key);
      if (prev === undefined) continue;
      const dy = prev - li.getBoundingClientRect().top;
      if (Math.abs(dy) < 1) continue;
      li.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 240, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
    }
  };

  const move = (key, d) => {
    const i = indexOf(key);
    const j = i + d;
    if (i < 0 || j < 0 || j >= rows.length) return;
    collect();
    const before = positions();
    [rows[i], rows[j]] = [rows[j], rows[i]];
    rows[j].edited = true;
    bar.markDirty();
    draw({ key, sel: d < 0 ? '[data-act="up"]' : '[data-act="down"]' });
    flip(before);
    app.announce(`已移到第 ${j + 1} 筆，共 ${rows.length} 筆`);
  };

  const remove = async (key) => {
    collect();
    const i = indexOf(key);
    if (i < 0) return;
    if (!(await app.confirm(`確定要刪除「${titleOf(rows[i].data)}」？（按「儲存變更」後才會真的刪除）`, '刪除'))) return;
    rows.splice(i, 1);
    bar.markDirty();
    const next = rows[i] ?? rows[i - 1];
    draw(next ? { key: next.key, sel: '.row-head' } : { add: true });
    app.announce('已刪除這一筆，儲存後生效');
  };

  const add = () => {
    collect();
    const data = {};
    for (const f of col.fields) if (f.default !== undefined) data[f.key] = f.default;
    const r = { key: ++keySeq, data, form: null, open: true, isNew: true, edited: false, entering: true };
    rows.unshift(r);
    bar.markDirty();
    draw();
    list.querySelector(`[data-key="${r.key}"] .row-panel .input`)?.focus();
  };
  addBtn.addEventListener('click', add);
  emptyAdd.addEventListener('click', add);

  el.replaceChildren(intro(site, col), toolbar, empty, list, bar.el);
  draw();
}

// ---------------- 物件（個人資料） ----------------

async function objectEditor(el, app, site, col) {
  const { sha: initialSha, data } = await app.api('GET', `/m/site-content/sites/${site.id}/collections/${col.id}`);
  let sha = initialSha;
  let form = null;
  const bar = saveBar(app, site, {
    onSave: async (message) => {
      form.clearErrors();
      try {
        const res = await app.api('PUT', `/m/site-content/sites/${site.id}/collections/${col.id}`, { sha, data: form.get(), message });
        sha = res.sha;
        return res;
      } catch (err) {
        failed(app, err, form);
        return null;
      }
    },
  });
  form = fieldsForm(col.fields, data, () => bar.markDirty());
  el.replaceChildren(intro(site, col), h('div', { class: 'form' }, form.el), bar.el);
}

// ---------------- 文章 ----------------

async function postList(el, app, site, col) {
  const { entries, truncated, total } = await app.api('GET', `/m/site-content/sites/${site.id}/collections/${col.id}`);
  const newHref = `${BASE}/${site.id}/${col.id}/new`;
  el.replaceChildren(
    intro(site, col),
    entries.length === 0 ? '' : h('div', { class: 'toolbar' }, h('span', { class: 'count' }, `共 ${total} 篇`), h('a', { class: 'btn', href: newHref }, h('span', { 'aria-hidden': 'true' }, '＋'), '新文章')),
    entries.length === 0
      ? h(
          'div',
          { class: 'empty-state' },
          h('p', {}, '還沒有文章。'),
          h('p', { class: 'empty-hint' }, '寫好後勾選「草稿」可以先存起來，不會出現在網站上。'),
          h('a', { class: 'btn', href: newHref }, h('span', { 'aria-hidden': 'true' }, '＋'), '寫第一篇'),
        )
      : h(
          'ol',
          { class: 'rows', 'aria-label': '文章清單' },
          entries.map((e) =>
            h(
              'li',
              { class: 'row' },
              h(
                'a',
                { class: 'row-head', href: `${BASE}/${site.id}/${col.id}/${encodeURIComponent(e.slug)}` },
                h(
                  'span',
                  { class: 'row-main' },
                  h('span', { class: 'row-title' }, String(e.data[col.titleField] ?? e.slug)),
                  e.data.draft === true && h('span', { class: 'tag' }, '草稿'),
                  e.broken && h('span', { class: 'tag tag-bad' }, '格式有誤'),
                ),
                h('span', { class: 'row-sub' }, e.data.date && h('span', { class: 'mono' }, String(e.data.date)), e.data.date && '・', h('span', { class: 'mono' }, e.slug)),
                h('span', { class: 'arrow', 'aria-hidden': 'true' }, '→'),
              ),
            ),
          ),
        ),
    truncated ? h('p', { class: 'field-help list-note' }, `只列出前 ${entries.length} 篇。`) : '',
  );
}

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** 檔名欄位的說明：依網站設定的 publicUrl 顯示文章網址 */
function slugHelp(col, slug) {
  const path = (s) => (col.publicUrl ? col.publicUrl.replace(/^https?:\/\/[^/]+/, '').replace('{slug}', s) : `${col.source}${s}.md`);
  return slug === null ? `網址會是 ${path('檔名')}，建立後不能改` : `網址：${path(slug)}（建立後不能改）`;
}

async function postEditor(el, app, site, col, slugParam) {
  const isNew = slugParam === 'new';
  let sha = null;
  let data = {};
  let body = '';
  if (!isNew) {
    const res = await app.api('GET', `/m/site-content/sites/${site.id}/collections/${col.id}/entries/${encodeURIComponent(slugParam)}`);
    ({ sha, data, body } = res);
  } else {
    for (const f of col.fields) if (f.default !== undefined) data[f.key] = f.default;
    data.date = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Taipei' });
  }

  let form = null;
  const slugInput = h('input', {
    class: `input mono${isNew ? '' : ' input-static'}`,
    id: 'post-slug',
    type: 'text',
    value: isNew ? '' : slugParam,
    readonly: !isNew,
    placeholder: 'my-first-post',
    spellcheck: 'false',
    autocapitalize: 'off',
    'aria-describedby': 'post-slug-help post-slug-err',
  });
  const slugErr = h('p', { class: 'field-error', id: 'post-slug-err' });
  const bodyInput = h('textarea', {
    class: 'input textarea editor mono',
    id: 'post-body',
    rows: 16,
    value: body,
    spellcheck: 'false',
    placeholder: '開始寫內文…',
    'aria-describedby': 'post-body-help',
  });

  const bar = saveBar(app, site, {
    label: isNew ? '建立文章' : '儲存變更',
    ready: isNew,
    onSave: async (message) => {
      form.clearErrors();
      slugErr.textContent = '';
      slugInput.removeAttribute('aria-invalid');
      const slug = slugInput.value.trim();
      if (!SLUG.test(slug) || slug.length > 80) {
        slugErr.textContent = slug ? '檔名只能用小寫英文、數字和 -，例如 my-first-post' : '請填檔名，例如 my-first-post';
        slugInput.setAttribute('aria-invalid', 'true');
        slugInput.focus();
        app.toast('有欄位需要修正。', 'error');
        return null;
      }
      try {
        const res = await app.api('PUT', `/m/site-content/sites/${site.id}/collections/${col.id}/entries/${encodeURIComponent(slug)}`, {
          sha,
          data: { ...data, ...form.get() },
          body: bodyInput.value,
          message,
        });
        sha = res.sha;
        return res;
      } catch (err) {
        failed(app, err, form);
        return null;
      }
    },
    onSaved: () => {
      if (isNew) app.navigate(`${BASE}/${site.id}/${col.id}/${encodeURIComponent(slugInput.value.trim())}`);
    },
  });

  slugInput.addEventListener('input', () => bar.markDirty());
  form = fieldsForm(col.fields, data, () => bar.markDirty());
  bodyInput.addEventListener('input', () => bar.markDirty());
  const fitBody = autoGrow(bodyInput);

  // Tab 鍵插入兩個空白，而不是跳到下一個欄位（Esc 之後再按 Tab 可以離開）
  let escaped = false;
  bodyInput.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') escaped = true;
    if (e.key === 'Tab' && !e.shiftKey && !escaped) {
      e.preventDefault();
      bodyInput.setRangeText('  ', bodyInput.selectionStart, bodyInput.selectionEnd, 'end');
      bodyInput.dispatchEvent(new Event('input'));
    }
  });
  bodyInput.addEventListener('blur', () => {
    escaped = false;
  });

  // 編輯／預覽切換
  const preview = h('div', { class: 'md-preview', id: 'post-preview', role: 'region', 'aria-label': '內文預覽', hidden: true });
  const modeBtn = (mode, text) => h('button', { class: 'seg-btn', type: 'button', 'aria-pressed': String(mode === 'edit'), dataset: { mode }, onclick: () => setMode(mode) }, text);
  const seg = h('div', { class: 'seg', role: 'group', 'aria-label': '內文顯示方式' }, modeBtn('edit', '編輯'), modeBtn('preview', '預覽'));
  const setMode = (mode) => {
    const toPreview = mode === 'preview';
    if (toPreview === !preview.hidden) return;
    seg.querySelectorAll('.seg-btn').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
    if (toPreview) {
      preview.style.minHeight = `${bodyInput.offsetHeight}px`;
      preview.replaceChildren(bodyInput.value.trim() ? renderMarkdown(bodyInput.value, { headingOffset: 1 }) : h('p', { class: 'empty-hint' }, '還沒有內文，切回「編輯」開始寫。'));
      bodyInput.hidden = true;
      preview.hidden = false;
    } else {
      preview.hidden = true;
      bodyInput.hidden = false;
      fitBody();
      bodyInput.focus({ preventScroll: true });
    }
  };

  const del = async () => {
    if (!(await app.confirm(`確定要刪除「${data[col.titleField] ?? slugParam}」？這會直接從 GitHub 刪除檔案（之後仍可從 git 紀錄找回）。`, '刪除'))) return;
    try {
      await app.api('DELETE', `/m/site-content/sites/${site.id}/collections/${col.id}/entries/${encodeURIComponent(slugParam)}`, { sha, message: bar.message });
      app.setDirty(false);
      app.toast('已刪除。', 'ok');
      startDeployWatch(app, site);
      app.navigate(`${BASE}/${site.id}/${col.id}`);
    } catch (err) {
      failed(app, err);
    }
  };

  // 檔名欄位放在標題後面
  const slugField = h(
    'div',
    { class: 'field' },
    h('div', { class: 'field-head' }, h('label', { class: 'field-label', for: 'post-slug' }, '檔名（網址）', isNew && h('span', { class: 'req', 'aria-hidden': 'true' }, ' *'))),
    slugInput,
    h('p', { class: 'field-help', id: 'post-slug-help' }, slugHelp(col, isNew ? null : slugParam)),
    slugErr,
  );
  form.el.insertBefore(slugField, form.el.children[1] ?? null);

  el.replaceChildren(
    h(
      'div',
      { class: 'entry-top' },
      h('a', { class: 'link link-quiet back', href: `${BASE}/${site.id}/${col.id}` }, h('span', { 'aria-hidden': 'true' }, '← '), '所有文章'),
      h(
        'div',
        { class: 'entry-actions' },
        !isNew && col.publicUrl && ext(col.publicUrl.replace('{slug}', slugParam), '在網站上看', 'link link-quiet'),
        !isNew && h('button', { class: 'btn-text btn-text-danger', type: 'button', onclick: del }, '刪除這篇'),
      ),
    ),
    h('h2', { class: 'entry-title' }, isNew ? '新文章' : String(data[col.titleField] ?? slugParam)),
    h('div', { class: 'form' }, form.el),
    h(
      'div',
      { class: 'field field-body' },
      h('div', { class: 'field-head' }, h('label', { class: 'field-label', for: 'post-body' }, '內文'), seg),
      bodyInput,
      preview,
      h('p', { class: 'field-help', id: 'post-body-help' }, 'Markdown：## 標題、**粗體**、`程式碼`、```cpp 程式碼區塊、[連結](https://…)。Tab 縮排；先按 Esc 再按 Tab 可離開編輯區。'),
    ),
    bar.el,
  );
  // 新文章直接從標題開始打字（手機上不自動跳出鍵盤）
  if (isNew && matchMedia('(hover: hover)').matches) requestAnimationFrame(() => form.el.querySelector('.input')?.focus());
}
