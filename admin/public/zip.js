// 在瀏覽器裡讀 zip（只讀，不用套件）：先看最後面的目錄，要用到哪個檔案才解開哪個

const MAX_ENTRIES = 3000;
const tidy = (path) => path.replaceAll('\\', '/').normalize('NFC');
/** 解開後的上限：避免一個很小的 zip 解出好幾 GB */
const MAX_TOTAL = 400_000_000;
const JUNK = /(?:^|\/)(?:__MACOSX|\.git|node_modules)\/|(?:^|\/)(?:\.DS_Store|Thumbs\.db|desktop\.ini|\.gitignore|\._[^/]*)$/i;

const decode = (names, encoding) => {
  try {
    const d = new TextDecoder(encoding, { fatal: true });
    return names.map((b) => d.decode(b));
  } catch {
    return null;
  }
};
/** 看起來不像 Big5：常用字在它的前半段（0xA4–0xC6），0xA1 之前沒有字。0xA1–0xA3 是全形標點，兩種編碼都用，看不出來 */
const rare = (bytes) => {
  for (let i = 0; i < bytes.length; i++) if (bytes[i] > 0x7f && (bytes[i++] > 0xc6 || bytes[i - 1] < 0xa1)) return true;
  return false;
};
/**
 * 沒有標示 UTF-8 的檔名（Windows 內建的壓縮、7-Zip）：看壓縮那台電腦的語言，可能是 Big5 或 GBK。
 * 整份 zip 用同一種：能解開全部檔名的；兩種都可以時，看哪一種的檔名有出現在 hint（清單的內容）裡
 */
export function decodeNames(names, hint = '') {
  const utf8 = decode(names, 'utf-8');
  if (utf8) return utf8;
  const big5 = decode(names, 'big5');
  const gbk = decode(names, 'gbk');
  if (!big5 || !gbk) return big5 ?? gbk ?? names.map((b) => new TextDecoder('big5').decode(b));
  const hits = (list) => list.filter((n) => /[^\0-\x7f]/.test(n) && hint.includes(n.slice(n.lastIndexOf('/') + 1))).length;
  const [a, b] = [hits(big5), hits(gbk)];
  return a > b || (a === b && !names.some(rare)) ? big5 : gbk;
}

/**
 * File → [{ path, size, file() }]，不含資料夾和系統產生的檔案。
 * hint(entries)：檔名的編碼看不出來時，回傳可以拿來比對的文字
 */
export async function readZip(file, hint) {
  const fail = (m) => new Error(m);
  const tailAt = Math.max(0, file.size - 66_000);
  const tail = new DataView(await file.slice(tailAt).arrayBuffer());
  let end = tail.byteLength - 22;
  while (end >= 0 && tail.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw fail('這不是 zip 檔，或檔案不完整。');
  const count = tail.getUint16(end + 10, true);
  const size = tail.getUint32(end + 12, true);
  const at = tail.getUint32(end + 16, true);
  if (count === 0xffff || at === 0xffffffff) throw fail('這個 zip 太大了，請拆成小一點的。');
  if (count > MAX_ENTRIES) throw fail(`zip 裡的檔案太多（最多 ${MAX_ENTRIES} 個）。`);
  const dir = new DataView(await file.slice(at, at + size).arrayBuffer());

  const out = [];
  let total = 0;
  for (let i = 0, p = 0; i < count; i++) {
    if (p + 46 > dir.byteLength || dir.getUint32(p, true) !== 0x02014b50) throw fail('zip 檔壞掉了，請重新壓縮一次。');
    const flags = dir.getUint16(p + 8, true);
    const method = dir.getUint16(p + 10, true);
    const packed = dir.getUint32(p + 20, true);
    const real = dir.getUint32(p + 24, true);
    const nameLen = dir.getUint16(p + 28, true);
    const start = dir.getUint32(p + 42, true);
    const raw = new Uint8Array(dir.buffer, p + 46, nameLen);
    // 先不管中文，把檔案收好；英文的部分（projects.yaml）在每種編碼裡都一樣
    const path = tidy(new TextDecoder().decode(raw));
    p += 46 + nameLen + dir.getUint16(p + 30, true) + dir.getUint16(p + 32, true);
    if (path.endsWith('/') || JUNK.test(path)) continue;
    if (flags & 1) throw fail('這個 zip 有密碼，請用沒有密碼的。');
    if (method !== 0 && method !== 8) throw fail('這個 zip 的壓縮方式不支援，請用一般的 zip 重新壓縮。');
    total += real;
    if (total > MAX_TOTAL) throw fail('zip 解開後太大了（最多 400 MB）。');
    out.push({
      path,
      raw: flags & 0x800 ? null : raw,
      size: real,
      async file() {
        // 檔案前面還有一個小標頭，長度可能和目錄裡寫的不一樣
        const head = new DataView(await file.slice(start, start + 30).arrayBuffer());
        const from = start + 30 + head.getUint16(26, true) + head.getUint16(28, true);
        const raw = file.slice(from, from + packed);
        const name = this.path.slice(this.path.lastIndexOf('/') + 1);
        if (method === 0) return new File([raw], name);
        // 邊解邊數，超過標示的大小就停：標示的大小可能是假的
        const reader = raw.stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
        const parts = [];
        let got = 0;
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          got += value.length;
          if (got > real) {
            reader.cancel().catch(() => {});
            throw fail(`zip 裡的 ${name} 壞掉了。`);
          }
          parts.push(value);
        }
        if (got !== real) throw fail(`zip 裡的 ${name} 壞掉了。`);
        return new File(parts, name);
      },
    });
  }
  const old = out.filter((e) => e.raw);
  if (old.some((e) => e.path.includes('\ufffd'))) {
    const names = decodeNames(old.map((e) => e.raw), await hint?.(out)).map(tidy);
    old.forEach((e, i) => (e.path = names[i]));
  }
  return out;
}
