// 後台核心：登入資訊、API、側欄、路由（#/…）、未儲存提醒、Ctrl/⌘+S 存檔
// 功能模組的介面放在 /modules/<id>.js，需要 export function mount(el, app, route)
import { h, toast, confirmDialog, announce } from './ui.js';

const main = document.getElementById('main');
const sideNav = document.getElementById('side-nav');
const dialog = document.getElementById('dialog');

let session = null;
let modules = [];
let dirty = false;
let lastHash = location.hash || '#/';
let saveHandler = null;

class ApiError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

/** 呼叫後台 API；寫入請求自動帶 CSRF token */
async function api(method, path, body) {
  const headers = { accept: 'application/json' };
  if (method !== 'GET') {
    headers['content-type'] = 'application/json';
    headers['x-csrf-token'] = session?.csrf ?? '';
  }
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin',
      cache: 'no-store',
      // 不跟著轉址：後台的 API 不會轉址，收到轉址就代表連線被別的東西攔下（例如網路登入頁），當成登入過期處理
      redirect: 'manual',
    });
  } catch {
    throw new ApiError(0, '連不到伺服器，請檢查網路。');
  }
  if (res.type === 'opaqueredirect' || (res.status >= 300 && res.status < 400)) {
    throw new ApiError(401, '登入已過期，請重新整理頁面（沒存的內容先複製起來）。');
  }
  const type = res.headers.get('content-type') ?? '';
  const data = type.includes('application/json') ? await res.json() : null;
  if (!res.ok) {
    if ((res.status === 401 || res.status === 403) && !data) throw new ApiError(res.status, '登入已過期，請重新整理頁面（沒存的內容先複製起來）。');
    throw new ApiError(res.status, data?.error ?? `發生錯誤（${res.status}）`, data?.details);
  }
  return data;
}

function setDirty(value) {
  dirty = Boolean(value);
  document.documentElement.classList.toggle('is-dirty', dirty);
}

window.addEventListener('beforeunload', (e) => {
  if (dirty) e.preventDefault();
});

function navigate(hash) {
  if (location.hash === hash) render();
  else location.hash = hash;
}

/** 編輯頁註冊存檔動作，Ctrl/⌘+S 會呼叫它；換頁時自動清掉 */
function onSave(fn) {
  saveHandler = fn;
}

document.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 's') return;
  if (!saveHandler) return;
  e.preventDefault();
  if (dialog.open || e.repeat) return;
  saveHandler();
});

const app = { api, h, toast, confirm: confirmDialog, announce, setDirty, navigate, onSave, ApiError };

// ---------- 側欄 ----------

function renderSide() {
  const route = (location.hash || '#/').slice(2).split('/');
  sideNav.replaceChildren(
    h('a', { class: 'side-link', href: '#/', 'aria-current': route[0] === '' ? 'page' : undefined }, '總覽'),
    ...modules.map((m) =>
      h('a', { class: 'side-link', href: `#/m/${m.id}`, 'aria-current': route[0] === 'm' && route[1] === m.id ? 'page' : undefined }, m.name),
    ),
  );
}

// ---------- 頁面 ----------

function renderHome() {
  main.replaceChildren(
    h(
      'div',
      { class: 'view' },
      h('header', { class: 'page-head' }, h('h1', { class: 'page-title' }, '總覽'), h('p', { class: 'page-sub' }, `已登入：${session.email}`)),
      modules.length === 0
        ? h('div', { class: 'empty-state' }, h('p', {}, '目前沒有可以使用的功能。'), h('p', { class: 'empty-hint' }, '在後台程式的 src/modules/ 加入功能模組後，就會出現在這裡。'))
        : h(
            'ul',
            { class: 'module-list' },
            modules.map((m) =>
              h(
                'li',
                { class: 'module-item' },
                h('a', { class: 'module-link', href: `#/m/${m.id}` }, h('span', { class: 'module-name' }, m.name), h('span', { class: 'arrow', 'aria-hidden': 'true' }, '→')),
                h('p', { class: 'module-desc' }, m.description),
                m.summary.length > 0 && h('p', { class: 'module-summary' }, m.summary.join('、')),
              ),
            ),
          ),
    ),
  );
}

const loaded = new Map();

async function render() {
  renderSide();
  const route = (location.hash || '#/').slice(2).split('/').filter(Boolean).map(decodeURIComponent);
  setDirty(false);
  saveHandler = null;
  if (route.length === 0) return renderHome();
  if (route[0] === 'm' && modules.some((m) => m.id === route[1])) {
    const id = route[1];
    main.replaceChildren(h('p', { class: 'loading' }, '載入中…'));
    try {
      if (!loaded.has(id)) loaded.set(id, await import(`/modules/${id}.js`));
      await loaded.get(id).mount(main, app, route.slice(2));
    } catch (err) {
      showError(err);
    }
    return;
  }
  main.replaceChildren(
    h('div', { class: 'view empty-state' }, h('h1', { class: 'page-title' }, '找不到這個頁面'), h('p', { class: 'empty-hint' }, '網址可能打錯了，或這個功能已經移除。'), h('a', { class: 'link', href: '#/' }, '回到總覽')),
  );
}

function showError(err) {
  console.error(err);
  main.replaceChildren(
    h(
      'div',
      { class: 'view error-box', role: 'alert' },
      h('p', { class: 'error-title' }, '載入失敗'),
      h('p', { class: 'error-msg' }, err?.message ?? '發生錯誤。'),
      h('button', { class: 'btn', type: 'button', onclick: () => render() }, '重試'),
    ),
  );
}

// 有未儲存的變更時，切換頁面前先確認
window.addEventListener('hashchange', async () => {
  if (dirty) {
    const target = location.hash;
    history.replaceState(null, '', lastHash);
    if (!(await confirmDialog('有還沒儲存的變更，確定要離開這一頁？', '離開'))) return;
    setDirty(false);
    history.replaceState(null, '', target);
  }
  lastHash = location.hash || '#/';
  render();
  main.focus({ preventScroll: true });
  window.scrollTo({ top: 0 });
});

// ---------- 啟動 ----------

(async () => {
  try {
    session = await api('GET', '/session');
    modules = (await api('GET', '/modules')).modules;
  } catch (err) {
    main.replaceChildren(h('div', { class: 'view error-box', role: 'alert' }, h('p', { class: 'error-title' }, '無法載入後台'), h('p', { class: 'error-msg' }, err.message)));
    return;
  }
  const themeBtn = document.getElementById('theme-btn');
  const syncTheme = () => (themeBtn.textContent = document.documentElement.dataset.theme === 'light' ? '深色' : '淺色');
  themeBtn.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem('admin-theme', next);
    } catch {}
    syncTheme();
  });
  syncTheme();
  document.getElementById('who').textContent = session.dev ? `${session.email}（本機開發）` : session.email;
  const logout = document.getElementById('logout');
  if (session.canLogout) {
    logout.hidden = false;
    logout.addEventListener('click', async () => {
      if (dirty && !(await confirmDialog('有還沒儲存的變更，確定要登出？', '登出'))) return;
      // 登出失敗（例如在別的分頁重新登入過，這裡的 CSRF token 舊了）時，重新取得 token 再試一次；
      // 還是失敗就顯示錯誤，不要假裝已登出
      try {
        await api('POST', '/logout', {});
      } catch {
        try {
          session = await api('GET', '/session');
          await api('POST', '/logout', {});
        } catch (err) {
          toast(`登出失敗：${err.message}`, 'error');
          return;
        }
      }
      setDirty(false);
      location.href = '/auth/logged-out';
    });
  }
  render();
})();
