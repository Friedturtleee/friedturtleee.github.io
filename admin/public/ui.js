// 介面小工具：建立元素、圖示、大標題、提示訊息、確認對話框、螢幕閱讀器通知、時間格式、Markdown 預覽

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
  back: 'M19 12H5M11 6l-6 6 6 6',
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
};
const SVG = 'http://www.w3.org/2000/svg';

/** 線條圖示（裝飾用，不會被螢幕閱讀器念出來） */
export function icon(name, size = 14) {
  const svg = document.createElementNS(SVG, 'svg');
  const attrs = { viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', 'stroke-width': name === 'grip' ? 2.6 : 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', class: `icon icon-${name}` };
  for (const [k, v] of Object.entries(attrs)) svg.setAttribute(k, String(v));
  const p = document.createElementNS(SVG, 'path');
  p.setAttribute('d', ICONS[name]);
  svg.append(p);
  return svg;
}

/** 外部連結（新分頁） */
export const ext = (href, text, cls = 'link') => h('a', { class: cls, href, target: '_blank', rel: 'noopener noreferrer' }, text, icon('external', 12));

// ---------------- 大標題 ----------------

/** 不能拆開的一段：英文單字整個算一段，標點跟著前後的字（和網站的 src/lib/words.ts 同一套規則） */
function splitWords(text) {
  const out = [];
  let open = '';
  for (const part of text.match(/\s+|[\x21-\x7e]+|[\s\S]/gu) ?? []) {
    if (/^\s+$/.test(part)) out.push(null);
    else if (/^[，。、；：！？）」』》】〉…]$/.test(part) && out.at(-1)) out.at(-1).push(part);
    else if (/^[（「『《【〈]$/.test(part)) open += part;
    else {
      out.push([...open, ...part]);
      open = '';
    }
  }
  if (open) out.push([...open]);
  return out;
}

/**
 * 和網站一樣的等寬大標題：逐字浮現、滑過的字母會抬起並變強調色。
 * 英文單字包在一起，換行時不會從字母中間斷開。
 */
export function bigTitle(lines, { tag = 'h1', size = 'lg', animate = true } = {}) {
  let i = 0;
  const char = (c) => {
    const el = h('span', { class: 'ch' }, c);
    el.style.setProperty('--i', String(Math.min(i++, 40)));
    return el;
  };
  return h(
    tag,
    { class: `big-title mono ${size}${animate ? '' : ' is-still'}`, 'aria-label': lines.join(' ') },
    lines.map((line) =>
      h(
        'span',
        { class: 'line', 'aria-hidden': 'true' },
        splitWords(line).map((w) => (w ? h('span', { class: `word${w.length <= 16 ? ' keep' : ''}` }, w.map(char)) : ' ')),
      ),
    ),
  );
}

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

/** 確認對話框，回傳 Promise<boolean> */
export function confirmDialog(text, okLabel = '確定') {
  const dlg = document.getElementById('dialog');
  document.getElementById('dialog-text').textContent = text;
  document.getElementById('dialog-ok').textContent = okLabel;
  dlg.returnValue = '';
  dlg.showModal();
  document.getElementById('dialog-cancel').focus();
  return new Promise((resolve) => {
    dlg.addEventListener('close', () => resolve(dlg.returnValue === 'ok'), { once: true });
  });
}

const rtf = new Intl.RelativeTimeFormat('zh-TW', { numeric: 'auto' });

/** commit 訊息 → 給人看的說明（拿掉後台自動加的前後綴） */
export const commitTitle = (title) => title.replace(/^admin: /, '').replace(/ \[skip ci\]$/, '');

const TPE = new Intl.DateTimeFormat('zh-TW', { timeZone: 'Asia/Taipei', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

/** 「12/22 13:26」（台北時間） */
export const shortTime = (iso) => TPE.format(new Date(iso)).replace(/\s+/g, ' ');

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
    /(?<img>!)?\[(?<label>[^\]\n]*)\]\(\s*<?(?<href>[^()\s<>]*)>?(?:\s+(?:"[^"\n]*"|'[^'\n]*'))?\s*\)/.source,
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

/** 公式先放原文，由 math.js 畫出來 */
const math = (tex, display) => h(display ? 'div' : 'span', { class: 'math', dataset: { display: String(display) } }, tex.trim());

/** 「價錢 $5 和 $10」：兩個 $ 中間有中文，是一般文字（公式裡的中文要放在 \\text{…} 裡） */
const isMath = (tex) => !/[\u3000-\u30ff\u3400-\u9fff\uff00-\uffef]/.test(tex.replace(/\\(?:text|mathrm|textbf|operatorname)\s*\{[^{}]*\}/g, ''));

function inline(src, parent) {
  let last = 0;
  for (const m of src.matchAll(INLINE_RE)) {
    if (m.index > last) parent.append(src.slice(last, m.index));
    const g = m.groups;
    if (g.esc !== undefined) parent.append(g.esc);
    else if (g.tex !== undefined) {
      if (isMath(g.tex)) parent.append(math(g.tex, false));
      else parent.append(m[0]);
    } else if (g.tick !== undefined) parent.append(h('code', {}, g.code.replace(/^ ([\s\S]*) $/, '$1')));
    else if (g.label !== undefined) {
      if (g.img) {
        const href = safeHref(g.href);
        const shown = href && resolveImage(href);
        const text = `圖片：${g.label || g.href}`;
        parent.append(shown ? h('img', { src: shown, alt: g.label, loading: 'lazy' }) : href ? h('a', { class: 'md-img', href, target: '_blank', rel: 'noopener noreferrer' }, text) : h('span', { class: 'md-img' }, text));
      } else {
        const href = safeHref(g.href);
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
 * image：(src) => 可以顯示的網址或 null。
 */
export function renderMarkdown(src, { headingOffset = 0, image = () => null } = {}) {
  resolveImage = image;
  const frag = document.createDocumentFragment();
  const text = String(src ?? '').replace(/\r\n?/g, '\n').replace(/\t/g, '    ');
  blocks(text.split('\n'), frag, headingOffset);
  return frag;
}
