// 後台核心：登入資訊、API、路由（#/…）、未儲存提醒、Ctrl/⌘+S 存檔
// 功能模組的介面放在 /modules/<id>.js：
//   export function mount(el, app, route)          必要：#/m/<id>/… 的頁面；用 app.setNav() 設定導覽列
//   export function overview(app)                  選用：總覽頁上這個功能的內容，回傳元素
//   export function homeNav(app)                   選用：只有一個功能時，總覽頁的導覽列
import { h, toast, confirmDialog, announce, bigTitle, reducedMotion } from './ui.js';
import { setNav, onScroll } from './nav.js';
import { clearAllDrafts } from './drafts.js';

const main = document.getElementById('main');
const dock = document.getElementById('dock');
const dialog = document.getElementById('dialog');

let session = null;
let modules = [];
let dirty = false;
let lastHash = location.hash || '#/';
let saveHandler = null;
let leaveHandler = null;
let renderId = 0;

class ApiError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

const EXPIRED = '登入已過期，請重新登入（沒存的內容會幫你留著）。';

/** 重新登入後回到原本的頁面。沒存的內容已經在草稿裡（drafts.js），所以不用再問一次「確定離開？」 */
function relogin() {
  try {
    sessionStorage.setItem('after-login', location.hash);
  } catch {}
  leaveHandler?.('relogin');
  setDirty(false);
  location.href = '/auth/login';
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
    throw new ApiError(401, EXPIRED);
  }
  const type = res.headers.get('content-type') ?? '';
  const data = type.includes('application/json') ? await res.json() : null;
  if (!res.ok) {
    if ((res.status === 401 || res.status === 403) && !data) throw new ApiError(res.status, EXPIRED);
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

/** 編輯頁註冊「離開」的處理：'discard'＝使用者確定不要這些變更（刪草稿），'relogin'＝馬上寫入草稿 */
function onLeave(fn) {
  leaveHandler = fn;
}

const app = {
  /** 有沒有還沒儲存的變更 */
  get dirty() {
    return dirty;
  },
  api,
  h,
  toast,
  confirm: confirmDialog,
  announce,
  setDirty,
  navigate,
  onSave,
  onLeave,
  relogin,
  setNav,
  main,
  dock,
  ApiError,
};

/** 換頁後的進場：直接子元素依序淡入上移 */
export function enter(el) {
  if (reducedMotion()) return;
  [...el.children].slice(0, 8).forEach((c, i) =>
    c.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 520, delay: i * 60, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'backwards' }),
  );
}
app.enter = enter;

// ---------- 頁面 ----------

const loaded = new Map();
const load = async (id) => {
  if (!loaded.has(id)) loaded.set(id, await import(`/modules/${id}.js`));
  return loaded.get(id);
};

async function renderHome(id) {
  const title = bigTitle(['Welcome back,', session.email.split('@')[0]], { size: 'xl' });
  title.dataset.parallax = '';
  const body = h('div', { class: 'home-body' });
  main.replaceChildren(h('header', { class: 'home-head' }, title), body);
  if (modules.length === 0) {
    setNav();
    body.append(h('p', { class: 'empty' }, '目前沒有可以使用的功能。'));
    return;
  }
  const mods = await Promise.all(modules.map(async (m) => ({ m, impl: await load(m.id) })));
  if (id !== renderId) return;
  const only = mods.length === 1 ? mods[0] : null;
  setNav(only?.impl.homeNav ? await only.impl.homeNav(app) : { links: modules.map((m) => ({ id: m.id, label: m.name, href: `#/m/${m.id}` })) });
  if (id !== renderId) return;
  for (const { m, impl } of mods) {
    body.append(
      impl.overview
        ? impl.overview(app)
        : h('section', { class: 'section' }, bigTitle([m.name], { tag: 'h2', size: 'sm' }), h('p', { class: 'lead' }, m.description), h('p', {}, h('a', { class: 'text-link', href: `#/m/${m.id}` }, h('span', {}, '打開')))),
    );
  }
}

/** 網址裡的一段；打錯的編碼（例如 #/%）當成一般文字，會落到「找不到頁面」 */
const decode = (s) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

async function render() {
  const id = ++renderId;
  const route = (location.hash || '#/').slice(2).split('/').filter(Boolean).map(decode);
  setDirty(false);
  saveHandler = null;
  leaveHandler = null;
  dock.replaceChildren();
  requestAnimationFrame(onScroll);
  try {
    if (route.length === 0) return await renderHome(id);
    if (route[0] === 'm' && modules.some((m) => m.id === route[1])) {
      const impl = await load(route[1]);
      if (id === renderId) await impl.mount(main, app, route.slice(2), () => id === renderId);
      return;
    }
  } catch (err) {
    if (id === renderId) showError(err);
    return;
  }
  setNav();
  main.replaceChildren(
    h('div', { class: 'page-head' }, bigTitle(['Not found'])),
    h('div', { class: 'empty' }, h('p', {}, '找不到這個頁面。網址可能打錯了，或這個功能已經移除。'), h('p', {}, h('a', { class: 'text-link', href: '#/' }, h('span', {}, '回到總覽')))),
  );
}

function showError(err) {
  console.error(err);
  const expired = err?.status === 401;
  main.replaceChildren(
    h('div', { class: 'page-head' }, bigTitle(['Error'])),
    h(
      'div',
      { class: 'empty', role: 'alert' },
      h('p', {}, err?.message ?? '發生錯誤。'),
      h('p', {}, h('button', { class: 'pill-btn', type: 'button', onclick: () => (expired ? relogin() : render()) }, expired ? '重新登入' : '重試')),
    ),
  );
}

// 有未儲存的變更時，切換頁面前先確認
window.addEventListener('hashchange', async () => {
  // 確認框開著時按了上一頁：先取消，不要在新的一頁上繼續原本的動作
  if (dialog.open) dialog.close('cancel');
  if (dirty) {
    const target = location.hash;
    history.replaceState(null, '', lastHash);
    if (!(await confirmDialog('有還沒儲存的變更，離開後會捨棄。確定要離開這一頁？', '捨棄並離開'))) return;
    leaveHandler?.('discard');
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
    showError(err);
    return;
  }
  // 登入過期後重新登入：回到原本的頁面
  try {
    const back = sessionStorage.getItem('after-login');
    sessionStorage.removeItem('after-login');
    if (back?.startsWith('#/') && !location.hash) {
      history.replaceState(null, '', back);
      lastHash = back;
    }
  } catch {}
  document.getElementById('who').textContent = session.dev ? `${session.email}（本機開發）` : session.email;
  const logout = document.getElementById('logout');
  if (session.canLogout) {
    logout.hidden = false;
    logout.addEventListener('click', async () => {
      if (dirty && !(await confirmDialog('有還沒儲存的變更，登出後會捨棄。確定要登出？', '捨棄並登出'))) return;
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
      clearAllDrafts();
      location.href = '/auth/logged-out';
    });
  }
  render();
})();

document.getElementById('to-top').addEventListener('click', () => window.scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' }));
// 網址的 # 是路由用的，「跳到主要內容」不能真的改網址
document.getElementById('skip').addEventListener('click', (e) => {
  e.preventDefault();
  main.focus();
});
