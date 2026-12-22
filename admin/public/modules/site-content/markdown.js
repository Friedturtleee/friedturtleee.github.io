// 內文編輯區的 Markdown 工具：快捷鍵、工具列、清單自動接續、縮排、貼上網址變成連結。
// 每個指令都是純函式：(文字, 選取開始, 選取結束) → 要換掉哪一段、換成什麼、之後選取哪裡；不做事時回傳 null。
// 真正改內容時用 insertText 指令，瀏覽器的復原（Ctrl+Z）才會記得每一步。
import { h, icon } from '../../ui.js';

const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

/** { from, to, text, start, end }：把 [from, to) 換成 text，然後選取 [start, end) */
const change = (from, to, text, start, end = start) => ({ from, to, text, start, end });

const lineStart = (v, i) => v.lastIndexOf('\n', i - 1) + 1;
const lineEnd = (v, i) => {
  const n = v.indexOf('\n', i);
  return n < 0 ? v.length : n;
};
/** 選到的所有整行；選取剛好停在下一行開頭時，不算下一行 */
const lineRange = (v, s, e) => [lineStart(v, s), lineEnd(v, e > s && v[e - 1] === '\n' ? e - 1 : e)];

/** 位置在不在 ``` 程式碼區塊裡面；在的話回傳區塊的內容（用來判斷縮排習慣），不在回傳 null */
function fenceAt(v, i) {
  const line = v.slice(0, lineStart(v, i)).split('\n').length - 1;
  const lines = v.split('\n');
  const closes = (l, open) => new RegExp(`^ {0,3}\\${open[0]}{${open.length},}[ \\t]*$`).test(l);
  for (let k = 0; k < line; k++) {
    const open = /^ {0,3}(`{3,}|~{3,})/.exec(lines[k])?.[1];
    if (!open) continue;
    let end = k + 1;
    while (end < lines.length && !closes(lines[end], open)) end++;
    if (line < end) return lines.slice(k + 1, end).join('\n');
    k = end;
  }
  return null;
}

/** 選取範圍往內縮，不包含頭尾的空白（「**字 **」不會變成粗體） */
const trimmed = (v, s, e) => {
  while (s < e && /\s/.test(v[s])) s++;
  while (e > s && /\s/.test(v[e - 1])) e--;
  return [s, e];
};

/** 用符號包住選取的文字；已經包住時拿掉 */
function wrap(v, s0, e0, mark) {
  const [s, e] = trimmed(v, s0, e0);
  const ch = mark[0];
  const n = mark.length;
  // 數選取範圍外面（或裡面）連續幾個符號，才分得出 *斜體*、**粗體**、***兩者***
  const run = (from, step) => {
    let k = 0;
    while (v[from + k * step] === ch) k++;
    return k;
  };
  // 沒選文字、游標就在結尾符號前面：移到符號後面，等於「結束粗體」
  const open = v.slice(lineStart(v, s), s).split(mark).length % 2 === 0;
  if (s === e && v.startsWith(mark, e) && run(e, 1) === n && v[s - 1] !== ch && open) return change(e, e, '', e + n);
  const has = (k) => (ch !== '*' ? k >= n : n === 1 ? k % 2 === 1 : k >= 2);
  if (has(Math.min(run(s - 1, -1), run(e, 1)))) return change(s - n, e + n, v.slice(s, e), s - n, e - n);
  if (e - s > 2 * n && has(Math.min(run(s, 1), run(e - 1, -1)))) return change(s, e, v.slice(s + n, e - n), s, e - 2 * n);
  return change(s, e, mark + v.slice(s, e) + mark, s + n, e + n);
}

/** 每一行（跳過空行）套用 fn；一整行選起來，方便接著再按一次 */
function mapLines(v, s, e, fn) {
  const [from, to] = lineRange(v, s, e);
  const lines = v.slice(from, to).split('\n');
  const only = lines.length === 1;
  const text = lines.map((l) => (l.trim() || only ? fn(l) : l)).join('\n');
  if (text === v.slice(from, to)) return null;
  if (!only) return change(from, to, text, from, from + text.length);
  const at = Math.max(from, s + text.length - (to - from));
  return change(from, to, text, at, Math.max(at, e + text.length - (to - from)));
}

/** 行首符號：全部都有就拿掉，否則補上 */
function prefix(v, s, e, mark, re) {
  const [from, to] = lineRange(v, s, e);
  const all = v.slice(from, to).split('\n').filter((l) => l.trim());
  const on = all.length > 0 && all.every((l) => re.test(l));
  return mapLines(v, s, e, (l) => (on ? l.replace(re, '$1') : re.test(l) ? l : l.replace(/^(\s*)/, `$1${mark}`)));
}

/** 放在自己的一段：前後需要空行就補上 */
function block(v, s, e, open, inner, close, select) {
  const before = v.slice(0, s);
  const after = v.slice(e);
  const pre = !before || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
  const post = !after || after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n';
  const [a, b] = select(s + pre.length);
  return change(s, e, `${pre}${open}\n${inner}\n${close}${post}`, a, b);
}

const LINK_TEXT = '連結文字';
const isUrl = (t) => /^https?:\/\/[^\s<>()]+$/.test(t);

export const commands = {
  bold: (v, s, e) => wrap(v, s, e, '**'),
  italic: (v, s, e) => wrap(v, s, e, '*'),
  code: (v, s, e) => (v.slice(s, e).trim().includes('\n') ? commands.codeblock(v, s, e) : wrap(v, s, e, '`')),
  link: (v, s0, e0) => {
    const [s, e] = trimmed(v, s0, e0);
    const t = v.slice(s, e);
    if (isUrl(t)) return change(s, e, `[${LINK_TEXT}](${t})`, s + 1, s + 1 + LINK_TEXT.length);
    if (!t) return change(s, e, `[${LINK_TEXT}](https://)`, s + 1, s + 1 + LINK_TEXT.length);
    const at = s + t.length + 3;
    return change(s, e, `[${t}](https://)`, at, at + 8);
  },
  codeblock: (v, s, e) => {
    const [from, to] = s === e ? [s, e] : lineRange(v, s, e);
    const inner = v.slice(from, to);
    // 內容裡有 ``` 時，外面要用更多個
    const fence = '`'.repeat(Math.max(3, ...(inner.match(/`+/g) ?? []).map((x) => x.length + 1)));
    // 有選文字：停在語言名稱上（預設 cpp）；沒有選：直接在區塊裡開始打
    return block(v, from, to, `${fence}cpp`, inner, fence, (at) => (inner ? [at + fence.length, at + fence.length + 3] : [at + fence.length + 4, at + fence.length + 4]));
  },
  // 沒有 → ## → ### → 沒有（# 是文章標題，內文不用）
  heading: (v, s, e) => mapLines(v, s, s, (l) => (/^### /.test(l) ? l.slice(4) : /^## /.test(l) ? `#${l}` : `## ${l.replace(/^#{1,6}\s+/, '')}`)),
  list: (v, s, e) => prefix(v, s, e, '- ', /^(\s*)[-*+] /),
  quote: (v, s, e) => prefix(v, s, e, '> ', /^(\s*)> ?/),
  math: (v, s, e) => {
    const inner = v.slice(s, e);
    const alone = !v.slice(lineStart(v, s), s).trim() && !v.slice(e, lineEnd(v, e)).trim();
    if (inner.trim().includes('\n') || (alone && !inner)) return block(v, s, e, '$$', inner.trim(), '$$', (at) => [at + 3, at + 3 + inner.trim().length]);
    return wrap(v, s, e, '$');
  },

  /** Tab：只在程式碼區塊、清單、選了好幾行時縮排；其他地方回傳 null，照常跳到下一個欄位 */
  indent: (v, s, e) => {
    const unit = indentUnit(v, s, e);
    if (!unit) return null;
    if (s === e && fenceAt(v, s) !== null) return change(s, e, unit, s + unit.length);
    return mapLines(v, s, e, (l) => unit + l);
  },
  outdent: (v, s, e) => {
    const unit = indentUnit(v, s, e);
    if (!unit) return null;
    return mapLines(v, s, e, (l) => l.replace(new RegExp(`^(?:\\t| {1,${unit.length}})`), ''));
  },

  /** Enter：清單、引用自動接下一項，空的項目再按一次就結束；程式碼區塊裡沿用上一行的縮排 */
  newline: (v, s, e) => {
    if (s !== e) return null;
    const from = lineStart(v, s);
    if (fenceAt(v, s) !== null) {
      const space = /^[ \t]*/.exec(v.slice(from, s))[0];
      return space ? change(s, e, `\n${space}`, s + 1 + space.length) : null;
    }
    const m = /^(\s*)(?:([-*+])|(\d{1,9})([.)])|(>))( +)/.exec(v.slice(from, lineEnd(v, s)));
    if (!m || s < from + m[0].length) return null;
    if (!v.slice(from + m[0].length, lineEnd(v, s)).trim()) return change(from, s, '', from);
    const next = `\n${m[1]}${m[2] ?? m[5] ?? Number(m[3]) + 1 + m[4]}${m[6]}`;
    return change(s, e, next, s + next.length);
  },

  /** 選了文字再貼上網址：變成連結 */
  pasteUrl: (v, s, e, url) => {
    const t = v.slice(s, e);
    // 選到的是 [文字](網址) 裡的網址（按「連結」後會自動選起來）：直接換掉
    if (v.slice(s - 2, s) === '](' && v[e] === ')') return isUrl(url) ? change(s, e, url, s + url.length) : null;
    if (!t.trim() || /[\n[\]]/.test(t) || isUrl(t.trim()) || !isUrl(url) || fenceAt(v, s) !== null) return null;
    const text = `[${t}](${url})`;
    return change(s, e, text, s + text.length);
  },
};

function indentUnit(v, s, e) {
  const fence = fenceAt(v, s);
  if (fence !== null) {
    // 跟著這個區塊原本的習慣；還看不出來時用 4 格（C++ 常見）
    const widths = [...fence.matchAll(/^( +)\S/gm)].map((m) => m[1].length);
    return ' '.repeat(widths.length && Math.min(...widths) < 4 ? 2 : 4);
  }
  const [from, to] = lineRange(v, s, e);
  const line = v.slice(from, lineEnd(v, from));
  const m = /^\s*(?:[-*+]|\d{1,9}[.)]) /.exec(line);
  // 子項目要縮到上一層文字的位置：「- 」是 2 格、「1. 」是 3 格
  if (m) return ' '.repeat(m[0].trimStart().length);
  return v.slice(from, to).includes('\n') ? '  ' : null;
}

const TOOLS = [
  ['bold', '粗體', 'b'],
  ['italic', '斜體', 'i'],
  ['link', '連結', 'k'],
  ['code', '行內程式碼', 'e'],
  ['codeblock', '程式碼區塊'],
  ['heading', '標題（再按一次變小標題）'],
  ['list', '清單'],
  ['quote', '引用'],
  ['math', '公式'],
];

/** 套用一個指令；有改內容回傳 true */
function run(ta, name, ...args) {
  const c = commands[name](ta.value, ta.selectionStart, ta.selectionEnd, ...args);
  if (!c) return false;
  ta.focus({ preventScroll: true });
  ta.setSelectionRange(c.from, c.to);
  const ok = c.text ? document.execCommand('insertText', false, c.text) : c.from === c.to || document.execCommand('delete');
  if (!ok) {
    ta.setRangeText(c.text, c.from, c.to, 'end');
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  }
  ta.setSelectionRange(c.start, c.end);
  return true;
}

/** 接上快捷鍵，回傳工具列元素 */
export function markdownTools(ta) {
  const keys = Object.fromEntries(TOOLS.filter((t) => t[2]).map(([name, , key]) => [key, name]));
  let escaped = false; // 按過 Esc：下一個 Tab 離開編輯區
  ta.addEventListener('keydown', (e) => {
    // 注音、拼音選字中的按鍵都是給輸入法的
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Escape') {
      escaped = true;
      return;
    }
    const mod = IS_MAC ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
    let done = false;
    if (mod && !e.shiftKey && !e.altKey) {
      const name = Object.hasOwn(keys, e.key.toLowerCase()) && keys[e.key.toLowerCase()];
      if (!name) return;
      run(ta, name);
      done = true; // 就算沒有改到內容，也不要跳去瀏覽器的網址列
    } else if (e.ctrlKey || e.metaKey || e.altKey) return;
    else if (e.key === 'Tab') done = !escaped && run(ta, e.shiftKey ? 'outdent' : 'indent');
    else if (e.key === 'Enter' && !e.shiftKey) done = run(ta, 'newline');
    if (done) e.preventDefault();
    if (e.key !== 'Tab' && e.key !== 'Shift') escaped = false;
  });
  ta.addEventListener('blur', () => (escaped = false));
  ta.addEventListener('paste', (e) => {
    if (run(ta, 'pasteUrl', e.clipboardData?.getData('text/plain').trim() ?? '')) e.preventDefault();
  });

  const buttons = TOOLS.map(([name, label, key], i) =>
    h(
      'button',
      {
        class: 'icon-btn',
        type: 'button',
        tabindex: i ? '-1' : '0',
        'aria-label': label,
        'aria-keyshortcuts': key ? `${IS_MAC ? 'Meta' : 'Control'}+${key.toUpperCase()}` : undefined,
        title: key ? `${label}（${IS_MAC ? '⌘' : 'Ctrl+'}${key.toUpperCase()}）` : label,
        // 不搶走編輯區的焦點，選取範圍才不會消失
        onmousedown: (e) => e.preventDefault(),
        onclick: () => run(ta, name),
      },
      icon(name, 18),
    ),
  );
  const bar = h('div', { class: 'md-tools', role: 'toolbar', 'aria-label': 'Markdown 格式', 'aria-controls': ta.id }, buttons);
  // 工具列只佔一個 Tab 停留點，裡面用左右鍵移動
  bar.addEventListener('keydown', (e) => {
    const i = buttons.indexOf(document.activeElement);
    const to = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: buttons.length - 1 }[e.key];
    if (i < 0 || to === undefined) return;
    e.preventDefault();
    const next = buttons[(to + buttons.length) % buttons.length];
    buttons[i].tabIndex = -1;
    next.tabIndex = 0;
    next.focus();
  });
  return bar;
}
