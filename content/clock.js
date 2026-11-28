// 直播時間顯示（參考 Youtube Live Clock）
//   直播中：顯示目前畫面的實際時刻（已直播時長由 YouTube 原生時間顯示，不重複）
//           原生沒有顯示時間時（DVR 不可用，只顯示「直播中」），補上已直播時長
//   直播存檔：顯示目前播放位置當下的實際時間
YTE.clock = (() => {
  const S = () => YTE.settings;
  let el = null;
  let busy = false;

  function remove() {
    const x = document.getElementById('yte-clock');
    if (x) x.remove();
    el = null;
  }

  function ensure() {
    const td = document.querySelector('#movie_player .ytp-chrome-bottom .ytp-time-display');
    if (!td) return null;
    if (!el || !td.contains(el)) {
      el = document.getElementById('yte-clock') || document.createElement('span');
      el.id = 'yte-clock';
      td.appendChild(el);
    }
    return el;
  }

  // YouTube 原生的目前時間是否有顯示
  function nativeTimeShown() {
    const cur = document.querySelector('#movie_player .ytp-chrome-bottom .ytp-time-current');
    if (!cur || !cur.textContent.trim()) return false;
    return cur.getClientRects().length > 0 && getComputedStyle(cur).display !== 'none' &&
      getComputedStyle(cur).visibility !== 'hidden';
  }

  async function update() {
    if (busy) return;
    busy = true;
    try { await render(); } finally { busy = false; }
  }

  async function render() {
    const info = YTE.state && YTE.state.info;
    if (!S() || !S().enableClock || !YTE.util.isWatchPage() || !info ||
        info.videoId !== YTE.state.videoId || !info.start || info.isUpcoming) {
      remove();
      return;
    }
    const v = YTE.util.getVideo();
    const start = Date.parse(info.start);
    if (!v || isNaN(start)) return;
    const u = YTE.util;
    const fmt = S().clockFormat || YTE.DEFAULTS.clockFormat;
    let text;
    if (info.isLive) {
      // 直播時 video.seekable 終點是固定值，不能用來推算；改用播放器回報的目前畫面實際時刻
      const t = await YTE.bridge.call('mediaTime');
      if (!t) { remove(); return; }
      text = '(' + u.formatDate(new Date(t * 1000), fmt) + ')';
      if (!nativeTimeShown()) text = u.formatDuration(t - start / 1000) + ' ' + text;
    } else {
      text = '(' + u.formatDate(new Date(start + v.currentTime * 1000), fmt) + ')';
    }
    const node = ensure();
    if (node && node.textContent !== text) node.textContent = text;
  }

  setInterval(update, 500);

  return { reset: remove, onSettings: update };
})();
