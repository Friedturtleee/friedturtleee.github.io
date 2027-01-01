// ZeroJudge 的提交紀錄要登入才看得到，所以在你自己的瀏覽器裡匯出。用法在後台的 Activity 頁：
//   複製這份腳本 → 登入 https://zerojudge.tw → 按 F12 打開主控台（Console）→ 貼上、按 Enter → 回後台貼上結果
// 只會讀提交紀錄的清單，不會送出任何東西，也碰不到密碼。
(async () => {
  // 主控台才有的 copy()，跑完時直接把結果放進剪貼簿
  const toClipboard = typeof copy === 'function' ? copy : null;

  if (location.hostname !== 'zerojudge.tw') return console.error('請在 zerojudge.tw 的分頁執行');
  const handle = prompt('你的 ZeroJudge 帳號')?.trim();
  if (!handle) return console.error('沒有輸入帳號，已取消。');

  /** 提交紀錄的一頁 */
  const page = async (n) => {
    await new Promise((r) => setTimeout(r, 800));
    for (let attempt = 1; ; attempt++) {
      try {
        const res = await fetch(`/Submissions.api?account=${encodeURIComponent(handle)}&page=${n}`, { credentials: 'same-origin' });
        if (new URL(res.url).pathname.startsWith('/Login')) return null;
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const list = (await res.json())?.data?.solutions;
        if (!Array.isArray(list)) throw new Error('看不懂回傳的內容，腳本可能要修');
        return list;
      } catch (err) {
        if (attempt === 3) throw new Error(`第 ${n} 頁：${err.message}`);
        await new Promise((r) => setTimeout(r, 5000 * attempt));
      }
    }
  };

  const plain = (s) => new DOMParser().parseFromString(String(s ?? ''), 'text/html').body.textContent.trim();
  /** 台北的那一天 */
  const dayOf = (ms) => new Date(ms + 8 * 3600_000).toISOString().slice(0, 10);

  const seen = new Set(); // 看過的提交；整頁都看過就是沒有下一頁了
  const first = new Map(); // 題號 → 最早的一次 AC
  try {
    for (let n = 1; ; n++) {
      const list = await page(n);
      if (!list) return console.error('還沒有登入 zerojudge.tw。登入後再執行一次。');
      const fresh = list.filter((s) => !seen.has(s.id));
      if (fresh.length === 0) break;
      for (const s of fresh) {
        seen.add(s.id);
        const id = String(s.problemid ?? '');
        const time = Number(s.submittimeMs);
        if (s.judgement !== 'AC' || !id || !(time > 0)) continue;
        if (!first.has(id) || time < first.get(id).time) first.set(id, { id, name: plain(s.problemTitle) || id, time });
      }
      console.log(`第 ${n} 頁　${seen.size} 筆提交，AC ${first.size} 題`);
    }
  } catch (err) {
    // 紀錄是由新到舊，只讀到一半的話「第一次 AC」的日期會錯，所以不匯出
    return console.error(`沒有讀完：${err.message}。請等一下再執行一次。`);
  }
  if (first.size === 0) return console.error(`找不到 ${handle} 的 AC 紀錄，請確認帳號有沒有打錯。`);

  const days = {};
  for (const { id, name, time } of [...first.values()].sort((a, b) => a.time - b.time)) (days[dayOf(time)] ??= []).push([id, name]);
  const result = JSON.stringify({ judge: 'zerojudge', handle, days }, null, 1);
  toClipboard?.(result);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([result], { type: 'application/json' }));
  a.download = 'zerojudge.json';
  a.click();
  console.log(`%c完成：${first.size} 題。結果已經複製，回到後台按「貼上結果」。沒有複製到的話，把剛才下載的 zerojudge.json 拖進後台。`, 'font-size: 1.2em');
})();
