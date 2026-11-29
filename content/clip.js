// MP4 片段錄製：點一下開始、再點一下停止並輸出（熱鍵預設 F9）
//   video.captureStream() + MediaRecorder，由瀏覽器硬體 / 內建編碼器處理，不影響播放
//   格式：MP4（H.264 + AAC）優先，不支援時改 WebM（VP9/VP8 + Opus）並提示
//   解析度跟播放中的畫質相同；位元率可在設定頁調整
//   超過時間上限自動停止；換影片、來源中斷（廣告插入、播放器重建等）時直接輸出已錄內容
//   輸出沿用截圖的資料夾與檔名範本（時間為開始錄製的當下）
//   MP4 存檔前預設轉成一般 MP4（content/mp4-fix.js，不重新編碼），讓各種播放器都能正常播放、顯示位元率
YTE.clip = (() => {
  const S = () => YTE.settings;
  let rec = null;

  const MIME_CANDIDATES = [
    ['video/mp4;codecs=avc1,mp4a.40.2', 'mp4'],
    ['video/mp4;codecs=avc1', 'mp4'],
    ['video/mp4', 'mp4'],
    ['video/webm;codecs=vp9,opus', 'webm'],
    ['video/webm;codecs=vp8,opus', 'webm'],
    ['video/webm', 'webm']
  ];

  function pickMime() {
    if (typeof MediaRecorder === 'undefined') return null;
    for (const [mime, ext] of MIME_CANDIDATES) {
      if (MediaRecorder.isTypeSupported(mime)) return { mime, ext };
    }
    return null;
  }

  const elapsedSec = () => (rec ? (performance.now() - rec.startAt) / 1000 : 0);
  const maxSec = () => (Number(S().clipMaxMinutes) || 0) * 60;   // 0 = 不限制

  const fmtTime = (sec) => {
    sec = Math.floor(sec);
    const m = Math.floor(sec / 60), s = sec % 60;
    return m + ':' + String(s).padStart(2, '0');
  };

  function start() {
    if (!S().enableClip || rec) return;
    const v = YTE.util.getVideo();
    if (!v || !v.videoWidth) { YTE.util.toast('無法錄製：影片尚未載入', true); return; }
    const fmt = pickMime();
    if (!fmt) { YTE.util.toast('此瀏覽器不支援影片錄製（MediaRecorder）', true); return; }

    let stream;
    let moz = false;
    try {
      if (typeof v.captureStream === 'function') stream = v.captureStream();
      else if (typeof v.mozCaptureStream === 'function') { stream = v.mozCaptureStream(); moz = true; }   // Firefox
    } catch (e) { stream = null; }
    if (!stream || !stream.getVideoTracks().length) { YTE.util.toast('無法擷取影片畫面', true); return; }

    // Firefox：mozCaptureStream 會把影片聲音導到串流、喇叭變成無聲，用 AudioContext 再播出來
    let audioCtx = null;
    if (moz && stream.getAudioTracks().length) {
      try {
        audioCtx = new AudioContext();
        audioCtx.createMediaStreamSource(stream).connect(audioCtx.destination);
      } catch (e) { audioCtx = null; }
    }

    let recorder;
    try {
      recorder = new MediaRecorder(stream, {
        mimeType: fmt.mime,
        videoBitsPerSecond: Math.round((Number(S().clipBitrate) || 8) * 1e6),
        audioBitsPerSecond: 192000
      });
    } catch (e) {
      if (audioCtx) audioCtx.close().catch(() => {});
      YTE.util.toast('無法開始錄製：' + e.message, true);
      return;
    }

    const r = {
      recorder, stream, fmt, audioCtx, chunks: [], startAt: performance.now(), stopping: false,
      name: YTE.screenshot.buildName(v, new Date())
    };
    rec = r;
    recorder.ondataavailable = (e) => { if (e.data && e.data.size) r.chunks.push(e.data); };
    recorder.onstop = () => finish(r);
    recorder.onerror = (e) => {
      YTE.util.toast('錄製發生錯誤，輸出已錄內容：' + ((e.error && e.error.message) || ''), true);
      if (recorder.state !== 'inactive') recorder.stop();
    };
    // 來源中斷（播放器重建、廣告插入等）時 track 結束 → 停止並輸出
    stream.getTracks().forEach((t) => t.addEventListener('ended', () => {
      if (rec === r && !r.stopping) stop('來源中斷，已輸出錄到的部分');
    }));

    recorder.start(1000);   // 每秒產生一段資料，避免全部堆在記憶體最後才寫出
    r.tick = setInterval(() => {
      updateButton();
      if (maxSec() > 0 && elapsedSec() >= maxSec()) stop('已達時間上限，自動停止');
    }, 250);
    updateButton();
    const vt = stream.getVideoTracks()[0].getSettings();
    const res = vt.width && vt.height ? `${vt.width}×${vt.height}，` : '';
    YTE.util.toast(`開始錄製 ${fmt.ext.toUpperCase()}（${res}${Number(S().clipBitrate) || 8} Mbps）` +
      (fmt.ext === 'webm' && !YTE.isFirefox ? '：瀏覽器不支援 MP4，改錄 WebM' : ''));
  }

  function stop(reason) {
    const r = rec;
    if (!r || r.stopping) return;
    r.stopping = true;
    r.stopAt = performance.now();
    r.reason = reason || '';
    clearInterval(r.tick);
    updateButton();
    if (r.recorder.state !== 'inactive') r.recorder.stop();   // onstop → finish
    else finish(r);
  }

  async function finish(r) {
    if (r.finished) return;
    r.finished = true;
    if (!r.stopAt) r.stopAt = performance.now();
    clearInterval(r.tick);
    r.stream.getTracks().forEach((t) => t.stop());
    if (r.audioCtx) r.audioCtx.close().catch(() => {});
    if (rec === r) rec = null;
    updateButton();

    if (!r.chunks.length) { YTE.util.toast('沒有錄到任何內容', true); return; }
    let blob = new Blob(r.chunks, { type: r.fmt.mime.split(';')[0] });
    if (r.fmt.ext === 'mp4' && S().clipRemux && YTE.mp4fix) {
      YTE.util.toast('轉換為一般 MP4…');
      try {
        const fixed = await YTE.mp4fix.defragment(blob);
        if (fixed) blob = fixed;
      } catch (e) {
        YTE.util.toast('轉換一般 MP4 失敗，改存原始格式：' + e.message, true);
      }
    }
    // WebM：補上影片長度，播放器才能顯示總長度、拖曳進度條
    //   Chromium：在這裡處理；Firefox：錄到的資料屬於網頁端，內容腳本讀取不可靠，改由背景頁收到 Blob 後處理
    const durationMs = Math.round(elapsedSecOf(r) * 1000);
    let webmWarn = '';
    if (r.fmt.ext === 'webm' && !YTE.isFirefox && YTE.webmfix) {
      try {
        const fixed = await YTE.webmfix.setDuration(blob, durationMs);
        if (fixed) blob = fixed;
        else webmWarn = 'WebM 格式無法辨識';
      } catch (e) { webmWarn = (e && e.message) || String(e); }
    }
    const url = URL.createObjectURL(blob);
    const mb = (blob.size / 1048576).toFixed(1);
    let saved = '';
    try {
      // Firefox：content 建立的 blob URL 背景頁無法下載，改直接傳 Blob（訊息為 structured clone）
      const res = await chrome.runtime.sendMessage(Object.assign({
        type: 'yte-download', name: r.name, ext: r.fmt.ext,
        folder: S().ssFolder, hideUi: !!S().ssHideDownloadUi
      }, YTE.isFirefox ? { blob, durationMs: r.fmt.ext === 'webm' ? durationMs : 0 } : { dataUrl: url }));
      if (!res || !res.ok) throw new Error((res && res.error) || '下載失敗');
      saved = res.filename;
      if (res.webmWarn) webmWarn = res.webmWarn;
    } catch (e) {
      // 備援：直接以連結下載（只能存到下載資料夾根目錄）
      const a = document.createElement('a');
      a.href = url;
      a.download = r.name + '.' + r.fmt.ext;
      document.body.appendChild(a);
      a.click();
      a.remove();
      saved = a.download + '（下載資料夾）';
    }
    setTimeout(() => URL.revokeObjectURL(url), 5 * 60 * 1000);   // 大檔寫入需要時間，5 分鐘後釋放
    YTE.util.toast((r.reason ? r.reason + '：' : '') + `已儲存 ${saved}（${fmtTime(elapsedSecOf(r))}，${mb} MB）` +
      (webmWarn ? `；未能補上影片長度：${webmWarn}` : ''), !!webmWarn);
    if (webmWarn) console.warn('[yt-enhancer] WebM 補影片長度失敗：', webmWarn);
    if (S().ssSound) YTE.util.beep();
  }

  const elapsedSecOf = (r) => ((r.stopAt || performance.now()) - r.startAt) / 1000;

  function toggle() {
    if (!S().enableClip) return;
    if (!rec) start();
    else if (!rec.stopping) stop();
  }

  function updateButton() {
    const btn = document.querySelector('#movie_player .yte-clip-button');
    if (!btn) return;
    const label = btn.querySelector('.yte-clip-label');
    let text = 'REC';
    if (rec && rec.stopping) text = '輸出';
    else if (rec) text = '● ' + fmtTime(elapsedSec());
    if (label && label.textContent !== text) label.textContent = text;
    btn.classList.toggle('recording', !!rec && !rec.stopping);
    btn.classList.toggle('encoding', !!rec && rec.stopping);
    btn.title = rec ? '停止錄製並輸出' : '錄製 ' + YTE.clipFormatName() + ' 片段 (' + YTE.hotkeyLabel(S().hkClip) + ')';
  }

  function ensureButton() {
    const want = S().enableClip && S().clipButton && YTE.util.isWatchPage();
    const existing = document.querySelector('#movie_player .yte-clip-button');
    if (!want) { if (existing && !rec) existing.remove(); return; }
    if (existing) return;
    const controls = document.querySelector('#movie_player .ytp-right-controls');
    if (!controls) return;
    const btn = document.createElement('button');
    btn.className = 'ytp-button yte-clip-button';
    btn.setAttribute('aria-label', '錄製 ' + YTE.clipFormatName() + ' 片段');
    btn.innerHTML = '<span class="yte-clip-label">REC</span>';
    btn.addEventListener('click', (e) => { e.stopPropagation(); toggle(); });
    // 放在 GIF 按鈕（沒有時為截圖按鈕）右邊
    const prev = controls.querySelector('.yte-gif-button') || controls.querySelector('.yte-ss-button');
    controls.insertBefore(btn, prev ? prev.nextSibling : controls.firstChild);
    updateButton();
  }

  // 換影片時，錄到一半的內容直接輸出
  function onVideoChange() { if (rec && !rec.stopping) stop('換影片，已輸出錄到的部分'); }

  function onSettings() {
    const b = document.querySelector('#movie_player .yte-clip-button');
    if (b && !rec) b.remove();
    ensureButton();
  }

  return { toggle, ensureButton, onVideoChange, onSettings, isRecording: () => !!rec };
})();
