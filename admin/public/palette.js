// 指令面板（Ctrl/⌘+K）：搜尋頁面、內容、動作。內容由各模組的 search() 提供，第一次打開時才載入。
import { h, icon } from './ui.js';

const dlg = document.getElementById('palette');
const input = document.getElementById('palette-input');
const list = document.getElementById('palette-list');
document.getElementById('palette-icon').replaceWith(icon('search', 17));

const LIMIT = 40;
let getStatic = () => [];
let getContent = async () => ({ items: [], failed: false });
let entries = [];
let shown = [];
let active = 0;
let opened = 0;
let failed = false;

/**
 * pages()：馬上就有的項目；content()：要連線才拿得到的項目，回傳 { items, failed：有一部分沒讀到 }。
 * 項目：{ group, label, hint, icon, keywords, href 或 run }
 */
export function initPalette({ pages, content }) {
  getStatic = pages;
  getContent = content;
  for (const id of ['search-btn', 'search-btn-2']) document.getElementById(id).addEventListener('click', openPalette);
}

export async function openPalette() {
  if (dlg.open || document.querySelector('dialog[open]')) return;
  const seq = ++opened;
  entries = getStatic();
  failed = false;
  input.value = '';
  render();
  dlg.showModal();
  input.focus();
  const more = await getContent().catch(() => ({ items: [], failed: true }));
  if (seq !== opened || !dlg.open) return;
  entries = [...entries, ...more.items];
  failed = more.failed;
  const keep = shown[active];
  render();
  const i = shown.indexOf(keep);
  if (i > 0) select(i);
}

const score = (e, terms) => {
  let total = 0;
  const label = e.label.toLowerCase();
  const rest = `${e.hint ?? ''} ${e.keywords ?? ''}`.toLowerCase();
  for (const t of terms) {
    if (label.startsWith(t)) total += 4;
    else if (label.includes(t)) total += 3;
    else if (rest.includes(t)) total += 1;
    else return 0;
  }
  return total;
};

function render() {
  const terms = input.value.toLowerCase().split(/\s+/).filter(Boolean);
  const found = terms.length
    ? entries.map((e) => ({ e, s: score(e, terms) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).map((x) => x.e)
    : entries.filter((e) => e.group !== '內容');
  // 同一組放在一起，組的順序＝最相關的那一筆出現的順序
  const groups = new Map();
  for (const e of found.slice(0, LIMIT)) groups.set(e.group, [...(groups.get(e.group) ?? []), e]);
  shown = [...groups.values()].flat();
  let i = 0;
  list.replaceChildren(
    ...[...groups].map(([name, es]) =>
      h(
        'div',
        { role: 'group', 'aria-label': name },
        h('p', { class: 'palette-group', 'aria-hidden': 'true' }, name),
        es.map((e) => {
          const n = i++;
          const el = h('div', { class: 'palette-item', id: `pal-${n}`, role: 'option', 'aria-selected': 'false' }, icon(e.icon ?? 'file', 15), h('span', { class: 'palette-label' }, e.label), e.hint && h('span', { class: 'palette-hint' }, e.hint));
          el.addEventListener('pointermove', () => active !== n && select(n, false));
          el.addEventListener('click', () => run(e));
          return el;
        }),
      ),
    ),
    ...(shown.length === 0 ? [h('p', { class: 'palette-empty' }, failed ? '有些內容載入失敗，請關掉搜尋再打開一次。' : '找不到符合的項目。')] : []),
  );
  select(0);
}

function select(i, scroll = true) {
  active = i;
  let hit = null;
  list.querySelectorAll('.palette-item').forEach((el, n) => {
    el.setAttribute('aria-selected', String(n === i));
    if (n === i) hit = el;
  });
  if (hit) input.setAttribute('aria-activedescendant', hit.id);
  else input.removeAttribute('aria-activedescendant');
  if (scroll) hit?.scrollIntoView({ block: 'nearest' });
}

function run(e) {
  dlg.close();
  if (e.run) e.run();
  else if (/^https?:/.test(e.href)) window.open(e.href, '_blank', 'noopener');
  else location.hash = e.href;
}

input.addEventListener('input', render);
input.addEventListener('keydown', (e) => {
  if (e.isComposing || e.keyCode === 229) return; // 注音選字中的 Enter 和方向鍵是給輸入法的（Safari 只看得出 229）
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    if (shown.length) select((active + (e.key === 'ArrowDown' ? 1 : -1) + shown.length) % shown.length);
  } else if (e.key === 'Enter') {
    e.preventDefault();
    if (shown[active]) run(shown[active]);
  }
});
// 點面板外面關掉
dlg.addEventListener('click', (e) => e.target === dlg && dlg.close());

document.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'k') return;
  // 在文章內文裡 Ctrl+K 是插入連結（markdown.js 已經處理掉）
  if (e.defaultPrevented) return;
  e.preventDefault();
  if (dlg.open) dlg.close();
  else openPalette();
});
