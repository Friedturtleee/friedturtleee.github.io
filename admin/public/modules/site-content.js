// 「網站內容」介面
// 路由：#/m/site-content                     → 網站清單
//       #/m/site-content/<site>              → 第一個內容類別
//       #/m/site-content/<site>/<col>        → 編輯清單／物件／文章列表
//       #/m/site-content/<site>/<col>/<slug> → 編輯文章（new＝新文章）
import { h, ext, icon, shortTime, bigTitle, commitTitle } from '../ui.js';
import { BASE, deployStatus } from './site-content/shared.js';
import { listEditor, objectEditor } from './site-content/list.js';
import { postList, postEditor } from './site-content/posts.js';

let sitesCache = null;
const getSites = async (app) => (sitesCache ??= (await app.api('GET', '/m/site-content/sites')).sites);

const siteName = (site) => site.url.replace(/^https?:\/\//, '');
const siteNav = (site, current, exact) => ({
  crumb: { label: siteName(site), href: `${BASE}/${site.id}` },
  links: site.collections.map((c) => ({ id: c.id, label: c.title, href: `${BASE}/${site.id}/${c.id}` })),
  current,
  exact,
});
const sitesNav = (sites) => ({ links: sites.map((s) => ({ id: s.id, label: siteName(s), href: `${BASE}/${s.id}` })) });

/** 總覽頁的導覽列：只有一個網站時直接列出它的內容類別 */
export async function homeNav(app) {
  const sites = await getSites(app);
  return sites.length === 1 ? { links: siteNav(sites[0]).links } : sitesNav(sites);
}

/** 總覽頁：每個網站的內容類別（筆數、最新一筆）、部署狀態、最近的修改 */
export function overview(app) {
  const box = h('div', { class: 'overview' }, h('p', { class: 'loading' }, '載入中…'));
  (async () => {
    const sites = await getSites(app);
    if (!box.isConnected) return;
    box.replaceChildren(
      ...sites.map((site) => {
        const lines = new Map();
        const list = h(
          'ul',
          { class: 'col-links' },
          site.collections.map((c) => {
            const latest = h('span', { class: 'col-latest' });
            const count = h('span', { class: 'col-count mono' });
            lines.set(c.id, { latest, count });
            return h('li', {}, h('a', { class: 'col-link', href: `${BASE}/${site.id}/${c.id}` }, h('span', { class: 'col-name' }, c.title), latest, count));
          }),
        );
        const activity = h('ol', { class: 'activity' });
        const activityBox = h('section', { class: 'section', hidden: true }, bigTitle(['Recent'], { tag: 'h2', size: 'sm' }), activity);
        const el = h(
          'div',
          {},
          h(
            'section',
            { class: 'section' },
            h('div', { class: 'site-head' }, bigTitle([siteName(site)], { tag: 'h2', size: 'sm' }), h('div', { class: 'actions' }, ext(site.url, '網站', 'pill-btn'), ext(site.repoUrl, 'GitHub', 'pill-btn'))),
            deployStatus(app, site),
            list,
          ),
          activityBox,
        );
        fill(app, site, lines, activity, activityBox);
        return el;
      }),
    );
    app.enter(box);
  })().catch((err) => box.isConnected && box.replaceChildren(h('p', { class: 'empty', role: 'alert' }, err.message)));
  return box;
}

async function fill(app, site, lines, activity, activityBox) {
  try {
    const { collections, commits } = await app.api('GET', `/m/site-content/sites/${site.id}/overview`);
    for (const c of collections) {
      const line = lines.get(c.id);
      if (!line || c.count === undefined) continue;
      line.count.textContent = String(c.count);
      line.count.append(h('span', { class: 'sr-only' }, ' 筆'));
      line.latest.textContent = c.latest;
    }
    activity.replaceChildren(
      ...commits.map((c) =>
        h('li', {}, h('a', { class: 'activity-item', href: c.url, target: '_blank', rel: 'noopener noreferrer' }, h('time', { class: 'mono', datetime: c.date }, shortTime(c.date)), h('span', { class: 'activity-title' }, commitTitle(c.title), icon('external', 12)))),
      ),
    );
    activityBox.hidden = commits.length === 0;
    app.enter(activity);
  } catch (err) {
    app.toast(err.message, 'error', err.status === 401 ? { label: '重新登入', onclick: app.relogin } : undefined);
  }
}

const notFound = (app, el, text, href, label) => {
  app.setNav();
  el.replaceChildren(h('div', { class: 'page-head' }, bigTitle(['Not found'])), h('div', { class: 'empty' }, h('p', {}, text), h('p', {}, h('a', { class: 'text-link', href }, h('span', {}, `回到${label}`)))));
};

export async function mount(el, app, route, alive) {
  const sites = await getSites(app);
  if (!alive()) return;
  const [siteId, colId, slug] = route;

  if (!siteId) {
    if (sites.length === 1) return app.navigate(`${BASE}/${sites[0].id}`);
    app.setNav(sitesNav(sites));
    el.replaceChildren(h('div', { class: 'page-head' }, bigTitle(['Sites'])), overview(app));
    return;
  }
  const site = sites.find((s) => s.id === siteId);
  if (!site) return notFound(app, el, '找不到這個網站。', '#/', '總覽');
  if (!colId) return app.navigate(`${BASE}/${site.id}/${site.collections[0].id}`);
  const col = site.collections.find((c) => c.id === colId);
  if (!col) return notFound(app, el, '找不到這個內容類別。', `${BASE}/${site.id}`, siteName(site));

  app.setNav(siteNav(site, col.id, !slug));
  // 標題先出現，內容載入後接在下面
  const page = h('div', { class: 'page' });
  if (!slug) page.append(h('div', { class: 'page-head' }, h('div', { class: 'page-head-row' }, pageTitle(col.title), h('div', { class: 'actions' }))));
  page.append(h('p', { class: 'loading' }, '載入中…'));
  el.replaceChildren(page);

  if (col.type === 'yaml-list') return listEditor(page, app, site, col, alive);
  if (col.type === 'yaml-object') return objectEditor(page, app, site, col, alive);
  if (slug) return postEditor(page, app, site, col, slug, alive);
  return postList(page, app, site, col, alive);
}

const pageTitle = (text) => {
  const t = bigTitle([text]);
  t.dataset.parallax = '';
  return t;
};
