/* 主畫面版才有的東西：把遊戲存進手機，沒網路也能玩。 */
if ('serviceWorker' in navigator) {
  const first = !navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').then(r => {
    const w = r.installing; if (!w || !first) return; navigator.storage?.persist?.().catch(() => { });
    w.addEventListener('statechange', () => { if (w.state === 'activated') toast('整個遊戲都存好了，沒網路也能玩'); });
  }).catch(e => console.error(e));
}
document.addEventListener('gesturestart', e => e.preventDefault()); // iPhone：雙指縮放只縮放地圖，不縮放整頁
