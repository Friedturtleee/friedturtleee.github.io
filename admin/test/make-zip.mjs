// 測試用：做一個 zip。entries：[檔名（文字或 Buffer）, 內容, { store, flags, size：假的大小 }]
import zlib from 'node:zlib';

export function makeZip(entries) {
  const parts = [];
  const dir = [];
  let at = 0;
  for (const [name, content, { store = false, flags, size } = {}] of entries) {
    const n = Buffer.isBuffer(name) ? name : Buffer.from(name, 'utf8');
    const raw = Buffer.from(content);
    const data = store ? raw : zlib.deflateRawSync(raw);
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0);
    head.writeUInt16LE(n.length, 26);
    parts.push(head, n, data);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt16LE(flags ?? (Buffer.isBuffer(name) ? 0 : 0x800), 8);
    c.writeUInt16LE(store ? 0 : 8, 10);
    c.writeUInt32LE(zlib.crc32(raw), 16);
    c.writeUInt32LE(data.length, 20);
    c.writeUInt32LE(size ?? raw.length, 24);
    c.writeUInt16LE(n.length, 28);
    c.writeUInt32LE(at, 42);
    dir.push(c, n);
    at += head.length + n.length + data.length;
  }
  const d = Buffer.concat(dir);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(d.length, 12);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, d, end]);
}
