// 建置後的處理只碰網站自己的檔案。
// public/projects/<專案>/ 底下是使用者放的作品（例如 demo/ 裡的網頁遊戲），內容原封不動放上網：
// 不改 HTML、不拿來產生分享圖，裡面的字也不算進網站的字型。
// 例外只有專案頁本身：projects/<專案>/index.html。
export const isOwnFile = (relative) => {
  const parts = relative.split(/[\\/]/);
  return parts[0] !== 'projects' || (parts.length === 3 && parts[2] === 'index.html');
};
