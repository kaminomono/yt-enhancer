// 播放器橋接（MAIN world）：提供影片資訊、固定畫質
// 與 ISOLATED world 以 CustomEvent（字串 detail）溝通
(() => {
  if (window.__yteBridge) return;
  window.__yteBridge = true;

  let cfg = { dvr: true, quality: 'highest', premium: true };
  try {
    const s = localStorage.getItem('yte:cfg');
    if (s) cfg = Object.assign(cfg, JSON.parse(s));
  } catch (e) { /* ignore */ }

  // 畫質選項 → YouTube 內部名稱
  const QMAP = { '2160': 'hd2160', '1440': 'hd1440', '1080': 'hd1080', '720': 'hd720', '480': 'large', '360': 'medium', '240': 'small', '144': 'tiny' };
  const ORDER = ['highres', 'hd2880', 'hd2160', 'hd1440', 'hd1080', 'hd720', 'large', 'medium', 'small', 'tiny'];
  let appliedFor = null;

  const player = () => document.getElementById('movie_player');

  function applyQuality(force) {
    if (!cfg.quality) return false;
    const p = player();
    if (!p || typeof p.getAvailableQualityLevels !== 'function') return false;
    if (p.classList.contains('ad-showing')) return false;     // 廣告中不套用，結束後再套用
    const vd = typeof p.getVideoData === 'function' ? p.getVideoData() : null;
    const vid = vd && vd.video_id;
    if (!vid) return false;
    if (!force && appliedFor === vid) return false;
    const levels = (p.getAvailableQualityLevels() || []).filter((l) => l !== 'auto');
    if (!levels.length) return false;
    let target;
    if (cfg.quality === 'highest') {
      target = levels[0];
    } else {
      const want = ORDER.indexOf(QMAP[cfg.quality]);
      // 沒有指定畫質時，往下找最接近的
      target = levels.find((l) => ORDER.indexOf(l) >= want) || levels[levels.length - 1];
    }
    // Premium 高位元率（參考 Youtube HD Premium）：同畫質、標籤結尾為 Premium、可播放 → 以 formatId 指定
    let premium = null;
    if (cfg.premium && typeof p.getAvailableQualityData === 'function') {
      try {
        premium = (p.getAvailableQualityData() || []).find((q) =>
          q.quality === target && q.isPlayable && String(q.qualityLabel || '').trim().endsWith('Premium')) || null;
      } catch (e) { /* ignore */ }
    }
    try {
      if (typeof p.setPlaybackQualityRange === 'function') {
        if (premium && premium.formatId) p.setPlaybackQualityRange(target, target, premium.formatId);
        else p.setPlaybackQualityRange(target, target);
      }
      if (!premium && typeof p.setPlaybackQuality === 'function') p.setPlaybackQuality(target);
    } catch (e) { return false; }
    appliedFor = vid;
    return target;
  }

  function info() {
    const p = player();
    if (!p) return null;
    let pr = null;
    try { pr = typeof p.getPlayerResponse === 'function' ? p.getPlayerResponse() : null; } catch (e) { /* ignore */ }
    const vd = (pr && pr.videoDetails) || {};
    const mf = (pr && pr.microformat && pr.microformat.playerMicroformatRenderer) || {};
    const lbd = mf.liveBroadcastDetails || {};
    let gvd = {};
    try { gvd = (typeof p.getVideoData === 'function' && p.getVideoData()) || {}; } catch (e) { /* ignore */ }
    let handle = '';
    const m = String(mf.ownerProfileUrl || '').match(/\/(@[^/?#]+)/);
    if (m) handle = decodeURIComponent(m[1]);
    return {
      videoId: vd.videoId || gvd.video_id || null,
      title: vd.title || gvd.title || '',
      author: vd.author || gvd.author || '',
      channelId: vd.channelId || '',
      handle,
      isLive: !!vd.isLive,
      isUpcoming: !!vd.isUpcoming,
      isLiveContent: !!vd.isLiveContent,
      isLiveDvrEnabled: !!vd.isLiveDvrEnabled,
      start: lbd.startTimestamp || null,
      end: lbd.endTimestamp || null,
      quality: typeof p.getPlaybackQuality === 'function' ? p.getPlaybackQuality() : null
    };
  }

  document.addEventListener('yte:cfg', (e) => {
    try {
      const prevQ = cfg.quality;
      const prevP = cfg.premium;
      cfg = Object.assign(cfg, JSON.parse(e.detail));
      if (cfg.quality !== prevQ || cfg.premium !== prevP) appliedFor = null;   // 設定變更時對目前影片重新套用
    } catch (err) { /* ignore */ }
  });

  document.addEventListener('yte:req', (e) => {
    let req;
    try { req = JSON.parse(e.detail); } catch (err) { return; }
    let result = null;
    let error = null;
    try {
      if (req.cmd === 'info') result = info();
      else if (req.cmd === 'applyQuality') result = applyQuality(true);
      else if (req.cmd === 'mediaTime') {
        // 直播中目前畫面的實際時刻（epoch 秒）；video.seekable 在直播時是固定值，不可用
        const p = player();
        let t = p && typeof p.getMediaReferenceTime === 'function' ? p.getMediaReferenceTime() : null;
        if (!t && p && typeof p.getProgressState === 'function') t = (p.getProgressState() || {}).ingestionTime;
        result = t || null;
      }
    } catch (err) { error = String(err); }
    document.dispatchEvent(new CustomEvent('yte:res', { detail: JSON.stringify({ id: req.id, result, error }) }));
  });

  setInterval(() => applyQuality(false), 1000);
})();
