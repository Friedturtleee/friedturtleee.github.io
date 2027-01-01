// 依欄位設定產生表單
import { h, icon } from '../../ui.js';
import { ACCEPT, previewUrl, uploadImage } from '../../upload.js';
import { modulesEditor } from './modules.js';

let uid = 0;

const valueOf = (f, control) => {
  if (f.type === 'modules') return control.data;
  if (f.type === 'boolean') return control.checked;
  if (f.type === 'tags') return control.value.split(/[,，、]/).map((s) => s.trim()).filter(Boolean);
  if (f.type === 'month') return tidyMonth(control.value);
  if (f.type === 'slug') return tidySlug(control.value);
  return control.value;
};

/** 文字框跟著內容長高（不在框內另外捲動） */
export function autoGrow(ta) {
  const fit = () => {
    if (!ta.isConnected || ta.hidden) return;
    // 先縮再量會讓頁面瞬間變短、捲動位置跳掉，所以記住捲動位置
    const y = window.scrollY;
    ta.style.height = 'auto';
    ta.style.height = `${ta.scrollHeight + 2}px`;
    if (window.scrollY !== y) window.scrollTo(0, y);
  };
  ta.addEventListener('input', fit);
  // 欄位寬度變了（切到並排、轉螢幕方向）行數也會變；開始觀察時會先觸發一次
  let width = 0;
  new ResizeObserver(([e]) => {
    if (e.contentRect.width === width) return;
    width = e.contentRect.width;
    fit();
  }).observe(ta);
  return fit;
}

/** 使用者常打的寫法：2026/5、2026.05、202605、2026 年 5 月 → 2026-05 */
export function tidyMonth(v) {
  const s = v.trim();
  const m = /^(\d{4})\s*(?:[-/.]|年)?\s*(\d{1,2})\s*月?$/.exec(s);
  if (m && Number(m[2]) >= 1 && Number(m[2]) <= 12) return `${m[1]}-${m[2].padStart(2, '0')}`;
  return s.replace(/\s*年$/, '');
}

/** My App、my_app → my-app；中文之類不能用的字留著，存檔時會說明 */
export const tidySlug = (v) => v.trim().toLowerCase().replace(/[\s_-]+/g, '-').replace(/^-+|-+$/g, '');

/** 圖片欄位：縮圖、選檔案上傳（也可以直接拖進來）、路徑 */
/** folder：這一筆自己的資料夾（專案）。有的話選的圖直接放進去當 cover，不另外傳到別的地方 */
function imageField({ app, site, col, folder }, f, id, value) {
  const input = h('input', { class: 'input mono', id, type: 'text', value: value ?? '', placeholder: '/projects/檔名.webp 或 https://…', spellcheck: 'false' });
  const thumb = h('img', { class: 'thumb', alt: '', hidden: true });
  const file = h('input', { type: 'file', accept: ACCEPT, hidden: true, tabindex: '-1' });
  const pick = h('button', { class: 'btn', type: 'button' }, icon('image'), h('span', {}, '選擇圖片'));
  const clear = h('button', { class: 'text-btn is-quiet', type: 'button' }, '移除');
  const show = () => {
    // 沒有指定時，網站用的是資料夾裡的 cover 或第一張圖
    const inside = folder && (input.value ? folder.match(input.value) : folder.cover());
    const src = (inside && folder.url(inside)) || previewUrl(input.value.trim(), site);
    thumb.hidden = !src;
    if (src && thumb.src !== src) thumb.src = src;
    clear.hidden = !input.value;
  };
  thumb.addEventListener('error', () => (thumb.hidden = true));
  const change = (v) => {
    input.value = v;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const upload = async (blob) => {
    if (!blob || pick.disabled) return;
    if (folder) {
      if ((await folder.setCover(blob)) && input.value) change('');
      return show();
    }
    pick.disabled = true;
    pick.lastChild.textContent = '上傳中…';
    try {
      change(await uploadImage(app, site, col, blob));
      app.announce('圖片已上傳');
    } catch (err) {
      app.toast(err.message, 'error', err.status === 401 ? { label: '重新登入', onclick: app.relogin } : undefined);
    }
    pick.disabled = false;
    pick.lastChild.textContent = '選擇圖片';
  };
  pick.addEventListener('click', () => file.click());
  file.addEventListener('change', () => {
    upload(file.files[0]);
    file.value = '';
  });
  clear.addEventListener('click', () => {
    change('');
    pick.focus();
  });
  input.addEventListener('input', show);
  input.addEventListener('sync', show);
  const can = Boolean(col.uploads || folder);
  const box = h('div', { class: 'image-field' }, thumb, h('div', { class: 'image-row' }, input, can && pick, clear, file));
  if (can) {
    box.addEventListener('dragover', (e) => {
      if (![...e.dataTransfer.items].some((i) => i.kind === 'file')) return;
      e.preventDefault();
      e.stopPropagation();
      box.classList.add('is-over');
    });
    box.addEventListener('dragleave', (e) => !box.contains(e.relatedTarget) && box.classList.remove('is-over'));
    box.addEventListener('drop', (e) => {
      if (!e.dataTransfer.files.length) return;
      e.preventDefault();
      e.stopPropagation();
      box.classList.remove('is-over');
      upload(e.dataTransfer.files[0]);
    });
  }
  show();
  return { control: input, el: box };
}

/**
 * 回傳 { el, get(), set(key, value), control(key), field(key), clearErrors(), showErrors(details) }；ctx：{ app, site, col, folder（專案才有，files.js） }
 * onChange(f, { value, changed, committed })：只回報那一個欄位，沒動過的欄位不會被改寫
 * （例如標籤裡本來就有逗號、選項清單裡沒有的值）。committed＝離開欄位時；changed＝和上次回報的不一樣。
 */
export function fieldsForm(ctx, fields, values, onChange) {
  const controls = new Map();
  const fits = [];
  const errorEls = new Map();
  const rows = new Map(); // 同一組的欄位：一個一列，畫在 groupOf()

  const accountRow = (f, control, err) => {
    control.spellcheck = false;
    control.autocapitalize = 'off';
    control.setAttribute('aria-describedby', err.id);
    return h(
      'div',
      { class: 'account' },
      h('label', { class: 'account-name', for: control.id }, f.label),
      control,
      h('button', { class: 'icon-act is-danger', type: 'button', title: `移除 ${f.label}`, 'aria-label': `移除 ${f.label}`, onclick: () => rows.get(f.key).drop() }, icon('trash', 16)),
      err,
    );
  };
  /** 一組欄位：只列有填的，其他的在下面的選單裡，選了再新增 */
  const groupOf = (name) => {
    const list = fields.filter((f) => f.group === name);
    const id = `f${++uid}`;
    const box = h('div', { class: 'accounts' });
    const pick = h('select', { class: 'input', id, 'aria-label': `新增${name}` });
    const addBtn = h('button', { class: 'btn', type: 'button' }, icon('plus'), h('span', {}, '新增'));
    const adder = h('div', { class: 'account-add' }, h('div', { class: 'select' }, pick, icon('chevron', 18)), addBtn);
    const sync = () => {
      const rest = list.filter((f) => !rows.get(f.key).isConnected && rows.get(f.key).parentNode !== box);
      pick.replaceChildren(...rest.map((f) => h('option', { value: f.key }, f.label)));
      adder.hidden = rest.length === 0;
    };
    for (const f of list) {
      const row = rows.get(f.key);
      row.drop = () => {
        row.remove();
        const { control } = controls.get(f.key);
        control.value = '';
        control.dispatchEvent(new Event('input', { bubbles: true }));
        sync();
        pick.value = f.key;
        pick.focus();
      };
      if (controls.get(f.key).control.value) box.append(row);
    }
    addBtn.addEventListener('click', () => {
      const row = rows.get(pick.value);
      if (!row) return;
      box.append(row);
      sync();
      row.querySelector('input').focus();
    });
    sync();
    return h('div', { class: 'field is-wide', role: 'group', 'aria-label': name }, h('div', { class: 'field-head' }, h('span', { class: 'field-label' }, name)), box, adder);
  };

  const nodes = fields.map((f) => {
    const id = `f${++uid}`;
    const v = values?.[f.key];
    let control;
    let body;
    switch (f.type) {
      case 'textarea':
        control = h('textarea', { class: 'input textarea', id, rows: 2, value: v ?? '', maxlength: f.max });
        break;
      case 'boolean':
        control = h('input', { class: 'check', id, type: 'checkbox', checked: Boolean(v ?? f.default) });
        break;
      case 'select':
        control = h(
          'select',
          { class: 'input', id },
          // 必填但檔案裡沒寫（例如以前的獎項沒有「類型」）：顯示「未選」，不要看起來像已經選了第一個。新的一筆會先帶預設值
          (!f.required || !v) && h('option', { value: '' }, '（未選）'),
          // 檔案裡的值不在選項裡：照樣顯示出來，不要默默換成第一個選項
          v && !f.options.some((o) => o.value === v) && h('option', { value: v, selected: true }, `${v}（不是有效的選項）`),
          f.options.map((o) => h('option', { value: o.value, selected: v === o.value }, o.label)),
        );
        body = h('div', { class: 'select' }, control, icon('chevron', 18));
        break;
      case 'tags':
        control = h('input', { class: 'input', id, type: 'text', value: Array.isArray(v) ? v.join(', ') : v ?? '', placeholder: f.placeholder ?? '' });
        break;
      case 'date':
        control = h('input', { class: 'input mono', id, type: 'date', value: v ?? '' });
        break;
      case 'image':
        ({ control, el: body } = imageField(ctx, f, id, v));
        break;
      case 'modules': {
        // 看不見的欄位只用來存值，畫面是另外做的
        control = h('input', { type: 'hidden', id });
        control.data = v ?? [];
        const editor = modulesEditor({
          value: v,
          images: () => ctx.folder?.images() ?? [],
          url: (name) => ctx.folder?.url(ctx.folder.images().find((n) => n.toLowerCase() === name.toLowerCase())) ?? null,
          onChange: (data) => {
            control.data = data;
            control.dispatchEvent(new Event('input', { bubbles: true }));
          },
        });
        control.editor = editor;
        body = h('div', {}, control, editor.el);
        break;
      }
      default:
        control = h('input', {
          class: `input${f.type === 'month' || f.type === 'slug' ? ' mono' : ''}`,
          id,
          type: f.type === 'url' ? 'url' : f.type === 'email' ? 'email' : 'text',
          value: v ?? '',
          placeholder: f.placeholder ?? (f.type === 'month' ? 'YYYY-MM' : f.type === 'url' ? 'https://…' : ''),
          inputmode: f.type === 'month' ? 'numeric' : undefined,
          spellcheck: f.type === 'url' || f.type === 'email' || f.type === 'slug' ? 'false' : undefined,
          autocapitalize: f.type === 'slug' ? 'off' : undefined,
        });
    }
    const tidyOf = { month: tidyMonth, slug: tidySlug }[f.type];
    if (tidyOf) {
      control.addEventListener('change', () => {
        const tidy = tidyOf(control.value);
        if (tidy !== control.value) control.value = tidy;
      });
    }
    let last = JSON.stringify(valueOf(f, control));
    control.addEventListener('sync', () => (last = JSON.stringify(valueOf(f, control)))); // 從外面更新的值（set）也算，之後改回原樣才看得出有改
    const notify = (committed) => {
      const value = valueOf(f, control);
      const now = JSON.stringify(value);
      const changed = now !== last;
      last = now;
      if (changed || committed) onChange?.(f, { value, changed, committed });
    };
    control.addEventListener('input', () => notify(false));
    control.addEventListener('change', () => notify(true));
    if (control.tagName === 'TEXTAREA') fits.push(autoGrow(control));
    controls.set(f.key, { f, control });
    const err = h('p', { class: 'field-error', id: `${id}-err` });
    errorEls.set(f.key, { err, control, label: f.label });
    if (f.group) {
      rows.set(f.key, accountRow(f, control, err));
      return null;
    }
    const help = f.help ? h('p', { class: 'field-help', id: `${id}-help` }, f.help) : null;
    control.setAttribute('aria-describedby', [help && `${id}-help`, `${id}-err`].filter(Boolean).join(' '));
    if (f.required) control.setAttribute('aria-required', 'true');
    const wide = f.wide || f.type === 'textarea' || f.type === 'image' || f.type === 'modules' ? ' is-wide' : '';

    if (f.type === 'boolean') {
      return h('div', { class: `field field-check${wide}` }, h('label', { class: 'check-label', for: id }, control, h('span', {}, f.label)), help, err);
    }
    // 有字數上限的欄位，在標籤右邊顯示「12 / 500」
    let counter = null;
    if (f.max) {
      counter = h('span', { class: 'counter mono', 'aria-hidden': 'true' });
      const sync = () => {
        counter.textContent = `${control.value.length} / ${f.max}`;
        counter.classList.toggle('is-near', control.value.length > f.max * 0.9);
      };
      control.addEventListener('input', sync);
      sync();
    }
    return h(
      'div',
      { class: `field${wide}` },
      h('div', { class: 'field-head' }, h(f.type === 'modules' ? 'span' : 'label', { class: 'field-label', for: f.type === 'modules' ? undefined : id }, f.label, f.required && h('span', { class: 'req', 'aria-hidden': 'true' }, ' *')), counter),
      body ?? control,
      help,
      err,
    );
  });

  return {
    el: h('div', { class: 'fields' }, fields.map((f, i) => nodes[i] ?? (fields.findIndex((x) => x.group === f.group) === i ? groupOf(f.group) : null))),
    control: (key) => controls.get(key)?.control,
    /** 馬上把文字框調到內容的高度（要先放進畫面） */
    fit: () => fits.forEach((fn) => fn()),
    /** 整個欄位（標籤、輸入框、錯誤訊息），要另外擺位置時用 */
    field: (key) => nodes[fields.findIndex((f) => f.key === key)],
    get() {
      const out = {};
      for (const [key, { f, control }] of controls) out[key] = valueOf(f, control);
      return out;
    },
    /** 從外面更新文字欄位（不會觸發 onChange） */
    set(key, value) {
      const c = controls.get(key)?.control;
      if (!c) return;
      if (c.editor) {
        c.data = value ?? [];
        c.editor.set(value);
      } else c.value = value;
      c.dispatchEvent(new Event('sync'));
    },
    clearErrors() {
      for (const { err, control } of errorEls.values()) {
        err.textContent = '';
        control.removeAttribute('aria-invalid');
      }
    },
    /** details: [{ path: 'data.title' 或已去掉前綴的 'title', message }]；回傳第一個有錯的欄位 */
    showErrors(details) {
      this.clearErrors();
      let first = null;
      for (const d of details) {
        const key = d.path.replace(/^data\./, '');
        const hit = errorEls.get(key);
        if (!hit) continue;
        // 錯誤就顯示在欄位底下，開頭的「第 N 筆的」「欄位名稱：」都是多餘的
        let text = d.message.replace(/^第 \d+ 筆的/, '');
        if (text.startsWith(`${hit.label}：`)) text = text.slice(hit.label.length + 1);
        hit.err.textContent = text;
        hit.control.setAttribute('aria-invalid', 'true');
        // 互動模塊的欄位看不見：打開有錯的那一個
        first ??= hit.control.editor ? { focus: () => hit.control.editor.reveal(text) } : hit.control;
      }
      return first;
    },
  };
}
