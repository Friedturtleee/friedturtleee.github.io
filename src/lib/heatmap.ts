// 熱力圖在瀏覽器裡的部分（畫面在 components/Heatmap.astro）：提示框、鍵盤、點選某一天、換資料或換年份
import { addDays, showDay, yearGrid } from './activity';
import { cfRank, rankVars } from './ranks';
import { VIEW_H, cellAt, cellBox, halfWidths, levelPaths, monthLabels, yearLevels } from './heat-cells';

export interface HeatData {
  /** 今天：之後的日子不能選 */
  today: string;
  /** 畫哪一年 */
  year: number;
  /** 可以切換的年份，新的在前面 */
  years: number[];
  solves: Record<string, number>;
  contests: Record<string, number>;
  /** 每天最難的一題；有給就畫難度，沒有就畫解題數 */
  ratings?: Record<string, number>;
}

/** tapTwice：觸控時第一下只看數字，再點同一格才算選（會換頁時用，避免誤觸）；signal：離開這一頁時收掉（lib/page.ts） */
export function setupHeatmap(root: HTMLElement, { onPick, onYear, tapTwice = false, signal }: { onPick: (day: string) => void; onYear: (year: number) => void; tapTwice?: boolean; signal: AbortSignal }) {
  const focus = root.querySelector<HTMLElement>('[data-heat-focus]')!;
  const body = root.querySelector<HTMLElement>('[data-heat-body]')!;
  const yearBox = root.querySelector<HTMLElement>('[data-heat-years]')!;
  /** 上半年、下半年兩塊 */
  const halves = Array.from(body.querySelectorAll<HTMLElement>('[data-heat-half]'), (el) => {
    const svg = el.querySelector('svg')!;
    return {
      svg,
      months: el.querySelector<HTMLElement>('[data-heat-months]')!,
      paths: Array.from(svg.querySelectorAll<SVGPathElement>('path[data-l]')),
      /** 目前這一格的外框、選到那一天的外框 */
      on: svg.querySelector<SVGRectElement>('[data-heat-on]')!,
      picked: svg.querySelector<SVGRectElement>('[data-heat-picked]')!,
    };
  });
  const tip = root.querySelector<HTMLElement>('[data-heat-tip]')!;
  const icons = root.querySelector<HTMLTemplateElement>('[data-heat-icons]')!.content.querySelectorAll('svg');
  const motion = document.documentElement.classList.contains('motion');
  let levels: (number | 'x')[] = [];
  let data: HeatData = { today: '', year: 0, years: [], solves: {}, contests: {} };
  let widths = [1, 1];
  // 能選的第一格和最後一格：1 月 1 日到 12 月 31 日，今年只到今天
  let first = 0;
  let last = -1;
  let active = -1;
  /** 目前這一格是用鍵盤移過去的（不是滑鼠或觸控） */
  let byKey = false;
  let picked: string | null = null;
  root.classList.add('can-pick');

  /** 每一格是哪一天；換年份時算一次就好 */
  let days: string[] = [];

  /** 把外框移到第 i 格；-1 是收起來 */
  const place = (which: 'on' | 'picked', i: number) => {
    const { half, x, y, size } = cellBox(i);
    halves.forEach((h, n) => {
      const here = i >= 0 && n === half;
      h[which].classList.toggle('is-shown', here);
      if (here) for (const [k, v] of Object.entries({ x, y, width: size, height: size })) h[which].setAttribute(k, String(v));
    });
  };

  const showPicked = () => {
    const i = picked === null ? -1 : days.indexOf(picked);
    body.classList.toggle('has-pick', picked !== null);
    place('picked', levels[i] === 'x' ? -1 : i);
    const level = Number(levels[i]) || 0;
    for (const h of halves) {
      // 難度的顏色和那一格一樣（--rc、--rc-l）
      h.picked.classList.toggle('rank-color', level > 4);
      h.picked.setAttribute('style', `${level > 4 ? h.paths[level].getAttribute('style') : ''};fill-opacity:${[0, 0.32, 0.54, 0.77][level] ?? 1}`);
    }
  };

  /** 年份按鈕：年份沒有變就只換標示，鍵盤焦點才留得住 */
  const showYears = () => {
    const old = Array.from(yearBox.children, (b) => b.textContent).join();
    if (old !== data.years.join()) {
      yearBox.replaceChildren(...data.years.map((y) => Object.assign(document.createElement('button'), { type: 'button', className: 'tag-btn', textContent: String(y) })));
    }
    for (const b of yearBox.children) b.setAttribute('aria-pressed', String(Number(b.textContent) === data.year));
  };
  yearBox.addEventListener('click', (e) => {
    const b = (e.target as Element).closest('button');
    if (b && b.getAttribute('aria-pressed') !== 'true') onYear(Number(b.textContent));
  });

  const update = (next: HeatData) => {
    // 用鍵盤看到一半時（按 Enter 選了一天、抓到新資料），換完還是停在同一天，才能接著按
    const day = byKey && active >= 0 ? days[active] : null;
    data = next;
    const grid = yearGrid(next.year);
    days = Array.from({ length: grid.weeks * 7 }, (_, i) => addDays(grid.start, i));
    first = grid.first;
    const todayAt = days.indexOf(next.today);
    last = todayAt >= 0 ? Math.min(grid.last, todayAt) : grid.last;
    widths = halfWidths(grid);
    body.style.setProperty('--w', String(widths[1]));
    halves.forEach((h, n) => h.svg.setAttribute('viewBox', `0 0 ${widths[n]} ${VIEW_H}`));

    const drawn = levels.length > 0;
    // 只看比賽時沒有解題數，有比賽的日子用同一個較亮的顏色
    levels = yearLevels(grid, next.solves, next.contests, Object.keys(next.solves).length > 0 ? 1 : 3, next.ratings);
    root.classList.toggle('is-rated', Boolean(next.ratings));
    let changed = false;
    levelPaths(levels).forEach((list, n) =>
      list.forEach((d, l) => {
        if (!halves[n].paths[l] || halves[n].paths[l].getAttribute('d') === d) return; // 首頁沒有難度的那幾條
        halves[n].paths[l].setAttribute('d', d);
        changed = true;
      }),
    );
    // 換年份或篩選條件：整張圖淡入一下
    if (changed && drawn && motion) for (const h of halves) h.paths[0].parentElement!.animate({ opacity: [0.3, picked === null ? 1 : 0.35] }, { duration: 320, easing: 'ease' });
    const labels = monthLabels(grid);
    halves.forEach((h, n) =>
      h.months.replaceChildren(
        ...labels
          .filter((m) => m.half === n)
          .map(({ left, month }) => {
            const el = document.createElement('span');
            el.textContent = String(month);
            el.style.left = left;
            return el;
          }),
      ),
    );
    showYears();
    hide();
    showPicked();
    if (day) show(days.indexOf(day));
  };

  const show = (i: number) => {
    if (i < first || i > last) return; // 不是這一年、還沒到，或還沒有資料（update 之前）
    const firstShow = active < 0;
    if (i !== active) {
      place('on', i);
      active = i;
      const day = days[i];
      const date = document.createElement('p');
      date.className = 'tt-date mono';
      date.textContent = showDay(day);
      const count = document.createElement('p');
      count.className = 'heat-count mono';
      // 圖示旁邊補上只給螢幕閱讀器的文字，才知道哪個數字是什麼
      const label = (text: string) => Object.assign(document.createElement('span'), { className: 'visually-hidden', textContent: `${text} ` });
      count.append(icons[0].cloneNode(true), label('解題'), String(data.solves[day] ?? 0));
      if (data.contests[day]) count.append(icons[1].cloneNode(true), label('比賽'), String(data.contests[day]));
      const hardest = data.ratings?.[day];
      if (hardest !== undefined) {
        const el = Object.assign(document.createElement('span'), { className: 'heat-rating rank-color', textContent: String(hardest) });
        el.setAttribute('style', rankVars(cfRank(hardest)));
        count.append(label('最難的一題'), el);
      }
      tip.replaceChildren(date, count);
    }
    if (firstShow) tip.style.transition = 'none';
    tip.classList.add('is-on');
    const w = focus.getBoundingClientRect();
    const { half, x, y, size } = cellBox(i);
    const s = halves[half].svg.getBoundingClientRect();
    const scale = s.width / widths[half];
    const left = Math.max(0, Math.min(s.left + (x + size / 2) * scale - w.left - tip.offsetWidth / 2, w.width - tip.offsetWidth));
    tip.style.transform = `translate(${Math.round(left)}px, ${Math.round(s.top + y * scale - w.top - tip.offsetHeight - 8)}px)`;
    if (firstShow) {
      void tip.offsetWidth;
      tip.style.transition = '';
    }
  };

  function hide() {
    place('on', -1);
    active = -1;
    tip.classList.remove('is-on');
  }

  /** 滑鼠或手指在哪一格；不在能選的日子上是 -1 */
  const indexAt = (e: PointerEvent | MouseEvent) => {
    for (const [n, { svg }] of halves.entries()) {
      const r = svg.getBoundingClientRect();
      const x = ((e.clientX - r.left) / r.width) * widths[n];
      const y = ((e.clientY - r.top) / r.height) * VIEW_H;
      if (x < 0 || x >= widths[n] || y < 0 || y >= VIEW_H) continue;
      const i = cellAt(n, x, y);
      return i >= first && i <= last ? i : -1;
    }
    return -1;
  };
  const point = (i: number) => (i < 0 ? hide() : show(i));
  const pick = (i: number) => {
    const day = days[i];
    if (!day) return;
    if (data.solves[day] || data.contests[day]) onPick(day);
  };

  body.addEventListener('pointermove', (e) => {
    byKey = false;
    point(indexAt(e));
  });
  let ready = true;
  body.addEventListener('pointerdown', (e) => {
    const i = indexAt(e);
    ready = !tapTwice || e.pointerType === 'mouse' || i === active;
    byKey = false;
    point(i);
  });
  body.addEventListener('pointercancel', hide);
  body.addEventListener('pointerleave', (e) => {
    // 用鍵盤移過來的才留著；用滑鼠點過也會有焦點，但離開就該收起來
    if (e.pointerType === 'mouse' && !byKey && !focus.matches(':focus-visible')) hide();
  });
  body.addEventListener('click', (e) => {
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
    const to = { ArrowLeft: active - 7, ArrowRight: active + 7, ArrowUp: active - 1, ArrowDown: active + 1, Home: first, End: last }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    byKey = true;
    // 收起來之後再按方向鍵：從最後一天開始
    if (active < 0 && e.key.startsWith('Arrow')) show(last);
    else show(to);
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
