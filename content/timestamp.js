// 時間標記（重寫自「影片時間標記抓取器」v1.2.9 的記錄功能）
//   觸發：頁面熱鍵（預設 Z）、瀏覽器全域快速鍵 Alt+Shift+Z（background 轉送）、控制列「標記」按鈕、側邊欄「記錄」按鈕
//   時間基準：一般影片 / 直播存檔 = 播放位置；直播中 = 已直播時長（目前畫面實際時刻 − 開播時間，對得上之後的存檔）
//   資料存 chrome.storage.local.tsData：{ [videoId]: { videoId, title, author, url, isLive, start, created, updated,
//                                                    marks: [{ id, t（秒）, wall（實際時刻 ms，可為 null）, note,
//                                                              end（終點秒數，可省略；與 t 同基準，由側邊欄設定）}] } }
//   清單、備註、複製、匯出在 Chrome 側邊欄（sidepanel/）
YTE.timestamp = (() => {
  const S = () => YTE.settings;
  const MAX_VIDEOS = 300;   // 超過時刪除最久沒更新的影片

  // 取得目前畫面的時間點（秒）與實際時刻（ms）
  async function currentPoint() {
    const v = YTE.util.getVideo();
    if (!v) return null;
    const info = YTE.state && YTE.state.info && YTE.state.info.videoId === YTE.state.videoId
      ? YTE.state.info : await YTE.bridge.call('info');
    const start = info && info.start ? Date.parse(info.start) : NaN;
    if (info && info.isLive) {
      const mt = await YTE.bridge.call('mediaTime');   // 目前畫面的實際時刻（epoch 秒）
      if (mt && !isNaN(start)) return { t: Math.max(0, mt - start / 1000), wall: Math.round(mt * 1000), info, live: true };
      return { t: v.currentTime, wall: mt ? Math.round(mt * 1000) : null, info, live: true };
    }
    return { t: v.currentTime, wall: isNaN(start) ? null : Math.round(start + v.currentTime * 1000), info, live: false };
  }

  async function record() {
    if (!S().enableTimestamp || !YTE.util.isWatchPage()) return;
    const vid = YTE.util.videoIdFromUrl();
    const p = await currentPoint();
    if (!vid || !p) { YTE.util.toast('無法記錄：找不到影片', true); return; }
    const lead = Math.max(0, Number(S().tsLead) || 0);
    const t = Math.max(0, Math.round((p.t - lead) * 1000) / 1000);
    const wall = p.wall !== null ? p.wall - lead * 1000 : null;

    const { tsData = {} } = await chrome.storage.local.get('tsData');
    const info = p.info || {};
    const now = Date.now();
    const entry = tsData[vid] || {
      videoId: vid, title: '', author: '', isLive: false, start: null, created: now, marks: []
    };
    entry.title = info.title || entry.title || document.title.replace(/ - YouTube$/, '');
    entry.author = info.author || entry.author;
    entry.url = 'https://www.youtube.com/watch?v=' + vid;
    entry.isLive = entry.isLive || p.live;
    entry.start = info.start || entry.start;
    entry.updated = now;
    entry.marks.push({ id: now.toString(36) + Math.random().toString(36).slice(2, 6), t, wall, note: '' });
    entry.marks.sort((a, b) => a.t - b.t);
    tsData[vid] = entry;

    const ids = Object.keys(tsData);
    if (ids.length > MAX_VIDEOS) {
      ids.sort((a, b) => (tsData[a].updated || 0) - (tsData[b].updated || 0))
        .slice(0, ids.length - MAX_VIDEOS).forEach((id) => delete tsData[id]);
    }
    await chrome.storage.local.set({ tsData });
    YTE.util.toast(`已記錄時間標記 ${YTE.tsFormat.comment(t)}（第 ${entry.marks.length} 筆）` +
      (lead ? `，已提前 ${lead} 秒` : ''));
  }

  // 跳到指定時間點（側邊欄點選標記時）
  async function seek(t) {
    const v = YTE.util.getVideo();
    if (!v) return false;
    const info = YTE.state && YTE.state.info;
    if (info && info.isLive && info.start) {
      // 直播中：目標實際時刻 = 開播時間 + t；換算成與目前畫面的差距
      const mt = await YTE.bridge.call('mediaTime');
      if (!mt) return false;
      v.currentTime = Math.max(0, v.currentTime + (Date.parse(info.start) / 1000 + t - mt));
    } else {
      v.currentTime = t;
    }
    return true;
  }

  function ensureButton() {
    const want = S() && S().enableTimestamp && S().tsButton && YTE.util.isWatchPage();
    const existing = document.querySelector('#movie_player .yte-ts-button');
    if (!want) { if (existing) existing.remove(); return; }
    if (existing) return;
    const controls = document.querySelector('#movie_player .ytp-right-controls');
    if (!controls) return;
    const btn = document.createElement('button');
    btn.className = 'ytp-button yte-ts-button';
    btn.setAttribute('aria-label', '記錄時間標記');
    btn.title = '記錄時間標記 (' + YTE.hotkeyLabel(S().hkTimestamp) + ' / Alt+Shift+Z)';
    btn.innerHTML = '<span class="yte-ts-label">標記</span>';
    btn.addEventListener('click', (e) => { e.stopPropagation(); record(); });
    // 放在截圖 / GIF / REC 按鈕右邊
    const after = controls.querySelector('.yte-clip-button') || controls.querySelector('.yte-gif-button') ||
      controls.querySelector('.yte-ss-button');
    controls.insertBefore(btn, after ? after.nextSibling : controls.firstChild);
  }

  // 只有相關設定改變時才重建按鈕（每次記錄都會寫 storage，避免按鈕閃爍）
  let sig = '';
  function onSettings() {
    const s = S();
    const now = [s.enableTimestamp, s.tsButton, s.hkTimestamp].join('|');
    if (now === sig) return;
    sig = now;
    const b = document.querySelector('#movie_player .yte-ts-button');
    if (b) b.remove();
    ensureButton();
  }

  // background（全域快速鍵）與側邊欄的指令
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg || !msg.type) return;
    if (msg.type === 'yte-ts-current') {
      sendResponse({ videoId: YTE.util.isWatchPage() ? YTE.util.videoIdFromUrl() : null });
      return;
    }
    // 側邊欄「以目前播放位置設為終點」：回傳目前時間點（與起點同基準，直播中為已直播時長；不套用 tsLead）
    if (msg.type === 'yte-ts-point') {
      const vid = YTE.util.isWatchPage() ? YTE.util.videoIdFromUrl() : null;
      if (!vid || vid !== msg.videoId) { sendResponse({ ok: false, videoId: vid }); return; }
      currentPoint().then((p) => sendResponse(p ? { ok: true, videoId: vid, t: Math.round(p.t * 1000) / 1000 } : { ok: false, videoId: vid }),
        () => sendResponse({ ok: false, videoId: vid }));
      return true;
    }
    if (msg.type === 'yte-ts-record') {
      record().then(() => sendResponse({ ok: true }), (e) => sendResponse({ ok: false, error: String(e) }));
      return true;
    }
    if (msg.type === 'yte-ts-seek') {
      if (YTE.util.videoIdFromUrl() !== msg.videoId) { sendResponse({ ok: false }); return; }
      seek(Number(msg.t) || 0).then((ok) => sendResponse({ ok }));
      return true;
    }
  });

  setInterval(ensureButton, 1000);

  return { record, seek, onSettings };
})();
