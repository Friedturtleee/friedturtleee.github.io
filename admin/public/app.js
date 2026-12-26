// 後台核心：登入資訊、API、路由（#/…）、總覽、未儲存提醒、Ctrl/⌘+S 存檔。
// 這裡不認得任何一個功能；側欄、總覽、搜尋都是問各模組要來的。
//
// 功能模組的介面放在 /modules/<id>.js，可以匯出：
//   mount(el, app, route, alive)   必要：#/m/<id>/… 的頁面；換頁後 alive() 會變成 false。用 app.setCrumbs() 設定目前位置
//   nav(app)                       選用：側欄底下的項目 [{ label, href, children }]；筆數和狀態用 app.setNavInfo() 補
//   overview(app)                  選用：總覽頁上的區塊（ui.js 的 section），回傳元素或元素陣列
//   attention(app)                 選用：需要處理的事 [{ level: 'is-bad' | 'is-warn' | 'is-accent', text, href, label }]
//   search(app)                    選用：搜尋得到的內容 [{ label, hint, href, keywords }]；有一部分沒讀到時，在陣列加上 incomplete: true
//   commands(app)                  選用：搜尋面板的動作 [{ label, icon, href 或 run }]
import { h, toast, confirmDialog, announce, pageHead, section, status, reducedMotion } from './ui.js';
import { setTree, setNavInfo, setCrumbs, syncActive, flatTree, closeDrawer, toggleTheme } from './shell.js';
import { initPalette } from './palette.js';
import { clearAllDrafts } from './drafts.js';

const main = document.getElementById('main');
const dock = document.getElementById('dock');
const dialog = document.getElementById('dialog');

let session = null;
let modules = [];
/** 拿到登入資料和模組清單了 */
let booted = false;
let dirty = false;
/** 目前這一頁是瀏覽紀錄裡的第幾筆（記在 history.state），使用者取消離開時才知道要退幾步 */
let pos = history.state?.i ?? 0;
history.replaceState({ i: pos }, '');
/** 畫面上這一頁的網址 */
let here = location.hash;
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

/** 傳一個檔案（要看得到進度，所以用 XMLHttpRequest）；body 是已經做好的 JSON Blob，onProgress(0–1) */
function upload(path, body, onProgress) {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('POST', `/api${path}`);
    x.setRequestHeader('accept', 'application/json');
    x.setRequestHeader('content-type', 'application/json');
    x.setRequestHeader('x-csrf-token', session?.csrf ?? '');
    x.responseType = 'json';
    x.upload.addEventListener('progress', (e) => e.lengthComputable && onProgress?.(e.loaded / e.total));
    x.addEventListener('load', () => {
      if (x.status >= 200 && x.status < 300 && x.response) return resolve(x.response);
      if (!x.response && (x.status < 400 || x.status === 401 || x.status === 403)) return reject(new ApiError(401, EXPIRED));
      reject(new ApiError(x.status, x.response?.error ?? (x.status === 413 ? '檔案太大了。' : `發生錯誤（${x.status}）`), x.response?.details));
    });
    x.addEventListener('error', () => reject(new ApiError(0, '連不到伺服器，請檢查網路。')));
    x.send(body);
  });
}

// 檔案拖到放置區以外的地方時，不要讓瀏覽器打開它（會離開這一頁）
for (const type of ['dragover', 'drop']) {
  addEventListener(type, (e) => {
    if (e.defaultPrevented || !e.dataTransfer?.types.includes('Files')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'none';
  });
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

/** 換掉網址但不重新載入（例如從搜尋打開某一筆之後，網址改回清單） */
function replaceHash(hash) {
  history.replaceState(history.state, '', hash);
  here = location.hash;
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
  get session() {
    return session;
  },
  api,
  upload,
  h,
  toast,
  confirm: confirmDialog,
  announce,
  setDirty,
  navigate,
  replaceHash,
  onSave,
  onLeave,
  relogin,
  setCrumbs,
  setNavInfo,
  main,
  dock,
  ApiError,
};

/** 內容載入後淡入（後台每天用，動畫短一點，也不排隊等） */
export function enter(el) {
  if (reducedMotion()) return;
  el.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
}
app.enter = enter;

// ---------- 頁面 ----------

const loaded = new Map();
/** 載入失敗過的模組 */
const failed = new Set();
const load = async (id) => {
  if (!loaded.has(id)) {
    try {
      loaded.set(id, await import(`/modules/${id}.js`));
    } catch (err) {
      console.error(err);
      failed.add(id);
      // 有些瀏覽器會記住失敗的 import，再試一次也不會重新下載，所以「重試」要重新整理
      throw Object.assign(new Error(`「${modules.find((m) => m.id === id)?.name ?? id}」載入失敗，請檢查網路後重試。`), { reload: true });
    }
    if (failed.delete(id) && loaded.get(id).nav) buildNav(); // 這次成功了：補上它在側欄底下的項目
  }
  return loaded.get(id);
};
/** 每個模組各自載入；載入失敗的是 { m, impl: {}, error }，不影響其他模組 */
const loadAll = () => Promise.all(modules.map((m) => load(m.id).then((impl) => ({ m, impl }), (error) => ({ m, impl: {}, error }))));

/** 總覽：需要處理的事＋每個模組自己的區塊 */
async function renderHome(id) {
  setCrumbs([{ label: 'Overview' }]);
  const todo = h('div', {}, h('p', { class: 'loading' }, '檢查中…'));
  const grid = h('div', { class: 'overview' });
  main.replaceChildren(h('div', { class: 'page' }, pageHead('Overview'), section('Attention', todo), grid));
  const mods = await loadAll();
  if (id !== renderId) return;
  for (const { impl } of mods) if (impl.overview) grid.append(...[impl.overview(app)].flat());
  const lists = await Promise.all(
    mods.map(async ({ m, impl, error }) => {
      try {
        if (error) throw error;
        return (await impl.attention?.(app)) ?? [];
      } catch (err) {
        return [{ level: 'is-bad', text: error ? err.message : `${m.name}：${err.message}`, href: `#/m/${m.id}`, label: '查看' }];
      }
    }),
  );
  if (id !== renderId) return;
  const order = ['is-bad', 'is-warn', 'is-accent'];
  const all = lists.flat().sort((a, b) => order.indexOf(a.level) - order.indexOf(b.level));
  todo.replaceChildren(
    all.length === 0
      ? h('p', { class: 'todo-none' }, status('is-ok', '沒有需要處理的事。'))
      : h(
          'ul',
          { class: 'todo' },
          all.map((x) => {
            const out = /^https?:/.test(x.href);
            return h('li', {}, status(x.level, x.text), h('a', { class: 'text-btn', href: x.href, target: out ? '_blank' : undefined, rel: out ? 'noopener noreferrer' : undefined }, x.label));
          }),
        ),
  );
  enter(todo);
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
  if (!booted) return; // 還不知道有哪些模組，畫出來會是「找不到頁面」或空的總覽
  const id = ++renderId;
  const route = (location.hash || '#/').slice(2).split('/').filter(Boolean).map(decode);
  setDirty(false);
  saveHandler = null;
  leaveHandler = null;
  dock.replaceChildren();
  document.documentElement.classList.remove('has-dock');
  syncActive();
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
  setCrumbs([{ label: 'Not found' }]);
  main.replaceChildren(notFound('找不到這個頁面。網址可能打錯了，或這個功能已經移除。', '#/', '回到 Overview'));
}

/** 找不到：{說明}＋回去的連結（模組也用） */
const notFound = (text, href, label) => h('div', { class: 'page' }, pageHead('Not found'), h('div', { class: 'empty' }, h('p', {}, text), h('p', {}, h('a', { class: 'btn', href }, label))));
app.notFound = notFound;

function showError(err) {
  console.error(err);
  const expired = err?.status === 401;
  // 啟動時就失敗：側欄、搜尋、登出都還沒建立，要整頁重來
  const retry = () => (expired ? relogin() : !booted || err?.reload ? location.reload() : render());
  main.replaceChildren(
    h(
      'div',
      { class: 'page' },
      pageHead('Error'),
      h('div', { class: 'empty', role: 'alert' }, h('p', {}, err?.message ?? '發生錯誤。'), h('p', {}, h('button', { class: 'btn', type: 'button', onclick: retry }, expired ? '重新登入' : '重試'))),
    ),
  );
}

/**
 * 網址還是畫面上這一頁：不用換頁，只要記住現在是第幾筆。會發生在點了目前這一頁的連結（瀏覽器會清掉 history.state）、
 * 前後兩筆的網址相同（從搜尋打開某一筆之後），或取消離開後退回來的時候
 */
function samePage() {
  if (location.hash !== here) return false;
  pos = history.state?.i ?? pos;
  history.replaceState({ i: pos }, '');
  return true;
}
// 網址沒有變的時候沒有 hashchange，只有 popstate
window.addEventListener('popstate', samePage);

// 有未儲存的變更時，切換頁面前先確認
window.addEventListener('hashchange', async () => {
  if (samePage()) return;
  const to = history.state?.i ?? pos + 1; // 還沒記過的，就是新的一筆
  history.replaceState({ i: to }, '');
  // 確認框開著時按了上一頁：先取消，不要在新的一頁上繼續原本的動作
  if (dialog.open) dialog.close('cancel');
  if (dirty) {
    // 先退回原本這一頁再問；不能直接改掉網址，那會把上一頁或下一頁的紀錄蓋掉
    const steps = to - pos || 1; // 不能是 0，history.go(0) 會重新整理
    history.go(-steps);
    if (!(await confirmDialog('有還沒儲存的變更，離開後會捨棄。確定要離開這一頁？', '捨棄並離開'))) {
      if (document.activeElement === document.body) main.focus({ preventScroll: true }); // 從手機選單點的：選單已經收起來了
      return;
    }
    leaveHandler?.('discard');
    setDirty(false);
    history.go(steps);
    return;
  }
  pos = to;
  here = location.hash;
  closeDrawer();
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
      replaceHash(back);
    }
  } catch {}
  const who = document.getElementById('who');
  who.textContent = session.dev ? `${session.email}（本機開發）` : session.email;
  who.title = session.email;
  if (session.canLogout) {
    const btn = document.getElementById('logout');
    btn.hidden = false;
    btn.addEventListener('click', logout);
  }
  setTree([{ label: 'Overview', href: '#/', icon: 'overview' }, ...modules.map((m) => ({ label: m.name, href: `#/m/${m.id}`, icon: m.icon }))]);
  initPalette({ pages: palettePages, content: paletteContent });
  booted = true;
  render();
  buildNav();
})();

/** 側欄：模組底下的項目（例如 Websites 底下的每個網站）各自載入，慢的或失敗的不影響其他的 */
async function buildNav() {
  const mods = await loadAll();
  const kids = await Promise.all(mods.map(({ impl }) => (impl.nav ? impl.nav(app).catch(() => []) : [])));
  setTree([{ label: 'Overview', href: '#/', icon: 'overview' }, ...mods.map(({ m }, i) => ({ label: m.name, href: `#/m/${m.id}`, icon: m.icon, children: kids[i] }))]);
}

async function logout() {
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
}

// ---------- 搜尋面板 ----------

const palettePages = () => [
  ...flatTree().map((t) => ({ group: '頁面', label: t.label, hint: t.path.join(' / '), href: t.href, icon: modules.find((m) => `#/m/${m.id}` === t.href)?.icon ?? (t.href === '#/' ? 'overview' : 'file') })),
  ...[...loaded.values()].flatMap((impl) => impl.commands?.(app) ?? []).map((c) => ({ group: '動作', ...c })),
  { group: '動作', label: '切換深淺色', icon: 'sun', keywords: 'theme dark light', run: toggleTheme },
  ...(session.canLogout ? [{ group: '動作', label: '登出', icon: 'logout', keywords: 'logout sign out', run: logout }] : []),
];
const paletteContent = async () => {
  const none = () => Object.assign([], { incomplete: true });
  const all = await Promise.all((await loadAll()).map(({ impl, error }) => (error ? none() : impl.search ? impl.search(app).catch(none) : [])));
  return { items: all.flat().map((e) => ({ group: '內容', ...e })), failed: all.some((l) => l.incomplete) };
};

// 網址的 # 是路由用的，「跳到主要內容」不能真的改網址
document.getElementById('skip').addEventListener('click', (e) => {
  e.preventDefault();
  main.focus();
});
