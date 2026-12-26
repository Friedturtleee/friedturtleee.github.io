// 各內容類別共用：部署狀態、頁首資訊、篩選、存檔列、歷史版本、沒存完的草稿
import { h, ext, icon, timeAgo, shortTime, commitTitle } from '../../ui.js';

export const BASE = '#/m/site-content';
export const collectionApi = (site, col) => `/m/site-content/sites/${site.id}/collections/${col.id}`;
const IS_MAC = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

/** 顯示用的網站名稱：網域 */
export const siteName = (site) => site.url.replace(/^https?:\/\//, '');

// 滑鼠或手指現在是不是按著
let held = false;
window.addEventListener('pointerdown', () => (held = true), true);
for (const t of ['pointerup', 'pointercancel']) window.addEventListener(t, () => (held = false), true);
export const pointerHeld = () => held;

// ---------------- 部署狀態 ----------------
// 每個網站一份狀態，畫面上的 .deploy 和側欄的圓點都跟著它更新。
// 平常載入一次；部署中，或剛存檔在等這次的部署時，每幾秒更新一次（換到別的頁面也會繼續，好了會通知）

const POLL = 5000;
const FRESH = 10_000;
const WATCH = 6 * 60_000;
/** 網站 id → { cls, text, url, at, timer, until, watching: 剛存檔、還沒上線的 commit } */
const deploys = new Map();
const deployOf = (site) => {
  if (!deploys.has(site.id)) deploys.set(site.id, { cls: '', text: '', url: '', at: 0, timer: 0, until: 0, watching: null });
  return deploys.get(site.id);
};

/** 內容一樣就不動畫面，螢幕閱讀器才不會每幾秒重念一次 */
function fillDeploy(el, d) {
  if (!d.text) return;
  const next = h('p', {}, h('span', { class: `dot ${d.cls}`, 'aria-hidden': 'true' }), d.url ? ext(d.url, d.text, 'quiet-link') : d.text);
  if (next.innerHTML !== el.innerHTML) el.replaceChildren(...next.childNodes);
}

function setDeploy(app, site, cls, text, url = '') {
  const d = deployOf(site);
  Object.assign(d, { cls, text, url });
  app.setNavInfo(`${BASE}/${site.id}`, { dot: cls, hint: text });
  for (const el of document.querySelectorAll('.deploy')) if (el.dataset.site === site.id) fillDeploy(el, d);
}

export async function refreshDeploys(app, site) {
  const d = deployOf(site);
  clearTimeout(d.timer);
  d.at = Date.now();
  if (d.watching && Date.now() > d.until) d.watching = null;
  let again = false;
  try {
    const { available, runs } = await app.api('GET', `/m/site-content/sites/${site.id}/deploys`);
    const run = runs[0];
    if (!available) d.watching = null;
    if (d.watching && !runs.some((r) => r.commit === d.watching)) {
      // GitHub 還沒開始這次的部署，不要顯示上一次的「已部署」
      setDeploy(app, site, 'is-running', '等待部署…');
      again = true;
    } else if (!available || !run) setDeploy(app, site, '', available ? '還沒有部署紀錄' : '看不到部署狀態（token 沒有 Actions 讀取權限）');
    else {
      again = run.status !== 'completed';
      const ok = run.conclusion === 'success';
      const label = again ? '部署中' : ok ? '已部署' : run.conclusion === 'cancelled' ? '部署已取消' : '部署失敗';
      setDeploy(app, site, again ? 'is-running' : ok ? 'is-ok' : run.conclusion === 'cancelled' ? '' : 'is-bad', `${label}，${timeAgo(run.createdAt)}`, run.url);
      if (d.watching && !again) {
        d.watching = null;
        if (ok) app.toast(`${siteName(site)} 已經更新好了。`, 'ok', { label: '打開網站', onclick: () => window.open(site.url, '_blank', 'noopener') });
        else if (run.conclusion !== 'cancelled') app.toast(`${siteName(site)} 部署失敗，還是上一版的內容。`, 'error', { label: '看原因', onclick: () => window.open(run.url, '_blank', 'noopener') });
      }
    }
  } catch {
    if (!d.text) setDeploy(app, site, '', '無法取得部署狀態');
    // 剛才還在部署的話，這次連不到也要繼續問，不然會一直停在「部署中」
    again = Boolean(d.watching) || d.cls === 'is-running';
  }
  if (!d.until) d.until = Date.now() + WATCH;
  if (again && Date.now() < d.until) d.timer = setTimeout(() => refreshDeploys(app, site), POLL);
  else d.until = 0;
}

export function deployStatus(app, site) {
  const el = h('span', { class: 'deploy', 'aria-live': 'polite', dataset: { site: site.id } });
  const d = deployOf(site);
  fillDeploy(el, d);
  if (Date.now() - d.at > FRESH) refreshDeploys(app, site);
  return el;
}

/** 存檔（或刪除）之後：盯著這個 commit，上線時通知 */
export function startDeployWatch(app, site, commit) {
  // 筆數、搜尋結果要重新讀（site-content.js）
  window.dispatchEvent(new CustomEvent('content-saved', { detail: { app, site } }));
  if (!commit) return;
  const d = deployOf(site);
  d.watching = commit;
  d.until = Date.now() + WATCH;
  setDeploy(app, site, 'is-running', '等待部署…');
  clearTimeout(d.timer);
  d.timer = setTimeout(() => refreshDeploys(app, site), 3000);
}

// ---------------- 錯誤 ----------------

/** 存檔失敗：欄位錯誤標在欄位旁邊，衝突提供重新載入，登入過期提供重新登入 */
export function failed(app, err, form) {
  if (err.status === 400 && Array.isArray(err.details) && form) form.showErrors(err.details)?.focus();
  const action =
    err.status === 409 ? { label: '重新載入', onclick: () => location.reload() } : err.status === 401 ? { label: '重新登入', onclick: app.relogin } : undefined;
  app.toast(err.message ?? '發生錯誤。', 'error', action);
}

// ---------------- 頁首資訊：部署狀態、歷史版本、檔案位置 ----------------

/**
 * 歷史版本：列出改過這個檔案的 commit，選一個就把舊內容載入編輯畫面（還要按儲存才會生效）。
 * historyPath：API 路徑；onLoad(data)：把舊內容放進畫面，可以回傳要接在提示後面的話；busy()：正在儲存時不能載入
 */
export function metaRow(app, site, { source, historyPath, onLoad, busy = () => false, extra = [] }) {
  const panel = h('div', { class: 'history', id: 'history-panel', hidden: true });
  const btn = h('button', { class: 'quiet-btn', type: 'button', 'aria-expanded': 'false', 'aria-controls': 'history-panel' }, icon('history'), '歷史版本');
  btn.addEventListener('click', async () => {
    const open = panel.hidden;
    panel.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
    if (!open) return;
    panel.replaceChildren(h('p', { class: 'loading' }, '載入中…'));
    try {
      const { commits } = await app.api('GET', historyPath);
      if (commits.length === 0) return panel.replaceChildren(h('p', { class: 'note' }, '還沒有修改紀錄。'));
      const list = h(
        'ol',
        { class: 'log' },
        commits.map((c, i) => {
          const title = commitTitle(c.title);
          return h(
            'li',
            {},
            h('time', { class: 'mono', datetime: c.date }, shortTime(c.date)),
            h(
              'div',
              { class: 'log-main' },
              h('span', {}, title),
              i === 0
                ? h('span', { class: 'note' }, '目前的版本')
                : h('button', { class: 'text-btn', type: 'button', 'aria-label': `載入這個版本：${shortTime(c.date)} ${title}`, onclick: (e) => pick(c, e.currentTarget) }, '載入這個版本'),
            ),
          );
        }),
      );
      panel.replaceChildren(list);
      app.enter(list);
    } catch (err) {
      panel.replaceChildren(h('p', { class: 'empty', role: 'alert' }, err.message));
    }
  });
  const pick = async (commit, button) => {
    button.disabled = true;
    try {
      const data = await app.api('GET', `${historyPath}/${commit.sha}`);
      if (!row.isConnected) return;
      // 拿到內容才問：等待的時候也可能又打了字
      const go = !app.dirty || (await app.confirm('有還沒儲存的變更，載入舊版本會蓋掉它們。確定要載入？', '載入'));
      if (!row.isConnected) return;
      button.disabled = false;
      if (!go) return button.focus({ preventScroll: true });
      if (busy()) return app.toast('正在儲存，請等一下再載入舊版本。', 'info');
      panel.hidden = true;
      btn.setAttribute('aria-expanded', 'false');
      btn.focus({ preventScroll: true });
      const extra = onLoad(data);
      app.toast(`已載入 ${shortTime(commit.date)} 的內容${extra ? `，${extra}` : ''}。確認後按「儲存」才會生效。`, 'info');
    } catch (err) {
      button.disabled = false;
      failed(app, err);
    }
  };
  const row = h(
    'div',
    { class: 'page-meta' },
    deployStatus(app, site),
    historyPath && btn,
    ext(`${site.repoUrl}/${source.endsWith('/') ? 'tree' : 'blob'}/${site.branch}/${source.replace(/\/$/, '')}`, '原始檔', 'quiet-link'),
    extra,
  );
  return historyPath ? [row, panel] : [row];
}

// ---------------- 篩選 ----------------

/** 清單上方的搜尋框；onFilter(比對函式, 有沒有在篩選)。內容用 normalize 過的小寫文字比對 */
export function filterBox(label, onFilter) {
  const input = h('input', { class: 'input filter-input', type: 'search', placeholder: label, 'aria-label': label, autocomplete: 'off', spellcheck: 'false' });
  input.addEventListener('input', () => {
    const terms = input.value.toLowerCase().split(/\s+/).filter(Boolean);
    onFilter((text) => terms.every((t) => text.includes(t)), terms.length > 0);
  });
  const el = h('div', { class: 'filter' }, icon('search', 15), input);
  return { el, input };
}

// ---------------- 沒存完的草稿 ----------------

/**
 * 打開頁面時有上次沒存完的內容：先選要不要接回來，選之前編輯區是鎖住的，
 * 免得一打字就把舊的草稿蓋掉。draft：drafts.js 的 load() 結果；stale：檔案之後有被改過；lock：要鎖住的元素
 */
export function draftNotice(app, draft, stale, { lock, blocked, onRestore, onDrop }) {
  const hold = (on) => {
    for (const x of lock) x.inert = on;
  };
  const choose = (fn, replaces) => async () => {
    // 剛建立的文章：等待儲存時打的字還在畫面上，不能不問就換掉
    if (replaces && app.dirty && !(await app.confirm('畫面上有剛才打的、還沒儲存的內容，接著改舊的會蓋掉它們。確定要換？', '換成舊的'))) return;
    if (!el.isConnected) return;
    const why = replaces && blocked?.();
    if (why) return app.toast(why, 'error', { label: '重新整理', onclick: () => location.reload() });
    hold(false);
    el.remove();
    fn();
    app.main.focus({ preventScroll: true });
  };
  hold(true);
  const el = h(
    'div',
    { class: 'notice', role: 'status', tabindex: '-1' },
    h('span', { class: 'dot is-accent', 'aria-hidden': 'true' }),
    h('p', {}, `上次有改到一半、還沒儲存的內容（${shortTime(new Date(draft.at).toISOString())}）。${stale ? '之後檔案在別處改過，接著改再儲存會蓋掉那些修改。' : ''}`),
    h('button', { class: 'text-btn', type: 'button', onclick: choose(onRestore, true) }, '接著改'),
    h('button', { class: 'text-btn is-quiet', type: 'button', onclick: choose(onDrop) }, '丟掉'),
  );
  return el;
}

// ---------------- 存檔列 ----------------

/**
 * 畫面底部的存檔列（和導覽列一樣半透明模糊）：有未儲存的變更時才滑出來。
 * onSave(message) 成功時回傳 API 結果，失敗時自己顯示錯誤並回傳 null。
 * snapshot()：回傳要放進草稿的內容；reload()：重新載入這一頁的內容，成功回傳 true
 */
export function saveBar(app, site, { label = '儲存', ready = false, draft, snapshot, onSave, onSaved, reload }) {
  const msg = h('input', { class: 'input dock-msg', type: 'text', maxlength: 120, placeholder: '這次改了什麼？（選填）', 'aria-label': '這次修改的說明（選填，會寫進 commit 訊息）' });
  const text = h('span', {}, label);
  const btn = h('button', { class: 'btn is-primary save-btn', type: 'button', 'aria-keyshortcuts': 'Control+S Meta+S', title: IS_MAC ? '⌘S' : 'Ctrl+S' }, h('span', { class: 'save-icon', 'aria-hidden': 'true' }), text);
  const discardBtn = h('button', { class: 'text-btn is-quiet', type: 'button' }, '捨棄');
  const bar = h('div', { class: 'dock-bar', role: 'region', 'aria-label': '儲存變更' }, h('div', { class: 'dock-inner' }, msg, h('div', { class: 'dock-actions' }, discardBtn, btn)));
  app.dock.replaceChildren(bar);

  let phase = 'idle';
  let changedWhileSaving = false;
  let doneTimer = 0;

  // idle：沒有變更（收起來）　ready：可以儲存　saving：儲存中　done：剛存好（1.4 秒後收起來）
  const set = (p) => {
    phase = p;
    clearTimeout(doneTimer);
    bar.dataset.phase = p;
    bar.classList.toggle('is-open', p !== 'idle');
    // 收起來之前，鍵盤焦點如果在存檔列上，移回內容，不要掉到頁面最前面
    if (p === 'idle' && bar.contains(document.activeElement)) app.main.focus({ preventScroll: true });
    bar.inert = p === 'idle';
    document.documentElement.classList.toggle('has-dock', p !== 'idle');
    btn.setAttribute('aria-disabled', String(p !== 'ready'));
    btn.toggleAttribute('aria-busy', p === 'saving');
    text.textContent = p === 'saving' ? '儲存中…' : p === 'done' ? '已儲存' : label;
    if (p === 'done') doneTimer = setTimeout(() => phase === 'done' && bar.isConnected && set('idle'), 1400);
  };
  set(ready ? 'ready' : 'idle');

  const run = async () => {
    if (!btn.isConnected || phase === 'saving') return;
    if (phase !== 'ready') return app.toast('目前沒有需要儲存的變更。', 'info');
    changedWhileSaving = false;
    set('saving');
    let res = null;
    try {
      res = await onSave(msg.value.trim());
    } catch (err) {
      app.toast(err?.message ?? '發生錯誤。', 'error');
    }
    // 存檔途中已經換到別頁：只告知結果，不要動到現在那一頁的狀態
    if (!bar.isConnected) {
      if (res) {
        draft?.clear();
        if (!res.unchanged) {
          app.toast('已儲存，網站約 1–2 分鐘後更新。', 'ok');
          startDeployWatch(app, site, res.commit);
        }
      }
      return;
    }
    if (!res) return set('ready');
    msg.value = '';
    if (changedWhileSaving) {
      set('ready');
      // 草稿裡記的是存檔前的版本，更新成新的，下次才不會誤以為檔案在別處改過
      if (snapshot) draft?.write(snapshot);
    } else {
      draft?.clear();
      app.setDirty(false);
      set(res.unchanged ? 'idle' : 'done');
    }
    if (res.unchanged) app.toast('內容沒有變化，不用存檔。', 'info');
    else {
      app.toast('已儲存，網站約 1–2 分鐘後更新。', 'ok');
      startDeployWatch(app, site, res.commit);
    }
    onSaved?.(res);
  };
  btn.addEventListener('click', run);
  msg.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) run(); // 注音選字的 Enter 不算（Safari 只看得出 229）
  });
  app.onSave(run);

  discardBtn.addEventListener('click', async () => {
    if (phase !== 'ready') return;
    if (!(await app.confirm('確定要捨棄還沒儲存的變更？', '捨棄'))) return;
    // 先確定拿得到原本的內容才收起來；失敗的話維持「未儲存」，不要讓舊的修改留在畫面上又看起來沒事
    if (!(await reload())) return;
    if (!bar.isConnected) return; // 重新載入時已經換到別頁：草稿在離開時處理過了，不要動到那一頁的「未儲存」
    draft?.clear();
    app.setDirty(false);
    set('idle');
  });

  const keep = () => {
    if (draft && snapshot && app.dirty && bar.isConnected) draft.write(snapshot);
  };
  app.onLeave((why) => {
    if (why === 'discard') draft?.clear();
    else keep();
  });
  window.addEventListener('pagehide', keep);

  return {
    get saving() {
      return phase === 'saving';
    },
    /** 只更新草稿（檔案傳好了），不算又改了東西 */
    keepDraft() {
      if (draft && snapshot && app.dirty && bar.isConnected) draft.save(snapshot);
    },
    get message() {
      return msg.value.trim();
    },
    /** 新文章建立後在同一個畫面接著編輯：換掉按鈕文字，草稿也改存到那篇文章底下 */
    rebind(next) {
      label = next.label;
      draft = next.draft;
      if (phase === 'idle' || phase === 'ready') text.textContent = label;
    },
    markDirty() {
      if (!bar.isConnected) return; // 上傳之類的工作做完時已經換頁了
      app.setDirty(true);
      if (draft && snapshot) draft.save(snapshot);
      if (phase === 'saving') changedWhileSaving = true;
      else set('ready');
    },
  };
}
