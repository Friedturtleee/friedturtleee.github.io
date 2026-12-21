// 在畫面出現前套用主題（預設深色，和個人網站一樣）；CSP 不允許 inline script，所以獨立成檔案
try {
  document.documentElement.dataset.theme = localStorage.getItem('admin-theme') === 'light' ? 'light' : 'dark';
} catch {
  document.documentElement.dataset.theme = 'dark';
}
