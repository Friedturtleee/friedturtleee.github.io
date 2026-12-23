// 熱力圖在瀏覽器裡的部分（畫面在 components/Heatmap.astro）：提示框、鍵盤、點選某一天、換資料或換日期範圍
import { WEEKS, addDays, gridStart, heatLevel, monthLabels, showDay } from './activity';

export interface HeatData {
  /** 最後一天 */
  end: string;
  solves: Record<string, number>;
  contests: Record<string, number>;
}

/** tapTwice：觸控時第一下只看數字，再點同一格才算選（會換頁時用，避免誤觸） */
export function setupHeatmap(root: HTMLElement, onPick: (day: string) => void, { tapTwice = false } = {}) {
  const focus = root.querySelector<HTMLElement>('[data-heat-focus]')!;
  const svg = root.querySelector<SVGSVGElement>('[data-heat-cells]')!;
  const months = root.querySelector<HTMLElement>('[data-heat-months]')!;
  const tip = root.querySelector<HTMLElement>('[data-heat-tip]')!;
  const icons = root.querySelector<HTMLTemplateElement>('[data-heat-icons]')!.content.querySelectorAll('svg');
  const cells = Array.from(svg.querySelectorAll<SVGRectElement>('rect'));
  let data: HeatData = { end: '', solves: {}, contests: {} };
  let start = '';
  let last = 0; // 最後一天是第幾格
  let active = -1;
  /** 目前這一格是用鍵盤移過去的（不是滑鼠或觸控） */
  let byKey = false;
  let picked: string | null = null;
  root.classList.add('can-pick');

  const dayAt = (i: number) => addDays(start, i);

  const showPicked = () => {
    svg.classList.toggle('has-pick', picked !== null);
    cells.forEach((c, i) => c.classList.toggle('is-picked', picked !== null && dayAt(i) === picked));
  };

  const update = (next: HeatData) => {
    // 用鍵盤看到一半時（按 Enter 選了一天、抓到新資料），換完還是停在同一天，才能接著按
    const day = byKey && active >= 0 ? dayAt(active) : null;
    data = next;
    start = gridStart(next.end);
    last = 0;
    // 只看比賽時沒有解題數，有比賽的日子用同一個較亮的顏色
    const contestLevel = Object.keys(next.solves).length > 0 ? 1 : 3;
    cells.forEach((cell, i) => {
      const day = dayAt(i);
      if (day <= next.end) last = i;
      const level = day > next.end ? 'x' : heatLevel(next.solves[day] ?? 0) || (next.contests[day] ? contestLevel : 0);
      if (cell.dataset.l !== String(level)) cell.dataset.l = String(level);
    });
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
    if (day) show(cells.findIndex((_, i) => dayAt(i) === day));
  };

  const show = (i: number) => {
    if (i < 0 || i > last) return;
    const firstShow = active < 0;
    if (i !== active) {
      cells[active]?.classList.remove('is-on');
      cells[i].classList.add('is-on');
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
    const c = cells[i].getBoundingClientRect();
    const left = Math.max(0, Math.min(c.left + c.width / 2 - w.left - tip.offsetWidth / 2, w.width - tip.offsetWidth));
    tip.style.transform = `translate(${Math.round(left)}px, ${Math.round(c.top - w.top - tip.offsetHeight - 8)}px)`;
    if (firstShow) {
      void tip.offsetWidth;
      tip.style.transition = '';
    }
  };

  function hide() {
    cells[active]?.classList.remove('is-on');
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
    const day = dayAt(i);
    if (i >= 0 && (data.solves[day] || data.contests[day])) onPick(day);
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
  document.addEventListener('pointerdown', (e) => {
    if (!root.contains(e.target as Node)) hide();
  });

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

  // 捲到時才一排一排出現；減少動態效果時直接顯示
  if (document.documentElement.classList.contains('motion') && 'IntersectionObserver' in window) {
    root.classList.add('will-draw');
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        requestAnimationFrame(() => root.classList.add('is-drawn'));
        io.disconnect();
      },
      { threshold: 0.3 },
    );
    io.observe(focus);
  }

  return {
    update,
    /** 標出選到的那一天；null 是取消 */
    select(day: string | null) {
      picked = day;
      showPicked();
    },
  };
}
