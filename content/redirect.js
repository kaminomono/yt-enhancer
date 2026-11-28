// 網址轉換：/shorts/ID、/live/ID → /watch?v=ID（參考 Youtube shorts redirect 類使用者腳本）
//   document_start 先檢查一次，站內換頁（yt-navigate-finish）再檢查
//   主要轉換已移到 main-world/shorts-redirect.js（站內點擊直接改走 /watch，不會先出現 Shorts 畫面），這裡保留作為備援
//   同一支影片 10 秒內只轉一次，避免 YouTube 轉回原網址時無限重整
(() => {
  async function check() {
    const m = location.pathname.match(/^\/(shorts|live)\/([\w-]{11})(?:[/?#]|$)/);
    if (!m) return;
    const s = await YTE.loadSettings();
    if (m[1] === 'shorts' ? !s.redirectShorts : !s.redirectLive) return;

    const key = 'yte:redirect:' + m[2];
    try {
      const last = Number(sessionStorage.getItem(key)) || 0;
      if (Date.now() - last < 10000) return;
      sessionStorage.setItem(key, String(Date.now()));
    } catch (e) { /* ignore */ }

    // v 放第一個，其餘參數（例如 t）保留
    const qs = new URLSearchParams();
    qs.set('v', m[2]);
    new URLSearchParams(location.search).forEach((v, k) => { if (k !== 'v') qs.append(k, v); });
    location.replace('/watch?' + qs.toString() + location.hash);
  }

  check();
  document.addEventListener('yt-navigate-finish', check);
  window.addEventListener('popstate', check);
})();
