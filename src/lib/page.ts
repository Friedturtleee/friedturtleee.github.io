/**
 * 站內換頁不會重新載入網頁：Astro 的 ClientRouter（layouts/Layout.astro）只把內容換掉，
 * 滑鼠煙霧、字型、已經載入的程式都留著，畫面才不會停住。
 * 所以元件的程式不能只在載入時跑一次，要包在 onPage() 裡。
 */

/**
 * 現在這一頁馬上執行一次，之後每換到新的一頁再執行一次。那一頁不一定有這個元件，找不到就直接 return。
 * @param run signal：離開這一頁時會中止。掛在 window、document 上的監聽一定要帶著它，不然每換一頁就多一份
 */
export function onPage(run: (signal: AbortSignal) => void) {
  let leaving = new AbortController();
  const start = () => {
    leaving = new AbortController();
    run(leaving.signal);
  };
  document.addEventListener('astro:before-swap', () => leaving.abort());
  document.addEventListener('astro:after-swap', start);
  start();
}

/** 這一頁是從站內其他頁換過來的：整頁已經一起淡入，元件不用再各自進場 */
export const cameFromPage = () => document.documentElement.classList.contains('from-page');
