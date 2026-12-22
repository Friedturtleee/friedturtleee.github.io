// 沒存的內容先放在這台電腦的瀏覽器裡（localStorage）：登入過期、不小心關掉分頁時，下次打開可以接回來。
// 存檔成功、按「捨棄」或確認離開時就刪掉；登出時全部清空。

const PREFIX = 'draft:';
const MAX_AGE = 14 * 24 * 60 * 60 * 1000; // 14 天

/** key：例如 personal/awards、personal/blog/my-post */
export function draftStore(key) {
  const name = PREFIX + key;
  let timer = 0;
  let pending = null;
  const flush = () => {
    clearTimeout(timer);
    if (!pending) return;
    try {
      localStorage.setItem(name, JSON.stringify({ at: Date.now(), ...pending() }));
    } catch {
      // 空間不夠或無痕模式：沒有草稿，不影響編輯
    }
    pending = null;
  };
  return {
    /** 馬上寫入（關分頁、登入過期之前）；另一個分頁可能已經把共用的草稿清掉，所以重寫一份 */
    write(make) {
      pending = make;
      flush();
    },
    /** make：回傳要保存的內容；停止輸入 0.6 秒後才真的寫入 */
    save(make) {
      pending = make;
      clearTimeout(timer);
      timer = setTimeout(flush, 600);
    },
    load() {
      try {
        const d = JSON.parse(localStorage.getItem(name) ?? 'null');
        if (!d || typeof d !== 'object') return null;
        if (Date.now() - d.at > MAX_AGE) {
          localStorage.removeItem(name);
          return null;
        }
        return d;
      } catch {
        return null;
      }
    },
    clear() {
      clearTimeout(timer);
      pending = null;
      try {
        localStorage.removeItem(name);
      } catch {}
    },
  };
}

/** 這台電腦上所有沒存完的草稿：[{ key: 'personal/awards', at }] */
export function listDrafts() {
  try {
    return Object.keys(localStorage)
      .filter((k) => k.startsWith(PREFIX))
      .map((k) => k.slice(PREFIX.length))
      .map((key) => ({ key, at: draftStore(key).load()?.at }))
      .filter((d) => d.at);
  } catch {
    return [];
  }
}

export function clearAllDrafts() {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(PREFIX)) localStorage.removeItem(k);
  } catch {}
}
