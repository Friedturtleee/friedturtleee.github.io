// 解題紀錄：自動抓的只顯示狀況；要登入才看得到的 judge，在這裡複製匯出腳本、貼回結果
import { h, icon, ext, dataTable, section } from '../../ui.js';
import { BASE, collectionApi, failed, metaRow, startDeployWatch } from './shared.js';
import { ZONES, mergeExport, parseExport, withKnown } from './solves-data.js';

const slash = (day) => day.replaceAll('-', '/');

export async function solvesPage(page, app, site, col, alive) {
  const api = collectionApi(site, col);
  const head = page.querySelector('.page-head');
  const load = () => app.api('GET', api);
  let { judges } = await load();
  if (!alive()) return;

  if (col.updateWorkflow) head.querySelector('.actions').replaceChildren(ext(`${site.repoUrl}/actions/workflows/${col.updateWorkflow}`, '立即更新', 'btn'));
  head.append(h('p', { class: 'page-desc' }, col.description), ...metaRow(app, site, { source: col.source }));

  const table = h('div', {});
  const draw = () =>
    table.replaceChildren(
      dataTable(
        '各個 judge',
        [{ label: 'Judge', cls: 'c-main' }, { label: '帳號', cls: 'c-grow mono' }, { label: '題數', cls: 'c-num' }, { label: '最近一題', cls: 'c-num c-lo' }, { label: '更新', cls: 'c-lo' }],
        judges.map((j) => {
          const conf = col.judges.find((x) => x.id === j.id);
          return { cells: [conf.name, j.handle || '—', String(j.count), j.last ? slash(j.last) : '—', conf.import ? '自己匯入' : '自動'] };
        }),
      ),
    );
  draw();
  const reload = async () => {
    const fresh = await load().catch((err) => failed(app, err));
    if (!fresh || !page.isConnected) return;
    judges = fresh.judges;
    draw();
    for (const p of panels) p.update();
  };
  const panels = col.judges.filter((j) => j.import).map((conf) => importPanel(app, site, api, conf, () => judges.find((j) => j.id === conf.id), reload));
  const profile = site.collections.find((c) => c.type === 'yaml-object');
  page.replaceChildren(head, table, profile ? h('p', { class: 'note under-table' }, '帳號在 ', h('a', { class: 'link', href: `${BASE}/${site.id}/${profile.id}` }, profile.title), ' 修改。') : '', ...panels.map((p) => p.el));

  // 整頁都可以貼上或拖進來（輸入框裡除外）
  if (panels.length === 0) return;
  /** 結果裡有寫是哪個 judge 的，就交給那一區 */
  const receive = (text) => {
    let id = '';
    try {
      id = JSON.parse(text).judge;
    } catch {} // 看不懂的交給第一區，由它說明
    const target = panels.find((p) => p.id === id) ?? panels[0];
    target.read(text);
    target.el.scrollIntoView({ block: 'nearest' });
  };
  const onPaste = (e) => {
    if (!page.isConnected) return document.removeEventListener('paste', onPaste);
    if (e.target.closest?.('input, textarea')) return;
    const text = e.clipboardData?.getData('text') ?? '';
    if (text) receive(text);
  };
  document.addEventListener('paste', onPaste);
  page.addEventListener('dragover', (e) => [...e.dataTransfer.items].some((i) => i.kind === 'file') && e.preventDefault());
  page.addEventListener('drop', async (e) => {
    if (!e.dataTransfer.files.length) return;
    e.preventDefault();
    receive(await e.dataTransfer.files[0].text());
  });
}

function importPanel(app, site, api, conf, current, reload) {
  // 上次匯入時選的時區；沒有就用第一個
  const zoneKey = `import-zone:${conf.id}`;
  let zone = ZONES.find((z) => z.value === localStorage.getItem(zoneKey))?.value ?? ZONES[0].value;
  let result = null;
  let busy = false;

  const state = h('p', { class: 'note' });
  const copyBtn = h('button', { class: 'btn', type: 'button' }, icon('copy'), h('span', {}, '複製腳本'));
  const allBtn = h('button', { class: 'text-btn', type: 'button' }, '複製「全部重查」的腳本');
  const pasteBtn = h('button', { class: 'btn', type: 'button' }, icon('paste'), h('span', {}, '貼上結果'));
  const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, tabindex: '-1' });
  const fileBtn = h('button', { class: 'text-btn', type: 'button', onclick: () => file.click() }, `選擇 ${conf.id}.json`);
  const removeBtn = h('button', { class: 'text-btn is-danger', type: 'button' }, '移除');
  const preview = h('div', { class: 'import-preview', role: 'status' });

  /** 腳本先抓好：按下去才抓的話，有些瀏覽器會認為不是使用者操作，不給寫剪貼簿 */
  const script = fetch(conf.import.script, { cache: 'no-cache' }).then((r) => (r.ok ? r.text() : Promise.reject(new Error('讀不到腳本，請重新整理。'))));
  script.catch(() => {});
  const copyScript = async (btn, all) => {
    try {
      const known = all ? [] : Object.values(current().days).flat().map((s) => s[0]);
      await navigator.clipboard.writeText(withKnown(await script, known));
      const label = btn.querySelector('span') ?? btn;
      btn.dataset.label ??= label.textContent; // 連按兩次時，現在的字可能已經是「已複製」
      label.textContent = '已複製';
      app.announce('腳本已複製');
      setTimeout(() => (label.textContent = btn.dataset.label), 1600);
    } catch (err) {
      app.toast(err.name === 'NotAllowedError' ? '瀏覽器不讓網頁寫入剪貼簿，請在網址列允許後再試。' : err.message, 'error');
    }
  };
  copyBtn.addEventListener('click', () => copyScript(copyBtn, false));
  allBtn.addEventListener('click', () => copyScript(allBtn, true));

  const read = (text) => {
    if (busy) return;
    try {
      result = parseExport(text);
      if (result.judge && result.judge !== conf.id) throw new Error(`這不是 ${conf.name} 的結果，請貼到對應的那一區。`);
      mergeExport(result, {}, zone); // 時間看不懂時在這裡就會丟錯
      draw();
    } catch (err) {
      result = null;
      draw();
      app.toast(err.message, 'error');
    }
  };
  pasteBtn.addEventListener('click', async () => {
    try {
      read(await navigator.clipboard.readText());
    } catch {
      app.toast('瀏覽器不讓網頁讀剪貼簿。直接在這一頁按 Ctrl+V 就可以。', 'error');
    }
  });
  file.addEventListener('change', async () => {
    const f = file.files[0];
    file.value = '';
    if (f) read(await f.text());
  });

  const save = async (days) => {
    const now = current();
    busy = true;
    draw();
    try {
      const out = await app.api('PUT', `${api}/imports/${conf.id}`, { sha: now.sha, handle: result.handle || now.handle, days });
      try {
        localStorage.setItem(zoneKey, zone);
      } catch {} // 記不住也沒關係，已經匯入成功了
      if (!out.unchanged) {
        app.toast('已匯入，網站約 1–2 分鐘後更新。', 'ok');
        startDeployWatch(app, site, out.commit);
      } else app.toast('內容沒有變化。', 'info');
      result = null;
      await reload();
    } catch (err) {
      failed(app, err);
    }
    busy = false;
    draw();
  };

  const draw = () => {
    if (!result) return preview.replaceChildren();
    const now = current();
    const { days, total, added, lost, moved } = mergeExport(result, now.days, zone);
    const other = now.handle && result.handle && now.handle !== result.handle;
    const timed = result.solves.some((s) => s.time);
    const pick = h('select', { class: 'input' }, ZONES.map((z) => h('option', { value: z.value, selected: z.value === zone }, z.label)));
    pick.addEventListener('change', () => {
      zone = pick.value;
      draw();
      preview.querySelector('select')?.focus();
    });
    const shown = added.slice(0, 8);
    const nothing = added.length === 0 && lost.length === 0 && moved === 0;
    preview.replaceChildren(
      h('p', { class: 'import-sum' }, nothing ? `沒有新的題目（全部 ${total} 題）` : `多了 ${added.length} 題，全部 ${total} 題`, result.handle && h('span', { class: 'note mono' }, result.handle)),
      other ? h('p', { class: 'field-error' }, `帳號不一樣：原本是 ${now.handle}，這次是 ${result.handle}。`) : '',
      lost.length ? h('p', { class: 'field-error' }, `比原本少了 ${lost.length} 題，匯入後會從網站上消失：${lost.slice(0, 5).map((x) => x.solve[1]).join('、')}${lost.length > 5 ? '…' : ''}`) : '',
      moved ? h('p', { class: 'note' }, `有 ${moved} 題的日期會改變。`) : '',
      shown.length ? h('ul', { class: 'log' }, shown.map((x) => h('li', {}, h('time', { class: 'mono' }, slash(x.day)), h('span', { class: 'log-main' }, x.solve[1]))), added.length > shown.length && h('li', { class: 'note' }, `還有 ${added.length - shown.length} 題`)) : '',
      timed ? h('label', { class: 'field import-zone' }, h('span', { class: 'field-label' }, '網站上的時間是'), h('span', { class: 'select' }, pick, icon('chevron', 18)), h('span', { class: 'field-help' }, '找一題記得日期的對一下，差一天就換一個。')) : '',
      h(
        'div',
        { class: 'import-actions' },
        h('button', { class: 'btn is-primary', type: 'button', disabled: busy || nothing || total === 0, onclick: () => save(days) }, busy ? '匯入中…' : '匯入'),
        h('button', { class: 'text-btn is-quiet', type: 'button', disabled: busy, onclick: () => ((result = null), draw(), pasteBtn.focus()) }, '取消'),
      ),
    );
  };

  removeBtn.addEventListener('click', async () => {
    const now = current();
    if (!(await app.confirm(`確定要從網站移除 ${conf.name} 的 ${now.count} 題？之後可以再匯入一次。`, '移除'))) return;
    try {
      const out = await app.api('DELETE', `${api}/imports/${conf.id}`, { sha: now.sha });
      app.toast('已移除，網站約 1–2 分鐘後更新。', 'ok');
      startDeployWatch(app, site, out.commit);
      await reload();
    } catch (err) {
      failed(app, err);
    }
  });

  const update = () => {
    const now = current();
    state.textContent = now.count ? `已匯入 ${now.count} 題，最近一題是 ${slash(now.last)}。${conf.import.incremental ? '下次的腳本只會查新的題目。' : ''}` : `還沒有匯入。${conf.import.incremental ? '一題大約一秒，第一次會比較久。' : ''}`;
    removeBtn.hidden = !now.sha;
    allBtn.hidden = !now.count || !conf.import.incremental;
    draw();
  };
  const step = (...body) => h('li', {}, h('div', {}, body));
  const el = section(
    conf.name,
    h(
      'div',
      { class: 'import-box' },
      state,
      h(
        'ol',
        { class: 'steps' },
        step(copyBtn, allBtn),
        step(h('p', {}, '登入 ', ext(conf.import.page, new URL(conf.import.page).hostname), '，按 ', h('kbd', { class: 'key' }, 'F12'), ' 打開 Console，貼上後按 ', h('kbd', { class: 'key' }, 'Enter'), conf.import.incremental ? '。' : '，再輸入帳號。'), h('p', { class: 'field-help' }, 'Chrome 第一次會擋貼上，照提示輸入 allow pasting 再貼一次。')),
        step(pasteBtn, fileBtn, file),
      ),
      preview,
      h('div', { class: 'import-foot' }, removeBtn),
    ),
  );
  update();
  return { id: conf.id, el, update, read };
}
