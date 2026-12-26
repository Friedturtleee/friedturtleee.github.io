// 熱力圖在瀏覽器裡的部分（畫面在 components/Heatmap.astro）：提示框、鍵盤、點選某一天、換資料或換日期範圍
import { WEEKS, addDays, gridStart, heatLevel, monthLabels, showDay } from './activity';
import { CELLS, VIEW_W, cellBox, levelPaths } from './heat-cells';

export interface HeatData {
  /** 最後一天 */
  end: string;
  solves: Record<string, number>;
  contests: Record<string, number>;
}

/** tapTwice：觸控時第一下只看數字，再點同一格才算選（會換頁時用，避免誤觸）；signal：離開這一頁時收掉（lib/page.ts） */
export function setupHeatmap(root: HTMLElement, onPick: (day: string) => void, { tapTwice = false, signal }: { tapTwice?: boolean; signal: AbortSignal }) {
  const focus = root.querySelector<HTMLElement>('[data-heat-focus]')!;
  const svg = root.querySelector<SVGSVGElement>('[data-heat-cells]')!;
  const months = root.querySelector<HTMLElement>('[data-heat-months]')!;
  const tip = root.querySelector<HTMLElement>('[data-heat-tip]')!;
  const icons = root.querySelector<HTMLTemplateElement>('[data-heat-icons]')!.content.querySelectorAll('svg');
  const paths = Array.from(svg.querySelectorAll<SVGPathElement>('path[data-l]'));
  /** 目前這一格的外框、選到那一天的外框 */
  const onBox = svg.querySelector<SVGRectElement>('[data-heat-on]')!;
  const pickedBox = svg.querySelector<SVGRectElement>('[data-heat-picked]')!;
  const motion = document.documentElement.classList.contains('motion');
  let levels: (number | 'x')[] = [];
  let data: HeatData = { end: '', solves: {}, contests: {} };
  let start = '';
  let last = 0; // 最後一天是第幾格
  let active = -1;
  /** 目前這一格是用鍵盤移過去的（不是滑鼠或觸控） */
  let byKey = false;
  let picked: string | null = null;
  root.classList.add('can-pick');

  /** 每一格是哪一天；換日期範圍時算一次就好 */
  let days: string[] = [];
  const dayAt = (i: number) => days[i] ?? addDays(start, i);

  /** 把外框移到第 i 格；-1 是收起來 */
  const place = (box: SVGRectElement, i: number) => {
    box.classList.toggle('is-shown', i >= 0);
    if (i < 0) return;
    const { x, y, size } = cellBox(i);
    for (const [k, v] of Object.entries({ x, y, width: size, height: size })) box.setAttribute(k, String(v));
  };

  const showPicked = () => {
    const i = picked === null ? -1 : days.indexOf(picked);
    svg.classList.toggle('has-pick', picked !== null);
    place(pickedBox, levels[i] === 'x' ? -1 : i);
    pickedBox.style.fillOpacity = String([0, 0.32, 0.54, 0.77, 1][Number(levels[i])] ?? 0);
  };

  const update = (next: HeatData) => {
    // 用鍵盤看到一半時（按 Enter 選了一天、抓到新資料），換完還是停在同一天，才能接著按
    const day = byKey && active >= 0 ? dayAt(active) : null;
    data = next;
    start = gridStart(next.end);
    days = Array.from({ length: CELLS }, (_, i) => addDays(start, i));
    last = 0;
    // 只看比賽時沒有解題數，有比賽的日子用同一個較亮的顏色
    const contestLevel = Object.keys(next.solves).length > 0 ? 1 : 3;
    const first = levels.length === 0;
    levels = days.map((day, i) => {
      if (day > next.end) return 'x';
      last = i;
      return heatLevel(next.solves[day] ?? 0) || (next.contests[day] ? contestLevel : 0);
    });
    let changed = false;
    levelPaths(levels).forEach((d, l) => {
      if (paths[l].getAttribute('d') === d) return;
      paths[l].setAttribute('d', d);
      changed = true;
    });
    // 換篩選條件：整張圖淡入一下
    if (changed && !first && motion) paths[0].parentElement!.animate({ opacity: [0.3, picked === null ? 1 : 0.35] }, { duration: 320, easing: 'ease' });
    months.replaceChildren(
      ...monthLabels(start).map(({ col, month }) => {
        const el = document.createElement('span');
        el.textContent = String(month);
        // 最右邊的標籤靠右對齊，才不會超出畫面
        if (col >= WEEKS - 1) el.style.right = '0';
        else el.style.left = `${(col / WEEKS) * 100}%`;
        return el;
      }),
    );
    hide();
    showPicked();
    if (day) show(days.indexOf(day));
  };

  const show = (i: number) => {
    if (!start || i < 0 || i > last) return; // 還沒有資料（update 之前）
    const firstShow = active < 0;
    if (i !== active) {
      place(onBox, i);
      active = i;
      const day = dayAt(i);
      const date = document.createElement('p');
      date.className = 'tt-date mono';
      date.textContent = showDay(day);
      const count = document.createElement('p');
      count.className = 'heat-count mono';
      // 圖示旁邊補上只給螢幕閱讀器的文字，才知道哪個數字是什麼
      const label = (text: string) => Object.assign(document.createElement('span'), { className: 'visually-hidden', textContent: `${text} ` });
      count.append(icons[0].cloneNode(true), label('解題'), String(data.solves[day] ?? 0));
      if (data.contests[day]) count.append(icons[1].cloneNode(true), label('比賽'), String(data.contests[day]));
      tip.replaceChildren(date, count);
    }
    if (firstShow) tip.style.transition = 'none';
    tip.classList.add('is-on');
    const w = focus.getBoundingClientRect();
    const s = svg.getBoundingClientRect();
    const { x, y, size } = cellBox(i);
    const scale = s.width / VIEW_W;
    const left = Math.max(0, Math.min(s.left + (x + size / 2) * scale - w.left - tip.offsetWidth / 2, w.width - tip.offsetWidth));
    tip.style.transform = `translate(${Math.round(left)}px, ${Math.round(s.top + y * scale - w.top - tip.offsetHeight - 8)}px)`;
    if (firstShow) {
      void tip.offsetWidth;
      tip.style.transition = '';
    }
  };

  function hide() {
    place(onBox, -1);
    active = -1;
    tip.classList.remove('is-on');
  }

  // 手機上左半年藏在畫面外，不要選到看不見的日子
  const firstVisible = () => {
    const hidden = focus.getBoundingClientRect().left - svg.getBoundingClientRect().left;
    return hidden > 4 ? Math.ceil((hidden / svg.clientWidth) * WEEKS) * 7 : 0;
  };
  const indexAt = (e: PointerEvent | MouseEvent) => {
    const r = svg.getBoundingClientRect();
    const col = Math.floor(((e.clientX - r.left) / r.width) * WEEKS);
    const row = Math.max(0, Math.min(6, Math.floor(((e.clientY - r.top) / r.height) * 7)));
    const i = Math.max(0, Math.min(WEEKS - 1, col)) * 7 + row;
    return i >= firstVisible() ? Math.min(i, last) : -1;
  };
  const pick = (i: number) => {
    if (!start || i < 0) return;
    const day = dayAt(i);
    if (data.solves[day] || data.contests[day]) onPick(day);
  };

  svg.addEventListener('pointermove', (e) => {
    byKey = false;
    show(indexAt(e));
  });
  let ready = true;
  svg.addEventListener('pointerdown', (e) => {
    const i = indexAt(e);
    ready = !tapTwice || e.pointerType === 'mouse' || i === active;
    byKey = false;
    show(i);
  });
  svg.addEventListener('pointercancel', hide);
  svg.addEventListener('pointerleave', (e) => {
    // 用鍵盤移過來的才留著；用滑鼠點過也會有焦點，但離開就該收起來
    if (e.pointerType === 'mouse' && !byKey && !focus.matches(':focus-visible')) hide();
  });
  svg.addEventListener('click', (e) => {
    if (ready) pick(indexAt(e));
  });
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (!root.contains(e.target as Node)) hide();
    },
    { signal },
  );

  focus.addEventListener('focus', () => {
    if (active < 0 && focus.matches(':focus-visible')) {
      byKey = true;
      show(last);
    }
  });
  focus.addEventListener('blur', hide);
  focus.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'Escape') return hide();
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (e.repeat) return; // 按住不放會一直選了又取消
      byKey = true; // 滑鼠移過去之後改按鍵盤：換資料時也要停在這一格
      return pick(active);
    }
    const to = { ArrowLeft: active - 7, ArrowRight: active + 7, ArrowUp: active - 1, ArrowDown: active + 1, Home: firstVisible(), End: last }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    byKey = true;
    // 收起來之後再按方向鍵：從最後一天開始
    if (active < 0 && e.key.startsWith('Arrow')) show(last);
    else if (to >= firstVisible()) show(to);
  });

  return {
    update,
    /** 標出選到的那一天；null 是取消 */
    select(day: string | null) {
      picked = day;
      showPicked();
    },
  };
}
