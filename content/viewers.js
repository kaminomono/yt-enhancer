// 直播觀看人數（僅直播中）
//   來源：ytd-watch-info-text #view-count 的 aria-label（例：「205 人正在觀看」）
//   YouTube 約每 6 秒以 updated_metadata 更新；滿版時該區塊只是 visibility:hidden，仍會更新
YTE.viewers = (() => {
  const S = () => YTE.settings;
  const POS = ['tl', 'tr', 'bl', 'br'];

  function readCount() {
    const el = document.querySelector('ytd-watch-flexy ytd-watch-info-text #view-count');
    const label = el ? (el.getAttribute('aria-label') || '') : '';
    const m = label.match(/\d[\d,，.]*/);
    if (!m) return null;
    const n = parseInt(m[0].replace(/[,，.]/g, ''), 10);
    return Number.isFinite(n) ? n : null;
  }

  function removeAll() {
    ['yte-viewers', 'yte-viewers-ov'].forEach((id) => {
      const x = document.getElementById(id);
      if (x) x.remove();
    });
  }

  function update() {
    const info = YTE.state && YTE.state.info;
    const s = S();
    if (!s || !YTE.util.isWatchPage() || !info || info.videoId !== YTE.state.videoId || !info.isLive) {
      removeAll();
      return;
    }
    const n = readCount();
    const text = n === null ? '' : '👁 ' + n.toLocaleString('en-US');

    // 控制列時間旁（放在直播時間後面）
    let bar = document.getElementById('yte-viewers');
    if (s.viewersInBar && text) {
      const td = document.querySelector('#movie_player .ytp-chrome-bottom .ytp-time-display');
      if (td) {
        if (!bar) { bar = document.createElement('span'); bar.id = 'yte-viewers'; }
        if (td.lastChild !== bar) td.appendChild(bar);
        if (bar.textContent !== text) bar.textContent = text;
      }
    } else if (bar) bar.remove();

    // 影片角落常駐疊加
    let ov = document.getElementById('yte-viewers-ov');
    const mp = document.getElementById('movie_player');
    if (s.viewersOverlay && text && mp) {
      if (!ov || ov.parentElement !== mp) {
        if (ov) ov.remove();
        ov = document.createElement('div');
        ov.id = 'yte-viewers-ov';
        mp.appendChild(ov);
      }
      const pos = POS.includes(s.viewersOverlayPos) ? s.viewersOverlayPos : 'tl';
      if (ov.dataset.pos !== pos) ov.dataset.pos = pos;
      if (ov.textContent !== text) ov.textContent = text;
    } else if (ov) ov.remove();
  }

  setInterval(update, 1000);

  return { reset: removeAll, onSettings: update };
})();
