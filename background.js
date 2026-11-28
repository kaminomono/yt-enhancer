// Service worker：截圖下載（子資料夾、同秒重複加 -01、-02）、工具列按鈕開啟設定頁
//                 GIF 錄製：轉送到 offscreen document 編碼（GIF / APNG / WebP），完成後下載
const pending = new Set();   // 尚未出現在下載紀錄中的檔名，避免連拍時撞名

chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());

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
  const url = chrome.runtime.getURL(OFFSCREEN_URL);
  const ctx = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'], documentUrls: [url] });
  if (ctx.length) return;
  try {
    await chrome.offscreen.createDocument({ url: OFFSCREEN_URL, reasons: ['BLOBS'], justification: '將錄製的影片畫面編碼為 GIF / APNG / WebP 動圖' });
  } catch (e) {
    if (!/single offscreen/i.test(String(e))) throw e;   // 同時建立時忽略「已存在」
  }
}

const toOffscreen = (data) => chrome.runtime.sendMessage(Object.assign({ target: 'yte-offscreen' }, data));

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
        if (rv && rv.idle) chrome.offscreen.closeDocument().catch(() => {});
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

async function handleDownload({ dataUrl, name, ext, folder, hideUi, onDone }) {
  const dir = sanitizeFolder(folder);
  const safeName = sanitizeSegment(name) || 'screenshot';
  const filename = await uniqueName(dir, safeName, ext);
  pending.add(filename);

  let uiHidden = false;
  if (hideUi && chrome.downloads.setUiOptions) {
    try { await chrome.downloads.setUiOptions({ enabled: false }); uiHidden = true; } catch (e) { /* ignore */ }
  }
  try {
    const id = await chrome.downloads.download({ url: dataUrl, filename, conflictAction: 'uniquify', saveAs: false });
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
      }
    };
    chrome.downloads.onChanged.addListener(listener);
    // 保險逾時；GIF 檔案較大，給較長時間再釋放 blob URL
    setTimeout(() => { chrome.downloads.onChanged.removeListener(listener); done(); }, onDone ? 120000 : 15000);
    return { ok: true, filename };
  } catch (e) {
    pending.delete(filename);
    if (uiHidden) chrome.downloads.setUiOptions({ enabled: true }).catch(() => {});
    if (onDone) onDone();
    throw e;
  }
}
