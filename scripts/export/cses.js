// CSES 的解題紀錄要登入才看得到，所以由你自己匯出：
//   1. 用平常的瀏覽器登入 https://cses.fi
//   2. 按 F12 打開主控台（Console），整份貼上，按 Enter
//   3. 等它跑完（一題大約一秒），會下載 cses.json
//   4. 放到 src/data/imports/cses.json。之後解了新題目，再匯出一次蓋掉就好
// 只會讀你自己的提交時間，不會送出任何東西，也碰不到密碼。
(async () => {
  // CSES 沒有標示時區。這裡當成芬蘭時間；如果日期差一天，改成 'Asia/Taipei' 再跑一次
  const TIME_ZONE = 'Europe/Helsinki';
  const page = async (url) => {
    await new Promise((r) => setTimeout(r, 1000));
    const res = await fetch(url, { credentials: 'same-origin' });
    if (!res.ok) throw new Error(`${url}：HTTP ${res.status}`);
    return new DOMParser().parseFromString(await res.text(), 'text/html');
  };
  /** 網站上的時間 → 台北時間的那一天 */
  const toDay = (text) => {
    const wall = Date.parse(`${text.replace(' ', 'T')}Z`);
    const offset = Date.parse(`${new Date(wall).toLocaleString('sv-SE', { timeZone: TIME_ZONE }).replace(' ', 'T')}Z`) - wall;
    return new Date(wall - offset + 8 * 3600_000).toISOString().slice(0, 10);
  };

  const list = await page('/problemset/');
  const handle = list.querySelector('a.account')?.textContent.trim() ?? '';
  const tasks = [...list.querySelectorAll('li.task')]
    .filter((li) => li.querySelector('.task-score.full'))
    .map((li) => li.querySelector('a'))
    .map((a) => ({ id: a.getAttribute('href').match(/\d+/)[0], name: a.textContent.trim() }));
  if (tasks.length === 0) return console.error('沒有找到解過的題目：請確認已經登入 cses.fi，而且是在它的分頁執行');

  const found = [];
  for (const [i, { id, name }] of tasks.entries()) {
    console.log(`${i + 1} / ${tasks.length}　${name}`);
    let doc = await page(`/problemset/view/${id}/`);
    const numbers = [...doc.querySelectorAll('.pager a')].map((a) => Number(a.getAttribute('href').match(/\/(\d+)\/?$/)?.[1])).filter((n) => n && String(n) !== id);
    let time = '';
    // 新的在上面，所以從最後一頁往回找最舊的一次 AC
    for (let n = Math.max(1, ...numbers); n >= 1 && !time; n--) {
      if (n > 1) doc = await page(`/problemset/view/${id}/${n}`);
      else if (numbers.length > 0) doc = await page(`/problemset/view/${id}/`);
      time = [...doc.querySelectorAll('tr')].filter((tr) => tr.querySelector('.task-score.full')).map((tr) => tr.textContent.match(/\d{4}-\d\d-\d\d \d\d:\d\d:\d\d/)?.[0]).filter(Boolean).sort()[0] ?? '';
    }
    if (time) found.push({ id, name, day: toDay(time), time });
    else console.warn(`查不到日期，跳過：${name}`);
  }

  const days = {};
  for (const { id, name, day } of found.sort((a, b) => (a.time < b.time ? -1 : 1))) (days[day] ??= []).push([id, name]);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify({ handle, days }, null, 1)], { type: 'application/json' }));
  a.download = 'cses.json';
  a.click();
  console.log(`完成：${found.length} 題`);
})();
