/**
 * 一組只能選一個的按鈕（aria-pressed）：選到的底色是一塊會滑過去的滑塊，也可以直接拖著它換。
 * 樣式在 global.css 的 .seg；沒有 JS 時就是一般的按鈕。
 */
export function slideGroup(group: HTMLElement, signal: AbortSignal) {
  const thumb = document.createElement('span');
  thumb.className = 'seg-thumb';
  thumb.setAttribute('aria-hidden', 'true');
  group.prepend(thumb);

  const buttons = () => Array.from(group.querySelectorAll<HTMLButtonElement>(':scope > button'));
  const pressed = () => buttons().find((b) => b.getAttribute('aria-pressed') === 'true');
  let x = 0;
  const move = (left: number, top: number) => {
    x = left;
    thumb.style.transform = `translate(${left}px, ${top}px)`;
  };
  const place = () => {
    const b = pressed();
    thumb.classList.toggle('is-off', !b);
    if (!b || b.offsetWidth === 0) return;
    const fresh = !group.classList.contains('is-ready');
    if (fresh) thumb.style.transition = 'none';
    thumb.style.width = `${b.offsetWidth}px`;
    thumb.style.height = `${b.offsetHeight}px`;
    move(b.offsetLeft, b.offsetTop);
    group.classList.add('is-ready');
    if (fresh) requestAnimationFrame(() => (thumb.style.transition = ''));
  };

  // 大小改變（字型載入、換行）時重新對齊；第一次也由它觸發，不用自己先量一次版面
  const resize = new ResizeObserver(() => !dragging && place());
  resize.observe(group);
  const change = new MutationObserver(() => !dragging && place());
  change.observe(group, { subtree: true, attributes: true, attributeFilter: ['aria-pressed'] });
  signal.addEventListener('abort', () => {
    resize.disconnect();
    change.disconnect();
  });

  // ---- 拖動 ----
  let dragging = false;
  let from: { id: number; x: number; grab: number } | null = null;
  let skipClick = false;
  group.addEventListener('pointerdown', (e) => {
    const all = buttons();
    const b = pressed();
    // 排成好幾行時只能點
    if (e.button !== 0 || !b || all.some((o) => o.offsetTop !== all[0].offsetTop)) return;
    const at = e.clientX - group.getBoundingClientRect().left - group.clientLeft;
    const inside = at >= b.offsetLeft && at <= b.offsetLeft + b.offsetWidth;
    from = { id: e.pointerId, x: e.clientX, grab: inside ? at - b.offsetLeft : b.offsetWidth / 2 };
  });
  group.addEventListener('pointermove', (e) => {
    if (from?.id !== e.pointerId) return;
    if (e.buttons === 0) return stop(false); // 在外面放開的，沒有收到
    if (!dragging) {
      if (Math.abs(e.clientX - from.x) < 4) return;
      dragging = true;
      group.setPointerCapture(e.pointerId);
      group.classList.add('is-drag');
    }
    const all = buttons();
    const end = all[all.length - 1];
    const left = e.clientX - group.getBoundingClientRect().left - group.clientLeft - from.grab;
    move(Math.max(all[0].offsetLeft, Math.min(left, end.offsetLeft + end.offsetWidth - thumb.offsetWidth)), all[0].offsetTop);
  });
  const stop = (pick: boolean) => {
    from = null;
    if (!dragging) return;
    dragging = false;
    group.classList.remove('is-drag');
    const mid = x + thumb.offsetWidth / 2;
    const near = buttons()
      .filter((b) => !b.disabled)
      .sort((a, b) => Math.abs(a.offsetLeft + a.offsetWidth / 2 - mid) - Math.abs(b.offsetLeft + b.offsetWidth / 2 - mid))[0];
    if (pick && near && near !== pressed()) near.click();
    place();
    // 放開時瀏覽器還會送一次 click，不能又按到別的
    skipClick = true;
    setTimeout(() => (skipClick = false));
  };
  group.addEventListener('pointerup', (e) => from?.id === e.pointerId && stop(true));
  for (const type of ['pointercancel', 'lostpointercapture'] as const) group.addEventListener(type, (e) => from?.id === e.pointerId && stop(false));
  group.addEventListener('click', (e) => skipClick && e.stopPropagation(), true);
}
