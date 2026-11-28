// 主流程：載入設定、偵測 SPA 換頁、定期更新影片資訊
(async () => {
  YTE.state = { videoId: null, info: null };
  YTE.settings = await YTE.loadSettings();
  YTE.communityS0.update();

  chrome.storage.onChanged.addListener(async (changes, area) => {
    if (area !== 'local') return;
    YTE.settings = await YTE.loadSettings();
    YTE.layout.onSettings();
    YTE.screenshot.onSettings();
    YTE.clock.onSettings();
    YTE.viewers.onSettings();
    YTE.gif.onSettings();
    YTE.clip.onSettings();
    YTE.communityS0.update();
  });

  function onNavigate() {
    const vid = YTE.util.isWatchPage() ? YTE.util.videoIdFromUrl() : null;
    if (vid === YTE.state.videoId) return;
    YTE.state.videoId = vid;
    YTE.state.info = null;
    YTE.layout.onVideoChange(vid);
    YTE.clock.reset();
    YTE.viewers.reset();
    YTE.gif.onVideoChange();
    YTE.clip.onVideoChange();
  }

  async function refreshInfo() {
    if (!YTE.state.videoId) return;
    const info = await YTE.bridge.call('info');
    if (info && info.videoId === YTE.state.videoId) YTE.state.info = info;
  }

  document.addEventListener('yt-navigate-finish', onNavigate);

  let lastUrl = '';
  let running = false;
  const loop = async () => {
    if (running) return;
    running = true;
    try {
      if (location.href !== lastUrl) { lastUrl = location.href; onNavigate(); }
      await refreshInfo();
      YTE.layout.tick();
      YTE.screenshot.ensureButton();
      YTE.gif.ensureButton();
      YTE.clip.ensureButton();
    } finally {
      running = false;
    }
  };
  loop();
  setInterval(loop, 1000);
})();
