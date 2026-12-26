// Websites 介面：管理的網站，每個網站底下是它的內容類別
// 路由：#/m/site-content                     → 網站清單
//       #/m/site-content/<site>              → 一個網站的概況（部署、內容、最近的修改）
//       #/m/site-content/<site>/<col>        → 編輯清單／物件／文章列表
//       #/m/site-content/<site>/<col>/<slug> → 編輯文章（new＝新文章）；清單類別則是打開那一筆
import { h, ext, dataTable, facts, pageHead, section, shortTime, commitTitle, timeAgo, fullTime } from '../ui.js';
import { listDrafts } from '../drafts.js';
import { BASE, collectionApi, deployStatus, refreshDeploys, siteName } from './site-content/shared.js';
import { itemKey, listEditor, objectEditor } from './site-content/list.js';
import { postList, postEditor } from './site-content/posts.js';
import { solvesPage } from './site-content/solves.js';

let sitesCache = null;
const getSites = async (app) => (sitesCache ??= (await app.api('GET', '/m/site-content/sites')).sites);

/** 筆數與最近的修改；短時間內重複要就用同一份（側欄、總覽、網站頁都會用到） */
const FRESH = 15_000;
const overviews = new Map();
const getOverview = (app, site) => {
  const hit = overviews.get(site.id);
  if (hit && Date.now() - hit.at < FRESH) return hit.data;
  const data = app.api('GET', `/m/site-content/sites/${site.id}/overview`);
  overviews.set(site.id, { at: Date.now(), data });
  data.then(
    ({ collections }) => {
      for (const c of collections) if (c.count !== undefined) app.setNavInfo(`${BASE}/${site.id}/${c.id}`, { count: c.count });
    },
    () => overviews.delete(site.id),
  );
  return data;
};

window.addEventListener('content-saved', ({ detail: { app, site } }) => {
  overviews.delete(site.id);
  searchCache = null;
  getOverview(app, site).catch(() => {});
});

// ---------------- 給後台外殼用的 ----------------

/** 側欄：每個網站，底下是它的內容類別 */
export async function nav(app) {
  const sites = await getSites(app);
  for (const s of sites) {
    getOverview(app, s).catch(() => {});
    refreshDeploys(app, s);
  }
  return sites.map((s) => ({ label: siteName(s), href: `${BASE}/${s.id}`, children: s.collections.map((c) => ({ label: c.title, href: `${BASE}/${s.id}/${c.id}` })) }));
}

const time = (iso) => h('time', { datetime: iso, title: fullTime(iso) }, timeAgo(iso));
const failText = (err) => h('p', { class: 'empty', role: 'alert' }, err.message);

/** 所有網站的表格：狀態、內容筆數、最後修改 */
const sitesTable = (app, sites) =>
  dataTable(
    '網站',
    [{ label: '網站', cls: 'c-main' }, { label: '狀態' }, { label: '內容', cls: 'c-grow c-lo' }, { label: '最後修改', cls: 'c-num c-lo' }],
    sites.map((s) => {
      const content = h('span', { class: 'clip' });
      const last = h('span', {});
      getOverview(app, s)
        .then(({ collections, commits }) => {
          content.textContent = collections.filter((c) => c.count !== undefined).map((c) => `${s.collections.find((x) => x.id === c.id).label} ${c.count}`).join('　');
          if (commits[0]) last.replaceChildren(time(commits[0].date));
        })
        .catch((err) => (content.textContent = err.message));
      return { href: `${BASE}/${s.id}`, cells: [[h('a', { class: 'row-link', href: `${BASE}/${s.id}` }, siteName(s)), h('span', { class: 'cell-tag c-lo' }, s.name)], deployStatus(app, s), content, last] };
    }),
  );

const commitLog = (commits) =>
  commits.length
    ? h('ul', { class: 'log' }, commits.map((c) => h('li', {}, h('time', { datetime: c.date, title: fullTime(c.date) }, timeAgo(c.date)), h('span', { class: 'log-main' }, ext(c.url, commitTitle(c.title), 'row-link')))))
    : h('p', { class: 'empty' }, '最近沒有修改。');

export function overview(app) {
  const table = h('div', {}, h('p', { class: 'loading' }, '載入中…'));
  const log = h('div', {}, h('p', { class: 'loading' }, '載入中…'));
  (async () => {
    const sites = await getSites(app);
    table.replaceChildren(sitesTable(app, sites));
    const all = (await Promise.all(sites.map((s) => getOverview(app, s)))).flatMap((o) => o.commits);
    log.replaceChildren(commitLog(all.sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 8)));
  })().catch((err) => {
    if (table.querySelector('.loading')) table.replaceChildren(failText(err));
    log.replaceChildren(failText(err));
  });
  return [section('Websites', table, { cls: 'is-wide', action: { label: '全部', href: BASE } }), section('Recent changes', log)];
}

export async function attention(app) {
  const sites = await getSites(app);
  const out = [];
  for (const s of sites) {
    const { collections } = await getOverview(app, s);
    for (const c of collections) {
      const col = s.collections.find((x) => x.id === c.id);
      const href = `${BASE}/${s.id}/${c.id}`;
      if (c.broken) out.push({ level: 'is-bad', text: `${siteName(s)} 有 ${c.broken} 篇${col.label}格式有誤`, href, label: '查看' });
      if (c.drafts) out.push({ level: 'is-accent', text: `${siteName(s)} 有 ${c.drafts} 篇草稿還沒發布`, href, label: '查看' });
    }
  }
  // 這台電腦上改到一半、還沒儲存的內容
  for (const d of listDrafts()) {
    const [siteId, colId, slug] = d.key.split('/');
    const col = sites.find((s) => s.id === siteId)?.collections.find((c) => c.id === colId);
    if (!col) continue;
    const what = slug === 'new' ? '新文章' : slug ? `文章 ${slug}` : col.label;
    out.push({ level: 'is-warn', text: `「${what}」有改到一半、還沒儲存的內容（${shortTime(new Date(d.at).toISOString())}）`, href: `${BASE}/${d.key}`, label: '繼續編輯' });
  }
  return out;
}

export const commands = () =>
  (sitesCache ?? []).flatMap((s) => [
    ...s.collections.filter((c) => c.type === 'markdown-folder').map((c) => ({ label: '寫新文章', hint: siteName(s), icon: 'plus', keywords: 'new post blog', href: `${BASE}/${s.id}/${c.id}/new` })),
    ...s.collections.filter((c) => c.packGuide).map((c) => ({ label: `匯入${c.label} zip`, hint: siteName(s), icon: 'upload', keywords: 'import zip pack 提示詞 上傳 檔案', href: `${BASE}/${s.id}/${c.id}` })),
    ...s.collections.flatMap((c) => (c.judges ?? []).filter((j) => j.import).map((j) => ({ label: `匯入 ${j.name}`, hint: siteName(s), icon: 'upload', keywords: 'import activity 解題紀錄 腳本 匯出', href: `${BASE}/${s.id}/${c.id}` }))),
    { label: `打開 ${siteName(s)}`, icon: 'external', keywords: 'open website 網站', href: s.url },
  ]);

/** 搜尋：每一筆獎項、專案、文章 */
let searchCache = null;
export async function search(app) {
  if (searchCache && Date.now() - searchCache.at < 60_000) return searchCache.items;
  const sites = await getSites(app);
  let failed = false;
  const lists = await Promise.all(
    sites.flatMap((s) =>
      s.collections
        .filter((c) => c.type === 'yaml-list' || c.type === 'markdown-folder')
        .map(async (c) => {
          const res = await app.api('GET', collectionApi(s, c)).catch(() => void (failed = true));
          const rows = c.type === 'markdown-folder' ? (res?.entries ?? []).map((e) => ({ key: e.slug, data: e.data })) : (res?.items ?? []).map((data) => ({ key: itemKey(c, data), data }));
          return rows
            .filter((r) => r.key)
            .map(({ key, data }) => ({
              label: String(data[c.titleField] ?? key),
              hint: `${c.title}${data.date ? `　${String(data.date).replaceAll('-', '/')}` : ''}`,
              keywords: [key, c.label, data.summary, data.result, ...(Array.isArray(data.tags) ? data.tags : [])].filter(Boolean).join(' '),
              href: `${BASE}/${s.id}/${c.id}/${encodeURIComponent(key)}`,
            }));
        }),
    ),
  );
  const items = lists.flat();
  // 有一部分沒讀到：先給讀到的，不要記起來，下次打開搜尋再試一次
  if (failed) return Object.assign(items, { incomplete: true });
  searchCache = { at: Date.now(), items };
  return items;
}

// ---------------- 頁面 ----------------

const sitesPage = (el, app, sites) => {
  app.setCrumbs([{ label: 'Websites' }]);
  el.replaceChildren(h('div', { class: 'page' }, pageHead('Websites'), sitesTable(app, sites)));
};

async function sitePage(el, app, site, alive) {
  app.setCrumbs([{ label: 'Websites', href: BASE }, { label: siteName(site) }]);
  const cells = new Map();
  const log = h('div', {}, h('p', { class: 'loading' }, '載入中…'));
  const table = dataTable(
    '內容',
    [{ label: '內容', cls: 'c-main' }, { label: '筆數', cls: 'c-num' }, { label: '最新一筆', cls: 'c-grow c-lo' }, { label: '檔案', cls: 'c-lo mono' }],
    site.collections.map((c) => {
      const count = h('span', { class: 'mono' });
      const latest = h('span', { class: 'clip' });
      cells.set(c.id, { count, latest });
      const href = `${BASE}/${site.id}/${c.id}`;
      return { href, cells: [[h('a', { class: 'row-link', href }, c.title), h('span', { class: 'cell-tag' }, c.label)], count, latest, c.source] };
    }),
  );
  el.replaceChildren(
    h(
      'div',
      { class: 'page' },
      pageHead(siteName(site), { actions: [ext(site.repoUrl, 'GitHub', 'btn'), ext(site.url, '打開網站', 'btn')] }),
      facts([
        ['狀態', deployStatus(app, site)],
        ['Repo', h('span', { class: 'mono' }, site.repo)],
        ['分支', h('span', { class: 'mono' }, site.branch)],
      ]),
      section('Content', table),
      section('Recent changes', log),
    ),
  );
  try {
    const { collections, commits } = await getOverview(app, site);
    if (!alive()) return;
    for (const c of collections) {
      const cell = cells.get(c.id);
      if (!cell || c.count === undefined) continue;
      cell.count.textContent = String(c.count);
      cell.latest.textContent = c.latest;
    }
    log.replaceChildren(commitLog(commits));
  } catch (err) {
    if (!alive()) return;
    log.replaceChildren(failText(err));
  }
}

export async function mount(el, app, route, alive) {
  const sites = await getSites(app);
  if (!alive()) return;
  const [siteId, colId, slug] = route;
  if (!siteId) return sitesPage(el, app, sites);
  const site = sites.find((s) => s.id === siteId);
  if (!site) {
    app.setCrumbs([{ label: 'Websites', href: BASE }, { label: 'Not found' }]);
    return el.replaceChildren(app.notFound('找不到這個網站。', BASE, '回到 Websites'));
  }
  if (!colId) return sitePage(el, app, site, alive);
  const col = site.collections.find((c) => c.id === colId);
  const here = [{ label: 'Websites', href: BASE }, { label: siteName(site), href: `${BASE}/${site.id}` }];
  if (!col) {
    app.setCrumbs([...here, { label: 'Not found' }]);
    return el.replaceChildren(app.notFound('找不到這個內容類別。', `${BASE}/${site.id}`, `回到 ${siteName(site)}`));
  }

  const isPost = col.type === 'markdown-folder' && slug;
  const trail = [...here, { label: col.title, href: `${BASE}/${site.id}/${col.id}` }];
  app.setCrumbs(isPost ? [...trail, { label: slug === 'new' ? 'New post' : slug }] : trail);
  // 標題先出現，內容載入後接在下面
  const page = h('div', { class: 'page' }, pageHead(isPost ? (slug === 'new' ? 'New post' : 'Edit post') : col.title), h('p', { class: 'loading' }, '載入中…'));
  el.replaceChildren(page);

  if (col.type === 'yaml-list') return listEditor(page, app, site, col, alive, slug);
  if (col.type === 'yaml-object') return objectEditor(page, app, site, col, alive);
  if (col.type === 'solves') return solvesPage(page, app, site, col, alive);
  if (isPost) return postEditor(page, app, site, col, slug, alive, (title) => app.setCrumbs([...trail, { label: title }]));
  return postList(page, app, site, col, alive);
}
