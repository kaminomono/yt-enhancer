// 共用工具（ISOLATED world）
YTE.util = (() => {
  const pad = (n, w = 2) => String(Math.floor(n)).padStart(w, '0');
  const WEEK = ['日', '一', '二', '三', '四', '五', '六'];

  // 支援 yyyy MM dd HH mm ss ddd(星期)
  function formatDate(d, fmt) {
    return fmt.replace(/yyyy|MM|dd|HH|mm|ss|ddd/g, (t) => ({
      yyyy: d.getFullYear(), MM: pad(d.getMonth() + 1), dd: pad(d.getDate()),
      HH: pad(d.getHours()), mm: pad(d.getMinutes()), ss: pad(d.getSeconds()),
      ddd: WEEK[d.getDay()]
    }[t]));
  }

  function formatDuration(sec) {
    sec = Math.max(0, Math.floor(sec));
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
  }

  // Windows 非法字元換成底線
  function sanitizeFilename(name) {
    return String(name)
      .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
      .replace(/\s+/g, ' ')
      .replace(/[. ]+$/, '')
      .trim()
      .slice(0, 150) || 'screenshot';
  }

  function isWatchPage() {
    return location.pathname === '/watch' || location.pathname.startsWith('/live/');
  }

  function videoIdFromUrl() {
    if (location.pathname === '/watch') return new URLSearchParams(location.search).get('v');
    const m = location.pathname.match(/^\/live\/([\w-]{11})/);
    return m ? m[1] : null;
  }

  function getVideo() {
    return document.querySelector('#movie_player video.html5-main-video') ||
      document.querySelector('#movie_player video');
  }

  function isTyping(el) {
    if (!el) return false;
    const tag = el.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
  }

  function toast(msg, isError) {
    const host = document.getElementById('movie_player') || document.body;
    let box = document.getElementById('yte-toast');
    if (!box || box.parentElement !== host) {
      if (box) box.remove();
      box = document.createElement('div');
      box.id = 'yte-toast';
      host.appendChild(box);
    }
    box.textContent = msg;
    box.classList.toggle('yte-error', !!isError);
    box.classList.add('yte-show');
    clearTimeout(box._t);
    box._t = setTimeout(() => box.classList.remove('yte-show'), isError ? 3500 : 1800);
  }

  function beep() {
    try {
      const ctx = new AudioContext();
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = 1200;
      g.gain.setValueAtTime(0.15, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12);
      o.connect(g).connect(ctx.destination);
      o.start();
      o.stop(ctx.currentTime + 0.13);
      setTimeout(() => ctx.close(), 300);
    } catch (e) { /* ignore */ }
  }

  return { pad, formatDate, formatDuration, sanitizeFilename, isWatchPage, videoIdFromUrl, getVideo, isTyping, toast, beep };
})();
