// 熱力圖在瀏覽器裡的部分（畫面在 components/Heatmap.astro）：時間條、提示框、鍵盤、點選某一天、換資料、換顏色
import { WEEKS, addDays, showDay, timeline, weekOf, yearLabels, type Timeline } from './activity';
import { difficultyText } from './ranks';
import { HALF, PITCH, VIEW_H, WIDTHS, cellBox, dayLevels, levelPaths, monthLabels, viewBox } from './heat-cells';
import { slideGroup } from './segment';

/** 顏色代表難度或解題數 */
export type HeatBy = 'rating' | 'count';

export interface HeatData {
  /** 第一筆和最後一筆紀錄的日期：時間條的兩端 */
  from: string;
  to: string;
  solves: Record<string, number>;
  contests: Record<string, number>;
  /** 每天最難的一題；是空的就只能畫解題數 */
  ratings: Record<string, number>;
  by: HeatBy;
}

interface Options {
  onPick: (day: string) => void;
  /** 拖了時間條：畫面上最後一天；在最右邊時是 null */
  onMove?: (end: string | null) => void;
  onBy: (by: HeatBy) => void;
  /** 觸控時第一下只看數字，再點同一格才算選（會換頁時用，避免誤觸） */
  tapTwice?: boolean;
  /** 離開這一頁時收掉（lib/page.ts） */
  signal: AbortSignal;
}

export function setupHeatmap(root: HTMLElement, { onPick, onMove, onBy, tapTwice = false, signal }: Options) {
  const focus = root.querySelector<HTMLElement>('[data-heat-focus]')!;
  const body = root.querySelector<HTMLElement>('[data-heat-body]')!;
  /** 左、右兩塊，畫的是一樣的格子，看的位置不同 */
  const halves = Array.from(body.querySelectorAll<HTMLElement>('[data-heat-half]'), (el) => {
    const svg = el.querySelector('svg')!;
    return {
      svg,
      months: el.querySelector<HTMLElement>('[data-heat-months]')!,
      levels: svg.querySelector<SVGGElement>('.levels')!,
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
  let data: HeatData = { from: '', to: '', solves: {}, contests: {}, ratings: {}, by: 'count' };
  let time: Timeline = { start: '', weeks: WEEKS, last: -1 };
  /** 每一格是哪一天 */
  let days: string[] = [];
  /** 畫面從第幾週開始；滑動途中不是整數 */
  let at = 0;
  /** 最右邊 */
  let end = 0;
  let active = -1;
  /** 目前這一格是用鍵盤移過去的（不是滑鼠或觸控） */
  let byKey = false;
  let picked: string | null = null;
  root.classList.add('can-pick');

  // 能選的第一格和最後一格：畫面上看得到的
  const first = () => Math.round(at) * 7;
  const last = () => Math.min(time.last, (Math.round(at) + WEEKS) * 7 - 1);

  /** 把外框移到第 i 格；-1 是收起來。兩塊都放，超出範圍的那一塊自然看不到 */
  const place = (which: 'on' | 'picked', i: number) => {
    const { x, y, size } = cellBox(Math.max(0, i));
    for (const h of halves) {
      h[which].classList.toggle('is-shown', i >= 0);
      if (i >= 0) for (const [k, v] of Object.entries({ x, y, width: size, height: size })) h[which].setAttribute(k, String(v));
    }
  };

  const showPicked = () => {
    const i = picked === null ? -1 : days.indexOf(picked);
    body.classList.toggle('has-pick', picked !== null);
    place('picked', levels[i] === 'x' ? -1 : i);
    const level = Number(levels[i]) || 0;
    for (const h of halves) {
      // 難度的顏色和那一格一樣（--rc、--rc-l，紅黑色還有 fill）
      h.picked.classList.toggle('rank-color', level > 4);
      h.picked.setAttribute('style', `${level > 4 ? h.paths[level].getAttribute('style') : ''};fill-opacity:${[0, 0.32, 0.54, 0.77][level] ?? 1}`);
    }
  };

  // ---- 時間條：整條是全部的紀錄，滑塊是畫面上的這一年 ----
  const bar = root.querySelector<HTMLElement>('[data-heat-bar]')!;
  const thumb = bar.querySelector<HTMLElement>('[data-heat-thumb]')!;
  const yearBox = bar.querySelector<HTMLElement>('[data-heat-years]')!;
  /** 畫面上的最後一天 */
  const lastDay = () => days[last()];

  /** 從第 next 週開始看。滑動時每一幀都會跑，所以只改位置，不重畫格子 */
  const view = (next: number) => {
    at = Math.max(0, Math.min(end, next));
    halves.forEach((h, n) => h.svg.setAttribute('viewBox', viewBox(n, at)));
    const labels = monthLabels(time, at);
    halves.forEach((h, n) => {
      const mine = labels.filter((m) => m.half === n);
      while (h.months.childElementCount < mine.length) h.months.append(document.createElement('span'));
      Array.from(h.months.children as HTMLCollectionOf<HTMLElement>, (el, k) => {
        el.hidden = k >= mine.length;
        if (el.hidden) return;
        el.style.left = mine[k].left;
        if (el.textContent !== mine[k].text) el.textContent = mine[k].text;
      });
    });
    thumb.style.transform = `translateX(${((at / WEEKS) * 100).toFixed(3)}%)`;
    showYears();
  };
  /** 時間條的寬度，由下面的 ResizeObserver 量 */
  let barWidth = 0;
  const showYears = () => {
    if (barWidth === 0) return;
    const labels = yearLabels(time, at, barWidth);
    while (yearBox.childElementCount > labels.length) yearBox.lastElementChild!.remove();
    while (yearBox.childElementCount < labels.length) yearBox.append(document.createElement('span'));
    labels.forEach(({ year, left, inside, shown }, k) => {
      const el = yearBox.children[k] as HTMLElement;
      if (el.textContent !== String(year)) el.textContent = String(year);
      el.style.left = `${left.toFixed(1)}px`;
      el.classList.toggle('is-in', inside);
      el.classList.toggle('is-off', !shown);
    });
  };
  const resize = new ResizeObserver(() => {
    barWidth = bar.clientWidth;
    if (days.length > 0) showYears();
  });
  resize.observe(bar);
  signal.addEventListener('abort', () => resize.disconnect());
  const describe = () => {
    thumb.setAttribute('aria-valuemax', String(end));
    thumb.setAttribute('aria-valuenow', String(Math.round(at)));
    thumb.setAttribute('aria-valuetext', `${showDay(days[first()])} 到 ${showDay(lastDay())}`);
  };

  let frame = 0;
  /** 滑到第 to 週，停下來才通知外面 */
  const glide = (to: number) => {
    cancelAnimationFrame(frame);
    const goal = Math.round(Math.max(0, Math.min(end, to)));
    const begin = at;
    const done = () => {
      view(goal);
      describe();
      onMove?.(goal >= end ? null : lastDay());
    };
    if (!motion || Math.abs(goal - begin) < 0.01) return done();
    const time = Math.min(520, 220 + Math.abs(goal - begin) * 14);
    let t0 = 0;
    const step = (now: number) => {
      t0 ||= now;
      const p = Math.min(1, (now - t0) / time);
      if (p === 1) return done();
      view(begin + (goal - begin) * (1 - (1 - p) ** 3));
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  };
  signal.addEventListener('abort', () => cancelAnimationFrame(frame));
  /** 那一年的 12 月 31 日在最右邊 */
  const yearAt = (year: number) => weekOf(time, `${year}-12-31`) - WEEKS + 1;

  let grab: { id: number; x: number; at: number; moved: boolean } | null = null;
  bar.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || days.length === 0) return;
    cancelAnimationFrame(frame);
    hide();
    grab = { id: e.pointerId, x: e.clientX, at, moved: false };
    bar.setPointerCapture(e.pointerId);
  });
  bar.addEventListener('pointermove', (e) => {
    if (grab?.id !== e.pointerId) return;
    const dx = e.clientX - grab.x;
    if (!grab.moved && Math.abs(dx) < 4) return;
    grab.moved = true;
    bar.classList.add('is-drag');
    view(grab.at + (dx / bar.clientWidth) * time.weeks);
  });
  const drop = (e: PointerEvent) => {
    if (grab?.id !== e.pointerId) return;
    const { moved } = grab;
    grab = null;
    bar.classList.remove('is-drag');
    if (moved || e.type === 'pointercancel') return glide(at);
    // 沒有拖動只是點一下：到那一年。先看點到哪個年份的字，再看那個位置是哪一年
    const hit = Array.from(yearBox.children).find((el) => {
      if (el.classList.contains('is-off')) return false;
      const r = el.getBoundingClientRect();
      return e.clientX >= r.left - 6 && e.clientX <= r.right + 6;
    });
    const week = Math.floor(((e.clientX - bar.getBoundingClientRect().left) / bar.clientWidth) * time.weeks);
    glide(yearAt(Number(hit?.textContent ?? days[Math.max(0, Math.min(time.weeks - 1, week)) * 7].slice(0, 4))));
  };
  bar.addEventListener('pointerup', drop);
  bar.addEventListener('pointercancel', drop);
  thumb.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const now = Math.round(at);
    const to = { ArrowLeft: now - 1, ArrowDown: now - 1, ArrowRight: now + 1, ArrowUp: now + 1, PageDown: now - 13, PageUp: now + 13, Home: 0, End: end }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    glide(to);
  });

  // ---- 顏色代表什麼 ----
  const switches = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-by]'));
  for (const b of switches) {
    b.addEventListener('click', () => {
      if (b.getAttribute('aria-pressed') !== 'true') onBy(b.dataset.by as HeatBy);
    });
  }
  slideGroup(switches[0].parentElement!, signal);

  const update = (next: HeatData) => {
    // 用鍵盤看到一半時（按 Enter 選了一天、抓到新資料），換完還是停在同一天，才能接著按
    const day = byKey && active >= 0 ? days[active] : null;
    const drawn = levels.length > 0;
    if (next.from !== data.from || next.to !== data.to) {
      const before = time;
      // 在最右邊的就一直在最右邊（抓到今天的新紀錄時）；其他的停在原本那一週
      const stick = !drawn || at >= end - 0.5;
      time = timeline(next.from, next.to);
      end = time.weeks - WEEKS;
      days = Array.from({ length: time.weeks * 7 }, (_, i) => addDays(time.start, i));
      thumb.style.width = `${(WEEKS / time.weeks) * 100}%`;
      cancelAnimationFrame(frame);
      view(stick ? end : at + weekOf(time, before.start));
      describe();
    }
    data = next;

    const canRate = Object.keys(next.ratings).length > 0;
    const rated = canRate && next.by === 'rating';
    // 只看比賽時沒有解題數，有比賽的日子用同一個較亮的顏色
    levels = dayLevels(time, next.solves, next.contests, Object.keys(next.solves).length > 0 ? 1 : 3, rated ? next.ratings : undefined);
    root.classList.toggle('is-rated', rated);
    for (const b of switches) {
      b.setAttribute('aria-pressed', String((b.dataset.by === 'rating') === rated));
      b.disabled = b.dataset.by === 'rating' && !canRate;
    }
    let changed = false;
    levelPaths(levels).forEach((d, l) => {
      for (const { paths } of halves) {
        if (paths[l].getAttribute('d') === d) continue;
        paths[l].setAttribute('d', d);
        changed = true;
      }
    });
    // 換顏色或篩選條件：整張圖淡入一下
    if (changed && drawn && motion) for (const h of halves) h.levels.animate({ opacity: [0.3, picked === null ? 1 : 0.35] }, { duration: 320, easing: 'ease' });
    hide();
    showPicked();
    if (day) show(days.indexOf(day));
  };

  const show = (i: number) => {
    if (i < first() || i > last()) return; // 不在畫面上，或還沒有資料（update 之前）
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
      const hardest = root.classList.contains('is-rated') ? data.ratings[day] : undefined;
      if (hardest !== undefined) {
        const text = difficultyText(hardest);
        const el = Object.assign(document.createElement('span'), { className: `heat-rating ${text.class}`, textContent: String(hardest) });
        el.setAttribute('style', text.style);
        count.append(label('最難的一題'), el);
      }
      tip.replaceChildren(date, count);
    }
    if (firstShow) tip.style.transition = 'none';
    tip.classList.add('is-on');
    const w = focus.getBoundingClientRect();
    const { x, y, size } = cellBox(i);
    const half = x / PITCH - at < HALF ? 0 : 1;
    const s = halves[half].svg.getBoundingClientRect();
    const scale = s.width / WIDTHS[half];
    const left = Math.max(0, Math.min(s.left + (x - (at + half * HALF) * PITCH + size / 2) * scale - w.left - tip.offsetWidth / 2, w.width - tip.offsetWidth));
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
      const x = ((e.clientX - r.left) / r.width) * WIDTHS[n];
      const y = ((e.clientY - r.top) / r.height) * VIEW_H;
      if (x < 0 || x >= WIDTHS[n] || y < 0 || y >= VIEW_H) continue;
      const i = Math.floor(x / PITCH + at + n * HALF) * 7 + Math.min(6, Math.floor(y / PITCH));
      return i >= first() && i <= last() ? i : -1;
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
      show(last());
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
    const to = { ArrowLeft: active - 7, ArrowRight: active + 7, ArrowUp: active - 1, ArrowDown: active + 1, Home: first(), End: last() }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    byKey = true;
    // 收起來之後再按方向鍵：從最後一天開始
    if (active < 0 && e.key.startsWith('Arrow')) show(last());
    else show(to);
  });

  return {
    update,
    /** 讓那一天在畫面最右邊；null 是最新的。超出範圍就停在頭尾。回傳實際的最後一天，在最右邊時是 null */
    lookAt(day: string | null) {
      cancelAnimationFrame(frame);
      view(day === null ? end : weekOf(time, day) - WEEKS + 1);
      describe();
      return at >= end ? null : lastDay();
    },
    /** 那一天現在看得到嗎 */
    shows: (day: string) => day >= days[first()] && day <= lastDay(),
    /** 標出選到的那一天；null 是取消 */
    select(day: string | null) {
      picked = day;
      showPicked();
    },
  };
}
