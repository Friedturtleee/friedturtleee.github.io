// 在畫面出現前決定主題、側欄寬度與動畫，避免閃爍。CSP 不允許 inline script，所以獨立成檔案。
// 後台預設深色，不跟系統（網站才跟系統）；手動選過淺色才用淺色。
(function () {
  var root = document.documentElement;
  var theme = 'dark';
  try {
    localStorage.removeItem('admin-theme'); // 舊版的設定名稱
    if (localStorage.getItem('theme') === 'light') theme = 'light';
    if (localStorage.getItem('side-min') === '1') root.classList.add('side-min');
  } catch (e) {}
  root.dataset.theme = theme;
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) root.classList.add('motion');
})();
