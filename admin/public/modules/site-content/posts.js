// 文章：列表與編輯（檔名＝網址、欄位、Markdown 內文、並排預覽、插入圖片）
import { h, icon, ext, bigTitle, renderMarkdown } from '../../ui.js';
import { draftStore } from '../../drafts.js';
import { renderMath } from '../../math.js';
import { ACCEPT, previewUrl, uploadImage } from '../../upload.js';
import { fieldsForm, autoGrow } from './form.js';
import { markdownTools } from './markdown.js';
import { BASE, collectionApi, draftNotice, failed, metaRow, saveBar, startDeployWatch } from './shared.js';

export async function postList(page, app, site, col, alive) {
  const { entries, truncated, total } = await app.api('GET', collectionApi(site, col));
  if (!alive()) return;
  const newHref = `${BASE}/${site.id}/${col.id}/new`;
  const headBox = page.querySelector('.page-head');
  headBox.querySelector('.actions').replaceChildren(h('a', { class: 'pill-btn', href: newHref, 'data-magnetic': '' }, icon('plus'), h('span', {}, '新文章')));
  headBox.append(h('p', { class: 'lead' }, col.description), ...metaRow(app, site, { source: col.source }));
  const list = h(
    'ol',
    { class: 'posts', 'aria-label': '文章清單' },
    entries.map((e) =>
      h(
        'li',
        { dataset: { draft: String(e.data.draft === true), search: [e.slug, e.data[col.titleField], e.data.summary, ...(Array.isArray(e.data.tags) ? e.data.tags.map((t) => `#${t}`) : [])].join(' ').toLowerCase() } },
        h(
          'a',
          { class: 'post', href: `${BASE}/${site.id}/${col.id}/${encodeURIComponent(e.slug)}` },
          h('time', { class: 'post-date mono' }, String(e.data.date ?? '').replaceAll('-', '/')),
          h(
            'div',
            { class: 'post-main' },
            h('h2', { class: 'post-title' }, String(e.data[col.titleField] ?? e.slug), e.data.draft === true && h('span', { class: 'item-flag' }, '草稿'), e.broken && h('span', { class: 'item-flag is-bad' }, '格式有誤')),
            e.data.summary && h('p', { class: 'post-summary' }, String(e.data.summary)),
            h('p', { class: 'post-meta mono' }, h('span', {}, `/${e.slug}/`), (Array.isArray(e.data.tags) ? e.data.tags : []).map((t) => h('span', {}, `#${t}`))),
          ),
        ),
      ),
    ),
  );
  page.replaceChildren(
    headBox,
    ...(entries.length === 0 ? [h('div', { class: 'empty' }, h('p', {}, '還沒有文章。寫好後勾選「草稿」可以先存起來，不會出現在網站上。'))] : [...postFilter(entries, list), list]),
    ...(truncated ? [h('p', { class: 'note' }, `只列出 ${entries.length} 篇，共 ${total} 篇。`)] : []),
  );
  app.enter(list);
}

/** 文章多的時候才需要搜尋；有草稿時可以只看草稿 */
function postFilter(entries, list) {
  const drafts = entries.filter((e) => e.data.draft === true).length;
  const mixed = drafts > 0 && drafts < entries.length;
  const many = entries.length > 5;
  if (!mixed && !many) return [];
  const none = h('p', { class: 'note', role: 'status' });
  const input = h('input', { class: 'input', type: 'search', placeholder: '搜尋標題、摘要、#標籤', 'aria-label': '搜尋文章', autocomplete: 'off', spellcheck: 'false' });
  let which = 'all';
  const apply = () => {
    const terms = input.value.toLowerCase().split(/\s+/).filter(Boolean);
    let shown = 0;
    for (const li of list.children) {
      const ok = (which === 'all' || li.dataset.draft === String(which === 'draft')) && terms.every((t) => li.dataset.search.includes(t));
      li.hidden = !ok;
      if (ok) shown++;
    }
    none.textContent = shown === 0 ? '沒有符合的文章。' : '';
    seg.querySelectorAll('.seg-btn').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.which === which)));
  };
  const seg = h(
    'div',
    { class: 'seg', role: 'group', 'aria-label': '顯示哪些文章' },
    [
      ['all', '全部'],
      ['live', '已發布'],
      ['draft', `草稿 ${drafts}`],
    ].map(([id, text]) => h('button', { class: 'seg-btn', type: 'button', dataset: { which: id }, onclick: () => ((which = id), apply()) }, text)),
  );
  input.addEventListener('input', apply);
  apply();
  return [h('div', { class: 'post-filter' }, many && input, mixed && seg), none];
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

export async function postEditor(page, app, site, col, slugParam, alive) {
  const isNew = slugParam === 'new';
  const api = collectionApi(site, col);
  let sha = null;
  let data = {};
  let body = '';
  if (!isNew) {
    ({ sha, data, body } = await app.api('GET', `${api}/entries/${encodeURIComponent(slugParam)}`));
    if (!alive()) return;
  } else {
    for (const f of col.fields) if (f.default !== undefined) data[f.key] = f.default;
    data.date = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Taipei' });
  }
  const original = { data, body };

  // ---------- 標題（跟著輸入更新） ----------
  const titleOf = (d) => String(d[col.titleField] ?? '').trim() || (isNew ? 'New post' : slugParam);
  let titleEl = bigTitle([titleOf(data)]);
  titleEl.dataset.parallax = '';
  const syncTitle = (d) => {
    const next = bigTitle([titleOf(d)], { animate: false });
    next.dataset.parallax = '';
    titleEl.replaceWith(next);
    titleEl = next;
  };

  // ---------- 欄位 ----------
  let form = null;
  /** 有改過的欄位；沒動過的照原樣送回去 */
  let edits = {};
  const values = () => ({ ...data, ...edits });
  const formBox = h('div', {});
  const slugInput = h('input', {
    class: 'input mono',
    id: 'post-slug',
    type: 'text',
    value: isNew ? '' : slugParam,
    readonly: !isNew,
    placeholder: 'my-first-post',
    spellcheck: 'false',
    autocapitalize: 'off',
    'aria-describedby': 'post-slug-help post-slug-err',
  });
  const slugErr = h('p', { class: 'field-error', id: 'post-slug-err' });
  const slugPath = (s) => (col.publicUrl ? new URL(col.publicUrl.replace('{slug}', 'SLUG')).pathname.replace('SLUG', s) : `${col.source}${s}.md`);
  const slugField = h(
    'div',
    { class: 'field' },
    h('div', { class: 'field-head' }, h('label', { class: 'field-label', for: 'post-slug' }, '檔名（網址）', isNew && h('span', { class: 'req', 'aria-hidden': 'true' }, ' *'))),
    slugInput,
    h('p', { class: 'field-help', id: 'post-slug-help' }, isNew ? `網址會是 ${slugPath('檔名')}，建立後不能改` : '建立後不能改'),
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
  const draft = draftStore(`${site.id}/${col.id}/${isNew ? 'new' : slugParam}`);
  const bar = saveBar(app, site, {
    label: isNew ? '建立文章' : '儲存',
    draft,
    snapshot,
    reload: () => {
      draft.clear();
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
      try {
        const res = await app.api('PUT', `${api}/entries/${encodeURIComponent(slug)}`, { sha, data: values(), body: bodyInput.value, message });
        sha = res.sha;
        return res;
      } catch (err) {
        failed(app, err, form);
        return null;
      }
    },
    onSaved: () => {
      if (isNew) app.navigate(`${BASE}/${site.id}/${col.id}/${encodeURIComponent(slugInput.value.trim())}`);
    },
  });

  const setForm = (d) => {
    edits = {};
    form = fieldsForm({ app, site, col }, col.fields, d, (f, { value, changed }) => {
      if (!changed) return;
      edits[f.key] = value;
      if (f.key === col.titleField) syncTitle(values());
      bar.markDirty();
    });
    // 檔名欄位放在標題後面
    form.el.insertBefore(slugField, form.el.children[1] ?? null);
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

  /** 在內文的游標處插入文字。焦點在內文時用 insertText 指令，Ctrl+Z 才能復原 */
  const insert = (text) => {
    // insertText 會插在「目前焦點」的欄位，所以焦點一定要在內文才能用
    if (document.activeElement !== bodyInput || !document.execCommand('insertText', false, text)) {
      bodyInput.setRangeText(text, bodyInput.selectionStart, bodyInput.selectionEnd, 'end');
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
    if (!(await app.confirm(`確定要刪除「${titleOf(data)}」？檔案會直接從 GitHub 刪除，之後只能從 git 紀錄找回。`, '刪除'))) return;
    try {
      const { commit } = await app.api('DELETE', `${api}/entries/${encodeURIComponent(slugParam)}`, { sha, message: bar.message });
      draft.clear();
      app.setDirty(false);
      app.toast('已刪除。', 'ok');
      startDeployWatch(app, site, commit);
      app.navigate(`${BASE}/${site.id}/${col.id}`);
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

  page.replaceChildren(
    h(
      'div',
      { class: 'page-head' },
      h('a', { class: 'text-link back', href: `${BASE}/${site.id}/${col.id}` }, icon('back'), h('span', {}, '所有文章')),
      titleEl,
      ...(isNew
        ? []
        : metaRow(app, site, {
            source: `${col.source}${slugParam}.md`,
            historyPath: `${api}/entries/${encodeURIComponent(slugParam)}/history`,
            onLoad: setAll,
            extra: [col.publicUrl && ext(col.publicUrl.replace('{slug}', slugParam), '在網站上看', 'quiet-link'), h('button', { class: 'quiet-btn is-danger', type: 'button', onclick: del }, '刪除')],
          })),
    ),
    formBox,
    h(
      'section',
      { class: 'field body-field' },
      h('div', { class: 'body-head' }, h('label', { class: 'field-label', for: 'post-body' }, '內文'), h('div', { class: 'body-tools' }, col.uploads && imgBtn, file, seg)),
      h('div', { class: 'md-bar' }, tools, stats),
      panes,
      h('p', { class: 'field-help', id: 'post-body-help' }, `Markdown；公式寫 $O(n)$，自己一段的 $$…$$ 會置中，金額的錢字號寫成 \\$。圖片可以直接貼上或拖進來，會立刻上傳到公開的 GitHub repo。選了文字再貼上網址會變成連結。在程式碼和清單裡按 Tab 是縮排，先按 Esc 再按 Tab 可以離開編輯區。`),
    ),
  );
  if (differs) {
    const head = page.querySelector('.page-head');
    const lock = [formBox, page.querySelector('.body-field'), head.querySelector('.page-meta')].filter(Boolean);
    head.after(draftNotice(app, saved, saved.sha !== sha, { lock, onRestore: () => setAll(saved), onDrop: draft.clear }));
  }
  syncStats();
  const mode = readMode();
  setMode(mode in modes && (mode !== 'split' || innerWidth > 900) ? mode : 'edit');
  app.enter(page);
  // 新文章直接從標題開始打字（手機上不自動跳出鍵盤）
  if (isNew && !differs && matchMedia('(hover: hover)').matches) requestAnimationFrame(() => form.el.querySelector('.input')?.focus());
}
