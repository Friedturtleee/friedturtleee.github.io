// 導覽列（和網站的 Nav.astro 同樣的行為）：滑動底線、閱讀進度線、捲動後變半透明模糊、
// 烏龜點擊轉一圈、手機放不下時可以左右滑、深淺色切換、磁吸。
import { h, reducedMotion } from './ui.js';

const root = document.documentElement;
const $ = (id) => document.getElementById(id);
const nav = $('nav');
const menu = $('nav-menu');
const list = $('nav-links');
const indicator = $('nav-indicator');
const crumb = $('nav-crumb');

let links = [];
let currentId = null;
let hoverId = null;

const linkOf = (id) => links.find((a) => a.dataset.id === id);

function moveIndicator() {
  const a = linkOf(hoverId ?? currentId);
  if (!a) {
    indicator.style.opacity = '0';
    return;
  }
  indicator.style.opacity = '1';
  indicator.style.width = `${a.offsetWidth}px`;
  indicator.style.transform = `translateX(${a.offsetLeft}px)`;
}

function updateFade() {
  const max = menu.scrollWidth - menu.clientWidth;
  menu.classList.toggle('fade-l', max > 1 && menu.scrollLeft > 1);
  menu.classList.toggle('fade-r', max > 1 && menu.scrollLeft < max - 1);
}

/**
 * 換頁時更新導覽列。
 * crumb：{ label, href }（烏龜右邊的文字，例如網站名稱）；links：[{ id, label, href }]；current：目前的 id；exact：是不是就在那一頁
 */
export function setNav({ crumb: c = null, links: items = [], current = null, exact = true } = {}) {
  crumb.hidden = !c;
  if (c) {
    crumb.textContent = c.label;
    crumb.href = c.href;
  }
  // 連結沒變就沿用原本的元素，底線才會從舊位置滑過去
  if (items.map((l) => l.href).join() !== links.map((a) => a.getAttribute('href')).join()) {
    links = items.map((l) => {
      const a = h('a', { href: l.href, dataset: { id: l.id } }, l.label);
      a.addEventListener('pointerenter', () => ((hoverId = l.id), moveIndicator()));
      a.addEventListener('pointerleave', () => ((hoverId = null), moveIndicator()));
      return a;
    });
    list.replaceChildren(...links.map((a) => h('li', {}, a)));
  }
  currentId = current;
  for (const a of links) {
    if (a.dataset.id === current) a.setAttribute('aria-current', exact ? 'page' : 'true');
    else a.removeAttribute('aria-current');
  }
  moveIndicator();
  updateFade();
  const a = linkOf(current);
  if (a && menu.scrollWidth > menu.clientWidth + 1) {
    menu.scrollTo({ left: a.offsetLeft - (menu.clientWidth - a.offsetWidth) / 2, behavior: reducedMotion() ? 'auto' : 'smooth' });
  }
}

menu.addEventListener('scroll', updateFade, { passive: true });
window.addEventListener('resize', () => (moveIndicator(), updateFade()));
// 字型載入後文字寬度會變，底線重新對齊
document.fonts?.ready.then(() => (moveIndicator(), updateFade()));

// ---------- 捲動：進度線、導覽列底色、大標題淡出 ----------

const progress = $('nav-progress');
let ticking = false;
export function onScroll() {
  if (ticking) return;
  ticking = true;
  requestAnimationFrame(() => {
    ticking = false;
    const y = window.scrollY;
    const max = root.scrollHeight - window.innerHeight;
    nav.classList.toggle('is-scrolled', y > 8);
    progress.style.transform = `scaleX(${max > 0 ? Math.min(1, Math.max(0, y / max)) : 0})`;
    // 往下捲時大標題慢一點上移並淡出（和網站一樣）
    const title = document.querySelector('.big-title[data-parallax]');
    if (!title || !root.classList.contains('motion')) return;
    const h0 = title.offsetHeight + 80;
    if (y > h0 * 2) return;
    const p = Math.min(1, y / h0);
    title.style.transform = p > 0 ? `translate3d(0, ${(y * 0.2).toFixed(1)}px, 0)` : '';
    title.style.opacity = p > 0 ? String(1 - p) : '';
    title.style.filter = p > 0.02 ? `blur(${(p * 6).toFixed(2)}px)` : '';
  });
}
window.addEventListener('scroll', onScroll, { passive: true });
window.addEventListener('resize', onScroll);

// ---------- 烏龜：點一下轉一圈，連點會接著轉 ----------

const turtle = document.querySelector('.nav-turtle');
let spin = null;
let target = 0;
$('nav-home').addEventListener('click', () => {
  if (!root.classList.contains('motion')) return;
  const from = spin ? parseFloat(getComputedStyle(turtle).rotate) || 0 : 0;
  target = (spin ? target : 0) + 360;
  spin?.cancel();
  spin = turtle.animate([{ rotate: `${from}deg` }, { rotate: `${target}deg` }], { duration: 820, easing: 'cubic-bezier(0.34, 1.3, 0.64, 1)' });
  spin.onfinish = () => {
    spin = null;
    target = 0;
  };
});

// ---------- 深淺色：預設跟著系統；切回和系統相同就恢復跟著系統 ----------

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
btn.addEventListener('click', () => {
  const next = current() === 'light' ? 'dark' : 'light';
  if (!root.classList.contains('motion') || typeof document.startViewTransition !== 'function') return apply(next);
  const r = btn.getBoundingClientRect();
  const x = r.left + r.width / 2;
  const y = r.top + r.height / 2;
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  root.classList.add('theme-vt');
  const vt = document.startViewTransition(() => apply(next));
  vt.finished.finally(() => root.classList.remove('theme-vt')).catch(() => {});
  vt.ready
    .then(() =>
      root.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
        { duration: 560, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', pseudoElement: '::view-transition-new(root)' },
      ),
    )
    .catch(() => {});
});

// ---------- 磁吸：有 data-magnetic 的按鈕朝游標方向偏移一點 ----------

if (root.classList.contains('motion') && matchMedia('(hover: hover) and (pointer: fine)').matches) {
  const MAX = 6;
  let el = null;
  const release = () => {
    if (!el) return;
    el.classList.remove('is-magnet');
    el.style.setProperty('--mx', '0px');
    el.style.setProperty('--my', '0px');
    el = null;
  };
  document.addEventListener(
    'pointermove',
    (e) => {
      const hit = e.target instanceof Element ? e.target.closest('[data-magnetic]') : null;
      if (hit !== el) release();
      if (!hit) return;
      el = hit;
      const r = el.getBoundingClientRect();
      el.classList.add('is-magnet');
      el.style.setProperty('--mx', `${(((e.clientX - (r.left + r.width / 2)) / (r.width / 2)) * MAX).toFixed(2)}px`);
      el.style.setProperty('--my', `${(((e.clientY - (r.top + r.height / 2)) / (r.height / 2)) * MAX * 0.7).toFixed(2)}px`);
    },
    { passive: true },
  );
  document.addEventListener('pointerleave', release);
}
