// System 介面：GitHub token、登入設定、這台電腦的草稿
// 路由：#/m/system
import { h, ext, facts, fullTime, pageHead, section, status, timeAgo } from '../ui.js';
import { clearAllDrafts, listDrafts } from '../drafts.js';

const ROOT = '#/m/system';
const TOKENS = 'https://github.com/settings/personal-access-tokens';
const LOGS = 'https://dash.cloudflare.com/?to=/:account/workers-and-pages';
/** token 剩幾天開始提醒 */
const WARN_DAYS = 21;
const DAY = 86_400_000;

const fetchStatus = (app) => app.api('GET', '/m/system/status');
const daysLeft = (iso) => Math.floor((Date.parse(iso) - Date.now()) / DAY);

const expiry = (iso) => {
  if (!iso) return '沒有到期日，或 GitHub 沒有提供';
  const d = daysLeft(iso);
  return status(d < 0 ? 'is-bad' : d <= WARN_DAYS ? 'is-warn' : 'is-ok', `${fullTime(iso)}（${d < 0 ? '已過期' : d === 0 ? '不到一天' : `剩 ${d} 天`}）`);
};

export async function mount(el, app, route) {
  if (route.length) {
    app.setCrumbs([{ label: 'System', href: ROOT }, { label: 'Not found' }]);
    return el.replaceChildren(app.notFound('找不到這個頁面。', ROOT, '回到 System'));
  }
  app.setCrumbs([{ label: 'System' }]);
  const box = h('div', {}, h('p', { class: 'loading' }, '檢查中…'));
  el.replaceChildren(h('div', { class: 'page' }, pageHead('System'), box));
  const s = await fetchStatus(app);
  if (!box.isConnected) return;
  const g = s.github;
  const drafts = h('div', {});
  const drawDrafts = () => {
    const n = listDrafts().length;
    drafts.replaceChildren(
      n === 0
        ? h('p', { class: 'note' }, '沒有。')
        : h(
            'div',
            { class: 'actions' },
            h('span', {}, `${n} 份`),
            h(
              'button',
              {
                class: 'text-btn is-danger',
                type: 'button',
                onclick: async () => {
                  if (!(await app.confirm(`確定要刪除這台電腦上的 ${n} 份草稿？刪掉就找不回來了。`, '刪除'))) return;
                  clearAllDrafts();
                  drawDrafts();
                },
              },
              '全部刪除',
            ),
          ),
    );
  };
  drawDrafts();
  box.replaceChildren(
    section(
      'GitHub',
      facts([
        ['連線', g.ok ? status('is-ok', '正常') : status('is-bad', g.error)],
        ['Token 到期', g.ok ? expiry(g.expiresAt) : '－'],
        g.ok && g.rate && ['API 剩餘次數', h('span', { class: 'mono' }, `${g.rate.remaining.toLocaleString()} / ${g.rate.limit.toLocaleString()}`)],
        ['管理', ext(TOKENS, 'GitHub token', 'link')],
      ]),
    ),
    section(
      'Login',
      facts([
        ['目前帳號', app.session.dev ? `${app.session.email}（本機開發）` : app.session.email],
        ['這次登入', app.session.expiresAt ? `${fullTime(app.session.expiresAt)} 到期（${timeAgo(app.session.expiresAt)}）` : '沒有期限'],
        ['允許的帳號', s.login.allowed.join('、') || '沒有設定'],
        ['後台網址', h('span', { class: 'mono' }, s.login.origin)],
        ['登入紀錄', ext(LOGS, 'Cloudflare → friedturtleee-admin → Logs', 'link')],
      ]),
    ),
    section('Secrets', facts(Object.entries(s.secrets).map(([k, ok]) => [h('span', { class: 'mono' }, k), ok ? status('is-ok', '已設定') : status('is-bad', '沒有設定')]))),
    section('Drafts', facts([['這台電腦沒存完的草稿', drafts]])),
  );
  app.enter(box);
}

export async function attention(app) {
  const { github: g } = await fetchStatus(app);
  if (!g.ok) return [{ level: 'is-bad', text: g.error, href: ROOT, label: '查看' }];
  if (!g.expiresAt || daysLeft(g.expiresAt) > WARN_DAYS) return [];
  const d = daysLeft(g.expiresAt);
  return [{ level: d < 4 ? 'is-bad' : 'is-warn', text: d < 0 ? 'GitHub token 已過期，後台無法儲存' : `GitHub token ${d === 0 ? '今天' : `再 ${d} 天`}到期，之後後台就不能儲存`, href: TOKENS, label: '更換 token' }];
}
