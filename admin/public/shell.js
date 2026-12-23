// 後台外殼：左側欄（功能模組的樹狀選單）、頂列（目前位置、搜尋、深淺色）、手機抽屜。
// 這裡不知道有哪些功能：側欄的內容由 app.js 從模組清單和各模組的 nav() 組好後交給 setTree()。
import { h, icon, reducedMotion } from './ui.js';

const root = document.documentElement;
const $ = (id) => document.getElementById(id);
const side = $('side');
const shell = $('shell');
const nav = $('side-nav');

$('search-icon').replaceWith(icon('search', 15));
$('search-btn-2').append(icon('search', 17));
$('menu-btn').append(icon('menu', 18));
$('logout').append(icon('logout', 16));
if (/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)) $('search-key').textContent = '⌘ K';

// ---------------- 側欄選單 ----------------

/** href → { a, count, dot } */
const items = new Map();
/** 模組比選單先回報的筆數與狀態，選單建好後補上 */
const pending = new Map();
const marker = h('span', { class: 'nav-marker', 'aria-hidden': 'true' });
let tree = [];

const CLOSED_KEY = 'nav-closed';
const readClosed = () => {
  try {
    return new Set(JSON.parse(localStorage.getItem(CLOSED_KEY) ?? '[]'));
  } catch {
    return new Set();
  }
};
const closed = readClosed();

const node = (item, level = 0) => {
  const dot = h('span', { class: 'dot', 'aria-hidden': 'true', hidden: true });
  const count = h('span', { class: 'nav-count mono' });
  const a = h('a', { class: `nav-item is-l${level}`, href: item.href }, item.icon ? icon(item.icon, 16) : null, dot, h('span', { class: 'nav-label' }, item.label), count);
  items.set(item.href, { a, count, dot, label: item.label });
  const kids = item.children ?? [];
  const li = h('li', {}, a);
  if (kids.length === 0) return li;
  const sub = h('ul', { class: `nav-sub is-l${level}` }, kids.map((k) => node(k, level + 1)));
  // 網站這一層可以收合；網站多的時候側欄才不會太長
  if (level === 1) {
    const btn = h('button', { class: 'nav-toggle', type: 'button', 'aria-label': `${item.label} 的內容` }, icon('chevron', 14));
    const set = (open) => {
      sub.hidden = !open;
      btn.setAttribute('aria-expanded', String(open));
      li.classList.toggle('is-closed', !open);
    };
    btn.addEventListener('click', () => {
      const open = sub.hidden;
      if (open) closed.delete(item.href);
      else closed.add(item.href);
      try {
        localStorage.setItem(CLOSED_KEY, JSON.stringify([...closed]));
      } catch {}
      set(open);
      moveMarker();
    });
    set(!closed.has(item.href));
    li.append(btn);
  }
  li.append(sub);
  return li;
};

/** tree：[{ label, href, icon, children: [{ label, href, children }] }] */
export function setTree(next) {
  tree = next;
  items.clear();
  nav.replaceChildren(marker, h('ul', { class: 'nav-list' }, tree.map((t) => node(t))));
  for (const [href, v] of pending) setNavInfo(href, v);
  pending.clear();
  syncActive();
}

/** 攤平的選單（搜尋用）：[{ label, href, path: ['Websites', 'friedturtleee.me'] }] */
export function flatTree(list = tree, path = []) {
  return list.flatMap((t) => [{ label: t.label, href: t.href, path }, ...flatTree(t.children ?? [], [...path, t.label])]);
}

/** 更新選單上的筆數、狀態圓點（cls 同 ui.js 的 status） */
export function setNavInfo(href, { count, dot, hint } = {}) {
  const it = items.get(href);
  if (!it) return void pending.set(href, { ...pending.get(href), ...(count !== undefined && { count }), ...(dot !== undefined && { dot, hint }) });
  if (count !== undefined) it.count.textContent = count === null ? '' : String(count);
  if (dot !== undefined) {
    it.dot.hidden = false;
    it.dot.className = `dot ${dot}`;
    it.a.title = hint ?? '';
  }
}

/** 目前頁面對應的項目：網址相同，或是它底下的頁面（取最長的那個） */
function activeHref() {
  const hash = location.hash || '#/';
  if (hash === '#/') return '#/';
  let best = null;
  for (const href of items.keys()) {
    if (href === '#/') continue;
    if ((hash === href || hash.startsWith(`${href}/`)) && href.length > (best?.length ?? 0)) best = href;
  }
  return best;
}

/** 目前的項目；收合起來的話，是看得到的上一層 */
function visibleActive() {
  let a = items.get(activeHref())?.a;
  while (a && !a.offsetParent) a = a.closest('ul')?.parentElement?.querySelector(':scope > .nav-item');
  return a;
}

function moveMarker() {
  const a = visibleActive();
  if (!a) return void (marker.style.opacity = '0');
  const top = a.getBoundingClientRect().top - nav.getBoundingClientRect().top + nav.scrollTop;
  marker.style.opacity = '1';
  marker.style.height = `${a.offsetHeight}px`;
  marker.style.transform = `translateY(${top}px)`;
}

export function syncActive() {
  const href = activeHref();
  const exact = (location.hash || '#/') === href;
  for (const [k, { a }] of items) {
    if (k === href) a.setAttribute('aria-current', exact ? 'page' : 'true');
    else a.removeAttribute('aria-current');
  }
  moveMarker();
  // 選單很長時，目前的項目要看得到
  items.get(href)?.a.scrollIntoView({ block: 'nearest' });
}
window.addEventListener('resize', moveMarker);
document.fonts?.ready.then(moveMarker);

// ---------------- 頂列：目前位置 ----------------

const crumbs = $('crumbs');

/** 目前位置：[{ label, href }…]，最後一個是這一頁；同時當成分頁標題 */
export function setCrumbs(list) {
  crumbs.replaceChildren(
    ...list.map((c, i) => {
      const last = i === list.length - 1;
      return h('li', {}, last || !c.href ? h('span', { 'aria-current': last ? 'page' : undefined }, c.label) : h('a', { href: c.href }, c.label));
    }),
  );
  document.title = [...list.map((c) => c.label).reverse(), 'Admin'].join(' · ');
}

const top = $('top');
const onScroll = () => top.classList.toggle('is-scrolled', window.scrollY > 4);
window.addEventListener('scroll', onScroll, { passive: true });
onScroll();

// ---------------- 手機：側欄變成抽屜 ----------------

const narrow = matchMedia('(max-width: 860px)');
const menuBtn = $('menu-btn');
let drawer = false;
function setDrawer(open, focus = true) {
  drawer = open && narrow.matches;
  root.classList.toggle('nav-open', drawer);
  menuBtn.setAttribute('aria-expanded', String(drawer));
  side.inert = narrow.matches && !drawer;
  shell.inert = drawer;
  if (drawer) {
    moveMarker();
    (visibleActive() ?? nav.querySelector('a'))?.focus({ preventScroll: true });
  } else if (focus && narrow.matches) menuBtn.focus({ preventScroll: true });
}
menuBtn.addEventListener('click', () => setDrawer(true));
$('scrim').addEventListener('click', () => setDrawer(false));
side.addEventListener('click', (e) => {
  const a = e.target.closest('a');
  if (!a || !drawer) return;
  setDrawer(false, false);
  // 換頁時 app.js 會把焦點移到內容；點的就是目前這一頁時不會換頁，自己移
  if (a.getAttribute('href') === (location.hash || '#/')) $('main').focus({ preventScroll: true });
});
// 選單上面還開著搜尋或確認框時，Esc 只關那一層
document.addEventListener('keydown', (e) => e.key === 'Escape' && drawer && !document.querySelector('dialog[open]') && setDrawer(false));
narrow.addEventListener('change', () => setDrawer(false, false));
setDrawer(false, false);
export const closeDrawer = () => drawer && setDrawer(false, false);

// ---------------- 烏龜：點一下轉一圈，連點會接著轉 ----------------

const turtle = document.querySelector('.brand-turtle');
let spin = null;
let target = 0;
$('brand').addEventListener('click', () => {
  if (reducedMotion()) return;
  const from = spin ? parseFloat(getComputedStyle(turtle).rotate) || 0 : 0;
  target = (spin ? target : 0) + 360;
  spin?.cancel();
  spin = turtle.animate([{ rotate: `${from}deg` }, { rotate: `${target}deg` }], { duration: 820, easing: 'cubic-bezier(0.34, 1.3, 0.64, 1)' });
  spin.onfinish = () => {
    spin = null;
    target = 0;
  };
});

// ---------------- 深淺色：預設跟著系統；切回和系統相同就恢復跟著系統 ----------------

const btn = $('theme-btn');
const meta = document.querySelector('meta[name="theme-color"]');
const systemQuery = matchMedia('(prefers-color-scheme: light)');
const system = () => (systemQuery.matches ? 'light' : 'dark');
const saved = () => {
  try {
    const v = localStorage.getItem('theme');
    return v === 'light' || v === 'dark' ? v : null;
  } catch {
    return null;
  }
};
const current = () => (root.dataset.theme === 'light' ? 'light' : 'dark');
const sync = () => {
  btn.setAttribute('aria-label', current() === 'light' ? '切換為深色主題' : '切換為淺色主題');
  meta.setAttribute('content', current() === 'light' ? '#ffffff' : '#000000');
};
const apply = (t) => {
  root.dataset.theme = t;
  try {
    if (t === system()) localStorage.removeItem('theme');
    else localStorage.setItem('theme', t);
  } catch {}
  sync();
};
sync();
systemQuery.addEventListener('change', () => {
  if (saved()) return;
  root.dataset.theme = system();
  sync();
});
window.addEventListener('storage', (e) => {
  if (e.key !== 'theme' && e.key !== null) return;
  root.dataset.theme = saved() ?? system();
  sync();
});
export function toggleTheme() {
  const next = current() === 'light' ? 'dark' : 'light';
  if (reducedMotion() || typeof document.startViewTransition !== 'function') return apply(next);
  root.classList.add('theme-vt');
  const vt = document.startViewTransition(() => apply(next));
  vt.finished.finally(() => root.classList.remove('theme-vt')).catch(() => {});
  vt.ready.catch(() => {});
}
btn.addEventListener('click', toggleTheme);
