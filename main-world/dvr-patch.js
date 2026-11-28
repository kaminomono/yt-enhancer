// 解鎖 DVR 回放（MAIN world，document_start）
// 做法參考 DVR-chan（原 YTBetter，copyMister，MIT）：
//   1. 攔截首次載入的 ytInitialPlayerResponse 與之後站內換頁的 JSON.parse
//   2. 僅針對 videoDetails.isLive 的直播：開啟 isLiveDvrEnabled、停用伺服器端控制的 ABR / 起播設定
//   3. 直播超過 12 小時時放寬各格式的 maxDvrDurationSec
//   4. 改寫 ytcfg 實驗旗標 html5_max_live_dvr_window_plus_margin_secs（上限 7 天）
//   不修改 Object.prototype（舊版做法會讓留言區壞掉）
(() => {
  let enabled = true;
  try {
    const s = localStorage.getItem('yte:cfg');
    if (s) enabled = JSON.parse(s).dvr !== false;
  } catch (e) { /* ignore */ }
  if (!enabled) return;

  const MAX_DVR_SECS = 604800;          // 7 天
  const DEFAULT_DVR_SECS = 43200;       // YouTube 預設 12 小時
  const FLAG = 'html5_max_live_dvr_window_plus_margin_secs';

  const isObj = (v) => v !== null && typeof v === 'object';

  function patchPlayerResponse(pr) {
    try {
      if (!isObj(pr) || pr.__ytePatched) return pr;
      const vd = pr.videoDetails;
      if (!isObj(vd) || !vd.isLive) return pr;

      vd.isLiveDvrEnabled = true;

      const mc = isObj(pr.playerConfig) ? pr.playerConfig.mediaCommonConfig : null;
      if (isObj(mc)) {
        if ('useServerDrivenAbr' in mc) mc.useServerDrivenAbr = false;
        if (isObj(mc.serverPlaybackStartConfig)) mc.serverPlaybackStartConfig.enable = false;
      }

      const sd = pr.streamingData;
      if (isObj(sd)) {
        if (sd.serverAbrStreamingUrl && (sd.hlsManifestUrl || sd.dashManifestUrl)) {
          delete sd.serverAbrStreamingUrl;
        }
        const lbd = pr.microformat && pr.microformat.playerMicroformatRenderer &&
          pr.microformat.playerMicroformatRenderer.liveBroadcastDetails;
        const start = lbd && lbd.startTimestamp ? Date.parse(lbd.startTimestamp) : NaN;
        if (!isNaN(start)) {
          const elapsed = (Date.now() - start) / 1000;
          if (elapsed > DEFAULT_DVR_SECS) {
            const v = Math.min(MAX_DVR_SECS, Math.ceil(elapsed + 3600));
            for (const list of [sd.adaptiveFormats, sd.formats]) {
              if (Array.isArray(list)) list.forEach((f) => { if (isObj(f)) f.maxDvrDurationSec = v; });
            }
          }
        }
      }
      Object.defineProperty(pr, '__ytePatched', { value: true, enumerable: false });
    } catch (e) { /* ignore */ }
    return pr;
  }

  // ---- 1. ytInitialPlayerResponse ----
  try {
    let initial;
    Object.defineProperty(window, 'ytInitialPlayerResponse', {
      configurable: true,
      get() { return initial; },
      set(v) { initial = patchPlayerResponse(v); }
    });
  } catch (e) { /* ignore */ }

  // ---- 2. JSON.parse（站內換頁的 /youtubei/v1/player 回應） ----
  const origParse = JSON.parse;
  JSON.parse = function () {
    const r = origParse.apply(this, arguments);
    try {
      if (isObj(r)) {
        if (isObj(r.videoDetails) && (r.streamingData || r.playerConfig)) patchPlayerResponse(r);
        else if (isObj(r.playerResponse)) patchPlayerResponse(r.playerResponse);
      }
    } catch (e) { /* ignore */ }
    return r;
  };

  // ---- 4. ytcfg 實驗旗標 ----
  function patchFlags(data) {
    try {
      const cs = data && data.WEB_PLAYER_CONTEXT_CONFIGS;
      if (!isObj(cs)) return;
      for (const k of Object.keys(cs)) {
        const c = cs[k];
        if (isObj(c) && typeof c.serializedExperimentFlags === 'string') {
          const re = new RegExp('(' + FLAG + '=)\\d+');
          const val = String(MAX_DVR_SECS + 3600);
          c.serializedExperimentFlags = re.test(c.serializedExperimentFlags)
            ? c.serializedExperimentFlags.replace(re, '$1' + val)
            : c.serializedExperimentFlags + '&' + FLAG + '=' + val;
        }
      }
    } catch (e) { /* ignore */ }
  }
  const cfgData = (y) => (y && (y.data_ || (typeof y.d === 'function' ? y.d() : null))) || null;
  function hookYtcfg(y) {
    try {
      if (!isObj(y) || y.__yteHooked) return;
      if (typeof y.set === 'function') {
        const origSet = y.set;
        y.set = function () {
          const r = origSet.apply(this, arguments);
          patchFlags(cfgData(y));
          return r;
        };
        Object.defineProperty(y, '__yteHooked', { value: true, enumerable: false });
      }
      patchFlags(cfgData(y));
    } catch (e) { /* ignore */ }
  }
  try {
    let ytcfgObj = window.ytcfg;
    Object.defineProperty(window, 'ytcfg', {
      configurable: true,
      get() { return ytcfgObj; },
      set(v) { ytcfgObj = v; hookYtcfg(v); }
    });
    if (ytcfgObj) hookYtcfg(ytcfgObj);
  } catch (e) { /* ignore */ }
  // 保險：前 15 秒每秒補掛一次（ytcfg.set 可能晚於物件建立才定義）
  let n = 0;
  const t = setInterval(() => {
    hookYtcfg(window.ytcfg);
    patchFlags(cfgData(window.ytcfg));
    if (++n >= 15) clearInterval(t);
  }, 1000);
})();
