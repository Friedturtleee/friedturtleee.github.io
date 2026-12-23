// 文章內文的圖片網址檢查：Astro 會把相對路徑當成 repo 裡的檔案，找不到就讓「整個網站」建置失敗（草稿也一樣），
// 之後每次部署都會卡住，所以存檔前先擋下來。
// 程式碼、數學公式、HTML 裡的不算圖片，要照 Markdown 的規則跳過，不然會擋住正常的文章。

/** 程式碼區塊（``` 或 ~~~）、公式區塊（$$ 自己一行）的開頭 */
const FENCE = /^ *(`{3,}(?=[^`]*$)|~{3,}|\${2,}(?=[^$]*$))/;
const LIST_ITEM = /^( *)([-*+]|\d{1,9}[.)])( +|$)/;
/** 註腳的內容（[^1]: 說明）；後面的段落縮排四格，和清單一樣 */
const FOOTNOTE = /^ {0,3}\[\^[^\]\s]+\]: */;
/** HTML 區塊的開頭，和它到哪裡結束（空行，或指定的結尾） */
const HTML_UNTIL: [RegExp, RegExp][] = [
  [/^ {0,3}<(?:pre|script|style|textarea)(?:[\s>]|$)/i, /<\/(?:pre|script|style|textarea)>/i],
  [/^ {0,3}<!--/, /-->/],
  [/^ {0,3}<\?/, /\?>/],
  [/^ {0,3}<![a-z]/i, />/],
];
const HTML_BLOCK =
  /^ {0,3}<\/?(?:address|article|aside|base|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|nav|noframes|ol|optgroup|option|p|param|search|section|summary|table|tbody|td|tfoot|th|thead|title|tr|track|ul)(?:\s|\/?>|$)/i;
/** 其他標籤：自己一行，而且不是接在一段文字後面，才算 HTML 區塊 */
const HTML_ALONE = /^ {0,3}<(?:\/[a-z][a-z0-9-]*\s*|[a-z][a-z0-9-]*(?:\s+[a-z_:][\w.:-]*(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*\s*\/?)>\s*$/i;

/** 圖片說明：裡面可以有三層 []，例如 ![nxt[nxt[i]] 的跳法](…) */
const nested = (inner: string) => String.raw`(?:\\[\s\S]|[^\\[\]]|\[${inner}\])*`;
const LABEL = nested(nested(nested(String.raw`(?:\\[\s\S]|[^\\[\]])*`)));
/** ![說明](網址 "標題")；網址可以用 <> 包起來，或含一層 () */
const IMAGE = new RegExp(
  String.raw`(?<!\\)!\[${LABEL}\]\(\s*(?:<([^<>\n]*)>|((?:\\[\s\S]|[^\\\s()<>]|\([^\s()]*\))+))(?:\s+(?:"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|\((?:\\[\s\S]|[^()\\])*\)))?\s*\)`,
  'g',
);

/** 拿掉一行前面最多 max 層的 >，算出縮排。縮排只算半形空格和 Tab，全形空格是文字 */
const cut = (raw: string, max: number) => {
  const marker = / {0,3}> ?/y;
  let at = 0;
  let quote = 0;
  while (quote < max && marker.test(raw)) {
    at = marker.lastIndex;
    quote++;
  }
  const line = raw.slice(at).replaceAll('\t', '    ');
  const indent = /^ */.exec(line)![0].length;
  return { quote, line, indent, blank: indent === line.length };
};

/** 把內文切成一段一段的文字，跳過程式碼、公式、HTML 區塊 */
const paragraphs = (body: string): string[] => {
  const out: string[] = [];
  let para: string[] = [];
  /** 在程式碼／公式區塊裡：開頭的符號、在幾層引用裡、是不是在清單裡 */
  let fence: { mark: string; quote: number; list: boolean } | null = null;
  let html: { end: RegExp; quote: number } | null = null;
  /** 目前這段文字在幾層引用裡 */
  let depth = 0;
  /** 在哪些清單裡：清單在幾層引用裡、內容從第幾格開始（清單裡的引用結束後，要接回原本的清單） */
  const lists: { quote: number; at: number }[] = [];
  const setList = (quote: number, at: number) => {
    while (lists.length > 0 && lists[lists.length - 1].quote >= quote) lists.pop();
    if (at > 0) lists.push({ quote, at });
  };
  const flush = () => {
    if (para.length > 0) out.push(para.join('\n'));
    para = [];
  };
  for (const raw of body.split(/\r\n|\r|\n/)) {
    // 區塊裡面只拿掉區塊外層的 >，其他的 > 是裡面的內容
    let { quote, line, indent, blank } = cut(raw, (fence ?? html)?.quote ?? Infinity);

    // 引用或清單結束了，裡面的程式碼區塊也跟著結束
    if (fence && (quote < fence.quote || (fence.list && !blank && indent === 0))) {
      fence = null;
      ({ quote, line, indent, blank } = cut(raw, Infinity));
    }
    if (html && quote < html.quote) html = null;
    if (fence) {
      const t = line.trim();
      if (t.length >= fence.mark.length && t === fence.mark[0].repeat(t.length)) fence = null;
      continue;
    }
    if (html) {
      if (html.end.test(line)) html = null;
      continue;
    }
    if (blank) {
      flush();
      continue;
    }
    // 引用可以直接接在一段文字後面
    if (quote > depth) flush();
    if (para.length === 0) {
      depth = quote;
      // 離開引用時，引用裡的清單就結束了；引用沒有縮排到清單裡面時，外面的清單也結束了
      while (lists.length > 0) {
        const top = lists[lists.length - 1];
        if (top.quote > quote || (top.quote < quote && cut(raw, top.quote).indent < top.at)) lists.pop();
        else break;
      }
    }
    const top = lists[lists.length - 1];
    let list = top?.quote === quote ? top.at : 0;

    const note = FOOTNOTE.exec(line);
    const item = note ?? LIST_ITEM.exec(line);
    if (para.length === 0 && !item && indent < list) setList(quote, (list = indent));
    // 空行之後多縮排四格以上：是程式碼
    if (para.length === 0 && indent >= list + 4) continue;
    let text = line;
    if (item && indent < list + 4) {
      flush();
      depth = quote;
      setList(quote, (list = note ? 4 : item[0].length));
      text = line.slice(item[0].length);
    } else if (list > 0) {
      text = line.slice(Math.min(indent, list));
    }

    const mark = /^ {0,3}\S/.test(text) && FENCE.exec(text)?.[1];
    if (mark) {
      flush();
      if (!item && indent < list) setList(quote, (list = 0)); // 沒有縮排到清單裡面：清單到這裡結束
      fence = { mark, quote, list: list > 0 };
      continue;
    }
    const until = HTML_UNTIL.find(([start]) => start.test(text));
    if (until || HTML_BLOCK.test(text) || (para.length === 0 && HTML_ALONE.test(text))) {
      flush();
      const end = until ? until[1] : /^\s*$/;
      if (!end.test(text)) html = { end, quote };
      continue;
    }
    // 標題和分隔線自己是一段
    const alone = /^ {0,3}(?:#{1,6}(?: |$)|([-*_])(?: *\1){2,} *$)/.test(text);
    if (alone) flush();
    para.push(text);
    if (alone) flush();
  }
  flush();
  return out;
};

const isTableLine = (line: string) => line.includes('|') && /^\|?:?-+:?(?:\|:?-+:?)*\|?$/.test(line.replace(/[ \t]/g, ''));

/** 表格的每一格要分開看：一格裡落單的 ` 或 $ 不會影響別格 */
const cells = (text: string): string[] => {
  const lines = text.split('\n');
  const rule = lines.findIndex((l, i) => i > 0 && lines[i - 1].includes('|') && isTableLine(l));
  if (rule < 0) return [text];
  const rows = [lines[rule - 1], ...lines.slice(rule + 1)];
  return [lines.slice(0, rule - 1).join('\n'), ...rows.flatMap((row) => row.split(/(?<!\\)\|/).map((c) => c.replaceAll('\\|', '|')))];
};

/** 兩個 $ 中間有中文時是一般文字（例如價錢），規則和網站的 integrations/math.mjs、後台預覽的 ui.js 一樣 */
const isMath = (tex: string) => !/[\u3000-\u30ff\u3400-\u9fff\uff00-\uffef]/.test(tex.replace(/\\(?:text|mathrm|textbf|operatorname)\s*\{[^{}]*\}/g, ''));

/** 拿掉行內程式碼 `…`、公式 $…$（前後的符號一樣多才算一對）和 HTML 註解。內文最長 50 萬字，只能從頭到尾掃一次 */
const onlyText = (text: string): string => {
  // 每一種符號（例如兩個 `）出現的位置；程式碼裡的 \ 沒有跳脫的作用，所以結尾從原文找
  const runs = new Map<string, number[]>();
  for (const m of text.matchAll(/`+|\$+/g)) {
    const list = runs.get(m[0]);
    if (list) list.push(m.index);
    else runs.set(m[0], [m.index]);
  }
  const used = new Map<string, number>();
  const closing = (mark: string, from: number): number => {
    if (mark === '<!--') return text.indexOf('-->', from);
    const list = runs.get(mark) ?? [];
    let i = used.get(mark) ?? 0;
    while (i < list.length && list[i] < from) i++;
    used.set(mark, i);
    return list[i] ?? -1;
  };
  let out = '';
  let from = 0;
  let comments = true;
  const next = /\\[\s\S]|`+|\$+|<!--/g;
  for (let m = next.exec(text); m; m = next.exec(text)) {
    const mark = m[0];
    if (mark[0] === '\\' || (mark === '<!--' && !comments)) continue;
    const end = closing(mark, next.lastIndex);
    if (end < 0) {
      if (mark === '<!--') comments = false; // 後面都沒有 --> 了，不用再找
      continue;
    }
    if (mark[0] === '$' && !isMath(text.slice(next.lastIndex, end))) continue;
    out += text.slice(from, m.index);
    from = end + (mark === '<!--' ? 3 : mark.length);
    next.lastIndex = from;
  }
  return out + text.slice(from);
};

export interface BrokenImage {
  url: string;
  /** path：不是完整網址也不是 / 開頭；percent：網址裡的 % 寫法不對，解不開 */
  reason: 'path' | 'percent';
}

/** 會讓網站建置失敗的圖片網址（規則和 Astro 的 @astrojs/markdown-satteri 一樣：先 decodeURI，再看是不是完整網址或 / 開頭） */
export const brokenImages = (body: string): BrokenImage[] => {
  const bad = new Map<string, BrokenImage['reason']>();
  for (const p of paragraphs(body)) {
    if (!p.includes('![')) continue;
    for (const text of cells(p)) {
      if (!text.includes('![')) continue;
      for (const m of onlyText(text).matchAll(IMAGE)) {
        const src = m[1] ?? m[2];
        if (!src) continue;
        try {
          const url = decodeURI(src);
          if (!url.startsWith('/') && !URL.canParse(url)) bad.set(src, 'path');
        } catch {
          bad.set(src, 'percent');
        }
      }
    }
  }
  return [...bad].map(([url, reason]) => ({ url, reason }));
};
