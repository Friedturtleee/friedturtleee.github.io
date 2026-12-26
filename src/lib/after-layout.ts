/**
 * 第一次排版完成後（畫面出現之前）才執行，給一開始就要量位置或捲動距離的程式用。
 * 太早去量，瀏覽器得馬上排版：那時字型還沒載入，會先用系統字型排一次，字型到了再重排一次，換頁就卡住了。
 */
export function afterLayout(fn: () => void) {
  if (!('ResizeObserver' in window)) return void requestAnimationFrame(fn);
  new ResizeObserver((_, observer) => {
    observer.disconnect();
    fn();
  }).observe(document.documentElement);
}
