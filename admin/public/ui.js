// 介面小工具：建立元素、提示訊息、確認對話框、螢幕閱讀器通知、時間格式、Markdown 預覽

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

/** 外部連結（新分頁） */
export const ext = (href, text, cls = 'link') =>
  h('a', { class: cls, href, target: '_blank', rel: 'noopener noreferrer' }, text, h('span', { class: 'ext', 'aria-hidden': 'true' }, '↗'));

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
    h('span', { class: 'toast-dot', 'aria-hidden': 'true' }),
    h('span', { class: 'toast-text' }, message),
    action && h('button', { class: 'btn-text toast-action', type: 'button', onclick: () => { action.onclick(); el.remove(); } }, action.label),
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
// 連結只接受 http(s) 與相對網址；圖片不載入，只顯示成指向圖片的連結（CSP 也不允許外部圖片）。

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

function inline(src, parent) {
  let last = 0;
  for (const m of src.matchAll(INLINE_RE)) {
    if (m.index > last) parent.append(src.slice(last, m.index));
    const g = m.groups;
    if (g.esc !== undefined) parent.append(g.esc);
    else if (g.tick !== undefined) parent.append(h('code', {}, g.code.replace(/^ ([\s\S]*) $/, '$1')));
    else if (g.label !== undefined) {
      if (g.img) {
        // 圖片不載入（CSP 只允許同站圖片），改成指向圖片的一般連結
        const href = safeHref(g.href);
        const text = `圖片：${g.label || g.href}`;
        parent.append(href ? h('a', { class: 'md-img', href, target: '_blank', rel: 'noopener noreferrer' }, text) : h('span', { class: 'md-img' }, text));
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
const QUOTE = /^ {0,3}>/;
const LIST = /^( {0,12})([-*+]|\d{1,9}[.)])[ \t]+(.*)$/;
const TABLE_SEP = /^ {0,3}\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/;
const indentOf = (l) => /^ */.exec(l)[0].length;
const isTableAt = (lines, i) => lines[i].includes('|') && i + 1 < lines.length && lines[i + 1].includes('-') && TABLE_SEP.test(lines[i + 1]);
const startsBlock = (l) => FENCE.test(l) || HEADING.test(l) || HR.test(l) || QUOTE.test(l) || LIST.test(l);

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
 */
export function renderMarkdown(src, { headingOffset = 0 } = {}) {
  const frag = document.createDocumentFragment();
  const text = String(src ?? '').replace(/\r\n?/g, '\n').replace(/\t/g, '    ');
  blocks(text.split('\n'), frag, headingOffset);
  return frag;
}
