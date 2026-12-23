// 逐字動畫的標題：每個字是一個 inline-block，瀏覽器會在任何兩個字之間換行，英文單字就會被從中間切開。
// 這裡先把文字分成「不能拆開的一段」：英文單字整個算一段，標點跟著前面（或後面）的字。

/** 太長的英文單字在手機上可能比一行還寬，這種才允許從中間斷 */
const MAX_WORD = 16;
const CLOSING = /^[，。、；：！？）」』》】〉…]$/;
const OPENING = /^[（「『《【〈]$/;

export type Segment = { kind: 'space' } | { kind: 'word'; chars: string[]; keep: boolean };

/** 看起來是一個字的才算一個字：國旗、家庭這類 emoji 是好幾個字元接起來的，拆開會變成別的圖 */
const graphemes = new Intl.Segmenter('zh-Hant', { granularity: 'grapheme' });
const kindOf = (g: string) => (/^\s+$/.test(g) ? 'space' : /^[\x21-\x7e]$/.test(g) ? 'ascii' : 'other');

/** 連續的空白、連續的英數各算一段，其他一個字一段 */
function parts(text: string) {
  const out: { kind: string; chars: string[] }[] = [];
  for (const { segment } of graphemes.segment(text)) {
    const kind = kindOf(segment);
    const last = out[out.length - 1];
    if (kind !== 'other' && kind === last?.kind) last.chars.push(segment);
    else out.push({ kind, chars: [segment] });
  }
  return out;
}

export function splitWords(text: string): Segment[] {
  const out: Segment[] = [];
  let open = ''; // 還在等後面的字的開頭標點
  for (const { kind, chars: own } of parts(text)) {
    const part = own.join('');
    if (kind === 'space') {
      out.push({ kind: 'space' });
      continue;
    }
    const last = out[out.length - 1];
    if (CLOSING.test(part) && last?.kind === 'word') {
      last.chars.push(part);
      continue;
    }
    if (OPENING.test(part)) {
      open += part;
      continue;
    }
    const chars = [...open, ...own];
    open = '';
    out.push({ kind: 'word', chars, keep: chars.length <= MAX_WORD });
  }
  if (open) out.push({ kind: 'word', chars: [...open], keep: true });
  return out;
}
