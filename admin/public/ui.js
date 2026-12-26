// 介面小工具：建立元素、圖示、頁首、表格、提示訊息、確認對話框、螢幕閱讀器通知、時間格式、Markdown 預覽

/** h('div', { class: 'x', onclick: fn }, child1, 'text', [more]) */
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k === 'value') el.value = String(v);
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

// ---------------- 圖示 ----------------

const ICONS = {
  external: 'M7 17 17 7M9 7h8v8',
  plus: 'M12 5v14M5 12h14',
  grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
  chevron: 'm7 10 5 5 5-5',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M15.5 9.5h.01',
  bold: 'M7.5 5H13a3.5 3.5 0 0 1 0 7H7.5zM7.5 12H14a3.5 3.5 0 0 1 0 7H7.5z',
  italic: 'M10.5 5H17M7 19h6.5M14 5l-4 14',
  link: 'M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  code: 'm8 7-5 5 5 5M16 7l5 5-5 5',
  codeblock: 'M4 4.5h16v15H4zM10 9l-3 3 3 3M14 9l3 3-3 3',
  heading: 'M6.5 5v14M17.5 5v14M6.5 12h11',
  list: 'M9.5 6H20M9.5 12H20M9.5 18H20M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  quote: 'M5 5v14M10 8h10M10 12h10M10 16h6',
  math: 'M17.5 7.5V5H6.5l6 7-6 7h11v-2.5',
  // 側欄與頂列（功能模組的 icon 也從這裡選）
  overview: 'M4 4h6.5v6.5H4zM13.5 4H20v6.5h-6.5zM4 13.5h6.5V20H4zM13.5 13.5H20V20h-6.5z',
  globe: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17M3.5 12h17M12 3.5c2.4 2.5 3.6 5.3 3.6 8.5s-1.2 6-3.6 8.5c-2.4-2.5-3.6-5.3-3.6-8.5S9.6 6 12 3.5',
  pulse: 'M3 12h4l3 7.5 4-15 3 7.5h4',
  settings: 'M4 7.5h8.5M18.5 7.5H20M4 16.5h1.5M11.5 16.5H20M15.5 4.5a3 3 0 1 0 0 6 3 3 0 0 0 0-6M8.5 13.5a3 3 0 1 0 0 6 3 3 0 0 0 0-6',
  search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13M20 20l-4.8-4.8',
  menu: 'M4 7h16M4 12h16M4 17h16',
  sidebar: 'M4 5h16v14H4zM9.5 5v14',
  close: 'M6 6l12 12M18 6 6 18',
  logout: 'M13 4.5H5v15h8M10 12h10.5M17 8.5l3.5 3.5-3.5 3.5',
  history: 'M4 5v4.5h4.5M4.6 9.5A8 8 0 1 1 4 12M12 8v4.2l2.8 1.8',
  file: 'M6 3.5h8l4 4v13H6zM14 3.5v4h4',
  copy: 'M9 9h11v11H9zM15 9V4H4v11h5',
  paste: 'M8 5.5H5V20h14V5.5h-3M8.5 4h7v3.5h-7zM9 13l2.2 2.2L15.5 11',
  upload: 'M12 15.5V4.5M7.5 9 12 4.5 16.5 9M4.5 15.5v4h15v-4',
  play: 'M8 5.5v13l10.5-6.5z',
  cover: 'M4 5h16v14H4zM12 8.6l1.05 2.2 2.4.3-1.75 1.65.45 2.4L12 14l-2.15 1.15.45-2.4-1.75-1.65 2.4-.3z',
  insert: 'M4 6h16M4 18h16M4 12h7M17 8.8v6.4M13.8 12h6.4',
  up: 'm7 14 5-5 5 5',
  down: 'm7 10 5 5 5-5',
  trash: 'M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 12.5h9l1-12.5M10.2 10.5v5.5M13.8 10.5v5.5',
  sun: 'M12 7.8a4.2 4.2 0 1 0 0 8.4 4.2 4.2 0 0 0 0-8.4M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.55 1.55M17.15 17.15l1.55 1.55M5.3 18.7l1.55-1.55M17.15 6.85l1.55-1.55',
};
const SVG = 'http://www.w3.org/2000/svg';

/** 線條圖示（裝飾用，不會被螢幕閱讀器念出來） */
export function icon(name, size = 14) {
  const svg = document.createElementNS(SVG, 'svg');
  const attrs = { viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', 'stroke-width': name === 'grip' ? 2.6 : 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', class: `icon icon-${name}` };
  for (const [k, v] of Object.entries(attrs)) svg.setAttribute(k, String(v));
  const p = document.createElementNS(SVG, 'path');
  p.setAttribute('d', ICONS[name] ?? ICONS.file);
  svg.append(p);
  return svg;
}

/** 外部連結（新分頁） */
export const ext = (href, text, cls = 'link') => h('a', { class: cls, href, target: '_blank', rel: 'noopener noreferrer' }, text, icon('external', 12));

// ---------------- 頁首、區塊、表格 ----------------

/** 頁首：標題、（選用）說明、右邊的按鈕。之後要補內容用 .page-head 和 .actions 找 */
export const pageHead = (title, { desc, actions = [] } = {}) =>
  h('header', { class: 'page-head' }, h('div', { class: 'page-head-row' }, h('h1', { class: 'page-title' }, title), h('div', { class: 'actions' }, actions)), desc && h('p', { class: 'page-desc' }, desc));

/** 頁面裡的一段：小標題（英文）＋內容；action：右邊的連結 { label, href } */
export const section = (title, content, { action, cls = '' } = {}) =>
  h('section', { class: `section ${cls}` }, h('div', { class: 'section-head' }, h('h2', { class: 'section-title' }, title), action && h('a', { class: 'quiet-link', href: action.href }, action.label)), content);

/**
 * 表格。columns：[{ label, cls }]（cls 套在整欄，例如 'c-num'、'c-lo'＝窄螢幕隱藏）；
 * rows：[{ cells: [內容…], href, search }]，有 href 的列點哪裡都會打開（第一格要自己放連結，鍵盤才到得了）
 */
export function dataTable(label, columns, rows) {
  const tr = (r) => {
    const el = h('tr', { class: r.href ? 'is-link' : undefined, dataset: r.data }, columns.map((c, i) => h('td', { class: c.cls }, r.cells[i])));
    if (r.href) {
      el.addEventListener('click', (e) => {
        if (e.target.closest('a, button') || String(getSelection())) return;
        if (e.ctrlKey || e.metaKey) window.open(r.href, '_blank', 'noopener');
        else if (/^https?:/.test(r.href)) window.open(r.href, '_blank', 'noopener');
        else location.hash = r.href;
      });
    }
    return el;
  };
  return h('div', { class: 'table-wrap' }, h('table', { class: 'table', 'aria-label': label }, h('thead', {}, h('tr', {}, columns.map((c) => h('th', { class: c.cls, scope: 'col' }, c.label)))), h('tbody', {}, rows.map(tr))));
}

/** 狀態圓點＋文字；cls：is-ok、is-bad、is-warn、is-running、is-accent（沒有就是灰色） */
export const status = (cls, ...text) => h('span', { class: 'status' }, h('span', { class: `dot ${cls}`, 'aria-hidden': 'true' }), h('span', {}, text));

/** 名稱與內容的清單：[[名稱, 內容], …] */
export const facts = (rows) => h('dl', { class: 'facts' }, rows.filter(Boolean).map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v))));

/** 使用者是否設定「減少動態效果」 */
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** 提示訊息；kind: 'ok' | 'error' | 'info'；action: { label, onclick } */
export function toast(message, kind = 'info', action) {
  const box = document.getElementById('toasts');
  // 成功後，之前的錯誤提示就不需要了；同樣的訊息不重複堆疊
  if (kind === 'ok') box.querySelectorAll('.toast-error').forEach((t) => t.remove());
  box.querySelectorAll('.toast').forEach((t) => { if (t.dataset.msg === message) t.remove(); });
  const el = h(
    'div',
    { class: `toast toast-${kind}`, dataset: { msg: message } },
    h('span', { class: 'dot', 'aria-hidden': 'true' }),
    h('span', { class: 'toast-text' }, message),
    action && h('button', { class: 'text-btn toast-action', type: 'button', onclick: () => { action.onclick(); el.remove(); } }, action.label),
    h('button', { class: 'toast-close', type: 'button', 'aria-label': '關閉提示', onclick: () => el.remove() }, '×'),
  );
  box.append(el);
  if (kind !== 'error') setTimeout(() => el.classList.add('is-leaving'), 4200);
  setTimeout(() => el.remove(), kind === 'error' ? 12000 : 4500);
}

/** 只給螢幕閱讀器的通知（例如「已移到第 2 筆」），畫面上不顯示 */
export function announce(text) {
  const el = document.getElementById('announcer');
  if (!el) return;
  el.textContent = '';
  // 先清空再寫入，同樣的句子連續出現也會被念出來
  requestAnimationFrame(() => (el.textContent = text));
}

let asked = 0;

/** 確認對話框，回傳 Promise<boolean> */
export function confirmDialog(text, okLabel = '確定') {
  const id = ++asked;
  const dlg = document.getElementById('dialog');
  document.getElementById('dialog-text').textContent = text;
  document.getElementById('dialog-ok').textContent = okLabel;
  dlg.returnValue = '';
  dlg.showModal();
  document.getElementById('dialog-cancel').focus();
  return new Promise((resolve) => {
    const done = () => {
      // close 事件會晚一點才到：這時可能已經又問了下一個問題，前一個算取消，後一個繼續等
      if (id === asked && dlg.open) return;
      dlg.removeEventListener('close', done);
      resolve(id === asked && dlg.returnValue === 'ok');
    };
    dlg.addEventListener('close', done);
  });
}

const rtf = new Intl.RelativeTimeFormat('zh-TW', { numeric: 'auto' });

/** commit 訊息 → 給人看的說明（拿掉後台自動加的前後綴） */
export const commitTitle = (title) => title.replace(/^admin: /, '').replace(/ \[skip ci\]$/, '');

const TPE = new Intl.DateTimeFormat('zh-TW', { timeZone: 'Asia/Taipei', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

/** 「12/22 13:26」（台北時間） */
export const shortTime = (iso) => TPE.format(new Date(iso)).replace(/\s+/g, ' ');

const FULL = new Intl.DateTimeFormat('zh-TW', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

/** 「2027/03/21 21:00」（台北時間） */
export const fullTime = (iso) => FULL.format(new Date(iso)).replace(/\s+/g, ' ');

/** 「1 分 24 秒」 */
export const duration = (s) => (s === null ? '' : s < 60 ? `${s} 秒` : `${Math.floor(s / 60)} 分 ${s % 60} 秒`);

/** 「3 分鐘前」 */
export function timeAgo(iso) {
  const diff = (new Date(iso).getTime() - Date.now()) / 1000;
  const abs = Math.abs(diff);
  if (abs < 60) return rtf.format(Math.round(diff), 'second');
  if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
  return rtf.format(Math.round(diff / 86400), 'day');
}

// ---------------- Markdown 預覽 ----------------
// 安全原則：全程只用 DOM API 建立元素、文字一律用文字節點放進去，從不使用 innerHTML，
// 所以原文裡的 HTML（<script>、onerror=…）只會被當成普通文字顯示。
// 連結只接受 http(s) 與相對網址；圖片只載入自己網站的（CSP 也只允許這些），其他的顯示成連結。

/** 只允許 http(s) 與相對網址，其他協定（javascript:、data:、vbscript: …）一律回傳 null */
export function safeHref(raw) {
  const url = String(raw ?? '').replace(/[\u0000-\u0020\u007f]/g, '');
  if (!url) return null;
  if (/^https?:\/\//i.test(url)) return url;
  if (/^[a-z][a-z0-9+.-]*:/i.test(url)) return null;
  return url;
}

const INLINE_RE = new RegExp(
  [
    /\\(?<esc>[!-/:-@[-`{-~])/.source,
    /(?<tick>`+)(?<code>[\s\S]*?[^`])\k<tick>(?!`)/.source,
    /(?<!\$)(?<dollar>\${1,2})(?!\$)(?<tex>(?:\\[\s\S]|[^$\\])+)\k<dollar>(?!\$)/.source,
    /(?<img>!)?\[(?<label>[^\]\n]*)\]\(\s*(?:<(?<spaced>[^<>\n]*)>|(?<href>[^()\s<>]*))(?:\s+(?:"[^"\n]*"|'[^'\n]*'))?\s*\)/.source,
    /\*\*(?=\S)(?<strongA>[\s\S]*?\S)\*\*/.source,
    /(?<![\p{L}\p{N}_])__(?=\S)(?<strongU>[\s\S]*?\S)__(?![\p{L}\p{N}_])/.source,
    /\*(?=[^\s*])(?<emA>[\s\S]*?[^\s*])\*(?!\*)/.source,
    /(?<![\p{L}\p{N}_])_(?=[^\s_])(?<emU>[\s\S]*?[^\s_])_(?![\p{L}\p{N}_])/.source,
    // 網址遇到中文或全形標點就結束
    /(?<auto>https?:\/\/[^\s<>()"'\u3000-\uffff]*[^\s<>().,;:!?'"\u3000-\uffff])/.source,
  ].join('|'),
  'gu',
);

/** 圖片網址 → 可以在後台顯示的網址，不能顯示時回傳 null（renderMarkdown 的 image 選項） */
let resolveImage = () => null;
let inFolder = false;

/** 公式先放原文，由 math.js 畫出來 */
const math = (tex, display) => h(display ? 'div' : 'span', { class: 'math', dataset: { display: String(display) } }, tex.trim());

/** 「價錢 $5 和 $10」：兩個 $ 中間有中文，是一般文字（公式裡的中文要放在 \\text{…} 裡）。網站（integrations/math.mjs）和存檔檢查（images.ts）用同一套規則 */
const isMath = (tex) => !/[\u3000-\u30ff\u3400-\u9fff\uff00-\uffef]/.test(tex.replace(/\\(?:text|mathrm|textbf|operatorname)\s*\{[^{}]*\}/g, ''));

/** 網站建置時會解開網址裡的 %xx，解不開就整個失敗 */
const canDecode = (url) => {
  try {
    decodeURI(url);
    return true;
  } catch {
    return false;
  }
};

function inline(src, parent) {
  let last = 0;
  const re = new RegExp(INLINE_RE);
  for (let m = re.exec(src); m; m = re.exec(src)) {
    const g = m.groups;
    // <有空格的 檔名.png>：空格換成 %20，不然下面會被拿掉
    const target = g.spaced === undefined ? g.href : g.spaced.trim().replaceAll(' ', '%20');
    if (g.tex !== undefined && !isMath(g.tex)) {
      re.lastIndex = m.index + g.dollar.length; // 只有 $ 是文字，後面的粗體、連結、真正的公式照常解析
      continue;
    }
    if (m.index > last) parent.append(src.slice(last, m.index));
    if (g.esc !== undefined) parent.append(g.esc);
    else if (g.tex !== undefined) parent.append(math(g.tex, false));
    else if (g.tick !== undefined) parent.append(h('code', {}, g.code.replace(/^ ([\s\S]*) $/, '$1')));
    else if (g.label !== undefined) {
      if (g.img) {
        const href = safeHref(target);
        const shown = href && resolveImage(href);
        const text = `圖片：${g.label || target}`;
        // 相對路徑的圖片存檔時會被擋下來（src/modules/site-content/images.ts），預覽先標出來
        const wrong = href && !(inFolder && shown) && (!/^(?:\/|https?:)/i.test(href) ? (inFolder ? '專案的檔案裡沒有這張圖' : '圖片要用 / 開頭的路徑或完整網址') : !canDecode(href) ? '網址裡的 % 寫法不對，單獨的 % 要寫成 %25' : '');
        if (wrong) parent.append(h('span', { class: 'md-badlink', title: wrong }, text));
        else parent.append(shown ? h('img', { src: shown, alt: g.label, loading: 'lazy' }) : href ? h('a', { class: 'md-img', href, target: '_blank', rel: 'noopener noreferrer' }, text) : h('span', { class: 'md-img' }, text));
      } else {
        const href = safeHref(target);
        const a = href ? h('a', { href, target: '_blank', rel: 'noopener noreferrer' }) : h('span', { class: 'md-badlink', title: '不支援的連結' });
        inline(g.label, a);
        parent.append(a);
      }
    } else if (g.strongA !== undefined || g.strongU !== undefined) {
      const el = h('strong');
      inline(g.strongA ?? g.strongU, el);
      parent.append(el);
    } else if (g.emA !== undefined || g.emU !== undefined) {
      const el = h('em');
      inline(g.emA ?? g.emU, el);
      parent.append(el);
    } else if (g.auto !== undefined) {
      parent.append(h('a', { href: g.auto, target: '_blank', rel: 'noopener noreferrer' }, g.auto));
    }
    last = m.index + m[0].length;
  }
  if (last < src.length) parent.append(src.slice(last));
}

const BLANK = /^\s*$/;
const FENCE = /^ {0,3}(`{3,}|~{3,})[ \t]*([^`\s]*)/;
const HEADING = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/;
const HR = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const MATH = /^ {0,3}\$\$/;
const QUOTE = /^ {0,3}>/;
const LIST = /^( {0,12})([-*+]|\d{1,9}[.)])[ \t]+(.*)$/;
const TABLE_SEP = /^ {0,3}\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/;
const indentOf = (l) => /^ */.exec(l)[0].length;
const isTableAt = (lines, i) => lines[i].includes('|') && i + 1 < lines.length && lines[i + 1].includes('-') && TABLE_SEP.test(lines[i + 1]);
const startsBlock = (l) => FENCE.test(l) || /^ {0,3}\$\$\s*$/.test(l) || HEADING.test(l) || HR.test(l) || QUOTE.test(l) || LIST.test(l);

/** 把「| a | b |」切成儲存格（\| 可以跳脫） */
const cells = (line) =>
  line
    .trim()
    .replace(/^\|/, '')
    .replace(/(?<!\\)\|$/, '')
    .split(/(?<!\\)\|/)
    .map((c) => c.trim().replace(/\\\|/g, '|'));

function table(lines, i, parent) {
  const head = cells(lines[i]);
  const align = cells(lines[i + 1]).map((c) => (c.startsWith(':') && c.endsWith(':') ? 'center' : c.endsWith(':') ? 'right' : ''));
  const cell = (tag, text, k) => {
    const el = h(tag, { class: align[k] ? `md-al-${align[k]}` : undefined });
    inline(text ?? '', el);
    return el;
  };
  const rows = [];
  i += 2;
  while (i < lines.length && !BLANK.test(lines[i]) && lines[i].includes('|')) rows.push(cells(lines[i++]));
  parent.append(
    // 表格太寬時可以左右捲動；tabindex 讓鍵盤也捲得動
    h(
      'div',
      { class: 'md-table', tabindex: '0' },
      h(
        'table',
        {},
        h('thead', {}, h('tr', {}, head.map((t, k) => cell('th', t, k)))),
        rows.length > 0 && h('tbody', {}, rows.map((r) => h('tr', {}, head.map((_, k) => cell('td', r[k], k))))),
      ),
    ),
  );
  return i;
}

function blocks(lines, parent, off) {
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (BLANK.test(line)) {
      i++;
      continue;
    }
    let m = FENCE.exec(line);
    if (m) {
      const ch = m[1][0];
      const len = m[1].length;
      const isClose = (l) => {
        const t = l.trim();
        return indentOf(l) < 4 && t.length >= len && [...t].every((c) => c === ch);
      };
      const body = [];
      i++;
      while (i < lines.length && !isClose(lines[i])) body.push(lines[i++]);
      i++;
      const code = h('code', {}, body.join('\n'));
      // tabindex：程式碼太寬時，鍵盤也能左右捲動
      parent.append(h('pre', { tabindex: '0', dataset: m[2] ? { lang: m[2] } : undefined }, code));
      continue;
    }
    if (MATH.test(line)) {
      // $$ 自己一行、到下一個 $$；或整段只有同一行的 $$ … $$
      const one = /^ {0,3}\$\$(?!\s*$)((?:\\[\s\S]|[^$\\])+)\$\$\s*$/.exec(line);
      if (one && (i + 1 >= lines.length || BLANK.test(lines[i + 1]))) {
        parent.append(math(one[1], true));
        i++;
        continue;
      }
      if (/^ {0,3}\$\$\s*$/.test(line)) {
        const body = [];
        i++;
        while (i < lines.length && !/^\s*\$\$\s*$/.test(lines[i])) body.push(lines[i++]);
        i++;
        parent.append(math(body.join('\n'), true));
        continue;
      }
    }
    if ((m = HEADING.exec(line))) {
      const el = h(`h${Math.min(6, m[1].length + off)}`);
      inline(m[2] ?? '', el);
      parent.append(el);
      i++;
      continue;
    }
    if (HR.test(line)) {
      parent.append(h('hr'));
      i++;
      continue;
    }
    if (QUOTE.test(line)) {
      const inner = [];
      while (i < lines.length && QUOTE.test(lines[i])) inner.push(lines[i++].replace(/^ {0,3}> ?/, ''));
      const bq = h('blockquote');
      blocks(inner, bq, off);
      parent.append(bq);
      continue;
    }
    if (LIST.test(line)) {
      i = list(lines, i, parent, off);
      continue;
    }
    if (isTableAt(lines, i)) {
      i = table(lines, i, parent);
      continue;
    }
    const para = [];
    while (i < lines.length && !BLANK.test(lines[i]) && (para.length === 0 || !(startsBlock(lines[i]) || isTableAt(lines, i)))) para.push(lines[i++].trim());
    const p = h('p');
    inline(para.join('\n'), p);
    parent.append(p);
  }
}

function list(lines, i, parent, off) {
  const first = LIST.exec(lines[i]);
  const indent = first[1].length;
  const ordered = /\d/.test(first[2]);
  const el = h(ordered ? 'ol' : 'ul');
  if (ordered && parseInt(first[2], 10) !== 1) el.start = parseInt(first[2], 10);
  const sameKind = (m) => m && m[1].length === indent && /\d/.test(m[2]) === ordered;

  while (i < lines.length) {
    const m = LIST.exec(lines[i]);
    if (!sameKind(m)) break;
    const contentCol = indent + m[2].length + 1;
    const body = [m[3]];
    i++;
    while (i < lines.length) {
      const l = lines[i];
      if (BLANK.test(l)) {
        let k = i;
        while (k < lines.length && BLANK.test(lines[k])) k++;
        if (k < lines.length && indentOf(lines[k]) >= contentCol) {
          for (; i < k; i++) body.push('');
          continue;
        }
        break;
      }
      if (indentOf(l) >= contentCol) {
        body.push(l.slice(contentCol));
        i++;
        continue;
      }
      if (startsBlock(l) || isTableAt(lines, i)) break;
      body.push(l.trim());
      i++;
    }
    const box = h('div');
    blocks(body, box, off);
    const li = h('li');
    // 緊湊清單：第一段文字直接放在 <li> 裡，不包 <p>
    if (box.firstChild?.tagName === 'P') {
      const p = box.firstChild;
      li.append(...p.childNodes);
      p.remove();
    }
    li.append(...box.childNodes);
    el.append(li);
    let k = i;
    while (k < lines.length && BLANK.test(lines[k])) k++;
    if (k < lines.length && sameKind(LIST.exec(lines[k]))) i = k;
    else break;
  }
  parent.append(el);
  return i;
}

/**
 * 把 Markdown 轉成 DocumentFragment（只用於預覽）。
 * headingOffset：標題往下降幾級，讓預覽裡的 ## 不會和頁面本身的標題層級衝突。
 * image：(src) => 可以顯示的網址或 null。folder：圖片可以只寫檔名（專案的說明）。
 */
export function renderMarkdown(src, { headingOffset = 0, image = () => null, folder = false } = {}) {
  resolveImage = image;
  inFolder = folder;
  const frag = document.createDocumentFragment();
  const text = String(src ?? '').replace(/\r\n?/g, '\n').replace(/\t/g, '    ');
  blocks(text.split('\n'), frag, headingOffset);
  return frag;
}
