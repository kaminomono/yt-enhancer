// Shorts / Live 網址轉換（MAIN world，document_start）
//   問題：站內點 Shorts 時 YouTube 走 SPA 換頁，content/redirect.js 要等 yt-navigate-finish
//         才能轉，所以會先進 Shorts 畫面再跳到 /watch
//   作法：
//     1. 直接開 /shorts/ID 網址：document_start 同步讀設定、立即 location.replace
//     2. 站內點擊：攔截 yt-navigate 事件，把 reelWatchEndpoint 換成 watchEndpoint 後再送出
//        （不重新載入頁面，也不會出現 Shorts 畫面）
//     3. 中鍵／Ctrl 點擊開新分頁：按下滑鼠時先把連結 href 改成 /watch?v=ID
//     4. 保險：yt-navigate-start 仍是 /shorts/ 時改用 location.replace
//   開關：localStorage `yte:cfg` 的 redirectShorts / redirectLive（由 content/cfg-mirror.js 同步），變更即時生效
(() => {
  const cfg = { shorts: true, live: true };   // 尚未同步過設定時沿用預設值（開啟）
  const readCfg = (c) => {
    if (!c) return;
    if ('redirectShorts' in c) cfg.shorts = !!c.redirectShorts;
    if ('redirectLive' in c) cfg.live = !!c.redirectLive;
  };
  try { readCfg(JSON.parse(localStorage.getItem('yte:cfg') || 'null')); } catch (e) { /* ignore */ }
  document.addEventListener('yte:cfg', (e) => {
    try { readCfg(JSON.parse(e.detail)); } catch (err) { /* ignore */ }
  });

  // 回傳 { id, url } 或 null；url 為 /watch?v=ID（保留 t 等其他參數）
  function convert(href) {
    let u;
    try { u = new URL(href, location.origin); } catch (e) { return null; }
    if (u.origin !== location.origin) return null;
    const m = u.pathname.match(/^\/(shorts|live)\/([\w-]{11})(?:\/|$)/);
    if (!m || !(m[1] === 'shorts' ? cfg.shorts : cfg.live)) return null;
    const qs = new URLSearchParams();
    qs.set('v', m[2]);
    u.searchParams.forEach((v, k) => { if (k !== 'v') qs.append(k, v); });
    return { id: m[2], url: '/watch?' + qs.toString() + u.hash };
  }

  // 1. 直接開啟 /shorts/ID、/live/ID（與 content/redirect.js 共用 10 秒防重複鍵）
  function replaceNow() {
    const r = convert(location.href);
    if (!r) return false;
    const key = 'yte:redirect:' + r.id;
    try {
      const last = Number(sessionStorage.getItem(key)) || 0;
      if (Date.now() - last < 10000) return false;
      sessionStorage.setItem(key, String(Date.now()));
    } catch (e) { /* ignore */ }
    location.replace(r.url);
    return true;
  }
  if (replaceNow()) return;

  // 2. 站內換頁：yt-navigate 在 window capture 階段攔下，改送 watch 的 endpoint
  const watchEndpoint = (r) => ({
    commandMetadata: { webCommandMetadata: { url: r.url, webPageType: 'WEB_PAGE_TYPE_WATCH', rootVe: 3832 } },
    watchEndpoint: { videoId: r.id }
  });
  window.addEventListener('yt-navigate', (e) => {
    const ep = e.detail && e.detail.endpoint;
    if (!ep || ep.__yteConverted) return;
    const url = ep.commandMetadata?.webCommandMetadata?.url
      || (ep.reelWatchEndpoint?.videoId ? '/shorts/' + ep.reelWatchEndpoint.videoId : '');
    const r = url && convert(url);
    if (!r) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    const nep = watchEndpoint(r);
    Object.defineProperty(nep, '__yteConverted', { value: true });
    const target = e.target && e.target.isConnected ? e.target : document.querySelector('ytd-app');
    if (!target) { location.assign(r.url); return; }
    target.dispatchEvent(new CustomEvent('yt-navigate', {
      bubbles: true, composed: true, detail: Object.assign({}, e.detail, { endpoint: nep })
    }));
  }, true);

  // 3. 開新分頁（中鍵、Ctrl/Shift/Cmd + 左鍵、右鍵選單）：先改 href
  const fixHref = (e) => {
    const a = e.target && e.target.closest && e.target.closest('a[href]');
    if (!a) return;
    const r = convert(a.getAttribute('href'));
    if (r) a.setAttribute('href', r.url);
  };
  window.addEventListener('mousedown', fixHref, true);
  window.addEventListener('contextmenu', fixHref, true);

  // 4. 保險：若仍有走到 /shorts/ 的站內換頁（未經 yt-navigate），換頁開始時就整頁轉址
  document.addEventListener('yt-navigate-start', (e) => {
    const url = e.detail?.url || e.detail?.endpoint?.commandMetadata?.webCommandMetadata?.url;
    const r = url && convert(url);
    if (r) location.replace(r.url);
  });
})();
