// CSES 的解題紀錄要登入才看得到，所以在你自己的瀏覽器裡匯出。用法在後台的 Activity 頁：
//   複製這份腳本 → 登入 https://cses.fi → 按 F12 打開主控台（Console）→ 貼上、按 Enter → 回後台貼上結果
// 只會讀你自己的提交時間，不會送出任何東西，也碰不到密碼。
(async () => {
  // 已經匯入過的題目，這次就不用再查（後台複製時會填進來）
  const KNOWN = new Set([]);
  // 主控台才有的 copy()，跑完時直接把結果放進剪貼簿
  const toClipboard = typeof copy === 'function' ? copy : null;

  if (location.hostname !== 'cses.fi') return console.error('請在 cses.fi 的分頁執行');
  const page = async (url) => {
    await new Promise((r) => setTimeout(r, 1000));
    for (let attempt = 1; ; attempt++) {
      try {
        const res = await fetch(url, { credentials: 'same-origin' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return new DOMParser().parseFromString(await res.text(), 'text/html');
      } catch (err) {
        if (attempt === 3) throw new Error(`${url}：${err.message}`);
        await new Promise((r) => setTimeout(r, 5000 * attempt));
      }
    }
  };

  const list = await page('/problemset/');
  const handle = list.querySelector('a.account')?.textContent.trim() ?? '';
  const solved = [...list.querySelectorAll('li.task')]
    .filter((li) => li.querySelector('.task-score.full'))
    .map((li) => li.querySelector('a'))
    .map((a) => ({ id: a.getAttribute('href').match(/\d+/)[0], name: a.textContent.trim() }));
  if (solved.length === 0) return console.error('沒有找到解過的題目：請確認已經登入 cses.fi');
  const tasks = solved.filter((t) => !KNOWN.has(t.id));

  /** 提交紀錄有幾頁。頭尾的「<」「>」沒有上一頁、下一頁時沒有 href */
  const lastPage = (doc) => Math.max(1, ...[...doc.querySelectorAll('.pager a')].map((a) => Number((a.getAttribute('href') ?? '').match(/\/view\/\d+\/(\d+)\/?$/)?.[1] ?? 1)));
  /** 第一次 AC 的時間；查不到就是空字串 */
  const firstAc = async (id) => {
    const seen = new Map();
    const open = async (n) => {
      if (!seen.has(n)) seen.set(n, await page(`/problemset/view/${id}/${n > 1 ? n : ''}`));
      return seen.get(n);
    };
    let last = 1;
    // 頁數很多時，第一頁不一定列得出最後一頁：到了那一頁再看一次
    for (let next = lastPage(await open(1)); next > last; next = lastPage(await open(last))) last = next;
    // 新的在上面，所以從最後一頁往回找最舊的一次 AC
    for (let n = last; n >= 1; n--) {
      const times = [...(await open(n)).querySelectorAll('tr')].filter((tr) => tr.querySelector('.task-score.full')).map((tr) => tr.textContent.match(/\d{4}-\d\d-\d\d \d\d:\d\d:\d\d/)?.[0]);
      const time = times.filter(Boolean).sort()[0];
      if (time) return time;
    }
    return '';
  };

  const solves = [];
  let failed = 0; // 連續幾題失敗
  let missed = 0;
  for (const [i, { id, name }] of tasks.entries()) {
    console.log(`${i + 1} / ${tasks.length}　${name}`);
    try {
      const time = await firstAc(id);
      failed = 0;
      if (time) solves.push({ id, name, time });
      else console.warn(`查不到日期，跳過：${name}`);
    } catch (err) {
      // 前面查到的不能白費：先跳過這題，連續三題都不行就停下來，把已經有的交出去
      console.warn(`沒查到，跳過：${name}（${err.message}）`);
      missed++;
      if (++failed === 3) {
        missed += tasks.length - i - 1;
        break;
      }
    }
  }
  if (solves.length === 0) return console.error(tasks.length === 0 ? '沒有新的題目，不用匯入。' : '一題都沒有查到。上面括號裡是原因：有 HTTP 或 fetch 是網路或登入的問題，其他的是腳本看不懂網頁，要修腳本。');

  // 日期換算（時區）在後台做，換一個時區不用重跑
  const result = JSON.stringify({ judge: 'cses', handle, partial: KNOWN.size > 0 || missed > 0, solves }, null, 1);
  toClipboard?.(result);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([result], { type: 'application/json' }));
  a.download = 'cses.json';
  a.click();
  if (missed > 0) console.warn(`有 ${missed} 題沒查到。先匯入這次的，再複製一次腳本執行，就會接著查剩下的。`);
  console.log(`%c完成：${solves.length} 題。結果已經複製，回到後台按「貼上結果」。沒有複製到的話，把剛才下載的 cses.json 拖進後台。`, 'font-size: 1.2em');
})();
