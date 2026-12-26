// 互動模塊的編輯：程式碼（按執行看結果）、導覽圖（在圖上點位置）、前後對照。
// 直接改同一份資料再通知外面；沒有列在表單上的欄位原樣留著。規則在伺服器的 src/modules/site-content/modules.ts。
import { h, icon } from '../../ui.js';
import { autoGrow } from './form.js';

const KINDS = {
  code: { label: '程式碼', make: () => ({ type: 'code', files: [newFile()] }) },
  tour: { label: '導覽圖', make: () => ({ type: 'tour', image: '', points: [] }) },
  compare: { label: '前後對照', make: () => ({ type: 'compare', before: '', after: '' }) },
};
const TONES = [
  ['good', '綠：成功'],
  ['warn', '橘：警告'],
  ['bad', '紅：失敗'],
];
const LANGS = ['cpp', 'c', 'python', 'java', 'javascript', 'typescript', 'rust', 'go', 'kotlin', 'csharp', 'html', 'css', 'json', 'bash', 'sql', 'text'];
const newFile = () => ({ name: '', lang: 'cpp', code: '', cases: [newCase()] });
const newCase = () => ({ name: '', badge: '', tone: 'good' });

const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const objects = (v) => (Array.isArray(v) ? v.filter(isObject) : []);
/** 複製一份，補上缺的部分（匯入的可能漏寫），才打得開、改得了。看不懂的模塊原樣留著 */
const tidy = (value) => {
  const list = structuredClone(Array.isArray(value) ? value : []);
  for (const m of list) {
    if (m?.type === 'code') {
      m.files = objects(m.files);
      for (const f of m.files) {
        if ('cases' in f) f.cases = objects(f.cases);
        for (const c of f.cases ?? []) {
          if ('marks' in c) c.marks = objects(c.marks);
          if ('output' in c && !isObject(c.output)) c.output = c.output === null ? {} : { Output: String(c.output) };
        }
      }
    } else if (m?.type === 'tour') {
      m.points = objects(m.points);
      for (const p of m.points) for (const k of ['x', 'y']) if (typeof p[k] !== 'number') p[k] = 50;
    }
  }
  return list;
};
/** 一個模塊用到的圖片 */
const imagesOf = (m) => (m?.type === 'tour' ? [m.image] : m?.type === 'compare' ? [m.before, m.after] : []).filter((x) => typeof x === 'string' && x);

/**
 * value：目前的模塊（會先複製一份）；images()：資料夾裡的圖片檔名；url(name)：預覽網址。
 * 回傳 { el, get(), set(value), refresh()：圖片清單變了, reveal(message)：打開有錯的那一個 }
 */
export function modulesEditor({ value, images, url, onChange }) {
  let list = tidy(value);
  const box = h('div', { class: 'mods' });
  const closed = new WeakSet(list.filter(isObject)); // 已經有的先收合，新加的打開
  /** 圖片清單變了要更新的地方（選單的選項、「缺圖片」），不用整個重畫 */
  let onImages = [];

  // 每一筆的代號：重畫之後找得到同一筆，鍵盤焦點才留得住
  const ids = new WeakMap();
  let idSeq = 0;
  const idOf = (o) => {
    if (!isObject(o)) return '';
    if (!ids.has(o)) ids.set(o, ++idSeq);
    return ids.get(o);
  };
  const partOf = (o) => box.querySelector(`[data-item="${idOf(o)}"]`);
  const focusIn = (o, selector = 'input, textarea, select') => (partOf(o)?.querySelector(selector) ?? partOf(o)?.querySelector('button:not(:disabled)'))?.focus();
  /** 這一筆在哪個模塊裡 */
  const ownerOf = (arr) => list.find((m) => m?.files === arr || m?.points === arr || m?.files?.some((f) => f.cases === arr));
  const emit = () => onChange(structuredClone(list));

  // ---------- 小元件 ----------
  /** 選填的欄位清空時整個拿掉 */
  const set = (o, key, v, keep) => {
    if (v === '' && !keep) delete o[key];
    else o[key] = v;
    emit();
  };
  const field = (label, control, { wide = false, help } = {}) => h('label', { class: `field${wide ? ' is-wide' : ''}` }, h('span', { class: 'field-label' }, label), control, help && h('span', { class: 'field-help' }, help));
  const input = (o, key, label, { wide, help, mono, keep, placeholder } = {}) => {
    const el = h('input', { class: `input${mono ? ' mono' : ''}`, type: 'text', value: o[key] ?? '', placeholder: placeholder ?? '' });
    el.addEventListener('input', () => set(o, key, el.value, keep));
    return field(label, el, { wide, help });
  };
  const area = (o, key, label, { mono, keep, help } = {}) => {
    const el = h('textarea', { class: `input textarea${mono ? ' mono is-code' : ''}`, rows: 2, value: o[key] ?? '', spellcheck: mono ? 'false' : undefined });
    if (!mono) autoGrow(el);
    el.addEventListener('input', () => set(o, key, el.value, keep));
    return field(label, el, { wide: true, help });
  };
  const select = (options, value, onPick, attrs = {}) => {
    // 沒寫或寫錯的照實顯示，不要看起來像已經選了第一個
    const known = options.some(([v]) => v === value);
    const all = known ? options : [[value ?? '', value ? `${value}（不是有效的選項）` : '（未選）'], ...options];
    const el = h('select', { class: 'input', ...attrs }, all.map(([v, text]) => h('option', { value: v, selected: v === (value ?? '') }, text)));
    el.addEventListener('change', () => onPick(el.value));
    return h('span', { class: 'select' }, el, icon('chevron', 18));
  };
  const act = (label, name, onclick, disabled = false, cls = '') => h('button', { class: `icon-act ${cls}`, type: 'button', title: label, 'aria-label': label, disabled, onclick }, icon(name, 16));
  const add = (label, onclick) => h('button', { class: 'text-btn', type: 'button', onclick }, `＋ ${label}`);
  /** 一筆的標題列：名稱、上移、下移、刪除 */
  const tools = (arr, i, what) => {
    const go = (d) => {
      const item = arr[i];
      [arr[i], arr[i + d]] = [arr[i + d], arr[i]];
      emit();
      draw();
      const [up, down] = partOf(item)?.querySelectorAll('.mod-tools button') ?? [];
      const btn = d < 0 ? up : down;
      (btn?.disabled ? (d < 0 ? down : up) : btn)?.focus();
    };
    return h(
      'span',
      { class: 'mod-tools' },
      act(`${what}上移`, 'up', () => go(-1), i === 0),
      act(`${what}下移`, 'down', () => go(1), i === arr.length - 1),
      act(`刪除${what}`, 'trash', () => {
        const owner = ownerOf(arr);
        arr.splice(i, 1);
        emit();
        draw();
        const next = arr[i] ?? arr[i - 1];
        if (next) focusIn(next, arr === list ? '.mod-toggle' : undefined);
        else if (owner) focusIn(owner, '.mod-toggle');
        else box.querySelector('.mod-add button').focus();
      }, false, 'is-danger'),
    );
  };
  const imagePick = (o, key, label) => {
    const options = () => {
      const names = images();
      const now = o[key] ?? '';
      const all = [['', names.length ? '（選一張）' : '（先在上面的「檔案」加圖片）'], ...names.map((n) => [n, n])];
      return now && !names.includes(now) ? [...all, [now, `${now}（資料夾裡沒有）`]] : all;
    };
    const el = select(options(), o[key] ?? '', (v) => {
      set(o, key, v, true);
      draw();
      focusIn(o, `select[data-key="${key}"]`);
    }, { 'data-key': key });
    onImages.push(() => el.querySelector('select').replaceChildren(...options().map(([v, text]) => h('option', { value: v, selected: v === (o[key] ?? '') }, text))));
    return field(label, el);
  };

  // ---------- 程式碼 ----------
  const codeBody = (m) => [
    ...m.files.map((f, i) =>
      h(
        'fieldset',
        { class: 'mod-part', dataset: { item: idOf(f) } },
        h('legend', {}, `檔案 ${i + 1}`),
        tools(m.files, i, `檔案 ${i + 1}`),
        h(
          'div',
          { class: 'fields' },
          input(f, 'name', '檔名', { mono: true, keep: true, placeholder: 'main.cpp' }),
          field('語言', select((LANGS.includes(f.lang) || !f.lang ? LANGS : [f.lang, ...LANGS]).map((l) => [l, l]), f.lang, (v) => set(f, 'lang', v, true))),
          input(f, 'run', '按鈕文字', { placeholder: 'Run all' }),
          input(f, 'info', '按鈕旁的小字', { placeholder: '~O(n log n)' }),
          area(f, 'code', '程式碼', { mono: true, keep: true, help: '最好在 25 行以內' }),
        ),
        ...(f.cases ?? []).map((c, n) =>
          h(
            'fieldset',
            { class: 'mod-part', dataset: { item: idOf(c) } },
            h('legend', {}, `結果 ${n + 1}`),
            tools(f.cases, n, `結果 ${n + 1}`),
            h(
              'div',
              { class: 'fields is-tight' },
              input(c, 'name', '名稱', { keep: true, placeholder: '#1' }),
              input(c, 'badge', '結果', { keep: true, placeholder: 'AC' }),
              field('顏色', select(TONES, c.tone, (v) => set(c, 'tone', v, true))),
              input(c, 'info', '小字', { placeholder: '31 ms' }),
              area(c, 'text', '說明'),
              marks(c, f),
              outputs(c),
            ),
          ),
        ),
        add('結果', () => {
          (f.cases ??= []).push(newCase());
          emit();
          draw();
          focusIn(f.cases.at(-1));
        }),
      ),
    ),
    add('檔案', () => {
      m.files.push(newFile());
      emit();
      draw();
      focusIn(m.files.at(-1));
    }),
  ];

  /** 要標出來的行：行號＋接在後面的字 */
  const marks = (c) =>
    h(
      'div',
      { class: 'field is-wide' },
      h('span', { class: 'field-label' }, '標出哪幾行'),
      ...(c.marks ?? []).map((k, i) => {
        const line = h('input', { class: 'input mono', type: 'number', min: 1, value: k.line ?? '', 'aria-label': '第幾行' });
        line.addEventListener('input', () => {
          k.line = line.value === '' ? null : Number(line.value);
          emit();
        });
        const text = h('input', { class: 'input', type: 'text', value: k.text ?? '', placeholder: '接在那一行後面的字（選填）', 'aria-label': '接在那一行後面的字' });
        text.addEventListener('input', () => set(k, 'text', text.value));
        return h('div', { class: 'pair is-mark', dataset: { item: idOf(k) } }, line, text, act('刪除這一行', 'trash', () => {
          c.marks.splice(i, 1);
          if (c.marks.length === 0) delete c.marks;
          emit();
          draw();
          focusIn(c.marks?.[i] ?? c.marks?.[i - 1] ?? c);
        }, false, 'is-danger'));
      }),
      add('一行', () => {
        (c.marks ??= []).push({ line: 1 });
        emit();
        draw();
        focusIn(c.marks.at(-1));
      }),
    );

  /** 輸出：標題 → 內容，並排顯示。改標題時要維持原本的順序 */
  const outputs = (c) => {
    const pairs = Object.entries(c.output ?? {});
    const save = () => {
      if (pairs.length) c.output = Object.fromEntries(pairs);
      else delete c.output;
      emit();
    };
    return h(
      'div',
      { class: 'field is-wide' },
      h('span', { class: 'field-label' }, '輸出（並排顯示）'),
      ...pairs.map((p, i) => {
        const key = h('input', { class: 'input', type: 'text', value: p[0], placeholder: 'Expected', 'aria-label': '標題' });
        const clash = h('span', { class: 'field-error', role: 'status' });
        let start = p[0];
        key.addEventListener('focus', () => (start = p[0]));
        key.addEventListener('input', () => {
          const name = key.value.trim();
          // 標題就是資料的索引，重複的話另一個輸出會不見
          const twice = pairs.some((x, n) => n !== i && x[0] === name);
          clash.textContent = twice ? '標題不能重複' : '';
          if (twice) key.setAttribute('aria-invalid', 'true');
          else key.removeAttribute('aria-invalid');
          if (twice || name === p[0]) return;
          p[0] = name;
          save();
        });
        key.addEventListener('change', () => {
          if (clash.textContent === '') return;
          // 改回原本的標題，不是打到一半、剛好沒重複的那個
          p[0] = key.value = start;
          save();
          key.removeAttribute('aria-invalid');
          clash.textContent = `標題不能重複，已改回「${start}」`;
        });
        const text = h('textarea', { class: 'input textarea mono', rows: 2, value: p[1], 'aria-label': '內容', spellcheck: 'false' });
        autoGrow(text);
        text.addEventListener('input', () => {
          p[1] = text.value;
          save();
        });
        return h('div', { class: 'pair is-output' }, key, text, act('刪除這個輸出', 'trash', () => {
          pairs.splice(i, 1);
          save();
          draw();
          focusIn(c, pairs.length > 0 ? '.is-output input' : undefined);
        }, false, 'is-danger'), clash);
      }),
      add('輸出', () => {
        const free = (n) => !pairs.some((p) => p[0] === n);
        let n = pairs.length + 1;
        while (!free(`輸出 ${n}`)) n++;
        const name = ['Expected', 'Output', 'Input'].find(free) ?? `輸出 ${n}`;
        pairs.push([name, '']);
        save();
        draw();
        [...partOf(c).querySelectorAll('.is-output textarea')].at(-1)?.focus();
      }),
    );
  };

  // ---------- 導覽圖 ----------
  const round = (n) => Math.round(Math.min(100, Math.max(0, n)) * 10) / 10;
  /** 跟著一張圖的畫面：圖換了（或剛放進來）只換這一塊，打到一半的欄位不會動到。make(src) 回傳至少一個元素 */
  const follow = (name, make) => {
    let src = name && url(name);
    let parts = make(src);
    onImages.push(() => {
      const now = name && url(name);
      if (now === src) return;
      const next = make((src = now));
      parts[0].before(...next);
      for (const x of parts) x.remove();
      parts = next;
    });
    return parts;
  };
  const tourBody = (m) => {
    const addPoint = (at) => {
      m.points.push({ ...at, title: '', text: '' });
      emit();
      draw();
      focusIn(m.points.at(-1));
    };
    const view = (src) => {
      if (!src) return [m.image && images().includes(m.image) ? h('p', { class: 'field-help' }, '這張圖還沒上線，現在看不到預覽。把同一張圖再放進「檔案」一次，就能在圖上點位置。') : h('span', { hidden: true })];
      const stage = h('div', { class: 'stage' }, h('img', { src, alt: '', draggable: 'false' }));
      const at = (e) => {
        const r = stage.getBoundingClientRect();
        return { x: round(((e.clientX - r.left) / r.width) * 100), y: round(((e.clientY - r.top) / r.height) * 100) };
      };
      stage.addEventListener('click', (e) => {
        if (e.target.closest('.dot-btn')) return;
        addPoint(at(e));
      });
      m.points.forEach((p, i) => {
        const dot = h('button', { class: 'dot-btn mono', type: 'button', 'aria-label': `第 ${i + 1} 個點${p.title ? `：${p.title}` : ''}，方向鍵可以移動` }, String(i + 1));
        const place = () => {
          dot.style.left = `${p.x}%`;
          dot.style.top = `${p.y}%`;
        };
        place();
        dot.addEventListener('pointerdown', (e) => {
          if (e.button !== 0) return;
          dot.setPointerCapture(e.pointerId);
          const move = (ev) => {
            Object.assign(p, at(ev));
            place();
          };
          const up = () => {
            dot.removeEventListener('pointermove', move);
            emit();
          };
          dot.addEventListener('pointermove', move);
          dot.addEventListener('lostpointercapture', up, { once: true });
        });
        dot.addEventListener('keydown', (e) => {
          const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
          if (!d) return;
          e.preventDefault();
          p.x = round(p.x + d[0]);
          p.y = round(p.y + d[1]);
          place();
          emit();
        });
        stage.append(dot);
      });
      return [h('p', { class: 'field-help' }, '在圖上點一下加一個點，拖曳可以移動。'), stage];
    };
    return [
      h('div', { class: 'fields' }, imagePick(m, 'image', '圖片')),
      ...follow(m.image, view),
      ...m.points.map((p, i) => {
        const zoom = h('input', { class: 'input mono', type: 'number', min: 1, max: 5, step: 0.5, value: p.zoom ?? '', placeholder: '2' });
        zoom.addEventListener('input', () => {
          if (zoom.value === '') delete p.zoom;
          else p.zoom = Number(zoom.value);
          emit();
        });
        return h('fieldset', { class: 'mod-part', dataset: { point: `${list.indexOf(m)}-${i}`, item: idOf(p) } }, h('legend', {}, `點 ${i + 1}`), tools(m.points, i, `點 ${i + 1}`), h('div', { class: 'fields' }, input(p, 'title', '標題', { keep: true }), field('放大倍數', zoom), area(p, 'text', '說明', { keep: true })));
      }),
      m.image ? add('點', () => addPoint({ x: 50, y: 50 })) : null,
    ];
  };

  // ---------- 前後對照 ----------
  const compareBody = (m) => {
    const label = (i, text, placeholder) => {
      const el = h('input', { class: 'input', type: 'text', value: m.labels?.[i] ?? '', placeholder });
      el.addEventListener('input', () => {
        const both = [m.labels?.[0] ?? '', m.labels?.[1] ?? ''];
        both[i] = el.value;
        if (both.some(Boolean)) m.labels = both;
        else delete m.labels;
        emit();
      });
      return field(text, el);
    };
    const shot = (name) => follow(name, (src) => [src ? h('img', { class: 'thumb', src, alt: '' }) : h('span', {})]);
    return [h('div', { class: 'fields' }, imagePick(m, 'before', '左邊的圖'), imagePick(m, 'after', '右邊的圖'), ...shot(m.before), ...shot(m.after), label(0, '左邊的名稱', '之前'), label(1, '右邊的名稱', '之後')), h('p', { class: 'field-help' }, '兩張圖要一樣大。')];
  };

  // ---------- 全部 ----------
  const BODY = { code: codeBody, tour: tourBody, compare: compareBody };
  const draw = () => {
    onImages = [];
    box.replaceChildren(
      ...list.map((m, i) => {
        const kind = KINDS[m?.type];
        const body = h('div', { class: 'mod-body' });
        const open = kind && !closed.has(m);
        const name = h('span', { class: 'mod-name' });
        const label = () => (name.textContent = m?.title || kind?.label || '看不懂的模塊');
        label();
        if (open) body.append(...[h('div', { class: 'fields' }, input(m, 'title', '標題', { wide: true, placeholder: '試試看' })), ...BODY[m.type](m)].filter(Boolean));
        body.addEventListener('input', label);
        const lost = h('span', { class: 'cell-tag is-bad' }, '缺圖片');
        const check = () => {
          const names = images().map((x) => x.toLowerCase());
          lost.hidden = imagesOf(m).every((x) => names.includes(x.toLowerCase()));
        };
        check();
        onImages.push(check);
        const toggle = h('button', { class: 'mod-toggle', type: 'button', 'aria-expanded': String(Boolean(open)), disabled: !kind }, icon('chevron', 16), name, h('span', { class: 'cell-tag' }, kind?.label ?? String(m?.type ?? '')), lost);
        toggle.addEventListener('click', () => {
          if (open) closed.add(m);
          else closed.delete(m);
          draw();
          box.querySelectorAll('.mod-toggle')[i]?.focus();
        });
        return h('div', { class: `mod${open ? ' is-open' : ''}`, dataset: { item: idOf(m) } }, h('div', { class: 'mod-head' }, toggle, tools(list, i, `「${name.textContent}」`)), open && body);
      }),
      h(
        'div',
        { class: 'mod-add' },
        Object.values(KINDS).map((k) =>
          add(k.label, () => {
            list.push(k.make());
            emit();
            draw();
            box.querySelectorAll('.mod')[list.length - 1]?.querySelector('input')?.focus();
          }),
        ),
      ),
    );
  };
  draw();

  // 同一個檔名換了內容，預覽網址會不一樣
  const seen = () => images().map((n) => `${n} ${url(n) ?? ''}`).join('\n');
  let known = seen();
  return {
    el: box,
    get: () => list,
    refresh() {
      const now = seen();
      if (now === known) return;
      known = now;
      // 正在編輯時只更新選單和圖片，不要把打到一半的欄位換掉
      if (box.contains(document.activeElement)) for (const fn of onImages) fn();
      else draw();
    },
    /** 換成別的內容（例如檔案改名）；位置和種類一樣的維持打開或收合 */
    set(v) {
      const open = list.map((m) => isObject(m) && !closed.has(m) && m.type);
      list = tidy(v);
      list.forEach((m, i) => isObject(m) && !(open[i] && open[i] === m.type) && closed.add(m));
      draw();
    },
    reveal(message) {
      const i = Number(/第 (\d+) 個模塊/.exec(message)?.[1] ?? 1) - 1;
      if (isObject(list[i])) closed.delete(list[i]);
      draw();
      const head = box.querySelectorAll('.mod')[i]?.querySelector('.mod-toggle:not(:disabled), button:not(:disabled)');
      head?.scrollIntoView({ block: 'center' });
      head?.focus({ preventScroll: true });
    },
  };
}

/** 用到這張圖的模塊的名稱 */
export const modulesUsing = (modules, path) => objects(modules).filter((m) => imagesOf(m).some((x) => x.toLowerCase() === path.toLowerCase())).map((m) => m.title || KINDS[m.type].label);

/** 檔案改名後，模塊裡用到的地方跟著改；沒有用到就回傳原本那份 */
export function renameInModules(modules, from, to) {
  if (!Array.isArray(modules)) return modules;
  const fix = (v) => (typeof v === 'string' && v.toLowerCase() === from.toLowerCase() ? to : v);
  return modules.map((m) => (m?.type === 'tour' ? { ...m, image: fix(m.image) } : m?.type === 'compare' ? { ...m, before: fix(m.before), after: fix(m.after) } : m));
}
