// 各內容類別共用：部署狀態、頁首資訊、存檔列、歷史版本、沒存完的草稿
import { h, ext, timeAgo, shortTime, commitTitle } from '../../ui.js';

export const BASE = '#/m/site-content';
export const collectionApi = (site, col) => `/m/site-content/sites/${site.id}/collections/${col.id}`;
const IS_MAC = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

// ---------------- 部署狀態 ----------------
// 平常只載入一次；部署中，或剛存檔在等這次的部署時，每幾秒更新一次

const POLL = 5000;
const WATCH = 6 * 60_000;
let pollTimer = 0;
/** 剛存檔、還沒上線的 commit：{ site, commit, until } */
let watching = null;

const statusLine = (cls, text) => [h('span', { class: `dot ${cls}`, 'aria-hidden': 'true' }), text];
/** 內容一樣就不動畫面，螢幕閱讀器才不會每幾秒重念一次 */
const show = (el, ...parts) => {
  const next = h('p', {}, parts);
  if (next.innerHTML !== el.innerHTML) el.replaceChildren(...next.childNodes);
};

async function loadDeploys(app, site, el, until = Date.now() + WATCH) {
  clearTimeout(pollTimer);
  if (watching && Date.now() > watching.until) watching = null;
  let again = false;
  try {
    const { available, runs } = await app.api('GET', `/m/site-content/sites/${site.id}/deploys`);
    if (!el.isConnected) return;
    const run = runs[0];
    if (!available) watching = null;
    const mine = watching?.site === site.id ? watching : null;
    if (mine && !runs.some((r) => r.commit === mine.commit)) {
      // GitHub 還沒開始這次的部署，不要顯示上一次的「已部署」
      show(el, statusLine('is-running', '等待部署…'));
      again = true;
    } else if (!available || !run) show(el, available ? '還沒有部署紀錄' : '看不到部署狀態（token 沒有 Actions 讀取權限）');
    else {
      again = run.status !== 'completed';
      const label = again ? '部署中' : run.conclusion === 'success' ? '已部署' : run.conclusion === 'cancelled' ? '部署已取消' : '部署失敗';
      const cls = again ? 'is-running' : run.conclusion === 'success' ? 'is-ok' : 'is-bad';
      show(el, statusLine(cls, ext(run.url, `${label}，${timeAgo(run.createdAt)}`, 'quiet-link')));
      if (mine && !again) {
        watching = null;
        if (run.conclusion === 'success') app.toast('網站已經更新好了。', 'ok', { label: '打開網站', onclick: () => window.open(site.url, '_blank', 'noopener') });
        else if (run.conclusion !== 'cancelled') app.toast('網站部署失敗，還是上一版的內容。點「部署失敗」可以看原因。', 'error');
      }
    }
  } catch {
    if (!el.isConnected) return;
    show(el, '無法取得部署狀態');
    again = Boolean(watching);
  }
  if (again && Date.now() < until) pollTimer = setTimeout(() => el.isConnected && loadDeploys(app, site, el, until), POLL);
}

export function deployStatus(app, site) {
  const el = h('p', { class: 'deploy', 'aria-live': 'polite' });
  // 等元素放進頁面再載入
  queueMicrotask(() => requestAnimationFrame(() => loadDeploys(app, site, el)));
  return el;
}

/** 存檔（或刪除）之後：盯著這個 commit，上線時通知 */
export function startDeployWatch(app, site, commit) {
  if (!commit) return;
  watching = { site: site.id, commit, until: Date.now() + WATCH };
  const el = document.querySelector('.deploy');
  if (!el) return;
  clearTimeout(pollTimer);
  show(el, statusLine('is-running', '等待部署…'));
  pollTimer = setTimeout(() => el.isConnected && loadDeploys(app, site, el), 3000);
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
 * historyPath：API 路徑；onLoad(data, commit)：把舊內容放進畫面
 */
export function metaRow(app, site, { source, historyPath, onLoad, extra = [] }) {
  const panel = h('div', { class: 'history', id: 'history-panel', hidden: true });
  const btn = h('button', { class: 'quiet-btn', type: 'button', 'aria-expanded': 'false', 'aria-controls': 'history-panel' }, '歷史版本');
  btn.addEventListener('click', async () => {
    const open = panel.hidden;
    panel.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
    if (!open) return;
    panel.replaceChildren(h('p', { class: 'loading' }, '載入中…'));
    try {
      const { commits } = await app.api('GET', historyPath);
      if (commits.length === 0) return panel.replaceChildren(h('p', { class: 'empty' }, '還沒有修改紀錄。'));
      const list = h(
        'ol',
        { class: 'activity' },
        commits.map((c, i) => {
          const title = commitTitle(c.title);
          return h(
            'li',
            { class: 'activity-item' },
            h('time', { class: 'mono', datetime: c.date }, shortTime(c.date)),
            h(
              'div',
              { class: 'activity-main' },
              h('span', { class: 'activity-title' }, title),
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
    if (app.dirty && !(await app.confirm('有還沒儲存的變更，載入舊版本會蓋掉它們。確定要載入？', '載入'))) return;
    button.disabled = true;
    try {
      const data = await app.api('GET', `${historyPath}/${commit.sha}`);
      if (!row.isConnected) return;
      panel.hidden = true;
      btn.setAttribute('aria-expanded', 'false');
      btn.focus({ preventScroll: true });
      onLoad(data);
      app.toast(`已載入 ${shortTime(commit.date)} 的內容，確認後按「儲存」才會生效。`, 'info');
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

// ---------------- 沒存完的草稿 ----------------

/**
 * 打開頁面時有上次沒存完的內容：先選要不要接回來，選之前編輯區是鎖住的，
 * 免得一打字就把舊的草稿蓋掉。draft：drafts.js 的 load() 結果；stale：檔案之後有被改過；lock：要鎖住的元素
 */
export function draftNotice(app, draft, stale, { lock, onRestore, onDrop }) {
  const hold = (on) => {
    for (const x of lock) x.inert = on;
  };
  const choose = (fn) => () => {
    hold(false);
    el.remove();
    fn();
    app.main.focus({ preventScroll: true });
  };
  hold(true);
  const el = h(
    'div',
    { class: 'notice', role: 'status' },
    h('span', { class: 'dot is-accent', 'aria-hidden': 'true' }),
    h('p', {}, `上次有改到一半、還沒儲存的內容（${shortTime(new Date(draft.at).toISOString())}）。${stale ? '之後檔案在別處改過，接著改再儲存會蓋掉那些修改。' : ''}`),
    h('button', { class: 'text-btn', type: 'button', onclick: choose(onRestore) }, '接著改'),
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
  const btn = h('button', { class: 'save-btn', type: 'button', 'aria-keyshortcuts': 'Control+S Meta+S', title: IS_MAC ? '⌘S' : 'Ctrl+S' }, h('span', { class: 'save-icon', 'aria-hidden': 'true' }), text);
  const discardBtn = h('button', { class: 'text-btn is-quiet', type: 'button' }, '捨棄');
  const bar = h('div', { class: 'dock-bar', role: 'region', 'aria-label': '儲存變更' }, h('div', { class: 'container dock-inner' }, msg, h('div', { class: 'dock-actions' }, discardBtn, btn)));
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
    if (e.key === 'Enter' && !e.isComposing) run();
  });
  app.onSave(run);

  discardBtn.addEventListener('click', async () => {
    if (phase !== 'ready') return;
    if (!(await app.confirm('確定要捨棄還沒儲存的變更？', '捨棄'))) return;
    // 先確定拿得到原本的內容才收起來；失敗的話維持「未儲存」，不要讓舊的修改留在畫面上又看起來沒事
    if (!(await reload())) return;
    draft?.clear();
    app.setDirty(false);
    if (bar.isConnected) set('idle');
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
    get message() {
      return msg.value.trim();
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
