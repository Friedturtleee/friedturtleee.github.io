// Deployments 介面：所有網站的 GitHub Actions 執行紀錄
// 路由：#/m/deployments
import { h, ext, commitTitle, dataTable, duration, pageHead, section, status, timeAgo, fullTime } from '../ui.js';

const ROOT = '#/m/deployments';
const POLL = 6000;
const EVENTS = { push: '上傳程式碼', schedule: '定時', workflow_dispatch: '手動', repository_dispatch: 'API' };

/** 總覽的區塊和待處理事項會同時要，幾秒內共用同一次請求 */
let recent = null;
const fetchRuns = (app) => {
  if (!recent || Date.now() - recent.at > 3000) recent = { at: Date.now(), data: app.api('GET', '/m/deployments/runs') };
  return recent.data;
};
const isDone = (r) => r.status === 'completed';
const isBad = (r) => isDone(r) && !['success', 'cancelled', 'skipped', 'neutral'].includes(r.conclusion);

const state = (r) =>
  !isDone(r)
    ? status('is-running', r.status === 'in_progress' ? '執行中' : '排隊中')
    : r.conclusion === 'success'
      ? status('is-ok', '成功')
      : isBad(r)
        ? status('is-bad', '失敗')
        : status('', r.conclusion === 'cancelled' ? '已取消' : '已略過');

const COLUMNS = [
  { label: '狀態', cls: 'c-state' },
  { label: '工作', cls: 'c-main' },
  { label: '修改內容', cls: 'c-grow c-lo' },
  { label: '觸發', cls: 'c-lo' },
  { label: '耗時', cls: 'c-num c-lo' },
  { label: '時間', cls: 'c-num' },
];
const row = (multi) => (r) => ({
  href: r.url,
  cells: [
    state(r),
    [ext(r.url, r.name, 'row-link'), multi && h('span', { class: 'cell-sub' }, r.repo)],
    // 定時工作沒有對應的修改，標題就是工作名稱，不用重複
    h('span', { class: 'clip' }, r.title === r.name ? '' : commitTitle(r.title)),
    EVENTS[r.event] ?? r.event,
    duration(r.seconds),
    h('time', { datetime: r.createdAt, title: fullTime(r.createdAt) }, timeAgo(r.createdAt)),
  ],
});
const isMulti = (runs) => new Set(runs.map((r) => r.repo)).size > 1;

export async function mount(el, app, route, alive) {
  if (route.length) {
    app.setCrumbs([{ label: 'Deployments', href: ROOT }, { label: 'Not found' }]);
    return el.replaceChildren(app.notFound('找不到這個頁面。', ROOT, '回到 Deployments'));
  }
  app.setCrumbs([{ label: 'Deployments' }]);
  const box = h('div', {}, h('p', { class: 'loading' }, '載入中…'));
  const tools = h('div', { class: 'toolbar', hidden: true });
  /** 看不到紀錄的 repo；和表格分開放，換篩選或自動更新時才不會消失或重複 */
  const note = h('p', { class: 'note', hidden: true });
  el.replaceChildren(h('div', { class: 'page' }, pageHead('Deployments'), tools, box, note));

  let runs = [];
  let filter = 'all';
  let shown = '';
  const draw = () => {
    const names = [...new Set(runs.map((r) => r.name))];
    const seg = [['all', '全部'], ['bad', '失敗'], ...names.map((n) => [n, n])];
    tools.hidden = runs.length === 0;
    tools.replaceChildren(
      h('div', { class: 'seg', role: 'group', 'aria-label': '顯示哪些工作' }, seg.map(([id, text]) => h('button', { class: 'seg-btn', type: 'button', 'aria-pressed': String(filter === id), onclick: () => ((filter = id), (shown = ''), draw()) }, text))),
    );
    const list = runs.filter((r) => filter === 'all' || (filter === 'bad' ? isBad(r) : r.name === filter));
    const next = JSON.stringify(list);
    if (next === shown) return;
    shown = next;
    box.replaceChildren(list.length ? dataTable('執行紀錄', COLUMNS, list.map(row(isMulti(runs)))) : h('p', { class: 'empty' }, filter === 'bad' ? '沒有失敗的紀錄。' : '還沒有執行紀錄。'));
  };
  const refresh = async (first) => {
    try {
      const res = await fetchRuns(app);
      if (!alive()) return;
      runs = res.runs;
      const focus = document.activeElement?.closest('.seg') && document.activeElement.textContent;
      draw();
      if (focus) [...tools.querySelectorAll('.seg-btn')].find((b) => b.textContent === focus)?.focus();
      note.hidden = res.unavailable.length === 0;
      note.textContent = `看不到 ${res.unavailable.join('、')} 的紀錄：GITHUB_TOKEN 需要這個 repo 的 Actions 讀取權限。`;
      if (first) app.enter(box);
    } catch (err) {
      if (!alive()) return;
      if (first) throw err;
    }
    // 有工作在跑時每幾秒更新一次
    if (runs.some((r) => !isDone(r))) setTimeout(() => alive() && refresh(false), POLL);
  };
  await refresh(true);
}

export function overview(app) {
  const box = h('div', {}, h('p', { class: 'loading' }, '載入中…'));
  fetchRuns(app)
    .then(({ runs }) =>
      box.replaceChildren(
        runs.length
          ? h('ul', { class: 'log' }, runs.slice(0, 8).map((r) => h('li', {}, h('time', { datetime: r.createdAt, title: fullTime(r.createdAt) }, timeAgo(r.createdAt)), h('span', { class: 'log-main' }, ext(r.url, r.name, 'row-link')), state(r))))
          : h('p', { class: 'empty' }, '還沒有執行紀錄。'),
      ),
    )
    .catch((err) => box.replaceChildren(h('p', { class: 'empty', role: 'alert' }, err.message)));
  return section('Deployments', box, { action: { label: '全部', href: ROOT } });
}

/** 每個工作只看最後一次跑完的結果：之後已經成功就不用再處理 */
export async function attention(app) {
  const { runs, unavailable } = await fetchRuns(app);
  const last = new Map();
  for (const r of runs) if (isDone(r) && !last.has(`${r.repo}/${r.name}`)) last.set(`${r.repo}/${r.name}`, r);
  return [
    ...[...last.values()].filter(isBad).map((r) => ({ level: 'is-bad', text: `「${r.name}」最近一次失敗（${timeAgo(r.createdAt)}）`, href: r.url, label: '看原因' })),
    ...unavailable.map((repo) => ({ level: 'is-warn', text: `看不到 ${repo} 的執行紀錄，token 沒有 Actions 讀取權限`, href: 'https://github.com/settings/personal-access-tokens', label: '調整 token' })),
  ];
}
