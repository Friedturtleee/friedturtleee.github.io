// 在畫面出現前決定主題與動畫，避免閃爍（和網站的 Layout.astro 同一套規則）：
// 有手動選過就用選的，沒有就跟著系統。CSP 不允許 inline script，所以獨立成檔案。
(function () {
  var root = document.documentElement;
  var theme = null;
  try {
    localStorage.removeItem('admin-theme'); // 舊版的設定名稱
    var saved = localStorage.getItem('theme');
    if (saved === 'light' || saved === 'dark') theme = saved;
  } catch (e) {}
  root.dataset.theme = theme || (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) root.classList.add('motion');
})();
