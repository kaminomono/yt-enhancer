// 熱鍵（頂層頁面）＋ 接收聊天室 iframe 轉送的熱鍵
YTE.hotkeys = (() => {
  const S = () => YTE.settings;

  const actions = {
    toggleFullpage: () => YTE.layout.toggle(),
    toggleChat: () => YTE.layout.toggleChat(),
    screenshot: () => YTE.screenshot.take(),
    gif: () => YTE.gif.toggle(),
    clip: () => YTE.clip.toggle(),
    timestamp: () => YTE.timestamp.record()
  };

  // 各動作所屬模組的開關
  const enabled = (action) => (action === 'screenshot' ? S().enableScreenshot
    : action === 'gif' ? S().enableGif : action === 'clip' ? S().enableClip
    : action === 'timestamp' ? S().enableTimestamp : S().enableLayout);

  function findAction(e) {
    const map = [['hkScreenshot', 'screenshot'], ['hkGif', 'gif'], ['hkClip', 'clip'], ['hkTimestamp', 'timestamp'], ['hkToggleFullpage', 'toggleFullpage'], ['hkToggleChat', 'toggleChat']];
    for (const [key, action] of map) {
      if (YTE.hotkeyMatches(e, S()[key])) return action;
    }
    return null;
  }

  function playerMenuOpen() {
    const m = document.querySelector('#movie_player .ytp-settings-menu');
    return !!m && m.style.display !== 'none' && m.offsetParent !== null;
  }

  window.addEventListener('keydown', (e) => {
    if (!S() || !YTE.util.isWatchPage() || e.repeat) return;
    const action = findAction(e);
    if (!action) return;
    if (!enabled(action)) return;
    // 輸入框內只接受 F 功能鍵
    if (YTE.util.isTyping(e.target) && !/^F\d+$/.test(e.code)) return;
    if (action === 'toggleChat' && !YTE.layout.isActive()) return;   // 非滿版時不攔截
    if (action === 'toggleFullpage') {
      if (document.fullscreenElement) return;           // 原生全螢幕時 Esc 交給瀏覽器
      if (e.code === 'Escape' && playerMenuOpen()) return; // 讓 Esc 先關閉播放器設定選單
    }
    e.preventDefault();
    e.stopImmediatePropagation();
    actions[action]();
  }, true);

  window.addEventListener('message', (e) => {
    if (e.origin !== location.origin) return;
    const d = e.data;
    if (!d || d.__yte !== 'hotkey' || !actions[d.action]) return;
    if (!enabled(d.action)) return;
    actions[d.action]();
  });

  return { actions };
})();
