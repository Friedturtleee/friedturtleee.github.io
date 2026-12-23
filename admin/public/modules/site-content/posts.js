// 文章：列表與編輯（檔名＝網址、欄位、Markdown 內文、並排預覽、插入圖片）
import { h, icon, ext, dataTable, status, renderMarkdown } from '../../ui.js';
import { draftStore } from '../../drafts.js';
import { renderMath } from '../../math.js';
import { ACCEPT, previewUrl, uploadImage } from '../../upload.js';
import { fieldsForm, autoGrow } from './form.js';
import { markdownTools } from './markdown.js';
import { BASE, collectionApi, draftNotice, failed, filterBox, metaRow, saveBar, startDeployWatch } from './shared.js';

export async function postList(page, app, site, col, alive) {
  const { entries, truncated, total } = await app.api('GET', collectionApi(site, col));
  if (!alive()) return;
  const base = `${BASE}/${site.id}/${col.id}`;
  const headBox = page.querySelector('.page-head');
  headBox.querySelector('.actions').replaceChildren(h('a', { class: 'btn is-primary', href: `${base}/new` }, icon('plus'), h('span', {}, '寫新文章')));
  headBox.append(...metaRow(app, site, { source: col.source }));
  if (entries.length === 0) {
    page.replaceChildren(headBox, h('div', { class: 'empty' }, h('p', {}, '還沒有文章。寫好後勾選「草稿」可以先存起來，不會出現在網站上。')));
    return;
  }
  const tagsOf = (e) => (Array.isArray(e.data.tags) ? e.data.tags.map(String) : []);
  const table = dataTable(
    '文章清單',
    [
      { label: '日期', cls: 'c-date mono' },
      { label: '標題', cls: 'c-grow' },
      { label: '標籤', cls: 'c-lo mono' },
      { label: '網址', cls: 'c-lo mono' },
      { label: '狀態', cls: 'c-state' },
    ],
    entries.map((e) => {
      const href = `${base}/${encodeURIComponent(e.slug)}`;
      const title = String(e.data[col.titleField] ?? e.slug);
      const draft = e.data.draft === true;
      return {
        href,
        data: { state: e.broken ? 'broken' : draft ? 'draft' : 'live', search: [e.slug, title, e.data.summary, ...tagsOf(e).map((t) => `#${t}`)].join(' ').toLowerCase() },
        cells: [
          String(e.data.date ?? '').replaceAll('-', '/'),
          [h('a', { class: 'row-link', href }, title), e.data.summary && h('span', { class: 'cell-sub clip' }, String(e.data.summary))],
          tagsOf(e).join('、'),
          e.slug,
          e.broken ? status('is-bad', '格式有誤') : draft ? status('', '草稿') : status('is-ok', '已發布'),
        ],
      };
    }),
  );
  page.replaceChildren(headBox, ...postFilter(table), table, ...(truncated ? [h('p', { class: 'note' }, `只列出 ${entries.length} 篇，共 ${total} 篇。`)] : []));
  app.enter(table);
}

/** 狀態（全部／已發布／草稿）與搜尋 */
function postFilter(table) {
  const rows = [...table.querySelectorAll('tbody tr')];
  const n = (s) => rows.filter((r) => r.dataset.state === s).length;
  const none = h('p', { class: 'empty', role: 'status', hidden: true }, '沒有符合的文章。');
  let which = 'all';
  let match = () => true;
  const apply = () => {
    let shown = 0;
    for (const r of rows) {
      const ok = (which === 'all' || r.dataset.state === which) && match(r.dataset.search);
      r.hidden = !ok;
      if (ok) shown++;
    }
    none.hidden = shown > 0;
    table.hidden = shown === 0;
    seg.querySelectorAll('.seg-btn').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.which === which)));
  };
  const seg = h(
    'div',
    { class: 'seg', role: 'group', 'aria-label': '顯示哪些文章' },
    [
      ['all', `全部 ${rows.length}`],
      ['live', `已發布 ${n('live')}`],
      ['draft', `草稿 ${n('draft')}`],
    ].map(([id, text]) => h('button', { class: 'seg-btn', type: 'button', dataset: { which: id }, onclick: () => ((which = id), apply()) }, text)),
  );
  const filter = filterBox('搜尋標題、摘要、#標籤', (fn) => {
    match = fn;
    apply();
  });
  filter.el.hidden = rows.length < 6;
  apply();
  return [h('div', { class: 'toolbar' }, seg, filter.el), none];
}

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MODE_KEY = 'editor-mode';
const readMode = () => {
  try {
    return localStorage.getItem(MODE_KEY);
  } catch {
    return null;
  }
};

/** 和網站 src/lib/blog.ts 的 readingMinutes 同樣的算法：中文每分鐘 400 字、英文每分鐘 200 字 */
const readingMinutes = (md) => {
  const text = md.replace(/```[\s\S]*?```/g, ' ');
  const cjk = (text.match(/[\u3400-\u9fff]/g) ?? []).length;
  const words = (text.replace(/[\u3400-\u9fff]/g, ' ').match(/[A-Za-z0-9]+/g) ?? []).length;
  return { count: cjk + words, minutes: Math.max(1, Math.round(cjk / 400 + words / 200)) };
};

/** setTitle(文字)：更新頂列顯示的文章標題 */
export async function postEditor(page, app, site, col, slugParam, alive, setTitle) {
  // 新文章建立成功後會在同一個畫面變成「編輯那篇文章」，所以這兩個會變（見 becomeExisting）
  let isNew = slugParam === 'new';
  let postSlug = isNew ? '' : slugParam;
  const api = collectionApi(site, col);
  let sha = null;
  let data = {};
  let body = '';
  if (!isNew) {
    ({ sha, data, body } = await app.api('GET', `${api}/entries/${encodeURIComponent(postSlug)}`));
    if (!alive()) return;
  } else {
    for (const f of col.fields) if (f.default !== undefined) data[f.key] = f.default;
    data.date = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Taipei' });
  }
  const original = { data, body };

  const titleOf = (d) => String(d[col.titleField] ?? '').trim() || (isNew ? 'New post' : postSlug);
  const syncTitle = (d) => page.isConnected && setTitle(titleOf(d));
  syncTitle(data);

  // ---------- 欄位 ----------
  let form = null;
  /** 有改過的欄位；沒動過的照原樣送回去 */
  let edits = {};
  const values = () => ({ ...data, ...edits });
  // 標題和內文在左邊，其他欄位放右邊的設定欄
  const titleBox = h('div', { class: 'post-title-field' });
  const formBox = h('div', {});
  const slugInput = h('input', {
    class: 'input mono',
    id: 'post-slug',
    type: 'text',
    value: postSlug,
    readonly: !isNew,
    placeholder: 'my-first-post',
    spellcheck: 'false',
    autocapitalize: 'off',
    'aria-describedby': 'post-slug-help post-slug-err',
  });
  const slugErr = h('p', { class: 'field-error', id: 'post-slug-err' });
  const slugPath = (s) => (col.publicUrl ? new URL(col.publicUrl.replace('{slug}', 'SLUG')).pathname.replace('SLUG', s) : `${col.source}${s}.md`);
  const slugReq = h('span', { class: 'req', 'aria-hidden': 'true' }, ' *');
  const slugHelp = h('p', { class: 'field-help', id: 'post-slug-help' }, isNew ? `網址會是 ${slugPath('檔名')}，建立後不能改` : '建立後不能改');
  const slugField = h(
    'div',
    { class: 'field' },
    h('div', { class: 'field-head' }, h('label', { class: 'field-label', for: 'post-slug' }, '檔名（網址）', isNew && slugReq)),
    slugInput,
    slugHelp,
    slugErr,
  );

  // ---------- 內文 ----------
  const bodyInput = h('textarea', { class: 'input textarea editor mono', id: 'post-body', rows: 16, value: body, spellcheck: 'false', placeholder: '開始寫內文…', 'aria-describedby': 'post-body-help' });
  const preview = h('div', { class: 'prose', id: 'post-preview', role: 'region', 'aria-label': '內文預覽', tabindex: '-1' });
  const stats = h('span', { class: 'note' });
  let previewTimer = 0;
  const renderPreview = () => {
    const md = bodyInput.value;
    const doc = md.trim() ? renderMarkdown(md, { headingOffset: 0, image: (src) => previewUrl(src, site) }) : h('p', { class: 'note' }, '還沒有內文。');
    renderMath(doc);
    preview.replaceChildren(doc);
  };
  const syncStats = () => {
    const { count, minutes } = readingMinutes(bodyInput.value);
    stats.textContent = `${count.toLocaleString()} 字，約 ${minutes} 分鐘`;
  };

  const snapshot = () => ({ sha, slug: slugInput.value, data: values(), body: bodyInput.value });
  let draft = draftStore(`${site.id}/${col.id}/${isNew ? 'new' : postSlug}`);
  const bar = saveBar(app, site, {
    label: isNew ? '建立文章' : '儲存',
    draft,
    snapshot,
    reload: () => {
      if (!offering) draft.clear(); // 還沒回答要不要接回來的草稿不能刪，重新載入後再問一次
      app.setDirty(false);
      app.navigate(location.hash);
      return true;
    },
    onSave: async (message) => {
      form.clearErrors();
      slugErr.textContent = '';
      slugInput.removeAttribute('aria-invalid');
      const slug = slugInput.value.trim();
      if (!SLUG.test(slug) || slug.length > 80 || (isNew && slug === 'new')) {
        slugErr.textContent = slug === 'new' ? '「new」是保留字，請換一個' : slug ? '檔名只能用小寫英文、數字和 -，例如 my-first-post' : '請填檔名，例如 my-first-post';
        slugInput.setAttribute('aria-invalid', 'true');
        slugInput.focus();
        app.toast('有欄位需要修正。', 'error');
        return null;
      }
      slugInput.readOnly = true; // 建立途中不能改檔名，不然和 GitHub 上的檔案對不起來
      const sent = { data: values(), body: bodyInput.value };
      try {
        const res = await app.api('PUT', `${api}/entries/${encodeURIComponent(slug)}`, { sha, ...sent, message });
        sha = res.sha;
        created = sent;
        return res;
      } catch (err) {
        slugInput.readOnly = !isNew;
        failed(app, err, form);
        return null;
      }
    },
    onSaved: () => isNew && becomeExisting(created),
  });
  /** 建立文章時送出的內容 */
  let created = null;
  /** 正在問要不要接回同名文章以前的草稿（見 becomeExisting） */
  let offering = false;

  /**
   * 新文章建立好了：同一個畫面接著編輯那篇文章，不重新載入。
   * 重新載入會打斷正在打的字；存檔途中打的字也會被當成「還沒儲存就要離開」而丟掉
   */
  const becomeExisting = (sent) => {
    draft.clear(); // 「新文章」的草稿用不到了
    isNew = false;
    postSlug = slugInput.value.trim();
    slugInput.value = postSlug;
    slugReq.remove();
    slugHelp.textContent = '建立後不能改';
    draft = draftStore(`${site.id}/${col.id}/${postSlug}`);
    const keep = () => {
      offering = false;
      if (app.dirty) draft.write(snapshot);
      else draft.clear();
      bar.rebind({ label: '儲存', draft });
    };
    // 同名的文章以前留下來、還沒儲存的內容（例如檔案後來在別處刪掉了）：先問要不要接回來，選之前不寫也不刪
    const left = draft.load();
    const offer = left && (left.body !== sent.body || JSON.stringify(left.data) !== JSON.stringify(sent.data));
    offering = Boolean(offer);
    if (offer) bar.rebind({ label: '儲存', draft: null });
    else keep();
    app.replaceHash(`${BASE}/${site.id}/${col.id}/${encodeURIComponent(postSlug)}`);
    headBox.querySelector('.page-title').textContent = 'Edit post';
    existingHead();
    if (offer) {
      const notice = offerDraft(left, true, {
        onRestore: () => {
          offering = false;
          bar.rebind({ label: '儲存', draft });
          setAll(left);
        },
        onDrop: keep,
      });
      // 剛按完儲存，人可能在頁面下方：編輯區會變灰，要看得到為什麼。
      // 焦點放在說明上、不能放在按鈕上：可能還在打字，下一個空白或 Enter 會直接按下去
      notice.scrollIntoView({ block: 'center' });
      notice.focus({ preventScroll: true });
    }
    syncTitle(values());
  };

  const setForm = (d) => {
    edits = {};
    form = fieldsForm({ app, site, col }, col.fields, d, (f, { value, changed }) => {
      if (!changed) return;
      edits[f.key] = value;
      if (f.key === col.titleField) syncTitle(values());
      bar.markDirty();
    });
    titleBox.replaceChildren(form.field(col.titleField));
    form.el.prepend(slugField);
    formBox.replaceChildren(form.el);
  };
  setForm(data);
  slugInput.addEventListener('input', () => bar.markDirty());
  const fitBody = autoGrow(bodyInput);
  const bodyChanged = () => {
    bar.markDirty();
    syncStats();
    if (!preview.hidden) {
      clearTimeout(previewTimer);
      previewTimer = setTimeout(renderPreview, 160);
    }
  };
  bodyInput.addEventListener('input', bodyChanged);

  const tools = markdownTools(bodyInput);

  /**
   * 在內文的游標處插入文字。焦點在內文時用 insertText 指令，Ctrl+Z 才能復原。
   * 有選取文字時插在選取範圍的後面，不能取代掉：圖片上傳要幾秒，使用者可能剛好選了一段要複製
   */
  const insert = (text) => {
    const at = bodyInput.selectionEnd;
    const focused = document.activeElement === bodyInput;
    if (focused) bodyInput.setSelectionRange(at, at);
    // insertText 會插在「目前焦點」的欄位，所以焦點一定要在內文才能用
    if (!focused || !document.execCommand('insertText', false, text)) {
      bodyInput.setRangeText(text, at, at, 'end');
      bodyInput.dispatchEvent(new Event('input'));
    }
  };

  // ---------- 插入圖片：按鈕、貼上、拖進來 ----------
  const file = h('input', { type: 'file', accept: ACCEPT, hidden: true, tabindex: '-1' });
  const imgBtn = h('button', { class: 'text-btn', type: 'button', onclick: () => file.click() }, '插入圖片');
  const addImage = async (blob) => {
    if (!blob || imgBtn.disabled) return;
    if (bodyInput.hidden) setMode('edit');
    imgBtn.disabled = true;
    imgBtn.textContent = '上傳中…';
    try {
      const url = await uploadImage(app, site, col, blob);
      if (!bodyInput.isConnected) return app.toast('圖片已上傳，但你已經離開那篇文章，所以沒有插入。', 'info');
      // 上傳期間使用者可能正在改別的欄位，不要搶走焦點
      const busy = document.activeElement?.closest('.input') && document.activeElement !== bodyInput;
      if (!busy && !bodyInput.hidden) bodyInput.focus({ preventScroll: true });
      const alt = (blob.name ?? '').replace(/\.[^.]+$/, '').replace(/[[\]]/g, '');
      insert(`![${/^image$/i.test(alt) ? '' : alt}](${url})`);
    } catch (err) {
      failed(app, err);
    }
    imgBtn.disabled = false;
    imgBtn.textContent = '插入圖片';
  };
  file.addEventListener('change', () => {
    addImage(file.files[0]);
    file.value = '';
  });
  const imageIn = (dt) => [...(dt?.files ?? [])].find((f) => f.type.startsWith('image/'));
  if (col.uploads) {
    bodyInput.addEventListener('paste', (e) => {
      const f = imageIn(e.clipboardData);
      // 從 Word、網頁複製的內容常同時帶一張圖：有文字就照一般貼上，不要把圖片傳到公開的 repo
      if (!f || e.clipboardData.getData('text/plain')) return;
      e.preventDefault();
      addImage(f);
    });
    bodyInput.addEventListener('drop', (e) => {
      const f = imageIn(e.dataTransfer);
      if (!f) return;
      e.preventDefault();
      addImage(f);
    });
  }

  // ---------- 編輯／並排／預覽 ----------
  const panes = h('div', { class: 'panes' }, bodyInput, preview);
  const modes = { edit: '編輯', split: '並排', preview: '預覽' };
  const seg = h(
    'div',
    { class: 'seg', role: 'group', 'aria-label': '內文顯示方式' },
    Object.entries(modes).map(([m, text]) => h('button', { class: `seg-btn seg-${m}`, type: 'button', dataset: { mode: m }, onclick: () => setMode(m, true) }, text)),
  );
  const setMode = (mode, remember = false) => {
    panes.dataset.mode = mode;
    layout.dataset.mode = mode;
    seg.querySelectorAll('.seg-btn').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
    bodyInput.hidden = mode === 'preview';
    tools.hidden = mode === 'preview';
    preview.hidden = mode === 'edit';
    if (!preview.hidden) renderPreview();
    fitBody();
    if (!remember) return;
    try {
      localStorage.setItem(MODE_KEY, mode);
    } catch {}
  };

  const del = async () => {
    if (!(await app.confirm(`確定要刪除「${titleOf(values())}」？檔案會直接從 GitHub 刪除，之後只能從 git 紀錄找回。`, '刪除'))) return;
    try {
      const { commit } = await app.api('DELETE', `${api}/entries/${encodeURIComponent(postSlug)}`, { sha, message: bar.message });
      draft.clear();
      app.toast('已刪除。', 'ok');
      startDeployWatch(app, site, commit);
      const list = `${BASE}/${site.id}/${col.id}`;
      // 等待途中已經換到別頁：只告知結果，不要動到那一頁沒存的變更，也不要把人帶走
      if (!page.isConnected) {
        if (location.hash === list && !app.dirty) app.navigate(list); // 剛好在文章清單：重新整理，剛刪的那篇才會消失
        return;
      }
      app.setDirty(false);
      app.navigate(list);
    } catch (err) {
      failed(app, err);
    }
  };

  const setAll = (d) => {
    data = { ...d.data };
    if (isNew && d.slug !== undefined) slugInput.value = d.slug;
    bodyInput.value = d.body;
    setForm(data);
    syncTitle(data);
    syncStats();
    if (!preview.hidden) renderPreview();
    fitBody();
    bar.markDirty();
  };
  const saved = draft.load();
  const differs = saved && (saved.body !== original.body || JSON.stringify(saved.data) !== JSON.stringify(original.data) || (isNew && saved.slug));
  if (saved && !differs) draft.clear();

  const headBox = page.querySelector('.page-head');
  /** 已經存在的文章才有的：在網站上看、刪除、部署狀態、歷史版本 */
  const existingHead = () => {
    headBox.querySelector('.actions').replaceChildren(
      ...[col.publicUrl && values().draft !== true && ext(col.publicUrl.replace('{slug}', postSlug), '在網站上看', 'btn'), h('button', { class: 'btn is-danger', type: 'button', onclick: del }, icon('trash'), '刪除')].filter(Boolean),
    );
    headBox.append(...metaRow(app, site, { source: `${col.source}${postSlug}.md`, historyPath: `${api}/entries/${encodeURIComponent(postSlug)}/history`, onLoad: setAll }));
  };
  if (!isNew) existingHead();
  const layout = h(
    'div',
    { class: 'post-layout' },
    titleBox,
    h('div', { class: 'post-side', role: 'group', 'aria-label': '文章設定' }, formBox),
    h(
      'section',
      { class: 'field body-field' },
      h('div', { class: 'body-head' }, h('label', { class: 'field-label', for: 'post-body' }, '內文'), h('div', { class: 'body-tools' }, col.uploads && imgBtn, file, seg)),
      h('div', { class: 'md-bar' }, tools, stats),
      panes,
      h('p', { class: 'field-help', id: 'post-body-help' }, `Markdown；公式寫 $O(n)$，自己一段的 $$…$$ 會置中，金額的錢字號寫成 \\$。圖片可以直接貼上或拖進來，會立刻上傳到公開的 GitHub repo。選了文字再貼上網址會變成連結。在程式碼和清單裡按 Tab 是縮排，先按 Esc 再按 Tab 可以離開編輯區。`),
    ),
  );
  page.replaceChildren(headBox, layout);
  /** 問要不要接回沒存完的內容，選之前編輯區是鎖住的 */
  const offerDraft = (saved, stale, actions) => {
    const lock = [layout, headBox.querySelector('.page-meta')].filter(Boolean);
    const notice = draftNotice(app, saved, stale, { lock, ...actions });
    headBox.after(notice);
    return notice;
  };
  if (differs) offerDraft(saved, saved.sha !== sha, { onRestore: () => setAll(saved), onDrop: draft.clear });
  syncStats();
  const mode = readMode();
  setMode(mode in modes && (mode !== 'split' || innerWidth > 900) ? mode : 'edit');
  app.enter(page);
  // 新文章直接從標題開始打字（手機上不自動跳出鍵盤）
  if (isNew && !differs && matchMedia('(hover: hover)').matches) requestAnimationFrame(() => form.control(col.titleField)?.focus());
}
