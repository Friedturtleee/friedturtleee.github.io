// 上傳原始檔之前，拿掉照片和影片裡的隱藏資訊（拍攝地點、手機型號）。畫面內容不重新壓縮。
// 檔案放上網站後任何人都能下載，而且會留在 git 紀錄裡。

const ascii = (b, at, n) => String.fromCharCode(...b.subarray(at, at + n));

/** JPEG：拿掉 Exif、XMP、IPTC 和註解。照片需要轉向時回傳 null（方向寫在 Exif 裡，拿掉會變歪） */
export function stripJpeg(b) {
  const parts = [b.subarray(0, 2)];
  let p = 2;
  while (p + 4 <= b.length && b[p] === 0xff) {
    const marker = b[p + 1];
    if (marker === 0xda) break; // 後面都是影像資料
    const size = 2 + ((b[p + 2] << 8) | b[p + 3]);
    if (size < 4 || p + size > b.length) return b;
    const exif = marker === 0xe1 && ascii(b, p + 4, 4) === 'Exif';
    if (exif && orientation(b.subarray(p + 10, p + size)) > 1) return null;
    if (!(marker === 0xe1 || marker === 0xed || marker === 0xfe)) parts.push(b.subarray(p, p + size));
    p += size;
  }
  parts.push(b.subarray(p));
  return concat(parts);
}

function orientation(t) {
  if (t.length < 14) return 1;
  const v = new DataView(t.buffer, t.byteOffset, t.byteLength);
  const le = ascii(t, 0, 2) === 'II';
  const at = v.getUint32(4, le);
  if (at + 2 > t.length) return 1;
  for (let i = 0, n = v.getUint16(at, le); i < n && at + 14 + i * 12 <= t.length; i++) {
    if (v.getUint16(at + 2 + i * 12, le) === 0x0112) return v.getUint16(at + 10 + i * 12, le);
  }
  return 1;
}

/** PNG：拿掉 Exif 和文字區塊。需要轉向的一樣回傳 null（少見：手機照片轉成 PNG） */
export function stripPng(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const parts = [b.subarray(0, 8)];
  let p = 8;
  while (p + 12 <= b.length) {
    const size = 12 + v.getUint32(p);
    if (p + size > b.length) return b;
    if (ascii(b, p + 4, 4) === 'eXIf' && orientation(b.subarray(p + 8, p + size - 4)) > 1) return null;
    if (!['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME'].includes(ascii(b, p + 4, 4))) parts.push(b.subarray(p, p + size));
    p += size;
  }
  return concat(parts);
}

/** MP4：地點和手機型號放在 moov 的 udta 和 meta 裡。改名成 free（空白區塊）就會被忽略，再把內容清掉；長度不變，影片照常播放 */
export function stripMp4(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const walk = (from, to, inside) => {
    for (let p = from; p + 8 <= to; ) {
      const type = ascii(b, p + 4, 4);
      let size = v.getUint32(p);
      if (size === 1 && p + 16 <= to) size = Number(v.getBigUint64(p + 8));
      if (size === 0) size = to - p;
      if (size < 8 || p + size > to) return;
      if (inside && (type === 'udta' || type === 'meta')) {
        b.set([0x66, 0x72, 0x65, 0x65], p + 4);
        b.fill(0, p + 8, p + size);
      } else if (type === 'moov' || (inside && type === 'trak')) walk(p + 8, p + size, true);
      p += size;
    }
  };
  walk(0, b.length, false);
  return b;
}

function concat(parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** 照著方向重新存一次 */
async function redraw(file, type) {
  const bitmap = await createImageBitmap(file);
  const canvas = Object.assign(document.createElement('canvas'), { width: bitmap.width, height: bitmap.height });
  canvas.getContext('2d').drawImage(bitmap, 0, 0);
  bitmap.close();
  return new Promise((resolve, reject) => canvas.toBlob((x) => (x ? resolve(x) : reject(new Error('讀不到這張圖片。'))), type, 0.92));
}

/** File → 可以公開的 Blob。看不懂的格式照原樣 */
export async function publicCopy(file) {
  const ext = /\.([a-z0-9]+)$/i.exec(file.name)?.[1].toLowerCase();
  if (!['jpg', 'jpeg', 'png', 'mp4'].includes(ext)) return file;
  const b = new Uint8Array(await file.arrayBuffer());
  if (ext === 'mp4') return ascii(b, 4, 4) === 'ftyp' ? new Blob([stripMp4(b)], { type: 'video/mp4' }) : file;
  if (b[0] === 0xff && b[1] === 0xd8) {
    const out = stripJpeg(b);
    return out ? new Blob([out], { type: 'image/jpeg' }) : redraw(file, 'image/jpeg');
  }
  if (b[0] === 0x89 && ascii(b, 1, 3) === 'PNG') {
    const out = stripPng(b);
    return out ? new Blob([out], { type: 'image/png' }) : redraw(file, 'image/png');
  }
  return file;
}
