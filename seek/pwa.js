/* 主畫面版才有的東西：把遊戲存進手機，沒網路也能玩。 */
/* iPhone 從主畫面打開時，網頁高度會少算一條狀態列，底下露出一條空白。
   這時改用螢幕真正的高度，並讓 fixed 的東西跟著 body 走。放在其他程式前面載入，畫布一開始就是對的大小。 */
function fitScreen() {
  const port = innerHeight > innerWidth, full = port ? Math.max(screen.width, screen.height) : Math.min(screen.width, screen.height), miss = full - innerHeight;
  const on = navigator.standalone === true && miss >= 0 && miss <= 70, h = on ? full + 'px' : '';
  document.documentElement.style.height = document.body.style.height = h; document.body.style.transform = on ? 'translateZ(0)' : ''; document.documentElement.style.overscrollBehavior = 'none';
  if (scrollY) scrollTo(0, 0);
}
fitScreen(); for (const e of ['resize', 'orientationchange', 'pageshow', 'scroll']) addEventListener(e, fitScreen);
if ('serviceWorker' in navigator) {
  const first = !navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').then(r => {
    const w = r.installing; if (!w || !first) return; navigator.storage?.persist?.().catch(() => { });
    w.addEventListener('statechange', () => { if (w.state === 'activated') toast('整個遊戲都存好了，沒網路也能玩'); });
  }).catch(e => console.error(e));
}
document.addEventListener('gesturestart', e => e.preventDefault()); // iPhone：雙指縮放只縮放地圖，不縮放整頁
