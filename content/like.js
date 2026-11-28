// 滿版時播放器右下角的按讚按鈕（參考原生全螢幕的快捷按鈕）
//   點擊時代按頁面原本的「喜歡」按鈕（滿版時只是 visibility:hidden，程式點擊仍有效）
//   每秒同步 aria-pressed 狀態；隨控制列自動隱藏
YTE.like = (() => {
  const S = () => YTE.settings;
  const ICON_OUTLINE = '<svg viewBox="0 0 24 24"><path d="M9 21h9a2 2 0 0 0 1.9-1.4l2-6.5A2 2 0 0 0 20 10.5h-5.3l.8-3.9a2 2 0 0 0-.5-1.8L14 3.8 8.4 9.4A2 2 0 0 0 8 10.6V19a2 2 0 0 0 1 2zm1-10.1 3.6-3.6-.9 4.7H20l-2 6.5V19h-8v-8.1zM2 10h4v11H2z" /></svg>';
  const ICON_FILLED = '<svg viewBox="0 0 24 24"><path d="M2 10h4v11H2zm7 11h9a2 2 0 0 0 1.9-1.4l2-6.5A2 2 0 0 0 20 10.5h-5.3l.8-3.9a2 2 0 0 0-.5-1.8L14 3.8 8.4 9.4A2 2 0 0 0 8 10.6V19a2 2 0 0 0 1 2z" /></svg>';

  // 頁面原本的「喜歡」按鈕
  function pageLikeButton() {
    return document.querySelector('ytd-watch-flexy #top-level-buttons-computed like-button-view-model button') ||
      document.querySelector('ytd-watch-flexy like-button-view-model button');
  }

  function ensure() {
    const mp = document.getElementById('movie_player');
    if (!mp) return null;
    let btn = document.getElementById('yte-like');
    if (btn && btn.parentElement === mp) return btn;
    if (btn) btn.remove();
    btn = document.createElement('button');
    btn.id = 'yte-like';
    btn.type = 'button';
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const src = pageLikeButton();
      if (!src) { YTE.util.toast('找不到按讚按鈕', true); return; }
      src.click();
      setTimeout(update, 300);
    });
    // 避免點擊穿透到播放器（暫停 / 播放）
    ['mousedown', 'mouseup', 'dblclick'].forEach((t) => btn.addEventListener(t, (e) => e.stopPropagation()));
    mp.appendChild(btn);
    return btn;
  }

  function remove() {
    const b = document.getElementById('yte-like');
    if (b) b.remove();
  }

  function update() {
    const s = S();
    if (!s || !s.fpLikeButton || !YTE.layout || !YTE.layout.isActive() || !YTE.util.isWatchPage()) { remove(); return; }
    const src = pageLikeButton();
    if (!src) { remove(); return; }
    const btn = ensure();
    if (!btn) return;
    const pressed = src.getAttribute('aria-pressed') === 'true';
    const state = pressed ? '1' : '0';
    if (btn.dataset.pressed !== state) {
      btn.dataset.pressed = state;
      btn.innerHTML = pressed ? ICON_FILLED : ICON_OUTLINE;
      btn.title = pressed ? '取消喜歡' : '喜歡';
      btn.setAttribute('aria-label', btn.title);
      btn.setAttribute('aria-pressed', String(pressed));
    }
  }

  setInterval(update, 1000);

  return { update, reset: remove };
})();
