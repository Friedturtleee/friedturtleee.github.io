// 文章預覽的數學公式。規則和網站一樣（../../integrations/math.mjs），改的時候兩邊要一起改。
// KaTeX 約 270 KB，第一次遇到公式才載入；載入前（或沒有 KaTeX 時）先顯示原文。
import { h } from './ui.js';

let katex = null;
let loading = null;

const load = () =>
  (loading ??= (async () => {
    document.head.append(h('link', { rel: 'stylesheet', href: '/gen/katex.css' }));
    katex = (await import('/gen/katex.js')).default;
  })().catch((err) => {
    console.warn('公式無法顯示', err);
    loading = null;
  }));

const draw = (root) => {
  for (const el of root.querySelectorAll('.math:not(.is-drawn)')) {
    // katex.render 直接建立 DOM 元素，不用 innerHTML；trust: false 不允許公式裡的連結與 HTML
    const tex = el.textContent;
    try {
      katex.render(tex, el, { displayMode: el.dataset.display === 'true', throwOnError: true, strict: false, trust: false });
    } catch (err) {
      // 打錯的公式：紅字顯示原文，滑鼠移上去看原因
      el.textContent = tex;
      el.title = err.message;
      el.classList.add('katex-error');
    }
    el.classList.add('is-drawn');
  }
};

/** 把 root（元素或 fragment）裡的公式畫出來；KaTeX 還沒載入時，載入後再畫 */
export function renderMath(root) {
  if (!root.querySelector('.math')) return;
  if (katex) return draw(root);
  // fragment 放進頁面後就空了，所以先記住裡面的元素
  const nodes = [...root.children];
  load().then(() => katex && nodes.forEach((n) => (n.matches('.math') ? draw({ querySelectorAll: () => [n] }) : draw(n))));
}
