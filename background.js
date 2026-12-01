// Service worker：截圖下載（子資料夾、同秒重複加 -01、-02）、工具列按鈕開啟時間標記側邊欄（設定頁在右鍵選單）
//                 GIF 錄製：轉送到 offscreen document 編碼（GIF / APNG / WebP），完成後下載
// Firefox 版（firefox/manifest.json）：以事件頁執行，沒有 chrome.offscreen；
//   背景頁本身有 DOM，lib/gifenc.js、offscreen/anim.js、offscreen/gif.js 直接載入同一頁，編碼改為直接呼叫
//   下載一律改用 blob URL（Firefox 的 downloads.download 對 data: URL 有限制）
const pending = new Set();   // 尚未出現在下載紀錄中的檔名，避免連拍時撞名
const HAS_OFFSCREEN = !!(chrome.offscreen && chrome.runtime.getContexts);

// 工具列按鈕 → 時間標記側邊欄
//   Chrome：sidePanel（openPanelOnActionClick；快速鍵 _execute_action 也會開啟）
//   Firefox：sidebar_action（工具列按鈕切換；快速鍵 _execute_sidebar_action）
if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
} else if (globalThis.browser && browser.sidebarAction) {
  chrome.action.onClicked.addListener(() => browser.sidebarAction.toggle());
} else {
  chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());
}

// 瀏覽器全域快速鍵：記錄時間標記（轉送給目前分頁的 content script）
chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command !== 'record-timestamp') return;
  const t = tab || (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
  if (!t || t.id === undefined) return;
  try { await chrome.tabs.sendMessage(t.id, { type: 'yte-ts-record' }); } catch (e) { /* 非 YouTube 分頁 */ }
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg) return;
  let p = null;
  if (msg.type === 'yte-download') p = handleDownload(msg);
  else if (msg.type === 'yte-gif') p = handleGif(msg);
  if (!p) return;
  p.then(sendResponse, (err) => sendResponse({ ok: false, error: String(err && err.message || err) }));
  return true;
});

// ===== GIF（offscreen document 編碼） =====
const OFFSCREEN_URL = 'offscreen/gif.html';

async function ensureOffscreen() {
  if (!HAS_OFFSCREEN) return;   // Firefox：編碼程式已載入背景頁
  const url = chrome.runtime.getURL(OFFSCREEN_URL);
  const ctx = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'], documentUrls: [url] });
  if (ctx.length) return;
  try {
    await chrome.offscreen.createDocument({ url: OFFSCREEN_URL, reasons: ['BLOBS'], justification: '將錄製的影片畫面編碼為 GIF / APNG / WebP 動圖' });
  } catch (e) {
    if (!/single offscreen/i.test(String(e))) throw e;   // 同時建立時忽略「已存在」
  }
}

const toOffscreen = (data) => {
  const msg = Object.assign({ target: 'yte-offscreen' }, data);
  if (HAS_OFFSCREEN) return chrome.runtime.sendMessage(msg);
  // Firefox：同一頁直接呼叫（runtime.sendMessage 不會送到自己這一頁）
  return globalThis.YTEOffscreen.handle(msg).catch((err) => ({ ok: false, error: String(err && err.message || err) }));
};

async function handleGif(msg) {
  if (msg.cmd === 'start') {
    await ensureOffscreen();
    return toOffscreen({
      cmd: 'start', id: msg.id, w: msg.w, h: msg.h, paletteMode: msg.paletteMode,
      format: msg.format, webpQuality: msg.webpQuality, lossless: msg.lossless
    });
  }
  if (msg.cmd === 'frame' || msg.cmd === 'cancel') {
    return toOffscreen({ cmd: msg.cmd, id: msg.id, dataUrl: msg.dataUrl, delay: msg.delay });
  }
  if (msg.cmd === 'finish') {
    const r = await toOffscreen({ cmd: 'finish', id: msg.id });
    if (!r || !r.ok) return r || { ok: false, error: '編碼失敗' };
    const d = await handleDownload({
      dataUrl: r.url, name: msg.name, ext: r.ext || 'gif', folder: msg.folder, hideUi: msg.hideUi,
      onDone: async () => {
        const rv = await toOffscreen({ cmd: 'revoke', id: msg.id }).catch(() => null);
        if (rv && rv.idle && HAS_OFFSCREEN) chrome.offscreen.closeDocument().catch(() => {});
      }
    });
    return Object.assign({ bytes: r.bytes, frames: r.frames }, d);
  }
  return { ok: false, error: 'unknown cmd' };
}

function sanitizeSegment(s) {
  return String(s).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/[. ]+$/, '').trim();
}

function sanitizeFolder(folder) {
  return String(folder || '')
    .split(/[\\/]+/)
    .map(sanitizeSegment)
    .filter((s) => s && s !== '.' && s !== '..')
    .join('/');
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

async function uniqueName(dir, name, ext) {
  const sep = '[\\\\/]';
  const dirRe = dir ? dir.split('/').map(esc).join(sep) + sep : '';
  const re = sep + dirRe + esc(name) + '(?:-(\\d{2,}))?\\.' + esc(ext) + '$';
  const used = new Set();
  try {
    const items = await chrome.downloads.search({ filenameRegex: re, limit: 1000 });
    const rx = new RegExp(re, 'i');
    for (const it of items) {
      if (it.state === 'interrupted' || it.exists === false) continue;
      const m = (it.filename || '').match(rx);
      if (m) used.add(m[1] ? parseInt(m[1], 10) : 0);
    }
  } catch (e) { /* ignore */ }
  const rel = (n) => (dir ? dir + '/' : '') + (n === 0 ? name : name + '-' + String(n).padStart(2, '0')) + '.' + ext;
  let n = 0;
  while (used.has(n) || pending.has(rel(n))) n++;
  return rel(n);
}

// Firefox：content 端可直接傳 Blob（runtime 訊息為 structured clone），data: URL 也轉成 blob URL 再下載
async function toDownloadUrl(dataUrl, blob) {
  if (HAS_OFFSCREEN || typeof URL.createObjectURL !== 'function') return { url: dataUrl, own: false };
  if (blob) return { url: URL.createObjectURL(blob), own: true };
  if (/^data:/i.test(dataUrl || '')) return { url: URL.createObjectURL(await (await fetch(dataUrl)).blob()), own: true };
  return { url: dataUrl, own: false };
}

// Firefox：WebM 在背景頁補上影片長度（firefox/manifest.json 另外載入 common/defaults.js、content/webm-fix.js）
async function fixWebm(blob, durationMs) {
  if (!globalThis.YTE || !YTE.webmfix) return { blob, warn: '背景頁未載入 webm-fix' };
  try {
    const fixed = await YTE.webmfix.setDuration(blob, durationMs);
    return fixed ? { blob: fixed, warn: '' } : { blob, warn: 'WebM 格式無法辨識' };
  } catch (e) {
    return { blob, warn: String(e && e.message || e) };
  }
}

async function handleDownload({ dataUrl, blob, durationMs, name, ext, folder, hideUi, onDone }) {
  let webmWarn = '';
  if (blob && durationMs > 0 && ext === 'webm') ({ blob, warn: webmWarn } = await fixWebm(blob, durationMs));
  const dir = sanitizeFolder(folder);
  const safeName = sanitizeSegment(name) || 'screenshot';
  const filename = await uniqueName(dir, safeName, ext);
  pending.add(filename);

  let uiHidden = false;
  if (hideUi && chrome.downloads.setUiOptions) {
    try { await chrome.downloads.setUiOptions({ enabled: false }); uiHidden = true; } catch (e) { /* ignore */ }
  }
  let src = null;
  let revokeTimer = 0;
  const revoke = () => {
    if (src && src.own) { URL.revokeObjectURL(src.url); src.own = false; }
    clearTimeout(revokeTimer);
  };
  try {
    src = await toDownloadUrl(dataUrl, blob);
    const id = await chrome.downloads.download({ url: src.url, filename, conflictAction: 'uniquify', saveAs: false });
    let finished = false;
    const done = () => {
      if (finished) return;
      finished = true;
      pending.delete(filename);
      if (uiHidden) chrome.downloads.setUiOptions({ enabled: true }).catch(() => {});
      if (onDone) onDone();
    };
    const listener = (delta) => {
      if (delta.id !== id || !delta.state) return;
      if (delta.state.current === 'complete' || delta.state.current === 'interrupted') {
        chrome.downloads.onChanged.removeListener(listener);
        done();
        revoke();
      }
    };
    chrome.downloads.onChanged.addListener(listener);
    // 保險逾時；GIF 檔案較大，給較長時間再釋放 blob URL
    setTimeout(() => { chrome.downloads.onChanged.removeListener(listener); done(); }, onDone ? 120000 : 15000);
    if (src.own) revokeTimer = setTimeout(revoke, 10 * 60 * 1000);   // 背景自己建的 blob URL：最晚 10 分鐘釋放
    return { ok: true, filename, webmWarn };
  } catch (e) {
    revoke();
    pending.delete(filename);
    if (uiHidden) chrome.downloads.setUiOptions({ enabled: true }).catch(() => {});
    if (onDone) onDone();
    throw e;
  }
}
