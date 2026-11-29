// 截圖：以影片原生解析度擷取，存檔 / 剪貼簿 / 兩者
YTE.screenshot = (() => {
  const S = () => YTE.settings;
  const MIME = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };
  let busy = false;

  const toBlob = (canvas, mime, q) => new Promise((res, rej) =>
    canvas.toBlob((b) => (b ? res(b) : rej(new Error('toBlob 失敗'))), mime, q));

  const blobToDataUrl = (blob) => new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = () => rej(r.error);
    r.readAsDataURL(blob);
  });

  // 範本變數：{date}=yyyyMMdd {time}=HHmmss {yyyy}{MM}{dd}{HH}{mm}{ss}
  //           {videoId} {title} {channel} {pos}=影片播放位置 H-mm-ss
  function buildName(video, now) {
    const u = YTE.util;
    const info = YTE.state.info || {};
    const pos = u.formatDuration(video.currentTime).replace(/:/g, '-');
    const vars = {
      date: u.formatDate(now, 'yyyyMMdd'),
      time: u.formatDate(now, 'HHmmss'),
      yyyy: u.formatDate(now, 'yyyy'), MM: u.formatDate(now, 'MM'), dd: u.formatDate(now, 'dd'),
      HH: u.formatDate(now, 'HH'), mm: u.formatDate(now, 'mm'), ss: u.formatDate(now, 'ss'),
      videoId: YTE.state.videoId || info.videoId || 'unknown',
      title: info.title || document.title.replace(/ - YouTube$/, ''),
      channel: info.author || '',
      pos
    };
    const name = (S().ssTemplate || YTE.DEFAULTS.ssTemplate)
      .replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
    return u.sanitizeFilename(name);
  }

  async function take() {
    if (!S().enableScreenshot || busy) return;
    const u = YTE.util;
    const v = u.getVideo();
    if (!v || !v.videoWidth) { u.toast('無法截圖：影片尚未載入', true); return; }
    busy = true;
    try {
      const now = new Date();
      const canvas = document.createElement('canvas');
      canvas.width = v.videoWidth;
      canvas.height = v.videoHeight;
      canvas.getContext('2d').drawImage(v, 0, 0, canvas.width, canvas.height);

      const fmt = MIME[S().ssFormat] ? S().ssFormat : 'png';
      const out = S().ssOutput;
      const errors = [];
      let savedName = '';

      if (out === 'file' || out === 'both') {
        try {
          const blob = await toBlob(canvas, MIME[fmt], Number(S().ssQuality) || 0.92);
          // Firefox：直接傳 Blob（訊息為 structured clone）；Chromium 只能傳可 JSON 化的 dataURL
          const r = await chrome.runtime.sendMessage(Object.assign({
            type: 'yte-download', name: buildName(v, now), ext: fmt,
            folder: S().ssFolder, hideUi: !!S().ssHideDownloadUi
          }, YTE.isFirefox ? { blob } : { dataUrl: await blobToDataUrl(blob) }));
          if (!r || !r.ok) throw new Error((r && r.error) || '下載失敗');
          savedName = r.filename;
        } catch (e) { errors.push('存檔失敗：' + e.message); }
      }
      if (out === 'clipboard' || out === 'both') {
        try {
          const png = await toBlob(canvas, 'image/png');   // 剪貼簿只支援 PNG
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
        } catch (e) { errors.push('複製到剪貼簿失敗（頁面需取得焦點）'); }
      }

      if (errors.length) u.toast(errors.join('；'), true);
      else {
        if (S().ssNotify) u.toast(out === 'clipboard' ? '截圖已複製到剪貼簿' : '已儲存 ' + savedName);
        if (S().ssSound) u.beep();
      }
    } catch (e) {
      u.toast('截圖失敗：' + e.message, true);
    } finally {
      busy = false;
    }
  }

  function ensureButton() {
    const want = S().enableScreenshot && S().ssButton && YTE.util.isWatchPage();
    const existing = document.querySelector('#movie_player .yte-ss-button');
    if (!want) { if (existing) existing.remove(); return; }
    if (existing) return;
    const controls = document.querySelector('#movie_player .ytp-right-controls');
    if (!controls) return;
    const btn = document.createElement('button');
    btn.className = 'ytp-button yte-ss-button';
    btn.title = '截圖 (' + YTE.hotkeyLabel(S().hkScreenshot) + ')';
    btn.setAttribute('aria-label', '截圖');
    btn.innerHTML = '<svg viewBox="0 0 24 24"><path d="M9 3 7.2 5H4a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3.2L15 3H9zm3 5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9zm0 2a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z"/></svg>';
    btn.addEventListener('click', (e) => { e.stopPropagation(); take(); });
    controls.insertBefore(btn, controls.firstChild);
  }

  function onSettings() {
    const b = document.querySelector('#movie_player .yte-ss-button');
    if (b) b.remove();
    ensureButton();
  }

  return { take, ensureButton, onSettings, buildName };   // buildName 供 GIF 錄製共用檔名範本
})();
