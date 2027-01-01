// 匯出結果的解讀與合併（純函式，不碰畫面；test/run.mjs 直接測）

/** 網站沒有標示時區時的選項 */
export const ZONES = [
  { value: 'Europe/Helsinki', label: '芬蘭時間（CSES 的伺服器）' },
  { value: 'Asia/Taipei', label: '台北時間' },
  { value: 'UTC', label: 'UTC' },
];

/** 「2026-01-02 03:04:05」是 timeZone 的時間 → 台北的那一天 */
export function toDay(text, timeZone) {
  const wall = Date.parse(`${text.trim().replace(' ', 'T')}Z`);
  if (Number.isNaN(wall)) throw new Error(`看不懂這個時間：${text}`);
  const offsetAt = (t) => Date.parse(`${new Date(t).toLocaleString('sv-SE', { timeZone }).replace(' ', 'T')}Z`) - t;
  // 先用大概的時間找時差，再用換算後的時間找一次（剛好換夏令時間那幾個小時才會不同）
  const real = wall - offsetAt(wall - offsetAt(wall));
  return new Date(real + 8 * 3600_000).toISOString().slice(0, 10);
}

/** 貼上的文字 → { judge, handle, partial, solves: [{ id, name, time 或 day }] }；看不懂時丟出可以直接顯示的錯誤 */
export function parseExport(text) {
  const s = String(text).trim();
  if (!s) throw new Error('剪貼簿是空的。腳本跑完後會自動複製，再試一次，或把下載的 JSON 檔拖進來。');
  if (/^\/\/|^\(async/.test(s)) throw new Error('這是腳本本身，不是結果。要先貼到那個網站的主控台執行。');
  let v;
  try {
    v = JSON.parse(s);
  } catch {
    throw new Error('這不是腳本匯出的結果。');
  }
  const handle = typeof v?.handle === 'string' ? v.handle : '';
  const judge = typeof v?.judge === 'string' ? v.judge : '';
  if (Array.isArray(v?.solves)) {
    const solves = v.solves.map((x) => {
      if (typeof x?.id !== 'string' || typeof x.name !== 'string' || typeof x.time !== 'string') throw new Error('結果的格式不對，請重新執行一次腳本。');
      return { id: x.id, name: x.name, time: x.time };
    });
    return { judge, handle, partial: v.partial === true, solves };
  }
  // 日期已經換算好的（ZeroJudge，和以前的 CSES 腳本）
  if (v?.days && typeof v.days === 'object') {
    const solves = Object.entries(v.days).flatMap(([day, list]) => (Array.isArray(list) ? list : []).map(([id, name]) => ({ id: String(id), name: String(name), day })));
    return { judge, handle, partial: false, solves };
  }
  throw new Error('這不是腳本匯出的結果。');
}

/** 和已經匯入的合在一起。回傳要存的 days，和這次多了、少了哪些題 */
export function mergeExport(result, before, timeZone) {
  const old = new Map(Object.entries(before ?? {}).flatMap(([day, list]) => list.map((s) => [s[0], { day, solve: s, time: '' }])));
  const next = new Map(result.partial ? old : []);
  const fresh = new Set(); // 這次查到的比原本的準（例如換了時區）
  for (const { id, name, time, day } of result.solves) {
    const d = day ?? toDay(time, timeZone);
    const same = next.get(id);
    if (!same || !fresh.has(id) || d < same.day) next.set(id, { day: d, solve: [id, name], time: time ?? '' });
    fresh.add(id);
  }
  const days = {};
  const sorted = [...next.values()].sort((a, b) => (a.day === b.day ? (a.time < b.time ? -1 : a.time > b.time ? 1 : 0) : a.day < b.day ? -1 : 1));
  for (const { day, solve } of sorted) (days[day] ??= []).push(solve);
  const added = sorted.filter((x) => !old.has(x.solve[0])).reverse();
  const lost = [...old].filter(([id]) => !next.has(id)).map(([, x]) => x);
  const moved = sorted.filter((x) => old.has(x.solve[0]) && old.get(x.solve[0]).day !== x.day).length;
  return { days, total: next.size, added, lost, moved };
}

/** 把已經匯入的題號填進腳本，下次只查新的 */
export const withKnown = (script, ids) => script.replace('new Set([])', `new Set(${JSON.stringify(ids)})`);
